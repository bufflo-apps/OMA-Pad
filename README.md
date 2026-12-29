# OMA-Pad

Text editor for Linux (OneMoreApp), Notepad++-style: tabs, macros, plugins, bookmarks, split view,
document map, find in files, syntax highlighting, and encoding /
line-ending detection that is kept when you save. Rust + Tauri.
Pastel caramel icon and theme by default, 10 themes, English default /
Korean in Settings.

## Build

```sh
./build-appimage.sh --install-deps --install
```

The file picker uses `kdialog` or `zenity` when present; you can also
drop files onto the window or use "Open With" in the file manager.
Installing adds OMA-Pad to the file manager's "Open With" list for
text files; it does not change your default text editor.

## How it works

- **Tabs**: New / Open (several files at once) / Save / Save As /
  Save all / Close tab. Changed tabs are marked ●, the top-right badge
  counts unsaved tabs, and closing a changed tab (or quitting) asks
  Save / Don't save / Cancel first. Nothing is opened automatically;
  the app starts with one empty tab unless files are passed to it.
- **Editing**: line numbers, word wrap, font size (Ctrl++/Ctrl+-),
  Tab / Shift+Tab indent, Enter keeps indentation, Ctrl+/ toggles
  line comments, Ctrl+G goes to a line, word count in Tools.
- **Find & replace** (Ctrl+F / Ctrl+H, F3 / Shift+F3): match case,
  whole word, and regex (with `$1` groups in the replacement) options,
  match count, replace one or all.
- **Syntax highlighting**: Rust, Python, JavaScript, TypeScript, JSON,
  HTML, CSS, Shell, Markdown, TOML, YAML, INI, C, C++, Go, Java, SQL.
  Very large documents (over ~300,000 characters) stay plain so typing
  stays fast; the status bar says so.
- **Encoding & line endings**: detected on open and shown in the
  status bar — UTF-8, UTF-8 BOM, UTF-16 LE/BE, EUC-KR, Latin-1 and
  LF / CRLF / CR / Mixed. Saving keeps them; the Tools menu can change
  either one (applies on save). A character the chosen encoding cannot
  hold is a clear error, never silent loss. If some bytes could not be
  decoded exactly, a warning bar suggests Save As with UTF-8.
- **Large files**: files up to 10 MB / 200,000 lines open. Bigger files
  and binary files are refused with an explanation instead of freezing.
- **Save** writes a temp file in the same folder and renames it over
  the original, keeping permissions.
- **v3 additions**: Search/View/Macro/Plugins menus; macro record /
  play / play-many / save; plugin manager (your own JavaScript with an
  `api` object) plus built-in JSON/XML format, Base64, URL, SHA-256,
  compare-tabs and statistics tools; bookmarks (Ctrl+F2, F2);
  folder/function/bookmark/results panel; split view with a second
  document; document map; find-all results and find-in-files
  (recursive, skips .git/target/node_modules/binary); recent files,
  reopen closed tab, close others/all, pin/duplicate/rename tabs,
  drag to reorder; line duplicate/delete/move, sort/dedupe/trim
  lines, case conversion; autocomplete (Ctrl+Space), auto-close
  brackets, whitespace display, manual language menu (30 languages),
  print, and optional session restore (Settings, off by default).
- State (theme, language, font size, wrap, picker folder) lives in
  `~/.local/share/omapad/state.json`.

Version: omapad-v3 · v0.3.0

---

# OMA-Pad (한국어)

리눅스 텍스트 편집 프로그램 (OneMoreApp). Notepad++ 핵심만: 탭,
줄번호, 찾기/바꾸기, 구문 강조, 인코딩·줄바꿈 감지와 저장 시 유지.
Rust + Tauri. 파스텔 카라멜 아이콘·테마 기본, 테마 10종, 영어 기본 /
설정에서 한국어.

## 빌드

```sh
./build-appimage.sh --install-deps --install
```

