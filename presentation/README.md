# 발표자료

- `스토리드로어_발표자료.pptx`: 14장(본문 13장 + 질의응답용 부록 1장). NVIDIA AI CAMPUS 양식의 앞뒤 표지와 머리글을 지킨 다크 테마입니다. 슬라이드마다 발표 노트가 있습니다(8분 발표 기준).
- 글꼴은 Noto Sans KR(SIL Open Font License)이고 파일 안에 넣었습니다. Noto Sans KR가 설치되지 않은 PC의 PowerPoint(Windows, Mac 2019 이후)에서도 같은 글꼴로 보이며, Google Slides에는 원래 이 글꼴이 있습니다.
- `build.js`: 생성기. 실험 수치는 `experiments/README.md`와 같은 값입니다. `node build.js dark out.pptx`, 라이트 테마는 `light`.
- `finalize.py`: 한국어 글꼴 설정(동아시아 문자 집합과 테마 글꼴)을 고치고 글꼴 데이터를 넣습니다. 글꼴 데이터는 Google Slides가 이 발표자료를 PowerPoint로 내보낼 때 만든 Noto Sans KR EOT이며, `--embed-from`으로 기존 발표자료에서 가져옵니다.
- `ui-top-dark.png`, `ui-top-light.png`: 작가 작업실의 이야기 노선도 화면(공개 예시)을 테마 배경에 맞춰 자른 캡처입니다.

다시 만들기: `npm install && npm run build`
