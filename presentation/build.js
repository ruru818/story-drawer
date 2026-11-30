// 스토리드로어 발표자료 생성기: node build.js [dark|light] out.pptx
// 수치는 이전 판(실험 보고서 001~015와 대조한 값)에서 그대로 가져왔다.
const pptxgen = require("pptxgenjs");
const path = require("path");

const MODE = process.argv[2] || "dark";
const OUT = process.argv[3] || `스토리드로어_발표자료_${MODE}.pptx`;
const IMG = (f) => path.join(__dirname, f);
const FONT = "Noto Sans KR";

const THEMES = {
  dark: {
    bg: "0A0B0A", text: "F2F3EF", sub: "BEC2BA", muted: "8E9389", rule: "33372F", faint: "151814",
    accent: "76B900", accentText: "76B900", barMuted: "5E6359", warn: "F08A3C",
    blue: "5B8DEF",
  },
  light: {
    bg: "FFFFFF", text: "141613", sub: "474B44", muted: "8C8C8C", rule: "DADDD6", faint: "F3F4F1",
    accent: "76B900", accentText: "4A7A00", barMuted: "B4B8AF", warn: "E0701A",
    blue: "2457C5",
  },
};
const C = THEMES[MODE];
const COVER = { bg: "000000", text: "FFFFFF", sub: "D2D6CC", meta: "9BA294", rule: "333333", accent: "76B900" };
const COURSE = "K-디지털 트레이닝 AI 캠퍼스 · AI코어 엔지니어 AX과정 미니 프로젝트";
const DEMO = "https://story-drawer-authors.onrender.com/";
const DEMO_LABEL = "story-drawer-authors.onrender.com";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "스토리드로어 발표자료";
pres.author = "김경준";
pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
for (const t of ["표지", "목차", "01 프로젝트 개요", "02 문제 정의", "03 솔루션 설계", "04 구현 · 검증", "05 기대효과 · 확장성", "06 한계 · 회고", "마무리", "부록"]) pres.addSection({ title: t });

// ---------- 공통 도형 ----------
const T = (s, t, o) => s.addText(t, Object.assign({ margin: 0, isTextBox: true, fontFace: FONT, lang: "ko-KR", valign: "top", color: C.text }, o));
const rect = (s, x, y, w, h, color, extra = {}) =>
  s.addShape(pres.shapes.RECTANGLE, Object.assign({ x, y, w, h, fill: { color }, line: { color, width: 0 } }, extra));
const hline = (s, x, y, w, color, pt = 0.75, dash) =>
  s.addShape(pres.shapes.LINE, { x, y, w, h: 0, line: { color, width: pt, dashType: dash } });
const vline = (s, x, y, h, color, pt = 0.75, dash) =>
  s.addShape(pres.shapes.LINE, { x, y, w: 0, h, line: { color, width: pt, dashType: dash } });
const station = (s, cx, cy, d, ring, fill, pt = 2.5) =>
  s.addShape(pres.shapes.OVAL, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: fill }, line: { color: ring, width: pt } });
const capsule = (s, cx, y1, y2, w, ring, fill, pt = 1.75, dash) =>
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: cx - w / 2, y: y1 - w / 2, w, h: y2 - y1 + w, rectRadius: w / 2, fill: { color: fill }, line: { color: ring, width: pt, dashType: dash } });
const logo = (s, onDark, x, y, align) =>
  T(s, [
    { text: "NVIDIA ", options: { color: onDark ? "FFFFFF" : "000000" } },
    { text: "AI CAMPUS", options: { color: COVER.accent } },
  ], { x, y, w: 3.2, h: 0.3, fontSize: 13, bold: true, charSpacing: 1.5, align, valign: "middle", objectName: "로고" });
const num = (s, n, x, y, d = 0.3) => {
  s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: C.text }, line: { color: C.text, width: 0.5 } });
  T(s, String(n), { x, y, w: d, h: d, fontSize: 11, bold: true, color: C.bg, align: "center", valign: "middle" });
};

// ---------- 표지·본문·마무리 ----------
function cover({ title, subtitle, meta }) {
  const s = pres.addSlide({ sectionTitle: "표지" });
  s.background = { color: COVER.bg };
  logo(s, true, 0.75, 0.66, "left");
  T(s, COURSE, { x: 0.75, y: 2.2, w: 11.5, h: 0.4, fontSize: 14, bold: true, color: COVER.accent });
  T(s, title, { x: 0.75, y: 2.7, w: 11.8, h: 1.1, fontSize: 48, bold: true, color: COVER.text, valign: "middle" });
  T(s, subtitle, { x: 0.75, y: 3.9, w: 11.8, h: 0.5, fontSize: 20, color: COVER.sub });
  // 이야기 노선도 모티프: 세 노선과 역, 환승역(점선은 회상)
  const L = [4.98, 5.26, 5.54];
  const col = ["76B900", "5B8DEF", "F08A3C"];
  rect(s, 0.75, L[1] - 0.03, 11.83, 0.06, col[0]);
  rect(s, 2.3, L[0] - 0.03, 7.6, 0.06, col[1]);
  rect(s, 4.6, L[2] - 0.03, 7.98, 0.06, col[2]);
  [[1.4, 1], [2.3, 0], [3.1, 1], [5.2, 2], [6.6, 0], [7.2, 1], [9.9, 0], [10.4, 2], [11.7, 1], [12.2, 2]].forEach(([x, l]) => station(s, x, L[l], 0.15, col[l], COVER.bg, 2));
  capsule(s, 4.05, L[0], L[1], 0.2, "FFFFFF", COVER.bg, 1.5, "dash");
  capsule(s, 8.3, L[0], L[2], 0.2, "FFFFFF", COVER.bg, 1.5);
  capsule(s, 11.05, L[1], L[2], 0.2, "FFFFFF", COVER.bg, 1.5);
  hline(s, 0.75, 5.95, 11.83, COVER.rule, 0.75);
  T(s, meta, { x: 0.75, y: 6.2, w: 11.83, h: 0.5, fontSize: 13, color: COVER.meta, valign: "middle" });
  return s;
}

