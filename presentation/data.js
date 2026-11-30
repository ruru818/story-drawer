// 슬라이드 내용. 실험 수치는 보고서(exp_001~015)와 대조한 값만 쓴다.
const path = require("path");
const IMG = (f) => path.join(__dirname, f);

module.exports.slides = [
  // 1. 표지
  async ({ pres, note }) => {
    const s = pres.addSlide({ masterName: "COVER", sectionTitle: "표지" });
    s.addText("스토리드로어 (Story Drawer)", { placeholder: "title" });
    s.addText("장편 작가가 자기 원고에 묻고, 원문 근거와 함께 답을 받는 RAG 시스템", { placeholder: "subtitle" });
    s.addText("1인 프로젝트 · 김경준        2026. 11. 30", { placeholder: "meta" });
    note(s, "스토리드로어는 장편 작가가 자기가 쓴 원고에 자연어로 질문하면, 원고에서 근거 대목을 찾아 인용과 함께 답하는 시스템입니다.");
  },

  // 2. 발표 구성
  async ({ content, card, text, K, note }) => {
    const s = content("목차", "CONTENTS", "발표 구성");
    const items = [
      ["01", "프로젝트 개요", "누가, 어떤 순서로 만들었나"],
      ["02", "문제 정의", "장편 작가는 무엇을 놓치나"],
      ["03", "솔루션 설계", "왜 RAG이고, 어떻게 구성했나"],
      ["04", "구현 · 검증", "무엇을 만들었고, 얼마나 맞히나"],
      ["05", "기대효과 · 확장성", "비용은 줄고 정확도는 유지되나"],
      ["06", "한계 · 회고", "무엇이 남았나"],
    ];
    items.forEach(([n, t, d], i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = 0.5 + col * 4.21, y = 2.2 + row * 2.2;
      card(s, x, y, 3.92, 1.9);
      text(s, n, { x: x + 0.3, y: y + 0.3, w: 1, h: 0.4, fontSize: 20, bold: true, color: K.green });
      text(s, t, { x: x + 0.3, y: y + 0.8, w: 3.4, h: 0.4, fontSize: 18, bold: true, color: K.black });
      text(s, d, { x: x + 0.3, y: y + 1.25, w: 3.4, h: 0.4, fontSize: 13, color: K.gray });
    });
    note(s, "양식의 순서대로 개요, 문제, 설계, 구현과 검증, 기대효과, 한계 순으로 말씀드리겠습니다.");
  },

  // 3. 팀 구성 및 역할
  async ({ content, card, text, badge, bullets, K, ic, note }) => {
    const s = content("01 프로젝트 개요", "01  프로젝트 개요", "팀 구성 및 역할", "1인 프로젝트입니다. 기획과 판단은 직접 하고, 코드 작성은 AI 코딩 도구와 함께 했습니다.");
    // 본인
    card(s, 0.5, 2.45, 6.0, 3.95);
    badge(s, 0.8, 2.75, "본인", 0.7);
    text(s, "김경준", { x: 0.8, y: 3.25, w: 5.4, h: 0.45, fontSize: 20, bold: true, color: K.black });
    text(s, "기획 · 실험 설계 · 판단 · 검증", { x: 0.8, y: 3.72, w: 5.4, h: 0.35, fontSize: 14, bold: true, color: K.green });
    text(s, bullets([
      "문제 정의와 작가 요구 정리, 협력 작가 원고 확보",
      "검색·답변 실험 설계: 같은 문항으로 조건을 나란히 비교, 개발용·최종 문항 분리",
      "실험 결과를 보고 채택·보류 결정",
      "AI가 작성한 코드와 보고서를 직접 검토",
    ]), { x: 0.8, y: 4.2, w: 5.4, h: 2.0, fontSize: 13, color: K.body });
    // AI 도구
    card(s, 6.83, 2.45, 6.0, 3.95);
    badge(s, 7.13, 2.75, "도구", 0.7);
    text(s, "AI 코딩 도구", { x: 7.13, y: 3.25, w: 5.4, h: 0.45, fontSize: 20, bold: true, color: K.black });
    text(s, "구현과 실행을 보조", { x: 7.13, y: 3.72, w: 5.4, h: 0.35, fontSize: 14, bold: true, color: K.green });
    text(s, [
      { text: "검색 실험 단계", options: { bold: true, color: K.black, breakLine: true } },
      { text: "Codex, GitHub Copilot: 실험 코드 작성과 실행", options: { color: K.body, breakLine: true, paraSpaceAfter: 8 } },
      { text: "작가용 웹 단계", options: { bold: true, color: K.black, breakLine: true } },
      { text: "Codex: 서버(API·검색·인증) 구현과 배포", options: { color: K.body, breakLine: true } },
      { text: "Claude Code: 화면·시각화 재구축, 코드 정리, 문서·발표 자료", options: { color: K.body } },
    ], { x: 7.13, y: 4.2, w: 5.4, h: 2.0, fontSize: 13 });
    note(s, "혼자 진행한 프로젝트입니다. 무엇을 만들지, 어떤 실험을 할지, 결과를 보고 무엇을 채택할지는 직접 정했고, 코드 작성과 실행은 AI 코딩 도구를 활용했습니다.");
  },

  // 4. 프로젝트 수행 절차 (실험 일대기)
  async ({ content, card, text, K, note }) => {
    const s = content("01 프로젝트 개요", "01  프로젝트 개요", "프로젝트 수행 절차", "검색 방식을 실험으로 정한 뒤, 작가가 쓰는 웹으로 옮겼습니다.");
    const steps = [
      ["11.19–22", "검색 DB", "원고 저장", "원고를 버전별로 저장하고 400토큰 구간과 벡터를 만드는 DB 구축", "Supabase · pgvector"],
      ["11.22", "찾기", "실험 001–005", "근거 대목을 찾아오는가? 분할 크기, 의미+단어 검색, 후보 수를 결정", "근거 회수 8/10, 23/24"],
      ["11.22", "답하기", "실험 006–009", "답이 맞는가? 답변 모델과 읽힐 원문 양을 정하고 원고 전체와 비교", "완답 77 → 86"],
      ["11.22–24", "색인", "실험 010–015", "미리 뽑은 인물·사물·사건 색인(ana)이 정확도를 높이거나 적게 읽게 하나?", "입력 −65%, 완답 85 vs 90"],
      ["11.26–30", "작가용 웹", "Story Drawer", "Google 로그인, TXT 등록, 원고에 묻기, 이야기 노선도와 관계 성좌도", "공개 샘플로 시연"],
    ];
    const x0 = 0.5, gap = 0.17, w = (12.33 - gap * 4) / 5;
    s.addShape("line", { x: x0 + w / 2, y: 2.62, w: 12.33 - w, h: 0, line: { color: K.green, width: 2 } });
    steps.forEach(([d, t, sub, body, tag], i) => {
      const x = x0 + i * (w + gap);
      s.addShape("ellipse", { x: x + w / 2 - 0.11, y: 2.51, w: 0.22, h: 0.22, fill: { color: K.green }, line: { color: K.green, width: 0.5 } });
      text(s, d, { x, y: 2.85, w, h: 0.3, fontSize: 11, bold: true, color: K.green });
      card(s, x, 3.2, w, 2.95);
      text(s, t, { x: x + 0.18, y: 3.36, w: w - 0.36, h: 0.4, fontSize: 16, bold: true, color: K.black });
      text(s, sub, { x: x + 0.18, y: 3.76, w: w - 0.36, h: 0.3, fontSize: 11, color: K.gray });
      text(s, body, { x: x + 0.18, y: 4.15, w: w - 0.36, h: 1.3, fontSize: 12, color: K.body, lineSpacingMultiple: 1.1 });
      text(s, tag, { x: x + 0.18, y: 5.55, w: w - 0.36, h: 0.45, fontSize: 11.5, bold: true, color: K.green });
    });
    text(s, "실험은 협력 작가의 미발표 장편 원고(100편)로 진행했습니다. 데이터와 평가 방법은 04 검증에서 설명합니다.", { x: 0.5, y: 6.42, w: 12.33, h: 0.3, fontSize: 11, color: K.gray });
    note(s, "먼저 원고를 저장하고 검색할 수 있는 DB를 만들었습니다. 그다음 실험을 세 단계로 진행했습니다. 찾기 단계에서는 검색이 답에 필요한 대목을 가져오는지, 답하기 단계에서는 모델의 답이 맞는지, 색인 단계에서는 인물·사물·사건을 미리 정리한 색인이 정확도를 높이거나, 더 적게 읽고도 같은 품질을 내는지 확인했습니다. 마지막으로 이 결과를 작가가 쓰는 웹으로 옮겼습니다.");
  },

  // 5. 문제 배경
  async ({ content, card, text, badge, bullets, K, note }) => {
    const s = content("02 문제 정의", "02  문제 정의", "문제 배경", "웹소설 1화는 약 5,000자, 100화면 50만 자가 넘습니다. 작가는 이 분량의 설정을 머릿속과 메모로 관리합니다.");
    const cards = [
      ["01", "설정 확인에 시간이 든다", [
        "앞에서 쓴 설정 하나를 확인하려고 지난 회차를 다시 넘긴다",
        "물건의 위치, 누가 한 말, 인물의 변화가 여러 화에 흩어져 있다",
      ]],
      ["02", "지금 도구로는 부족하다", [
        "단어 검색은 표현이 다르면 못 찾고, 흩어진 대목을 잇지 못한다",
        "범용 챗봇은 원문 근거를 보여 주지 않아 다시 확인해야 한다",
        "원고 전체를 넣으면 질문마다 약 37만 토큰을 읽힌다",
      ]],
      ["03", "놓치면 이야기가 어긋난다", [
        "설정 충돌이 연재 뒤에 발견되면 수정과 해명이 필요하다",
        "다음 장면을 쓰기 전 지금까지의 흐름을 한눈에 볼 수 없다",
      ]],
    ];
    cards.forEach(([n, t, items], i) => {
      const x = 0.5 + i * 4.205;
      card(s, x, 2.45, 3.92, 3.75);
      badge(s, x + 0.3, 2.75, n);
      text(s, t, { x: x + 0.3, y: 3.23, w: 3.32, h: 0.45, fontSize: 17, bold: true, color: K.black });
      text(s, bullets(items, { gap: 6 }), { x: x + 0.3, y: 3.8, w: 3.32, h: 2.2, fontSize: 13, color: K.body });
    });
    text(s, "1화 분량과 토큰 수는 실험 원고 기준입니다(100편 576,039자, 원고 전체를 읽힌 답변의 입력 토큰 중앙값 371,196).", { x: 0.5, y: 6.42, w: 12.33, h: 0.3, fontSize: 11, color: K.gray });
    note(s, "웹소설은 1화가 5천 자 안팎이라 100화면 50만 자가 넘습니다. 작가가 앞에서 쓴 설정 하나를 확인하려면 지난 회차를 다시 넘겨야 합니다. 단어 검색은 표현이 다르면 못 찾고, 챗봇은 근거를 보여 주지 않으며, 원고를 통째로 넣으면 질문마다 37만 토큰을 읽힙니다.");
  },

  // 6. 과제 목표 및 성공 기준
  async ({ content, card, text, badge, bullets, K, note }) => {
    const s = content("03 솔루션 설계", "03  솔루션 설계", "과제 목표 및 성공 기준", "100화 분량 원고에서도 작가의 질문에 원문 근거로 답할 수 있는지 측정 가능한 기준으로 검증합니다.");
    card(s, 0.5, 2.45, 6.0, 3.9);
    badge(s, 0.8, 2.75, "1", 0.4);
    text(s, "과제 목표", { x: 1.35, y: 2.72, w: 4.5, h: 0.4, fontSize: 18, bold: true, color: K.black, valign: "middle" });
    text(s, "작가가 자연어로 질문하면, 원고에서 필요한 대목을 찾아 원문 인용과 함께 답한다.", { x: 0.8, y: 3.3, w: 5.4, h: 0.9, fontSize: 15, bold: true, color: K.body });
    text(s, bullets([
      "산출물: 작가용 웹(원고 등록, 원고 대화, 서사 분석)과 검색 실험 코드",
      "범위 밖: 원고 자동 집필, 웹에서 원고 직접 편집·판본 비교",
    ]), { x: 0.8, y: 4.35, w: 5.4, h: 1.6, fontSize: 13, color: K.body });
    card(s, 6.83, 2.45, 6.0, 3.9);
    badge(s, 7.13, 2.75, "2", 0.4);
    text(s, "성공 기준", { x: 7.68, y: 2.72, w: 4.5, h: 0.4, fontSize: 18, bold: true, color: K.black, valign: "middle" });
    const rows = [
      ["완답률", "질문 100개에서 요구한 사실을 모두 맞힌 답의 수. 기준선은 원고 전체를 읽힌 답"],
      ["근거", "답에 붙은 인용이 원문과 글자 그대로 일치하고 해당 위치를 열 수 있음"],
      ["비용", "질문 하나에 모델이 읽는 입력 토큰 수"],
    ];
    rows.forEach(([k, v], i) => {
      const y = 3.3 + i * 0.95;
      text(s, k, { x: 7.13, y, w: 1.1, h: 0.8, fontSize: 14, bold: true, color: K.green });
      text(s, v, { x: 8.25, y, w: 4.3, h: 0.85, fontSize: 13, color: K.body });
    });
    note(s, "목표는 작가의 질문에 원문 근거로 답하는 것입니다. 성공 여부는 세 가지로 봤습니다. 질문 100개 중 몇 개를 완전히 맞히는지, 인용이 원문과 정확히 일치하는지, 그리고 질문 하나에 모델이 읽는 양이 얼마인지입니다.");
  },

  // 7. 시스템 아키텍처
  async ({ pres, content, card, text, K, ic, note }) => {
    const s = content("03 솔루션 설계", "03  솔루션 설계", "시스템 아키텍처", "원고를 한 번 나누고 벡터로 저장해 두면, 질문마다 필요한 대목만 찾아 모델에 전달합니다.");
    // 등록 경로 (위)
    const box = (x, y, w, h, title, sub, iconData, fill = K.card) => {
      card(s, x, y, w, h, fill);
      if (iconData) s.addImage({ data: iconData, x: x + 0.15, y: y + 0.15, w: 0.32, h: 0.32 });
      text(s, title, { x: x + (iconData ? 0.55 : 0.15), y: y + 0.12, w: w - (iconData ? 0.65 : 0.3), h: 0.38, fontSize: 13, bold: true, color: K.black, valign: "middle" });
      text(s, sub, { x: x + 0.15, y: y + 0.55, w: w - 0.3, h: h - 0.62, fontSize: 11, color: K.body });
    };
    const arrow = (x1, y1, x2, y2) => s.addShape("line", { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipH: x2 < x1, flipV: y2 < y1, line: { color: K.gray, width: 1.5, endArrowType: "triangle" } });
    text(s, "원고 등록", { x: 0.5, y: 2.3, w: 2, h: 0.3, fontSize: 12, bold: true, color: K.green });
    box(0.5, 2.65, 2.35, 1.2, "작가 · 브라우저", "Google 로그인 후\nUTF-8 TXT 업로드", ic.user);
    box(3.15, 2.65, 2.35, 1.2, "분할", "같은 절 안에서\n최대 400토큰 구간", ic.layers);
    box(5.8, 2.65, 2.35, 1.2, "임베딩", "OpenAI text-embedding\n-3-large, 1,536차원", ic.cpu);
    box(8.45, 2.65, 4.38, 1.2, "Supabase  Postgres + pgvector", "원문 · 벡터 · 대화 · 분석을 계정별로 저장\n행 단위 보안(RLS)으로 다른 계정 접근 차단", ic.db);
    arrow(2.85, 3.25, 3.15, 3.25); arrow(5.5, 3.25, 5.8, 3.25); arrow(8.15, 3.25, 8.45, 3.25);
    // 질문 경로 (아래)
    text(s, "원고 대화 (RAG)", { x: 0.5, y: 4.12, w: 3, h: 0.3, fontSize: 12, bold: true, color: K.green });
    box(0.5, 4.5, 2.35, 1.35, "질문", "작가가 자연어로\n질문", ic.chat);
    box(3.15, 4.5, 2.35, 1.35, "하이브리드 검색", "의미(벡터) + 단어(BM25)\nRRF로 합쳐 상위 30개", ic.search);
    box(5.8, 4.5, 2.35, 1.35, "LLM 재정렬", "가장 쓸모 있는 5개 +\n앞뒤 구간(≤4,000토큰)", ic.cpu);
    box(8.45, 4.5, 2.05, 1.35, "LLM 답변", "원문을 인용해\n답변 작성", ic.edit);
    box(10.78, 4.5, 2.05, 1.35, "인용 검증", "원문과 글자 단위\n대조 → 원문 강조", ic.check, "F1F7E6");
    arrow(2.85, 5.17, 3.15, 5.17); arrow(5.5, 5.17, 5.8, 5.17); arrow(8.15, 5.17, 8.45, 5.17); arrow(10.5, 5.17, 10.78, 5.17);
    s.addShape("line", { x: 9.0, y: 3.85, w: 0, h: 0.42, line: { color: K.gray, width: 1.5 } });
    s.addShape("line", { x: 4.32, y: 4.27, w: 4.68, h: 0, line: { color: K.gray, width: 1.5 } });
    arrow(4.32, 4.27, 4.32, 4.5);
    text(s, "저장된 벡터로 의미 검색", { x: 5.9, y: 4.0, w: 2.6, h: 0.25, fontSize: 10, color: K.gray, align: "center" });
    // 기술 태그
    const tags = [["Python", "FastAPI 서버 · 실험 코드"], ["머신러닝", "BM25 · RRF · 통계 검정"], ["딥러닝", "Transformer 임베딩"], ["LLM", "재정렬 · 답변 · 서사 추출"], ["RAG", "검색 → 인용 답변 → 검증"]];
    tags.forEach(([k, v], i) => {
      const x = 0.5 + i * 2.5;
      s.addShape("roundRect", { x, y: 6.15, w: 2.33, h: 0.62, fill: { color: K.white }, line: { color: K.green, width: 1 }, rectRadius: 0.08 });
      text(s, k, { x: x + 0.12, y: 6.2, w: 2.1, h: 0.25, fontSize: 11.5, bold: true, color: K.green });
      text(s, v, { x: x + 0.12, y: 6.46, w: 2.1, h: 0.25, fontSize: 10, color: K.body });
    });
    note(s, "원고를 올리면 400토큰 구간으로 나누고, OpenAI 임베딩으로 벡터를 만들어 Supabase의 pgvector에 계정별로 저장합니다. 질문이 들어오면 의미 검색과 단어 검색 결과를 RRF로 합치고, 모델이 그중 쓸모 있는 대목을 골라 앞뒤 문맥과 함께 읽은 뒤 인용을 붙여 답합니다. 마지막으로 인용이 원문과 정확히 일치하는지 코드로 확인하고, 화면에서 해당 문장을 강조합니다.");
  },

  // 8. 왜 RAG인가
  async ({ pres, content, card, text, bullets, K, note }) => {
    const s = content("03 솔루션 설계", "03  솔루션 설계", "왜 원고 전체가 아니라 검색인가", "질문마다 원고 전체를 모델에 넣으면 정확하지만 비쌉니다. 검색으로 필요한 구간만 넣으면 어떨까요?");
    // 막대 비교 (네이티브 차트)
    s.addChart(pres.charts.BAR, [{ name: "질문당 입력 토큰", labels: ["원고 전체", "검색 상위 100구간"], values: [371196, 25362] }], {
      x: 0.5, y: 2.4, w: 6.3, h: 3.6, barDir: "bar", chartColors: ["8C8C8C", "76B900"], varyColors: true,
      showTitle: true, title: "질문 하나에 모델이 읽는 양 (토큰)", titleFontSize: 13, titleColor: "1A1A1A", titleFontFace: "Arial",
      showValue: true, dataLabelFormatCode: "#,##0", dataLabelFontSize: 12, dataLabelColor: "333333", dataLabelFontFace: "Arial",
      catAxisLabelColor: "333333", catAxisLabelFontSize: 12, catAxisLabelFontFace: "Arial", valAxisHidden: true,
      valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false, barGapWidthPct: 60,
    });
    card(s, 7.1, 2.4, 5.73, 3.6, "F1F7E6");
    text(s, "약 1/15", { x: 7.45, y: 2.6, w: 5.1, h: 0.9, fontSize: 48, bold: true, color: K.green });
    text(s, "읽는 양은 줄었지만 정확도는 거의 같았습니다", { x: 7.45, y: 3.5, w: 5.1, h: 0.4, fontSize: 15, bold: true, color: K.black });
    text(s, bullets([
      "같은 채점, 개발용 100문항 완답: 원고 전체 88, 상위 100구간 87(같은 모델) · 86(최종 채택 모델)",
      "같은 답도 채점마다 84~87로 흔들려 1~2문항 차이는 채점 변동 범위 안",
      "원고가 길수록 차이가 커짐: 300화면 약 110만 토큰(추정)으로 한 번에 읽는 한도(100만)를 넘음",
    ]), { x: 7.45, y: 4.05, w: 5.1, h: 1.8, fontSize: 13, color: K.body });
    text(s, "두 값 모두 실험 008에서 답변 모델에 들어간 입력 토큰의 질문당 중앙값입니다(개발용 100문항). 300화 분량은 이 원고의 3배로 계산한 추정치입니다.", { x: 0.5, y: 6.2, w: 12.33, h: 0.55, fontSize: 10.5, color: K.gray });
    note(s, "임베딩 검색을 택한 이유는 비용입니다. 웹소설 1화가 5천 자면 100화는 50만 자가 넘고, 실험 원고는 약 37만 토큰이었습니다. 질문마다 이걸 다 넣으면 비용이 큽니다. 검색으로 상위 100개 구간만 넣으면 약 2만 5천 토큰, 15분의 1 수준입니다. 그런데도 같은 채점에서 완답은 원고 전체 88, 검색 87과 86으로 1~2문항 차이였고, 같은 답도 채점할 때마다 그 정도는 흔들렸습니다.");
  },

  // 9. 주요 기능 및 구현 결과
  async ({ content, text, K, ic, note }) => {
    const s = content("04 구현 · 검증", "04  구현 · 검증", "주요 기능: 이야기 노선도", "인물·사물은 노선, 상태 변화는 역, 사건은 노선이 만나는 환승역입니다. 누르면 원고의 근거 문장으로 이어집니다.");
    s.addImage({ path: require("path").join(__dirname, "ui-web.png"), x: 0.5, y: 2.35, w: 8.1, h: 3.6, objectName: "이야기 노선도 화면" });
    s.addShape("rect", { x: 0.5, y: 2.35, w: 8.1, h: 3.6, fill: { type: "none" }, line: { color: K.line, width: 0.75 } });
    text(s, "『운수 좋은 날』 앞 절반(5,085자, 웹소설 1화 분량)을 가상 작가의 원고로 가정. ‘김 첨지의 아내’ 노선을 선택한 화면으로, 분석이 ‘그의 아내’, ‘앓는 이’로 나눈 이름을 작가가 하나로 묶었습니다.", { x: 0.5, y: 6.05, w: 8.1, h: 0.62, fontSize: 11, color: K.gray });
    const done = [
      "진행 막대로 ‘여기까지 쓴 원고’만 남겨 보기",
      "관계 성좌도: 진행 위치까지 확인된 관계",
      "같은 대상 묶기, 대상별 근거 목록",
      "원고에 묻기: 인용을 누르면 원문 강조",
      "Google 로그인, 원고 올리기, 계정별 보관",
      "분석 근거 122개 모두 원문 위치와 일치",
    ];
    const todo = ["장편용 ‘상위 100구간 전달’ 답변 경로", "웹에서 원고 직접 편집·판본 비교"];
    text(s, "구현 완료", { x: 8.95, y: 2.35, w: 3.9, h: 0.35, fontSize: 15, bold: true, color: K.black });
    done.forEach((t, i) => {
      s.addImage({ data: ic.check, x: 8.95, y: 2.81 + i * 0.44, w: 0.22, h: 0.22 });
      text(s, t, { x: 9.27, y: 2.77 + i * 0.44, w: 3.56, h: 0.4, fontSize: 11.5, color: K.body });
    });
    text(s, "미구현", { x: 8.95, y: 5.5, w: 3.9, h: 0.35, fontSize: 15, bold: true, color: K.black });
    todo.forEach((t, i) => {
      s.addImage({ data: ic.x, x: 8.95, y: 5.94 + i * 0.4, w: 0.22, h: 0.22 });
      text(s, t, { x: 9.27, y: 5.9 + i * 0.4, w: 3.56, h: 0.38, fontSize: 11.5, color: K.body });
    });
    note(s, "작가가 가장 먼저 보는 화면은 이야기 노선도입니다. 가로축은 원고의 위치이고, 인물과 사물은 등장하는 동안 하나의 노선으로 이어집니다. 동그라미는 상태가 바뀐 곳, 세로로 긴 역은 여러 인물이 함께 등장한 사건, 점선 역은 회상이나 예상 장면입니다. 아래 진행 막대를 옮기면 그 지점까지 쓴 원고에서 확인되는 내용만 남아서, 다음 장면을 쓰기 전에 지금까지의 설정을 확인할 수 있습니다. 어떤 역을 누르든 원고의 해당 문장이 강조됩니다.");
  },

  // 10. 검증 방법 및 결과
  async ({ content, text, K, note }) => {
    const s = content("04 구현 · 검증", "04  구현 · 검증", "검증 방법 및 결과", "개발용 문항으로 조건을 나란히 비교해 방식을 고르고, 근거 회차가 겹치지 않는 별도 최종 문항으로 확인했습니다.");
    const H = (t) => ({ text: t, options: { bold: true, color: K.white, fill: { color: K.black }, fontSize: 12 } });
    const rows = [
      [H("단계"), H("비교한 것"), H("결과"), H("결정")],
      ["찾기 001", "원고 분할 크기", "근거 회수 /10: 줄 단위 2 → 400토큰 7 → 400토큰+앞뒤 8", "400토큰 분할"],
      ["찾기 002", "의미 vs 의미+단어 검색", "근거 회수 /24 (후보 30개 안): 벡터 20 → 벡터+BM25 23", "하이브리드 검색"],
      ["답하기 006", "답변 모델", "같은 후보 60개 완답: GPT-4.1 mini 55, GPT-6.2 Sol 84", "큰 모델에 후보 직접 전달"],
      ["답하기 008", "후보 60 vs 100, 원고 전체", "완답: Luna 60개 77 → 100개 86 (같은 채점 원고 전체 88)", "상위 100구간 + Luna"],
      ["답하기 009", "원고의 10%까지 읽기", "근거 회수 75 → 82, 완답 85 → 84", "보류"],
      ["색인 013", "인물·사물·사건 색인(ana)", "최종 문항 완답: 상위 100구간 90, ana 85 (ana 입력 −65%)", "상위 100구간 유지"],
      ["색인 015", "ana 검색 범위 확대 (새 문항)", "근거 회수 /100: 65 → 72, 새로 실패한 질문 0", "다음 검증 조건"],
    ].map((r, i) => i === 0 ? r : r.map((c, j) => ({ text: c, options: { fontSize: 12, color: j === 3 ? K.green : K.body, bold: j === 0 || j === 3, fill: { color: i % 2 ? K.white : K.card } } })));
    s.addTable(rows, { x: 0.5, y: 2.35, w: 12.33, colW: [1.45, 2.85, 5.68, 2.35], border: { type: "solid", color: K.line, pt: 0.75 }, fontFace: "Arial", valign: "middle", rowH: 0.41, margin: [0.03, 0.1, 0.03, 0.1] });
    text(s, "평가 데이터와 지표", { x: 0.5, y: 5.78, w: 4, h: 0.3, fontSize: 12.5, bold: true, color: K.sub });
    text(s, "협력 작가의 미발표 장편 원고(100편, 576,039자)를 원문 비공개 조건으로 사용했습니다. 추후 상업화 예정이라 원문과 질문은 공개하지 않습니다. 질문은 4유형 × 25 = 100문항이고 개발용과 최종 문항을 나눴습니다. 근거 회수는 Python이 원문 위치로, 완답은 채점 모델이 출처를 가린 답을 판정했습니다. 같은 답도 채점마다 84~87로 흔들려 1~2문항 차이로는 결론 내리지 않았습니다.", { x: 0.5, y: 6.08, w: 12.33, h: 0.9, fontSize: 11, color: K.gray });
    note(s, "평가는 협력 작가의 미발표 원고로 했습니다. 추후 상업화 예정이라 원문과 질문은 공개하지 않고 수치만 말씀드립니다. 질문 100개는 네 가지 유형으로 25개씩이고, 개발용으로 방식을 고른 뒤 별도 최종 문항으로 확인했습니다. 지표는 두 가지입니다. 검색이 근거를 가져왔는지는 Python이 판정하고, 답이 완전히 맞았는지는 채점 모델이 판정했습니다. 색인 단계의 ana는 입력을 65퍼센트 줄였지만 최종 문항에서 90 대 85였고, 여러 회차를 잇는 질문에서도 기존 방식이 앞서 채택하지 않았습니다.");
  },

  // 11. 기대효과
  async ({ content, card, text, K, note }) => {
    const s = content("05 기대효과 · 확장성", "05  기대효과 · 확장성", "기대효과", "검색으로 필요한 대목만 읽게 해 비용을 줄이면서, 원고 전체를 읽는 것과 비슷한 정확도를 냈습니다.");
    const stats = [
      ["−93%", "질문당 입력 토큰", "371,196 → 25,362 (실험 008 중앙값)"],
      ["1~2문항", "원고 전체와의 완답 차이", "같은 채점: 전체 88, 상위 100구간 87 · 86"],
      ["90 / 100", "최종 문항 완답", "상위 100구간 + Luna (실험 013)"],
    ];
    stats.forEach(([v, k, d], i) => {
      const x = 0.5 + i * 4.205;
      card(s, x, 2.45, 3.92, 3.0, "F1F7E6");
      text(s, v, { x: x + 0.35, y: 2.95, w: 3.22, h: 1.0, fontSize: 48, bold: true, color: K.green });
      text(s, k, { x: x + 0.35, y: 4.07, w: 3.22, h: 0.38, fontSize: 16, bold: true, color: K.black });
      text(s, d, { x: x + 0.35, y: 4.5, w: 3.22, h: 0.6, fontSize: 11.5, color: K.gray });
    });
    text(s, "확장성", { x: 0.5, y: 5.7, w: 3, h: 0.3, fontSize: 12.5, bold: true, color: K.sub });
    text(s, "원고가 길어질수록 검색의 이점이 커집니다. 300화 분량(약 110만 토큰, 추정)은 한 번에 읽힐 수 있는 한도를 넘기 때문에 검색이 필수입니다. 작품을 바꿔도 같은 파이프라인(분할 → 임베딩 → 하이브리드 검색 → 인용 검증)을 그대로 씁니다.", { x: 0.5, y: 6.02, w: 12.33, h: 0.75, fontSize: 11, color: K.gray });
    note(s, "기대효과는 세 숫자로 정리됩니다. 질문 하나에 읽는 양이 93퍼센트 줄었고, 같은 채점에서 원고 전체를 읽힌 것과 완답 차이가 1~2문항이었으며, 최종 문항 100개 중 90개를 완전히 맞혔습니다.");
  },

  // 12. 한계 · 회고
  async ({ content, card, text, badge, bullets, K, note }) => {
    const s = content("06 한계 · 회고", "06  한계 · 회고", "한계와 회고", "남은 과제는 여러 회차에 흩어진 근거를 잇는 일입니다.");
    card(s, 0.5, 2.45, 6.0, 3.7);
    badge(s, 0.8, 2.75, "한계", 0.7);
    text(s, bullets([
      "여러 회차를 이어야 하는 질문이 가장 약함 (최종 문항 20/25)",
      "작품 하나, 작가 한 명의 원고로만 검증. 문항은 AI가 출제",
      "완답 판정을 채점 모델에 의존 (같은 답 84~87)",
      "적게 읽는 색인(ana)은 아직 기준에 못 미침 (85 vs 90)",
      "웹 시연판은 초기 검색 구성(상위 5개 + 앞뒤)과 단편 샘플",
    ], { gap: 6 }), { x: 0.8, y: 3.25, w: 5.4, h: 3.1, fontSize: 13.5, color: K.body });
    card(s, 6.83, 2.45, 6.0, 3.7);
    badge(s, 7.13, 2.75, "회고", 0.7);
    text(s, bullets([
      "같은 문항으로 조건을 나란히 비교해 무엇이 효과를 냈는지 확인",
      "채점 변동을 재 보고, 1~2문항 차이로 결론 내리지 않음",
      "더 좋아 보이던 방법(ana)도 같은 문항에서 앞서지 못하면 채택하지 않음",
      "다음: 새 검증 문항으로 ana 확대 조건 검증, 웹에 상위 100구간 경로 적용, 작가 실사용 피드백",
    ], { gap: 6 }), { x: 7.13, y: 3.25, w: 5.4, h: 3.1, fontSize: 13.5, color: K.body });
    note(s, "가장 큰 한계는 여러 회차를 이어야 답할 수 있는 질문입니다. 최종 문항에서 이 유형은 25개 중 20개만 완전히 맞혔습니다. 또 한 작품으로만 검증했고, 문항은 AI가 출제했으며, 채점도 모델이 했습니다. 회고하자면, 같은 답도 채점마다 흔들린다는 걸 확인하고 작은 차이로 결론 내리지 않으려 했고, 더 좋아 보이던 방법도 같은 문항에서 앞서지 못하면 채택하지 않았습니다.");
  },

  // 13. 감사합니다
  async ({ pres, note }) => {
    const s = pres.addSlide({ masterName: "END", sectionTitle: "마무리" });
    s.addText("감사합니다", { placeholder: "title" });
    s.addText("질의응답", { placeholder: "meta" });
    note(s, "감사합니다. 질문 받겠습니다.");
  },
];
