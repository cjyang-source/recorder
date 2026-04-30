const OFFSCREEN_URL = chrome.runtime.getURL('offscreen.html');

const MEETING_PATTERNS = [
  /meet\.google\.com/,
  /teams\.microsoft\.com/,
  /teams\.live\.com/,
  /app\.slack\.com/
];

function isMeetingUrl(url) {
  if (!url) return false;
  return MEETING_PATTERNS.some(p => p.test(url));
}

async function updateIconVisibility(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (isMeetingUrl(tab.url)) {
      chrome.action.show(tabId);
    } else {
      chrome.action.hide(tabId);
    }
  } catch (e) {}
}

// 탭 전환 시 아이콘 표시 여부 갱신
chrome.tabs.onActivated.addListener(({ tabId }) => updateIconVisibility(tabId));

// URL 변경 시 아이콘 표시 여부 갱신
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url !== undefined || changeInfo.status === 'complete') {
    updateIconVisibility(tabId);
  }
});

// 확장 프로그램 시작 시 모든 탭에 초기 적용
chrome.tabs.query({}, (tabs) => {
  tabs.forEach(tab => {
    if (tab.id && !isMeetingUrl(tab.url)) {
      chrome.action.hide(tab.id);
    }
  });
});

let recordingState = {
  isRecording: false,
  tabId: null,
  startTime: null
};

async function hasOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [OFFSCREEN_URL]
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['USER_MEDIA'],
    justification: '미팅 오디오 녹음을 위한 MediaRecorder 실행'
  });
}

async function startRecording(tabId) {
  if (recordingState.isRecording) return { success: false, error: '이미 녹음 중입니다.' };

  let streamId;
  try {
    streamId = await new Promise((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(id);
      });
    });
  } catch (e) {
    return { success: false, error: `탭 캡처 실패: ${e.message}` };
  }

  await ensureOffscreenDocument();

  recordingState = { isRecording: true, tabId, startTime: Date.now() };
  await chrome.storage.session.set({ recordingState });

  chrome.runtime.sendMessage({ type: 'START', streamId }).catch(() => {});

  chrome.action.setBadgeText({ text: 'REC' });
  chrome.action.setBadgeBackgroundColor({ color: '#e53e3e' });

  return { success: true };
}

async function stopRecording() {
  if (!recordingState.isRecording) return { success: false, error: '녹음 중이 아닙니다.' };

  chrome.runtime.sendMessage({ type: 'STOP' }).catch(() => {});

  recordingState = { isRecording: false, tabId: null, startTime: null };
  await chrome.storage.session.set({ recordingState });

  chrome.action.setBadgeText({ text: '' });

  return { success: true };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_RECORDING') {
    startRecording(message.tabId).then(sendResponse);
    return true;
  }
  if (message.type === 'STOP_RECORDING') {
    stopRecording().then(sendResponse);
    return true;
  }
  if (message.type === 'GET_STATUS') {
    sendResponse({ ...recordingState });
    return false;
  }
  if (message.type === 'SAVE_COMPLETE') {
    chrome.storage.local.set({ lastSavedFile: message.filename });
    return false;
  }
  if (message.type === 'SAVE_ERROR') {
    chrome.storage.local.set({ lastSaveError: message.error });
    return false;
  }
});

chrome.storage.session.get('recordingState', ({ recordingState: saved }) => {
  if (saved) recordingState = saved;
});