파일 선택창은 `kdialog`나 `zenity`가 있으면 쓰고, 파일을 창에
끌어다 놓거나 파일관리자 "다른 프로그램으로 열기"로 열 수도 있어요.
설치하면 텍스트 파일 "다른 프로그램으로 열기" 목록에 OMA-Pad가
나오고, 기본 텍스트 편집기는 바꾸지 않아요.

## 사용법

- **탭**: 새 파일 / 열기(여러 개 한 번에) / 저장 / 다른 이름 저장 /
  모두 저장 / 탭 닫기. 바뀐 탭은 ● 표시되고 오른쪽 위 배지에 저장
  안 된 탭 수가 나와요. 바뀐 탭을 닫거나 종료하면 저장 / 저장 안 함 /
  취소를 먼저 물어봐요. 자동으로 여는 파일은 없고, 파일이 전달되지
  않으면 빈 탭 하나로 시작해요.
- **편집**: 줄번호, 자동 줄바꿈, 글자 크기(Ctrl++/Ctrl+-),
  Tab/Shift+Tab 들여쓰기, Enter 시 들여쓰기 유지, Ctrl+/ 줄 주석,
  Ctrl+G 줄 이동, 도구 메뉴 단어 수.
- **찾기/바꾸기** (Ctrl+F / Ctrl+H, F3 / Shift+F3): 대소문자 구분,
  단어 단위, 정규식(바꿀 내용에 `$1` 그룹 사용), 개수 표시,
  하나/모두 바꾸기.
- **구문 강조**: Rust, Python, JavaScript, TypeScript, JSON, HTML,
  CSS, Shell, Markdown, TOML, YAML, INI, C, C++, Go, Java, SQL.
  아주 큰 문서(약 300,000자 초과)는 입력 속도를 위해 강조를 끄고
  상태바에 알려줘요.
- **인코딩·줄바꿈**: 열 때 감지해 상태바에 보여줘요 — UTF-8,
  UTF-8 BOM, UTF-16 LE/BE, EUC-KR, Latin-1과 LF / CRLF / CR / 혼합.
  저장할 때 그대로 유지하고, 도구 메뉴에서 바꿀 수 있어요(저장할 때
  적용). 선택한 인코딩으로 못 쓰는 글자는 조용히 깨뜨리지 않고
  오류로 알려줘요. 일부 바이트를 정확히 못 읽으면 경고 막대에서
  UTF-8로 다른 이름 저장을 권해요.
- **큰 파일**: 최대 10 MB / 200,000줄까지 열어요. 더 크거나 바이너리
  파일은 멈추지 않고 이유를 알려주며 열지 않아요.
- **저장**은 같은 폴더 임시 파일에 쓴 뒤 원본과 교체하고 권한을
  유지해요.
- **v3 추가**: 검색/보기/매크로/플러그인 메뉴, 매크로 기록·재생·여러 번
  재생·저장, 플러그인 관리자(직접 쓰는 JavaScript, `api` 제공)와
  JSON/XML 포맷·Base64·URL·SHA-256·탭 비교·통계 도구, 북마크
  (Ctrl+F2, F2), 폴더/함수/북마크/결과 패널, 두 번째 문서 분할 보기,
  문서 지도, 전부 찾기 결과와 파일들에서 찾기(재귀, .git/target/
  node_modules/바이너리 제외), 최근 파일, 닫은 탭 다시 열기,
  다른 탭/전체 닫기, 탭 고정·복제·이름변경·드래그 순서변경,
  줄 복제/삭제/이동, 줄 정렬/중복 제거/공백 정리, 대소문자 변환,
  자동완성(Ctrl+Space), 괄호 자동 닫기, 공백 표시, 언어 수동 선택
  (30개 언어), 인쇄, 선택적 세션 복원(설정, 기본 꺼짐).
- 상태 파일(테마·언어·글자 크기·줄바꿈·선택창 폴더):
  `~/.local/share/omapad/state.json`

버전: omapad-v3 · v0.3.0