let pageNo = 1;
function content(section, label, title, sub) {
  const s = pres.addSlide({ sectionTitle: section });
  pageNo += 1;
  s.background = { color: C.bg };
  T(s, label, { x: 0.5, y: 0.36, w: 8, h: 0.3, fontSize: 12, bold: true, color: C.muted, valign: "middle" });
  logo(s, MODE === "dark", 9.63, 0.36, "right");
  T(s, title, { x: 0.5, y: 0.88, w: 12.33, h: 0.75, fontSize: 30, bold: true, valign: "middle" });
  if (sub) T(s, sub, { x: 0.5, y: 1.62, w: 12.33, h: 0.4, fontSize: 16, color: C.sub });
  T(s, String(pageNo), { x: 0.5, y: 7.02, w: 1, h: 0.25, fontSize: 10, color: C.muted });
  return s;
}
const foot = (s, t, y = 6.55) => T(s, t, { x: 0.5, y, w: 12.33, h: 0.4, fontSize: 11, color: C.muted });
const fmt = (v) => v.toLocaleString("en-US");

// ---------- 슬라이드 ----------
const slides = [];

// 1. 표지
slides.push(() => {
  const s = cover({
    title: [{ text: "스토리드로어", options: {} }, { text: "  Story Drawer", options: { color: "9BA294", bold: false } }],
    subtitle: "장편 작가가 자기 원고에 묻고, 원문 근거와 함께 답을 받는 RAG 시스템",
    meta: "1인 프로젝트 · 김경준        2026. 11. 30",
  });
  s.addNotes("스토리드로어는 장편 작가가 자기가 쓴 원고에 자연어로 질문하면, 원고에서 근거 대목을 찾아 인용과 함께 답하는 시스템입니다.");
});

// 2. 발표 구성: 세로 노선 하나에 여섯 역
slides.push(() => {
  const s = content("목차", "CONTENTS", "발표 구성");
  const items = [
    ["01", "프로젝트 개요", "누가, 어떤 순서로 만들었나"],
    ["02", "문제 정의", "장편 작가는 무엇을 놓치나"],
    ["03", "솔루션 설계", "왜 RAG이고, 어떻게 구성했나"],
    ["04", "구현 · 검증", "무엇을 만들었고, 얼마나 맞히나"],
    ["05", "기대효과 · 확장성", "비용은 줄고 정확도는 유지되나"],
    ["06", "한계 · 회고", "무엇이 남았나"],
  ];
  const x = 1.05, y0 = 2.3, gap = 0.8;
  rect(s, x - 0.045, y0, 0.09, gap * 5, C.accent);
  items.forEach(([n, t, q], i) => {
    const y = y0 + i * gap;
    station(s, x, y, 0.32, C.accent, C.bg, 3);
    T(s, n, { x: 1.5, y: y - 0.25, w: 0.7, h: 0.5, fontSize: 18, bold: true, color: C.accentText, valign: "middle" });
    T(s, t, { x: 2.25, y: y - 0.25, w: 4.0, h: 0.5, fontSize: 22, bold: true, valign: "middle" });
    T(s, q, { x: 6.4, y: y - 0.25, w: 6.4, h: 0.5, fontSize: 16, color: C.sub, valign: "middle" });
  });
  s.addNotes("양식의 순서대로 개요, 문제, 설계, 구현과 검증, 기대효과, 한계 순으로 말씀드리겠습니다.");
});

// 3. 팀 구성 및 역할
slides.push(() => {
  const s = content("01 프로젝트 개요", "01  프로젝트 개요  ·  팀 구성 및 역할", "판단은 직접, 구현은 AI 코딩 도구와 함께");
  T(s, "본인", { x: 0.5, y: 2.2, w: 3, h: 0.3, fontSize: 13, bold: true, color: C.accentText });
  T(s, "김경준", { x: 0.5, y: 2.5, w: 5.6, h: 0.8, fontSize: 40, bold: true, valign: "middle" });
  T(s, "1인 프로젝트 · 기획 · 실험 설계 · 판단 · 검증", { x: 0.5, y: 3.35, w: 5.8, h: 0.4, fontSize: 17, bold: true, color: C.sub });
  const mine = [
    "문제 정의와 작가 요구 정리, 협력 작가 원고 확보",
    "검색·답변 실험 설계: 같은 문항으로 조건을 나란히 비교, 개발용·최종 문항 분리",
    "실험 결과를 보고 채택·보류 결정",
    "AI가 작성한 코드와 보고서를 직접 검토",
  ];
  mine.forEach((t, i) => {
    const y = 4.05 + i * 0.6;
    station(s, 0.62, y + 0.15, 0.14, C.accent, C.bg, 2);
    T(s, t, { x: 0.9, y, w: 5.3, h: 0.55, fontSize: 15, color: C.sub });
  });
  vline(s, 6.67, 2.25, 4.15, C.rule, 1);
  T(s, "AI 코딩 도구 · 구현과 실행을 보조", { x: 7.0, y: 2.2, w: 5.8, h: 0.3, fontSize: 13, bold: true, color: C.accentText });
  const tools = [
    ["검색 실험 단계", "Codex · GitHub Copilot", "실험 코드 작성과 실행"],
    ["작가용 웹 단계", "Codex", "서버(API · 검색 · 인증) 구현과 배포"],
    ["작가용 웹 · 정리 단계", "Claude Code", "화면 · 시각화 재구축, 코드 정리, 문서 · 발표 자료"],
  ];
  tools.forEach(([phase, name, role], i) => {
    const y = 2.62 + i * 1.27;
    if (i) hline(s, 7.0, y - 0.14, 5.83, C.rule, 0.75);
    T(s, phase, { x: 7.0, y, w: 5.8, h: 0.28, fontSize: 13, color: C.muted });
    T(s, name, { x: 7.0, y: y + 0.28, w: 5.8, h: 0.45, fontSize: 22, bold: true, valign: "middle" });
    T(s, role, { x: 7.0, y: y + 0.75, w: 5.8, h: 0.35, fontSize: 15, color: C.sub });
  });
  s.addNotes("혼자 진행한 프로젝트입니다. 무엇을 만들지, 어떤 실험을 할지, 결과를 보고 무엇을 채택할지는 직접 정했고, 코드 작성과 실행은 AI 코딩 도구를 활용했습니다.");
});

