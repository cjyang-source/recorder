const DB_NAME = 'MeetingRecorderDB';
const DB_VERSION = 1;
const STORE_NAME = 'settings';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => e.target.result.createObjectStore(STORE_NAME);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}

async function getDirectoryHandle() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get('oneDriveHandle');
    req.onsuccess = (e) => resolve(e.target.result || null);
    req.onerror = (e) => reject(e.target.error);
  });
}

async function saveDirectoryHandle(handle) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(handle, 'oneDriveHandle');
    req.onsuccess = () => resolve();
    req.onerror = (e) => reject(e.target.error);
  });
}

// WAV 헤더 + PCM 데이터 생성 (16-bit mono, 라이브러리 불필요)
function createWAV(chunks, sampleRate) {
  const totalSamples = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buf);

  const w = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  w(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);        // PCM
  view.setUint16(22, 1, true);        // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);        // block align
  view.setUint16(34, 16, true);       // 16-bit
  w(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
  }

  return new Blob([buf], { type: 'audio/wav' });
}

async function saveRecordingToOneDrive(blob) {
  const dirHandle = await getDirectoryHandle();
  if (!dirHandle) throw new Error('저장 폴더가 설정되지 않았습니다.');

  const permission = await dirHandle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    const req = await dirHandle.requestPermission({ mode: 'readwrite' });
    if (req !== 'granted') throw new Error('폴더 접근 권한이 거부되었습니다.');
  }

  const recordingFolder = await dirHandle.getDirectoryHandle('recording_files', { create: true });

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const filename = `recording_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.wav`;

  const fileHandle = await recordingFolder.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();

  return filename;
}

let audioContext = null;
let scriptProcessor = null;
let pcmChunks = [];
let capturedStreams = [];

async function startRecording(streamId) {
  pcmChunks = [];
  capturedStreams = [];

  const tabStream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
    video: false
  });

  const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });

  capturedStreams.push(tabStream, micStream);

  // 16kHz는 STT에 최적 (Google STT, Whisper 등 기본 권장 샘플레이트)
  audioContext = new AudioContext({ sampleRate: 16000 });

  const tabSource = audioContext.createMediaStreamSource(tabStream);
  const micSource = audioContext.createMediaStreamSource(micStream);

  const mixer = audioContext.createGain();
  tabSource.connect(mixer);
  micSource.connect(mixer);

  // 2채널 입력 → 1채널 출력으로 모노 다운믹스
  scriptProcessor = audioContext.createScriptProcessor(4096, 2, 1);
  mixer.connect(scriptProcessor);
  scriptProcessor.connect(audioContext.destination);

  scriptProcessor.onaudioprocess = (e) => {
    const left = e.inputBuffer.getChannelData(0);
    const right = e.inputBuffer.numberOfChannels > 1
      ? e.inputBuffer.getChannelData(1)
      : left;
    const mono = new Float32Array(left.length);
    for (let i = 0; i < left.length; i++) {
      mono[i] = (left[i] + right[i]) * 0.5;
    }
    pcmChunks.push(mono);
  };
}

async function stopRecording() {
  if (scriptProcessor) {
    scriptProcessor.disconnect();
    scriptProcessor.onaudioprocess = null;
    scriptProcessor = null;
  }

  const sampleRate = audioContext ? audioContext.sampleRate : 16000;

  if (audioContext) {
    await audioContext.close();
    audioContext = null;
  }

  capturedStreams.forEach(s => s.getTracks().forEach(t => t.stop()));
  capturedStreams = [];

  const blob = createWAV(pcmChunks, sampleRate);
  pcmChunks = [];

  try {
    const filename = await saveRecordingToOneDrive(blob);
    chrome.runtime.sendMessage({ type: 'SAVE_COMPLETE', filename });
  } catch (e) {
    chrome.runtime.sendMessage({ type: 'SAVE_ERROR', error: e.message });
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'START') {
    startRecording(message.streamId).catch((e) => {
      chrome.runtime.sendMessage({ type: 'SAVE_ERROR', error: `녹음 시작 실패: ${e.message}` });
    });
  }
  if (message.type === 'STOP') {
    stopRecording();
  }
  if (message.type === 'SET_DIRECTORY') {
    saveDirectoryHandle(message.handle).catch(console.error);
  }
});
