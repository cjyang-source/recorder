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

async function getStoredHandle() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get('oneDriveHandle');
    req.onsuccess = (e) => resolve(e.target.result || null);
    req.onerror = (e) => reject(e.target.error);
  });
}

async function storeHandle(handle) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(handle, 'oneDriveHandle');
    req.onsuccess = () => resolve();
    req.onerror = (e) => reject(e.target.error);
  });
}

const recordBtn = document.getElementById('recordBtn');
const btnIcon = document.getElementById('btnIcon');
const btnLabel = document.getElementById('btnLabel');
const statusDot = document.getElementById('statusDot');
const timerEl = document.getElementById('timer');
const noticeEl = document.getElementById('notice');
const folderPathEl = document.getElementById('folderPath');
const folderIconBtn = document.getElementById('folderIconBtn');
const saveResultEl = document.getElementById('saveResult');

let timerInterval = null;
let startTime = null;
let isRecording = false;
let isMeetingTab = false;
let currentTabId = null;

function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function updateUI() {
  if (isRecording) {
    recordBtn.classList.add('recording');
    btnIcon.textContent = '■';
    btnLabel.textContent = '녹음 중지';
    statusDot.classList.add('recording');
    recordBtn.disabled = false;
  } else {
    recordBtn.classList.remove('recording');
    btnIcon.textContent = '●';
    btnLabel.textContent = '녹음 시작';
    statusDot.classList.remove('recording');
    recordBtn.disabled = !isMeetingTab;
    timerEl.textContent = '00:00:00';
  }
  noticeEl.classList.toggle('visible', !isMeetingTab && !isRecording);
}

function startTimer(from) {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timerEl.textContent = formatTime(Date.now() - from);
  }, 500);
}

function stopTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
}

async function checkMeetingTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab?.id;
  const url = tab?.url || '';
  isMeetingTab = /meet\.google\.com|teams\.microsoft\.com|app\.slack\.com/.test(url);
  updateUI();
}

async function loadFolderPath() {
  const handle = await getStoredHandle().catch(() => null);
  if (handle) {
    folderPathEl.textContent = `${handle.name}/recording_files/`;
    folderIconBtn.classList.add('has-folder');
  } else {
    folderPathEl.textContent = '설정되지 않음 — 폴더 버튼을 눌러 선택하세요';
    folderIconBtn.classList.remove('has-folder');
  }
}

async function selectFolder() {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await storeHandle(handle);
    folderPathEl.textContent = `${handle.name}/recording_files/`;
    folderIconBtn.classList.add('has-folder');
    showSaveResult('저장 폴더가 설정되었습니다.', false);
  } catch (e) {
    if (e.name !== 'AbortError') {
      showSaveResult(`폴더 선택 실패: ${e.message}`, true);
    }
  }
}

function showSaveResult(msg, isError) {
  saveResultEl.textContent = msg;
  saveResultEl.className = 'save-result' + (isError ? ' error' : '');
  setTimeout(() => { saveResultEl.textContent = ''; saveResultEl.className = 'save-result'; }, 4000);
}

recordBtn.addEventListener('click', async () => {
  if (isRecording) {
    const res = await chrome.runtime.sendMessage({ type: 'STOP_RECORDING' });
    if (res?.success) {
      isRecording = false;
      stopTimer();
      updateUI();
    }
  } else {
    const handle = await getStoredHandle().catch(() => null);
    if (!handle) {
      showSaveResult('먼저 저장 폴더를 설정해 주세요.', true);
      return;
    }
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') {
      await handle.requestPermission({ mode: 'readwrite' });
    }
    const res = await chrome.runtime.sendMessage({ type: 'START_RECORDING', tabId: currentTabId });
    if (res?.success) {
      isRecording = true;
      startTime = Date.now();
      startTimer(startTime);
      updateUI();
    } else {
      showSaveResult(res?.error || '녹음 시작 실패', true);
    }
  }
});

folderIconBtn.addEventListener('click', selectFolder);

chrome.storage.onChanged.addListener((changes) => {
  if (changes.lastSavedFile) {
    showSaveResult(`저장 완료: ${changes.lastSavedFile.newValue}`, false);
    isRecording = false;
    stopTimer();
    updateUI();
  }
  if (changes.lastSaveError) {
    showSaveResult(`저장 실패: ${changes.lastSaveError.newValue}`, true);
    isRecording = false;
    stopTimer();
    updateUI();
  }
});

(async () => {
  await checkMeetingTab();
  await loadFolderPath();

  const res = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
  if (res?.isRecording) {
    isRecording = true;
    startTime = res.startTime || Date.now();
    startTimer(startTime);
    updateUI();
  }
})();