// 4. 프로젝트 수행 절차: 한 노선 위의 다섯 역
slides.push(() => {
  const s = content("01 프로젝트 개요", "01  프로젝트 개요  ·  프로젝트 수행 절차", "실험으로 검색 방식을 정하고, 작가용 웹으로 옮겼다");
  const xs = [1.7, 4.18, 6.66, 9.14, 11.62];
  const y = 4.05, dy = 0.3;
  const steps = [
    ["11.19–22", "검색 DB", "원고를 400토큰 구간과\n벡터로 저장", "Supabase · pgvector", true],
    ["11.22", "찾기", "필요한 대목을\n찾아오는가", "근거 회수 20 → 23 /24"],
    ["11.22", "답하기", "답이 맞는가,\n얼마나 읽혀야 하나", "완답 77 → 86 /100"],
    ["11.22–24", "색인", "미리 뽑은 색인이\n더 나은가", "입력 −65%\n완답 85 vs 90"],
    ["11.26–30", "작가용 웹", "노선도 · 성좌도 ·\n원고에 묻기", "공개 샘플로 시연", true],
  ];
  rect(s, xs[0], y - 0.05, xs[4] - xs[0], 0.1, C.accent);
  T(s, "실험 001–015  ·  협력 작가 원고 100편", { x: xs[1] - 1.1, y: 1.95 + dy, w: xs[3] - xs[1] + 2.2, h: 0.3, fontSize: 13, bold: true, color: C.accentText, align: "center" });
  hline(s, xs[1] - 1.0, 2.36 + dy, xs[3] - xs[1] + 2.0, C.rule, 1.25);
  vline(s, xs[1] - 1.0, 2.36 + dy, 0.14, C.rule, 1.25);
  vline(s, xs[3] + 1.0, 2.36 + dy, 0.14, C.rule, 1.25);
  steps.forEach(([d, name, q, r, terminal], i) => {
    const x = xs[i];
    T(s, d, { x: x - 1.15, y: 2.6 + dy, w: 2.3, h: 0.3, fontSize: 13, color: C.muted, align: "center" });
    T(s, name, { x: x - 1.15, y: 2.9 + dy, w: 2.3, h: 0.5, fontSize: 22, bold: true, align: "center" });
    if (terminal) station(s, x, y, 0.42, C.accent, C.accent, 2.5);
    else station(s, x, y, 0.36, C.accent, C.bg, 3.5);
    T(s, q, { x: x - 1.25, y: 4.5, w: 2.5, h: 0.8, fontSize: 16, color: C.sub, align: "center", lineSpacingMultiple: 1.05 });
    T(s, r, { x: x - 1.25, y: 5.4, w: 2.5, h: 0.7, fontSize: 16, bold: true, color: terminal ? C.text : C.accentText, align: "center" });
  });
  foot(s, "실험은 협력 작가의 미발표 장편 원고(100편, 576,039자)로 진행했습니다. 원문과 질문은 공개하지 않고 수치만 보고합니다.");
  s.addNotes("먼저 원고를 저장하고 검색할 수 있는 DB를 만들었습니다. 그다음 실험을 세 단계로 진행했습니다. 찾기 단계에서는 검색이 답에 필요한 대목을 가져오는지, 답하기 단계에서는 모델의 답이 맞는지, 색인 단계에서는 인물·사물·사건을 미리 정리한 색인이 정확도를 높이거나, 더 적게 읽고도 같은 품질을 내는지 확인했습니다. 마지막으로 이 결과를 작가가 쓰는 웹으로 옮겼습니다.");
});

// 5. 문제 배경: 큰 숫자 + 세 가지 어려움
slides.push(() => {
  const s = content("02 문제 정의", "02  문제 정의  ·  문제 배경", "100화가 넘으면, 작가도 자기 설정을 다시 찾아야 한다");
  T(s, "50만 자+", { x: 0.5, y: 2.3, w: 4.3, h: 1.1, fontSize: 64, bold: true, color: C.accentText, valign: "middle" });
  T(s, "웹소설 100화 분량", { x: 0.5, y: 3.45, w: 4.3, h: 0.4, fontSize: 19, bold: true });
  T(s, "1화 약 5,000자", { x: 0.5, y: 3.88, w: 4.3, h: 0.35, fontSize: 15, color: C.sub });
  hline(s, 0.5, 4.55, 3.7, C.rule, 1);
  T(s, "약 37만 토큰", { x: 0.5, y: 4.75, w: 4.3, h: 0.7, fontSize: 36, bold: true, valign: "middle" });
  T(s, "원고 전체를 모델에 넣으면\n질문 하나마다 읽히는 양", { x: 0.5, y: 5.5, w: 4.3, h: 0.7, fontSize: 15, color: C.sub });
  const rows = [
    ["01", "설정 확인에 시간이 든다", "물건의 위치, 누가 한 말, 인물의 변화가 여러 화에 흩어져 있어 지난 회차를 다시 넘긴다"],
    ["02", "지금 도구로는 부족하다", "단어 검색은 표현이 다르면 못 찾고, 범용 챗봇의 답은 원문과 다시 대조해야 한다"],
    ["03", "놓치면 이야기가 어긋난다", "연재 뒤에 발견된 설정 충돌은 수정과 해명이 필요하다"],
  ];
  rows.forEach(([n, h, b], i) => {
    const y = 2.35 + i * 1.3;
    if (i) hline(s, 5.4, y - 0.18, 7.43, C.rule, 1);
    T(s, n, { x: 5.4, y: y + 0.02, w: 0.7, h: 0.4, fontSize: 17, bold: true, color: C.accentText });
    T(s, h, { x: 6.15, y, w: 6.68, h: 0.45, fontSize: 21, bold: true });
    T(s, b, { x: 6.15, y: y + 0.5, w: 6.68, h: 0.6, fontSize: 15, color: C.sub });
  });
  foot(s, "분량과 토큰 수는 실험 원고 기준입니다(100편 576,039자, 원고 전체를 읽힌 답변의 입력 토큰 중앙값 371,196).");
  s.addNotes("웹소설은 1화가 5천 자 안팎이라 100화면 50만 자가 넘습니다. 작가가 앞에서 쓴 설정 하나를 확인하려면 지난 회차를 다시 넘겨야 합니다. 단어 검색은 표현이 다르면 못 찾고, 챗봇의 답은 원문과 다시 대조해야 하며, 원고를 통째로 넣으면 질문마다 37만 토큰을 읽힙니다.");
});

