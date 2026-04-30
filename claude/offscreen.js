const DB_NAME = 'MeetingRecorderDB';
const DB_VERSION = 1;
const STORE_NAME = 'settings';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore(STORE_NAME);
    };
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

async function saveRecordingToOneDrive(blob) {
  const dirHandle = await getDirectoryHandle();
  if (!dirHandle) throw new Error('저장 폴더가 설정되지 않았습니다.');

  const permission = await dirHandle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    const req = await dirHandle.requestPermission({ mode: 'readwrite' });
    if (req !== 'granted') throw new Error('폴더 접근 권한이 거부되었습니다.');
  }

  let recordingFolder;
  try {
    recordingFolder = await dirHandle.getDirectoryHandle('recording_files', { create: true });
  } catch (e) {
    throw new Error(`recording_files 폴더 생성 실패: ${e.message}`);
  }

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const filename = `recording_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.webm`;

  const fileHandle = await recordingFolder.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();

  return filename;
}

let mediaRecorder = null;
let audioChunks = [];
let audioContext = null;

async function startRecording(streamId) {
  audioChunks = [];

  const tabStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId
      }
    },
    video: false
  });

  const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });

  audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();

  const tabSource = audioContext.createMediaStreamSource(tabStream);
  const micSource = audioContext.createMediaStreamSource(micStream);

  tabSource.connect(destination);
  micSource.connect(destination);

  mediaRecorder = new MediaRecorder(destination.stream, {
    mimeType: 'audio/webm;codecs=opus'
  });

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) audioChunks.push(e.data);
  };

  mediaRecorder.onstop = async () => {
    const blob = new Blob(audioChunks, { type: 'audio/webm;codecs=opus' });
    audioChunks = [];

    if (audioContext) {
      audioContext.close();
      audioContext = null;
    }

    tabStream.getTracks().forEach(t => t.stop());
    micStream.getTracks().forEach(t => t.stop());

    try {
      const filename = await saveRecordingToOneDrive(blob);
      chrome.runtime.sendMessage({ type: 'SAVE_COMPLETE', filename });
    } catch (e) {
      chrome.runtime.sendMessage({ type: 'SAVE_ERROR', error: e.message });
    }
  };

  mediaRecorder.start(1000);
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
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
