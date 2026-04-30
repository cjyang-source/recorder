# Meeting Recorder

Google Meet, Microsoft Teams, Slack 미팅의 전체 오디오(참석자 + 마이크)를 녹음하여 OneDrive에 자동 저장하는 Chrome/Edge 브라우저 확장 프로그램입니다.

---

## 주요 기능

- Google Meet, Microsoft Teams, Slack 미팅 자동 감지
- 탭 오디오(참석자 목소리) + 마이크 동시 녹음
- 로컬 OneDrive 폴더에 자동 저장 (`recording_files/` 폴더 자동 생성)
- 녹음 파일명 타임스탬프 자동 지정 (`recording_YYYYMMDD_HHMMSS.webm`)
- 툴바 ON/OFF 버튼 및 녹음 경과 시간 표시
- Chrome / Edge (macOS · Windows) 공통 지원

---

## 설치 방법

### 1단계 — 파일 다운로드

```bash
git clone https://github.com/cjyang-source/recorder.git
```

또는 GitHub 페이지에서 **Code → Download ZIP** 으로 다운로드 후 압축 해제

---

### 2단계 — 브라우저에 확장 프로그램 로드

**Chrome**
1. 주소창에 `chrome://extensions` 입력
2. 우측 상단 **개발자 모드** 토글 켜기
3. **"압축 해제된 확장 프로그램 로드"** 클릭
4. 다운로드한 폴더 안의 `claude/` 폴더 선택

**Edge**
1. 주소창에 `edge://extensions` 입력
2. 좌측 하단 **개발자 모드** 토글 켜기
3. **"압축 해제된 항목 로드"** 클릭
4. 다운로드한 폴더 안의 `claude/` 폴더 선택

---

### 3단계 — OneDrive 저장 폴더 설정

1. 브라우저 툴바에서 **Meeting Recorder** 아이콘 클릭
2. **"폴더 선택"** 버튼 클릭
3. 로컬 PC의 OneDrive 폴더 선택 후 **"허용"**
   - Windows 예시: `C:\Users\이름\OneDrive`
   - macOS 예시: `/Users/이름/Library/CloudStorage/OneDrive-Personal`
4. 팝업에 선택된 경로가 표시되면 설정 완료

> 폴더 설정은 최초 1회만 하면 이후 자동 저장됩니다.

---

## 사용 방법

1. Google Meet / Teams / Slack 미팅 탭 열기
2. 툴바의 **Meeting Recorder** 아이콘 클릭
3. **"녹음 시작"** 버튼 클릭 → 아이콘에 **REC** 배지 표시
4. 미팅 종료 후 **"녹음 중지"** 버튼 클릭
5. OneDrive 폴더 → `recording_files/` 안에 `.webm` 파일 자동 저장 확인

---

## 저장 파일 정보

| 항목 | 내용 |
|------|------|
| 저장 위치 | 선택한 OneDrive 폴더 / `recording_files/` |
| 파일 형식 | WAV (PCM 16-bit, 16kHz, Mono) |
| 파일명 예시 | `recording_20260430_143022.wav` |
| STT 호환 | OpenAI Whisper, Google STT, Azure STT 등 모두 지원 |

---

## 지원 환경

| 항목 | 지원 |
|------|------|
| 브라우저 | Chrome, Edge (Chromium 기반) |
| OS | Windows, macOS |
| 미팅 서비스 | Google Meet, Microsoft Teams, Slack |