// 6. 과제 목표 및 성공 기준
slides.push(() => {
  const s = content("03 솔루션 설계", "03  솔루션 설계  ·  과제 목표 및 성공 기준", "작가의 질문에, 원문 근거로 답한다",
    "100화 분량 원고에서도 되는지 세 가지 기준으로 측정했습니다.");
  const cols = [
    ["완답률", "질문 100개 중 요구한 사실을 모두 맞힌 답의 수", "기준선: 원고 전체를 읽힌 답"],
    ["근거", "답에 붙은 인용이 원문과 글자 그대로 일치하고, 그 위치를 열 수 있음", "판정: 코드로 원문과 대조"],
    ["비용", "질문 하나에 모델이 읽는 입력 토큰 수", "비교: 원고 전체를 넣을 때"],
  ];
  cols.forEach(([k, d, m], i) => {
    const x = 0.5 + i * 4.18;
    if (i) vline(s, x - 0.25, 2.5, 2.6, C.rule, 1);
    T(s, `기준 ${i + 1}`, { x, y: 2.45, w: 3.8, h: 0.3, fontSize: 13, color: C.muted });
    T(s, k, { x, y: 2.75, w: 3.8, h: 0.7, fontSize: 32, bold: true, color: C.accentText, valign: "middle" });
    T(s, d, { x, y: 3.55, w: 3.75, h: 0.95, fontSize: 17 });
    T(s, m, { x, y: 4.6, w: 3.75, h: 0.4, fontSize: 14, color: C.sub });
  });
  hline(s, 0.5, 5.45, 12.33, C.rule, 1);
  T(s, "산출물", { x: 0.5, y: 5.7, w: 1.2, h: 0.4, fontSize: 14, bold: true, color: C.accentText, valign: "middle" });
  T(s, "작가용 웹(원고 등록 · 원고에 묻기 · 서사 분석)과 검색 실험 코드", { x: 1.6, y: 5.7, w: 5.0, h: 0.7, fontSize: 15, color: C.sub });
  T(s, "범위 밖", { x: 6.93, y: 5.7, w: 1.2, h: 0.4, fontSize: 14, bold: true, color: C.muted, valign: "middle" });
  T(s, "원고 자동 집필, 웹에서 원고 직접 편집 · 판본 비교", { x: 8.03, y: 5.7, w: 4.8, h: 0.7, fontSize: 15, color: C.sub });
  s.addNotes("목표는 작가의 질문에 원문 근거로 답하는 것입니다. 성공 여부는 세 가지로 봤습니다. 질문 100개 중 몇 개를 완전히 맞히는지, 인용이 원문과 정확히 일치하는지, 그리고 질문 하나에 모델이 읽는 양이 얼마인지입니다.");
});

