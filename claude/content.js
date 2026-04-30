const MEETING_PATTERNS = [
  /meet\.google\.com\/.+/,
  /teams\.microsoft\.com.*\/meetings/,
  /teams\.microsoft\.com.*\/calls/,
  /app\.slack\.com.*\/huddle/,
  /app\.slack\.com.*\/calls/
];

const isMeeting = MEETING_PATTERNS.some(p => p.test(location.href)) || true;

chrome.runtime.sendMessage({ type: 'MEETING_TAB_STATUS', isMeeting });