// 7. 시스템 아키텍처: 등록 노선과 질문 노선이 Supabase에서 만난다
slides.push(() => {
  const s = content("03 솔루션 설계", "03  솔루션 설계  ·  시스템 아키텍처", "원고는 한 번 색인하고, 질문마다 필요한 대목만 찾는다");
  const U = 3.2, L = 4.85, hub = 5.45, cw = 1.95;
  rect(s, 1.45, U - 0.05, hub - 1.45, 0.1, C.blue);
  rect(s, 1.45, L - 0.05, 11.45 - 1.45, 0.1, C.accent);
  const label = (x, y, n, d, below) => {
    T(s, n, { x: x - cw / 2, y: below ? y + 0.3 : y - 1.15, w: cw, h: 0.4, fontSize: 17, bold: true, align: "center" });
    T(s, d, { x: x - cw / 2, y: below ? y + 0.7 : y - 0.75, w: cw, h: 0.45, fontSize: 12, color: C.sub, align: "center" });
  };
  [[1.45, "원고 올리기", "Google 로그인 후 TXT"], [3.45, "분할 · 임베딩", "400토큰 구간 →\ntext-embedding-3-large"]].forEach(([x, n, d], i) => {
    station(s, x, U, i ? 0.3 : 0.36, C.blue, i ? C.bg : C.blue, 3);
    label(x, U, n, d, false);
  });
  const down = [[1.45, "질문", "작가가 자연어로"], [3.45, "질문 임베딩", "같은 모델로 벡터화"], [7.45, "LLM 재정렬", "상위 5 + 앞뒤 구간\n≤ 4,000토큰"], [9.45, "LLM 답변", "원문을 인용해 작성"], [11.45, "인용 검증", "원문과 글자 단위 대조\n→ 원고에서 강조"]];
  down.forEach(([x, n, d], i) => {
    const end = i === 0 || i === down.length - 1;
    station(s, x, L, end ? 0.36 : 0.3, C.accent, end ? C.accent : C.bg, 3);
    label(x, L, n, d, true);
  });
  // 환승역: 저장소이자 하이브리드 검색이 일어나는 곳
  capsule(s, hub, U, L, 0.42, C.text, C.bg, 2.5);
  label(hub, U, "Supabase", "Postgres + pgvector\n계정별 접근 차단(RLS)", false);
  label(hub, L, "하이브리드 검색", "벡터 + BM25를 RRF로\n합쳐 상위 30개", true);
  // 노선 이름
  const legend = [[C.blue, "원고 등록", "원고마다 한 번"], [C.accent, "원고에 묻기 (RAG)", "질문마다"]];
  legend.forEach(([c, n, d], i) => {
    const y = 2.3 + i * 0.52;
    rect(s, 7.45, y + 0.13, 0.55, 0.1, c);
    T(s, n, { x: 8.2, y, w: 2.4, h: 0.36, fontSize: 16, bold: true, valign: "middle" });
    T(s, d, { x: 10.55, y, w: 2.28, h: 0.36, fontSize: 15, color: C.sub, valign: "middle" });
  });
  // 사용 기술
  const tags = [["Python", "FastAPI 서버 · 실험 코드"], ["머신러닝", "BM25 · RRF · 통계 검정"], ["딥러닝", "Transformer 임베딩"], ["LLM", "재정렬 · 답변 · 서사 추출"], ["RAG", "검색 → 인용 답변 → 검증"]];
  tags.forEach(([k, v], i) => {
    const x = 0.5 + i * 2.5;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 6.22, w: 2.33, h: 0.62, rectRadius: 0.08, fill: { color: C.bg }, line: { color: C.rule, width: 1 } });
    T(s, k, { x: x + 0.14, y: 6.28, w: 2.1, h: 0.25, fontSize: 12, bold: true, color: C.accentText });
    T(s, v, { x: x + 0.14, y: 6.54, w: 2.1, h: 0.25, fontSize: 11, color: C.sub });
  });
  s.addNotes("원고를 올리면 400토큰 구간으로 나누고, OpenAI 임베딩으로 벡터를 만들어 Supabase의 pgvector에 계정별로 저장합니다. 이 파란 노선은 원고마다 한 번만 달립니다. 질문이 들어오면 초록 노선이 달립니다. 의미 검색과 단어 검색 결과를 RRF로 합치고, 모델이 그중 쓸모 있는 대목을 골라 앞뒤 문맥과 함께 읽은 뒤 인용을 붙여 답합니다. 마지막으로 인용이 원문과 정확히 일치하는지 코드로 확인하고, 화면에서 해당 문장을 강조합니다.");
});

// 8. 왜 검색인가: 비용 막대와 정확도 막대를 나란히
slides.push(() => {
  const s = content("03 솔루션 설계", "03  솔루션 설계  ·  왜 원고 전체가 아니라 검색인가", "15분의 1만 읽혀도, 정확도는 거의 같았다",
    "질문마다 원고 전체를 넣는 대신, 검색으로 고른 상위 100구간만 넣었습니다.");
  const panel = (x0, label, rows, max, f, big, bigCap) => {
    T(s, label, { x: x0, y: 2.45, w: 5.9, h: 0.3, fontSize: 14, bold: true, color: C.muted });
    const bx = x0 + 2.15, bw = 3.0;
    rows.forEach(([name, v, hi], i) => {
      const y = 2.95 + i * 0.58;
      T(s, name, { x: x0, y, w: 2.05, h: 0.42, fontSize: 15, color: hi ? C.text : C.sub, valign: "middle" });
      const w = Math.max(0.04, bw * v / max);
      rect(s, bx, y + 0.04, w, 0.34, hi ? C.accent : C.barMuted);
      T(s, f(v), { x: bx + w + 0.1, y, w: 1.2, h: 0.42, fontSize: 15, bold: true, color: hi ? C.accentText : C.sub, valign: "middle" });
    });
    T(s, big, { x: x0, y: 4.75, w: 5.9, h: 0.9, fontSize: 48, bold: true, color: C.accentText, valign: "middle" });
    T(s, bigCap, { x: x0, y: 5.65, w: 5.9, h: 0.7, fontSize: 15, color: C.sub });
  };
  panel(0.5, "질문 하나에 모델이 읽는 양 (입력 토큰)", [["원고 전체", 371196], ["검색 상위 100구간", 25362, true]], 371196, fmt,
    "−93%", "371,196 → 25,362 토큰, 약 1/15");
  vline(s, 6.67, 2.5, 3.8, C.rule, 1);
  panel(6.93, "개발용 100문항 완답 (같은 채점)", [["원고 전체", 88], ["상위 100구간", 87, true], ["  └ 최종 채택 모델", 86, true]], 100, String,
    "1~2문항 차이", "같은 답도 채점할 때마다 84~87로 흔들려,\n이 차이는 채점 변동 범위 안입니다.");
  foot(s, "모두 실험 008의 값입니다(입력 토큰은 질문당 중앙값). 300화 분량(약 110만 토큰, 추정)은 한 번에 읽힐 수 있는 한도(100만)를 넘습니다.");
  s.addNotes("임베딩 검색을 택한 이유는 비용입니다. 실험 원고는 약 37만 토큰이었고, 질문마다 이걸 다 넣으면 비용이 큽니다. 검색으로 상위 100개 구간만 넣으면 약 2만 5천 토큰, 15분의 1 수준입니다. 그런데도 같은 채점에서 완답은 원고 전체 88, 검색 87과 86으로 1~2문항 차이였고, 같은 답도 채점할 때마다 그 정도는 흔들렸습니다.");
});

// 9. 주요 기능 및 구현 결과
slides.push(() => {
  const s = content("04 구현 · 검증", "04  구현 · 검증  ·  주요 기능 및 구현 결과", "원고를 노선도로 그려, 설정을 한눈에 본다");
  const x0 = 0.5, y0 = 1.75, w = 12.33, k = w / 2768;
  s.addImage({ path: IMG(`ui-top-${MODE}.png`), x: x0, y: y0, w, h: 800 * k, objectName: "이야기 노선도 화면", hyperlink: { url: DEMO, tooltip: "작가 작업실 열기" }, altText: "이야기 노선도 화면: 「운수 좋은 날」 앞 절반에서 ‘김 첨지의 아내’ 노선을 고른 모습" });
  T(s, [
    { text: "시연 열기  ", options: { color: C.muted } },
    { text: DEMO_LABEL, options: { color: C.accentText, hyperlink: { url: DEMO, tooltip: "작가 작업실 열기" } } },
  ], { x: 7.33, y: 1.32, w: 5.5, h: 0.3, fontSize: 12, align: "right", valign: "middle" });
  const my = y0 + 518 * k;
  [[1, 1096], [2, 578], [3, 1468 + 58], [4, 1244]].forEach(([n, cx]) => num(s, n, x0 + cx * k - 0.15, my - 0.15));
  const items = [["노선", "인물·사물이 등장하는 구간"], ["역", "상태가 바뀐 곳"], ["환승역", "여러 노선이 함께한 사건"], ["점선 역", "회상 · 예상 장면"]];
  items.forEach(([h, b], i) => {
    const x = 0.5 + i * 3.1, y = 5.4;
    num(s, i + 1, x, y + 0.04);
    T(s, h, { x: x + 0.42, y, w: 2.6, h: 0.38, fontSize: 18, bold: true, valign: "middle" });
    T(s, b, { x: x + 0.42, y: y + 0.38, w: 2.6, h: 0.32, fontSize: 14, color: C.sub });
  });
  hline(s, 0.5, 6.25, 12.33, C.rule, 0.75);
  T(s, [
    { text: "구현  ", options: { bold: true, color: C.accentText } },
    { text: "진행 막대로 ‘여기까지 쓴 원고’만 보기 · 관계 성좌도 · 같은 대상 묶기 · 원고에 묻기(인용을 누르면 원문 강조) · Google 로그인과 계정별 보관 · 분석 근거 122개 모두 원문 위치와 일치", options: { color: C.sub } },
  ], { x: 0.5, y: 6.35, w: 12.33, h: 0.55, fontSize: 13 });
  T(s, "『운수 좋은 날』 앞 절반(5,085자)을 가상 작가의 원고로 가정해 ‘김 첨지의 아내’ 노선을 고른 화면", { x: 2.0, y: 7.02, w: 10.83, h: 0.25, fontSize: 10, color: C.muted, align: "right" });
  s.addNotes("작가가 가장 먼저 보는 화면은 이야기 노선도입니다. 가로축은 원고의 위치이고, 인물과 사물은 등장하는 동안 하나의 노선으로 이어집니다. 동그라미는 상태가 바뀐 곳, 세로로 긴 역은 여러 인물이 함께 등장한 사건, 점선 역은 회상이나 예상 장면입니다. 진행 막대를 옮기면 그 지점까지 쓴 원고에서 확인되는 내용만 남아서, 다음 장면을 쓰기 전에 지금까지의 설정을 확인할 수 있습니다. 어떤 역을 누르든 원고의 해당 문장이 강조됩니다.");
});

// 10. 검증 방법 및 결과
slides.push(() => {
  const s = content("04 구현 · 검증", "04  구현 · 검증  ·  검증 방법 및 결과", "같은 문항으로 조건을 나란히 비교해 방식을 골랐다");
  const method = [
    ["데이터", "협력 작가의 미발표 장편 100편(576,039자). 원문 비공개 조건"],
    ["문항", "4유형 × 25 = 100문항. 개발용으로 고르고 별도 최종 문항으로 확인"],
    ["지표", "근거 회수는 Python이 원문 위치로, 완답은 채점 모델이 출처를 가린 답으로 판정"],
    ["주의", "같은 답도 채점마다 84~87. 1~2문항 차이로 결론 내리지 않음"],
  ];
  method.forEach(([k, v], i) => {
    const y = 2.1 + i * 1.08;
    T(s, k, { x: 0.5, y, w: 3.6, h: 0.3, fontSize: 13, bold: true, color: C.accentText });
    T(s, v, { x: 0.5, y: y + 0.32, w: 3.6, h: 0.72, fontSize: 14, color: C.sub });
  });
  vline(s, 4.45, 2.1, 4.3, C.rule, 1);
  const hx = [4.8, 6.75, 10.75];
  [["단계", hx[0]], ["비교와 결과", hx[1]], ["결정", hx[2]]].forEach(([t, x]) => T(s, t, { x, y: 2.05, w: 2, h: 0.3, fontSize: 12, bold: true, color: C.muted }));
  const rows = [
    ["찾기", "실험 001–005", "근거 대목을 찾아오는가\n분할: 줄 단위 2 → 400토큰 + 앞뒤 8 /10\n검색: 벡터 20 → 벡터 + BM25 23 /24", "400토큰 분할\n하이브리드 검색"],
    ["답하기", "실험 006–009", "답이 맞는가, 얼마나 읽혀야 하나\n후보 60 → 100구간: 완답 77 → 86\n같은 채점 원고 전체 88", "상위 100구간\n+ Luna"],
    ["색인", "실험 010–015", "미리 뽑은 색인(ana)이 더 나은가\n최종 문항 완답: 상위 100구간 90, ana 85\nana 입력 −65%", "상위 100구간 유지\nana는 다음 검증"],
  ];
  rows.forEach(([n, e, body, dec], i) => {
    const y = 2.5 + i * 1.33;
    hline(s, hx[0], y - 0.1, 12.83 - hx[0], C.rule, 0.75);
    T(s, n, { x: hx[0], y, w: 1.8, h: 0.45, fontSize: 22, bold: true });
    T(s, e, { x: hx[0], y: y + 0.47, w: 1.8, h: 0.3, fontSize: 12, color: C.muted });
    T(s, body.split("\n").map((t, j, a) => ({ text: t, options: { breakLine: j < a.length - 1, bold: j === 0, color: j === 0 ? C.text : C.sub, fontSize: j === 0 ? 15 : 14 } })), { x: hx[1], y, w: 3.9, h: 1.15 });
    T(s, dec, { x: hx[2], y, w: 2.08, h: 0.8, fontSize: 15, bold: true, color: C.accentText });
  });
  foot(s, "실험별 전체 수치는 마지막 부록 슬라이드에 있습니다.", 6.6);
  s.addNotes("평가는 협력 작가의 미발표 원고로 했습니다. 추후 상업화 예정이라 원문과 질문은 공개하지 않고 수치만 말씀드립니다. 질문 100개는 네 가지 유형으로 25개씩이고, 개발용으로 방식을 고른 뒤 별도 최종 문항으로 확인했습니다. 지표는 두 가지입니다. 검색이 근거를 가져왔는지는 Python이 판정하고, 답이 완전히 맞았는지는 채점 모델이 판정했습니다. 색인 단계의 ana는 입력을 65퍼센트 줄였지만 최종 문항에서 90 대 85였고, 여러 회차를 잇는 질문에서도 기존 방식이 앞서 채택하지 않았습니다.");
});

// 11. 기대효과 · 확장성
slides.push(() => {
  const s = content("05 기대효과 · 확장성", "05  기대효과 · 확장성", "적게 읽고도, 원문 근거가 붙은 답을 받는다");
  const stats = [
    ["−93%", "질문당 입력 토큰", "371,196 → 25,362 (실험 008 중앙값)"],
    ["1~2문항", "원고 전체와의 완답 차이", "같은 채점: 전체 88, 상위 100구간 87 · 86"],
    ["90 / 100", "최종 문항 완답", "상위 100구간 + Luna (실험 013)"],
  ];
  stats.forEach(([v, k, d], i) => {
    const x = 0.5 + i * 4.18;
    if (i) vline(s, x - 0.25, 2.25, 2.0, C.rule, 1);
    T(s, v, { x, y: 2.15, w: 3.9, h: 1.0, fontSize: 52, bold: true, color: C.accentText, valign: "middle" });
    T(s, k, { x, y: 3.2, w: 3.9, h: 0.4, fontSize: 18, bold: true });
    T(s, d, { x, y: 3.62, w: 3.9, h: 0.6, fontSize: 14, color: C.sub });
  });
  hline(s, 0.5, 4.6, 12.33, C.rule, 1);
  T(s, "확장성", { x: 0.5, y: 4.85, w: 3, h: 0.35, fontSize: 14, bold: true, color: C.accentText });
  T(s, "원고가 길어질수록 검색의 이점이 커집니다. 300화 분량은 원고 전체를 한 번에 읽힐 수 있는 한도를 넘기 때문에 검색이 필수입니다. 작품을 바꿔도 같은 파이프라인(분할 → 임베딩 → 하이브리드 검색 → 인용 검증)을 그대로 씁니다.",
    { x: 0.5, y: 5.25, w: 5.7, h: 1.3, fontSize: 15, color: C.sub });
  // 원고 전체를 넣을 때의 입력 토큰과 한도
  const bx = 8.75, bw = 3.7, max = 1200000, limitX = bx + bw * 1000000 / max;
  T(s, "원고 전체를 넣을 때 질문당 입력 토큰", { x: 6.93, y: 4.85, w: 4.5, h: 0.3, fontSize: 13, bold: true, color: C.muted });
  const bars = [["100화 · 실험 원고", 371196, "37만"], ["300화 · 추정", 3 * 371196, "약 110만"]];
  bars.forEach(([n, v, lab], i) => {
    const y = 5.35 + i * 0.6;
    T(s, n, { x: 6.93, y, w: 1.75, h: 0.42, fontSize: 14, color: C.sub, valign: "middle" });
    const w = bw * v / max;
    rect(s, bx, y + 0.04, Math.min(w, limitX - bx), 0.34, C.barMuted);
    if (w > limitX - bx) rect(s, limitX, y + 0.04, w - (limitX - bx), 0.34, C.warn);
    T(s, lab, { x: bx + 0.1, y, w: 1.4, h: 0.42, fontSize: 14, bold: true, color: MODE === "dark" ? C.text : C.text, valign: "middle" });
  });
  vline(s, limitX, 5.2, 1.3, C.text, 1.25, "dash");
  T(s, "한 번에 읽힐 수 있는 한도 100만", { x: limitX - 3.0, y: 6.55, w: 3.0 + (12.83 - limitX), h: 0.3, fontSize: 12, color: C.sub, align: "right" });
  s.addNotes("기대효과는 세 숫자로 정리됩니다. 질문 하나에 읽는 양이 93퍼센트 줄었고, 같은 채점에서 원고 전체를 읽힌 것과 완답 차이가 1~2문항이었으며, 최종 문항 100개 중 90개를 완전히 맞혔습니다. 원고가 길어지면 원고 전체를 넣는 방식은 한도를 넘기 때문에 검색이 필수가 됩니다.");
});

// 12. 한계와 회고
slides.push(() => {
  const s = content("06 한계 · 회고", "06  한계 · 회고", "남은 과제는 여러 회차에 흩어진 근거를 잇는 일이다");
  const col = (x, label, items, y0 = 2.2, labelColor = C.accentText) => {
    T(s, label, { x, y: y0, w: 5.8, h: 0.32, fontSize: 14, bold: true, color: labelColor });
    items.forEach((t, i) => {
      const y = y0 + 0.5 + i * 0.75;
      station(s, x + 0.1, y + 0.17, 0.14, labelColor, C.bg, 2);
      T(s, t, { x: x + 0.38, y, w: 5.45, h: 0.7, fontSize: 16 });
    });
  };
  col(0.5, "한계", [
    "여러 회차를 이어야 하는 질문이 가장 약함 (최종 문항 20/25)",
    "작품 하나, 작가 한 명의 원고로만 검증. 문항은 AI가 출제",
    "완답 판정을 채점 모델에 의존 (같은 답 84~87)",
    "적게 읽는 색인(ana)은 아직 기준에 못 미침 (85 vs 90)",
    "웹 시연판은 초기 검색 구성(상위 5개 + 앞뒤)과 단편 샘플",
  ], 2.2, C.warn);
  vline(s, 6.67, 2.25, 4.3, C.rule, 1);
  col(6.93, "회고", [
    "같은 문항으로 조건을 나란히 비교해 무엇이 효과를 냈는지 확인",
    "채점 변동을 재 보고, 1~2문항 차이로 결론 내리지 않음",
    "더 좋아 보이던 방법(ana)도 같은 문항에서 앞서지 못하면 채택하지 않음",
  ]);
  col(6.93, "다음", [
    "새 검증 문항으로 ana 확대 조건 검증 · 웹에 상위 100구간 경로 적용 · 작가 실사용 피드백",
  ], 4.95);
  s.addNotes("가장 큰 한계는 여러 회차를 이어야 답할 수 있는 질문입니다. 최종 문항에서 이 유형은 25개 중 20개만 완전히 맞혔습니다. 또 한 작품으로만 검증했고, 문항은 AI가 출제했으며, 채점도 모델이 했습니다. 회고하자면, 같은 답도 채점마다 흔들린다는 걸 확인하고 작은 차이로 결론 내리지 않으려 했고, 더 좋아 보이던 방법도 같은 문항에서 앞서지 못하면 채택하지 않았습니다.");
});

// 13. 감사합니다 (양식의 마무리)
slides.push(() => {
  const s = pres.addSlide({ sectionTitle: "마무리" });
  pageNo += 1;
  s.background = { color: COVER.bg };
  logo(s, true, 0.75, 0.66, "left");
  T(s, "감사합니다", { x: 0.75, y: 3.0, w: 11.5, h: 1.0, fontSize: 40, bold: true, color: COVER.text, valign: "middle" });
  T(s, COURSE, { x: 0.75, y: 4.05, w: 11.5, h: 0.35, fontSize: 14, bold: true, color: COVER.accent });
  T(s, "질의응답", { x: 0.75, y: 4.6, w: 11.5, h: 0.4, fontSize: 14, color: COVER.sub });
  T(s, [
    { text: "시연  ", options: { color: COVER.meta } },
    { text: DEMO_LABEL, options: { color: COVER.accent, hyperlink: { url: DEMO, tooltip: "작가 작업실 열기" } } },
  ], { x: 0.75, y: 6.2, w: 11.5, h: 0.4, fontSize: 14, valign: "middle" });
  s.addNotes("감사합니다. 질문 받겠습니다.");
});

// 14. 부록: 실험 기록 (질의응답용)
slides.push(() => {
  const s = content("부록", "부록  ·  질의응답용", "실험 기록: 결정에 쓴 비교");
  const H = (t) => ({ text: t, options: { bold: true, color: C.accentText, fill: { color: C.faint }, fontSize: 13 } });
  const rows = [
    [H("단계"), H("비교한 것"), H("결과"), H("결정")],
    ["찾기 001", "원고 분할 크기", "근거 회수 /10: 줄 단위 2 → 400토큰 7 → 400토큰+앞뒤 8", "400토큰 분할"],
    ["찾기 002", "의미 vs 의미+단어 검색", "근거 회수 /24 (후보 30개 안): 벡터 20 → 벡터+BM25 23", "하이브리드 검색"],
    ["답하기 006", "답변 모델", "같은 후보 60개 완답: GPT-4.1 mini 55, GPT-6.2 Sol 84", "큰 모델에 후보 직접 전달"],
    ["답하기 008", "후보 60 vs 100, 원고 전체", "완답: Luna 60개 77 → 100개 86 (같은 채점 원고 전체 88)", "상위 100구간 + Luna"],
    ["답하기 009", "원고의 10%까지 읽기", "근거 회수 75 → 82, 완답 85 → 84", "보류"],
    ["색인 013", "인물·사물·사건 색인(ana)", "최종 문항 완답: 상위 100구간 90, ana 85 (ana 입력 −65%)", "상위 100구간 유지"],
    ["색인 015", "ana 검색 범위 확대 (새 문항)", "근거 회수 /100: 65 → 72, 새로 실패한 질문 0", "다음 검증 조건"],
  ].map((r, i) => i === 0 ? r : r.map((c, j) => ({ text: c, options: { fontSize: 13, color: j === 3 ? C.accentText : j === 0 ? C.text : C.sub, bold: j === 0 || j === 3, fill: { color: C.bg } } })));
  s.addTable(rows, { x: 0.5, y: 1.95, w: 12.33, colW: [1.55, 2.85, 5.55, 2.38], border: { type: "solid", color: C.rule, pt: 0.75 }, fontFace: FONT, lang: "ko-KR", valign: "middle", rowH: 0.5, margin: [0.04, 0.12, 0.04, 0.12] });
  foot(s, "근거 회수는 Python이 원문 위치로, 완답은 채점 모델이 출처를 가린 답으로 판정했습니다. 표에 없는 실험(003–005, 007, 010–012, 014)과 전체 수치는 프로젝트 파일의 experiments/README.md에 있습니다.", 6.3);
  s.addNotes("질의응답에서 실험별 수치를 물으시면 이 표로 답합니다.");
});

for (const build of slides) build();
pres.writeFile({ fileName: OUT }).then(() => console.log("wrote", OUT));
