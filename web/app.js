import { buildStory, canonicalName, rangesFor, ticks as makeTicks, seenBy } from "./story-model.mjs";
import { drawStoryline } from "./storyline.js";
import { drawSky } from "./sky.js";
import { createReader } from "./reader.js";

const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat("ko-KR");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const RECIPE = { "X-Story-Index-Recipe": "group400-v1" };
// 공개 예시에서 같은 인물을 가리키는 이름. 작가가 화면에서 풀 수 있다.
const SAMPLE_MERGES = { "그의 아내": "김 첨지의 아내", "앓는 이": "김 첨지의 아내" };
const KIND = { state: "상태 변화", event: "사건", relation: "관계" };

const app = {
  cfg: null, auth: null, session: null, googleEnabled: null, redirecting: false,
  books: [], book: null, story: null, ticks: [], cutoff: Infinity, selection: null,
  merges: {}, tab: "detail", playing: null, drawing: false, sending: false, sampleCopy: null,
};

/* ---------- 공통 ---------- */
function node(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(text, onClick, cls = "ghost small") {
  const b = node("button", text, cls);
  b.type = "button";
  b.onclick = onClick;
  return b;
}
let toastTimer;
function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 6500);
}
const report = (e) => toast(e?.message || String(e));

// 공개 시연판(서버 없이 정적 파일로 여는 판)에서는 공개 예시만 읽는다.
const STATIC = window.SD_STATIC ?? null;

async function api(url, opts = {}) {
  if (STATIC) {
    if (url === "/api/config") return {};
    if (url === "/api/sample") return (await fetch(STATIC.sample)).json();
    throw Error("공개 시연판에서는 쓸 수 없는 기능입니다.");
  }
  const headers = new Headers(opts.headers || {});
  if (app.session?.access_token) headers.set("Authorization", "Bearer " + app.session.access_token);
  let r;
  try {
    r = await fetch(url, { ...opts, headers, cache: "no-store" });
  } catch {
    throw Error("서버에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.");
  }
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    const err = Error(typeof body.detail === "string" ? body.detail : "요청을 처리하지 못했습니다.");
    err.status = r.status;
    throw err;
  }
  return r.json();
}
const post = (url, body, headers = {}) =>
  api(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body ?? {}) });

const percent = (pos) => Math.round((pos / (app.story?.length || 1)) * 100);

/* ---------- 작품 열기 ---------- */
const reader = createReader($("manuscript"), {
  onMarkClick(ids) {
    const id = ids.find((x) => x.startsWith("m"));
    if (id) select({ kind: "mark", id }, { scroll: false });
  },
});

function mergeKey() {
  return "sd.merges." + (app.book?.id === "sample" ? "sample" : app.book?.id);
}
function loadMerges() {
  try {
    const saved = JSON.parse(localStorage.getItem(mergeKey()) || "null");
    if (saved && typeof saved === "object") return saved;
  } catch { /* 저장소를 쓸 수 없는 브라우저 */ }
  return app.book?.id === "sample" ? { ...SAMPLE_MERGES } : {};
}
function saveMerges() {
  try { localStorage.setItem(mergeKey(), JSON.stringify(app.merges)); } catch { /* 무시 */ }
}

function rebuild() {
  const book = app.book;
  app.story = buildStory(book.analysis ?? [], Array.from(book.source).length, { merges: app.merges });
  app.ticks = makeTicks(book.layout, app.story.length);
  if (!Number.isFinite(app.cutoff) || app.cutoff > app.story.length) app.cutoff = app.story.length;
}

async function openBook(id) {
  stopPlay();
  const book = id === "sample" ? await api("/api/sample") : await api("/api/books/" + encodeURIComponent(id));
  app.book = { ...book, id: id === "sample" ? "sample" : book.id };
  app.merges = loadMerges();
  app.cutoff = Infinity;
  app.selection = null;
  rebuild();
  $("book-title").textContent = book.title;
  $("cutoff").value = 1000;
  reader.load(book.source);
  app.selection = null;
  renderMeta();
  renderAll();
  renderChat();
  try { localStorage.setItem("sd.lastBook", app.book.id); } catch { /* 무시 */ }
  $("book-picker").value = app.book.id;
}

function renderMeta() {
  const b = app.book, s = app.story;
  const parts = [`${fmt.format(s.length)}자`, `검색 구간 ${fmt.format(b.chunk_count ?? b.layout.length)}개`];
  if (s.marks.length) parts.push(`분석한 근거 ${fmt.format(s.marks.length)}개`);
  if (b.id === "sample") parts.push("공개 예시: 「운수 좋은 날」 앞 절반을 집필 중인 원고로 가정");
  $("book-meta").textContent = parts.join(", ");
}

/* ---------- 노선도 ---------- */
function renderMap() {
  const b = app.book, s = app.story;
  const empty = $("map-empty");
  const missing = missingOrdinals();
  const notIndexed = b.id !== "sample" && b.indexed < b.chunk_count;
  if (notIndexed || (b.id !== "sample" && missing.length)) {
    empty.hidden = false;
    empty.replaceChildren();
    if (notIndexed) {
      empty.append(node("p", `검색 색인을 만드는 중에 멈췄습니다. 구간 ${fmt.format(b.chunk_count)}개 중 ${fmt.format(b.indexed)}개를 마쳤습니다.`));
      empty.append(button("색인 이어 만들기", () => resumeIndex().catch(report), "ink"));
    } else {
      const done = b.chunk_count - missing.length;
      empty.append(node("p", done
        ? `구간 ${fmt.format(b.chunk_count)}개 중 ${fmt.format(done)}개를 분석했습니다. 나머지를 분석하면 노선도가 원고 끝까지 이어집니다.`
        : `아직 이야기 노선도를 그리지 않았습니다. 구간 ${fmt.format(b.chunk_count)}개를 차례로 분석해 인물·사물의 상태, 사건, 관계를 원문 인용과 함께 찾습니다. 구간마다 모델을 한 번씩 호출합니다.`));
      const bar = node("div", null, "progress");
      bar.append(node("span"));
      bar.hidden = !app.drawing;
      empty.append(bar);
      empty.append(app.drawing ? button("분석 멈추기", () => (app.drawing = false)) : button("이야기 노선도 그리기", () => drawMissing().catch(report), "ink"));
    }
  } else empty.hidden = true;

  const svg = $("storyline");
  const width = $("map-scroll").clientWidth || 1100;
  drawStoryline(svg, s, { width, ticks: app.ticks, cutoff: app.cutoff, selection: app.selection });
  svg.setAttribute("aria-label", `이야기 노선도: 노선 ${s.lanes.length}개, 사건 ${s.counts.events}개, 상태 변화 ${s.counts.states}개, 관계 ${s.counts.relations}개`);
  renderCutoffLabel();
}

function renderCutoffLabel() {
  const total = app.story.length;
  const at = Math.min(app.cutoff, total);
  $("cutoff-label").value = at >= total ? `원고 끝까지 ${fmt.format(total)}자` : `여기까지 쓴 원고 ${fmt.format(at)}자 / ${fmt.format(total)}자`;
}

function renderAll() {
  renderMap();
  renderDetail();
  if (app.tab === "sky") renderSky();
  paintSelection(false);
}

/* ---------- 선택 ---------- */
function select(selection, { scroll = true } = {}) {
  app.selection = selection;
  if (!selection) reader.paint([]);
  renderMap();
  renderDetail();
  if (app.tab === "sky") renderSky();
  paintSelection(scroll);
  if (app.tab !== "detail" && selection?.kind !== "range") setTab("detail");
}

function paintSelection(scroll) {
  const sel = app.selection;
  if (!sel) return reader.paint([]);
  const ranges = rangesFor(app.story, sel);
  const strong = sel.kind === "mark" ? sel.id : sel.kind === "range" ? sel.id : null;
  const first = reader.paint(ranges, { strong });
  if (scroll) reader.reveal(first);
}

function markById(id) {
  return app.story.marks.find((m) => m.id === id);
}

function renderDetail() {
  const panel = $("panel-detail");
  panel.replaceChildren();
  const sel = app.selection;
  if (!sel || sel.kind === "range") return renderOverview(panel);
  panel.append(button("모든 노선 보기", () => select(null, { scroll: false }), "ghost small back"));
  if (sel.kind === "mark") return renderMarkDetail(panel, markById(sel.id));
  return renderEntityDetail(panel, app.story.entities.find((e) => e.name === sel.name));
}

function renderOverview(panel) {
  const s = app.story;
  if (!s.lanes.length) {
    panel.append(node("p", "이야기 노선도를 그리면 원고에 나오는 인물·사물이 여기에 노선으로 모입니다.", "empty-note"));
    return;
  }
  panel.append(node("h3", "이 원고의 노선", "overview-title"));
  panel.append(node("p", "많이 등장하는 인물·사물을 처음 등장한 순서로 노선에 놓았습니다. 이름을 누르면 그 대상의 근거가 원고 순서대로 모입니다.", "hint"));
  const list = node("ol", null, "lines");
  for (const lane of s.lanes) {
    const li = node("li");
    const b = button("", () => select({ kind: "entity", name: lane.name }), "line-row");
    const sw = node("span", null, "swatch");
    sw.style.background = lane.color;
    const count = (k) => lane.marks.filter((m) => m.kind === k).length;
    b.append(sw, node("b", lane.name), node("span", `상태 ${count("state")}, 사건 ${count("event")}, 관계 ${count("relation")}`, "meta"), node("span", `${percent(lane.first)}%에서 등장`, "meta when"));
    li.append(b);
    list.append(li);
  }
  panel.append(list);
  const rest = s.entities.length - s.lanes.length;
  if (rest > 0) panel.append(node("p", `노선에 넣지 않은 이름 ${fmt.format(rest)}개는 관계 성좌도와 각 대상의 근거 목록에서 볼 수 있습니다.`, "meta"));
}

function renderEntityDetail(panel, e) {
  if (!e) return panel.append(node("p", "선택한 대상을 찾을 수 없습니다.", "empty-note"));
  const lane = app.story.laneOf.get(e.name);
  const head = node("div", null, "who");
  if (lane) {
    const sw = node("span", null, "swatch");
    sw.style.background = lane.color;
    head.append(sw);
  }
  head.append(node("h3", e.name));
  if (e.type) head.append(node("span", e.type, "meta"));
  panel.append(head);

  const count = (k) => e.marks.filter((m) => m.kind === k).length;
  const facts = node("p", null, "facts");
  for (const [label, n] of [["상태 변화", count("state")], ["사건", count("event")], ["관계", count("relation")]]) {
    const span = node("span", `${label} `);
    span.append(node("b", fmt.format(n)));
    facts.append(span);
  }
  facts.append(node("span", `원고 ${percent(e.first)}% 지점에서 처음 등장`));
  panel.append(facts);

  // 같은 대상 묶기
  const merge = node("div", null, "merge");
  const own = Object.entries(app.merges).filter(([from]) => canonicalName(from, app.merges) === e.name).map(([from]) => from);
  if (own.length) {
    merge.append(node("span", "함께 묶은 이름"));
    for (const name of own) {
      const chip = node("span", name, "alias");
      const x = button("×", () => { delete app.merges[name]; saveMerges(); rebuild(); select({ kind: "entity", name: e.name }, { scroll: false }); }, "");
      x.setAttribute("aria-label", `${name} 묶음 풀기`);
      chip.append(x);
      merge.append(chip);
    }
  }
  const others = app.story.entities.filter((x) => x.name !== e.name).slice(0, 60);
  if (others.length) {
    const label = node("label", null);
    label.className = "visually-hidden";
    label.htmlFor = "merge-pick";
    label.textContent = "같은 대상으로 묶을 이름";
    const pick = node("select");
    pick.id = "merge-pick";
    pick.append(new Option("같은 대상인 다른 이름 고르기", ""));
    for (const o of others) pick.append(new Option(`${o.name} (${o.weight})`, o.name));
    merge.append(label, pick, button("이 대상으로 묶기", () => {
      if (!pick.value) return toast("묶을 이름을 먼저 고르세요.");
      app.merges[pick.value] = e.name;
      saveMerges();
      rebuild();
      select({ kind: "entity", name: e.name }, { scroll: false });
      toast(`${pick.value}을(를) ${e.name}과 같은 대상으로 묶었습니다.`);
    }));
  }
  panel.append(merge);

  const list = node("ol", null, "trail");
  if (lane) list.style.setProperty("--lane", lane.color);
  for (const m of e.marks.slice(0, 300)) list.append(trailItem(m, e.name));
  panel.append(list);
  if (e.marks.length > 300) panel.append(node("p", `근거 ${fmt.format(e.marks.length)}개 중 앞의 300개만 보여 줍니다.`, "meta"));
}

function kindLabel(m) {
  if (m.kind === "event") return `사건, ${m.mode}`;
  if (m.kind === "relation") return `관계, ${m.label}`;
  return "상태 변화";
}

function trailItem(m, focusName) {
  const li = node("li", null, m.kind);
  if (!seenBy(m, app.cutoff)) li.style.opacity = 0.45;
  li.append(node("div", `${kindLabel(m)}, 원고 ${percent(m.start)}%`, "kind"));
  const what = node("div", null, "what");
  if (m.kind === "state") {
    what.append(`${m.label}: `);
    what.append(node("span", m.detail));
  } else if (m.kind === "relation") {
    const other = m.from === focusName ? m.to : m.from;
    what.append(`${other}`);
    if (m.detail) what.append(node("span", ` ${m.detail}`));
  } else {
    what.append(m.label);
  }
  li.append(what);
  li.append(quoteButton(m));
  return li;
}

function quoteButton(m) {
  const q = button(`“${m.quote.length > 140 ? m.quote.slice(0, 139) + "…" : m.quote}”`, () => select({ kind: "mark", id: m.id }), "quote");
  q.title = "원고에서 이 문장 보기";
  return q;
}

function renderMarkDetail(panel, m) {
  if (!m) return panel.append(node("p", "선택한 근거를 찾을 수 없습니다.", "empty-note"));
  panel.append(node("div", `${kindLabel(m)}, 원고 ${percent(m.start)}% 지점`, "kind meta"));
  const head = node("div", null, "who");
  head.append(node("h3", m.kind === "state" ? `${m.entities[0]}의 ${m.label}` : m.kind === "relation" ? `${m.from}와 ${m.to}` : m.label));
  panel.append(head);
  if (m.detail) panel.append(node("p", m.detail));
  if (m.source && m.source !== "서술") panel.append(node("p", `출처: ${m.source}`, "meta"));
  panel.append(quoteButton(m));
  const chips = node("div", null, "chips");
  for (const name of m.entities) chips.append(button(name, () => select({ kind: "entity", name }), "chip"));
  panel.append(node("p", "관련 대상", "meta"));
  panel.append(chips);
}

/* ---------- 성좌도 ---------- */
function renderSky() {
  const svg = $("sky");
  const focus = app.selection?.kind === "entity" ? app.selection.name : null;
  const { edges, isolated } = drawSky(svg, app.story, { cutoff: app.cutoff, focus, width: svg.clientWidth || 420 });
  const box = $("edge-detail");
  box.replaceChildren();
  if (isolated) box.append(node("p", `관계가 확인되지 않은 대상 ${isolated}개는 성좌에서 뺐습니다.`, "meta"));
  const mine = focus ? edges.filter((e) => e.a === focus || e.b === focus) : [];
  if (focus && mine.length) {
    box.append(node("p", `${focus}의 관계 ${mine.length}개`, "meta"));
    const list = node("ol", null, "trail");
    list.style.setProperty("--lane", app.story.laneOf.get(focus)?.color ?? "#7d8696");
    for (const e of mine) for (const m of e.marks) list.append(trailItem(m, focus));
    box.append(list);
  }
}

$("sky").addEventListener("click", (event) => {
  const n = event.target.closest("[data-entity]");
  if (n) {
    app.selection = { kind: "entity", name: n.dataset.entity };
    renderMap();
    renderDetail();
    renderSky();
    paintSelection(true);
  }
});
$("sky").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") event.target.closest("[data-entity]")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});

/* ---------- 노선도 상호작용 ---------- */
const tip = $("tip");
$("storyline").addEventListener("pointermove", (event) => {
  const t = event.target.closest("[data-mark]");
  if (!t) return (tip.hidden = true);
  const m = markById(t.dataset.mark);
  if (!m) return;
  tip.replaceChildren();
  tip.append(node("b", m.kind === "state" ? `${m.entities[0]}: ${m.label}` : m.kind === "relation" ? `${m.from}와 ${m.to}: ${m.label}` : m.label));
  tip.append(node("span", m.kind === "state" ? m.detail : m.kind === "event" ? `${m.mode}${m.detail ? `, ${m.detail}` : ""}` : m.detail));
  tip.append(node("q", m.quote.length > 90 ? m.quote.slice(0, 89) + "…" : m.quote));
  tip.hidden = false;
  const x = Math.min(event.clientX + 14, window.innerWidth - 350);
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${event.clientY + 16}px`;
});
$("storyline").addEventListener("pointerleave", () => (tip.hidden = true));
$("storyline").addEventListener("click", (event) => {
  const lane = event.target.closest("[data-entity]");
  if (lane) return select({ kind: "entity", name: lane.dataset.entity });
  const t = event.target.closest("[data-mark]");
  if (t) select({ kind: "mark", id: t.dataset.mark });
});
$("storyline").addEventListener("keydown", (event) => {
  const lane = event.target.closest("[data-entity]");
  if (lane && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    select({ kind: "entity", name: lane.dataset.entity });
  }
});

/* ---------- 진행 막대 ---------- */
function setCutoff(fraction) {
  app.cutoff = Math.round(fraction * app.story.length);
  renderMap();
  if (app.tab === "sky") renderSky();
  if (app.tab === "detail") renderDetail();
}
$("cutoff").addEventListener("input", (event) => setCutoff(event.target.value / 1000));

function stopPlay() {
  if (app.playing) clearInterval(app.playing);
  app.playing = null;
  $("play").setAttribute("aria-pressed", "false");
  $("play").textContent = "처음부터 따라가기";
}
$("play").addEventListener("click", () => {
  if (app.playing) return stopPlay();
  let v = 0;
  const step = reduceMotion ? 100 : 6;
  $("play").setAttribute("aria-pressed", "true");
  $("play").textContent = "멈추기";
  app.playing = setInterval(() => {
    v = Math.min(1000, v + step);
    $("cutoff").value = v;
    setCutoff(v / 1000);
    if (v >= 1000) stopPlay();
  }, reduceMotion ? 700 : 60);
});

/* ---------- 원고 찾기와 선택 ---------- */
$("find-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const word = $("find").value.trim();
  app.selection = null;
  const { hits } = reader.search(word);
  $("find-count").value = word ? `${fmt.format(hits.length)}곳` : "";
  renderMap();
  renderDetail();
});

const askSel = $("ask-selection");
$("manuscript").addEventListener("mouseup", () => {
  setTimeout(() => {
    const sel = reader.selectionRange();
    if (!sel) return (askSel.hidden = true);
    const rect = window.getSelection().getRangeAt(0).getBoundingClientRect();
    const host = $("manuscript").parentElement.getBoundingClientRect();
    askSel.style.left = `${Math.max(12, rect.left - host.left)}px`;
    askSel.style.top = `${rect.bottom - host.top + 8}px`;
    askSel.hidden = false;
    askSel.dataset.text = sel.text;
  }, 0);
});
askSel.addEventListener("click", () => {
  askSel.hidden = true;
  setTab("chat");
  $("question").value = `“${askSel.dataset.text}” 이 대목과 관련해서 `;
  $("question").focus();
});

/* ---------- 탭 ---------- */
const TABS = ["detail", "sky", "chat"];
function setTab(name) {
  app.tab = name;
  for (const t of TABS) {
    const on = t === name;
    $(`tab-${t}`).setAttribute("aria-selected", String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  if (name === "sky") renderSky();
}
for (const t of TABS) {
  $(`tab-${t}`).addEventListener("click", () => setTab(t));
  $(`tab-${t}`).addEventListener("keydown", (event) => {
    const i = TABS.indexOf(t);
    const next = event.key === "ArrowRight" ? TABS[(i + 1) % 3] : event.key === "ArrowLeft" ? TABS[(i + 2) % 3] : null;
    if (next) { setTab(next); $(`tab-${next}`).focus(); }
  });
}

/* ---------- 원고에 묻기 ---------- */
function renderChat() {
  const box = $("messages");
  box.replaceChildren();
  const b = app.book;
  if (!app.session) {
    const card = node("div", null, "login-card");
    card.append(node("p", "Google로 로그인하면 이 원고에 질문할 수 있습니다. 답에는 근거가 된 원고 문장이 함께 붙고, 누르면 원고에서 그 문장을 보여 줍니다."));
    card.append(button("Google로 로그인", () => login({ action: "ask" }), "ink small"));
    box.append(card);
    if (b?.example) {
      box.append(node("p", "저장해 둔 예시 질문과 답", "meta"));
      box.append(message({ question: b.example.question, answer: b.example.answer, citations: b.example.citations || [] }));
    }
  } else {
    for (const turn of b?.turns ?? []) box.append(message(turn));
    if (!b?.turns?.length) box.append(node("p", "원고에 대해 무엇이든 물어보세요. 예를 들어 인물이 어떤 말을 했는지, 물건이 어디로 갔는지, 두 장면이 어떻게 이어지는지 물을 수 있습니다.", "empty-note"));
  }
  $("ask-send").disabled = app.sending;
  $("ask-note").textContent = app.cfg?.text_provider ? `답변 모델: ${app.cfg.text_provider}` : "";
}

function message(turn) {
  const wrap = node("div");
  const q = node("div", turn.question, "msg q");
  const a = node("div", null, "msg a");
  for (const para of String(turn.answer).split(/\n{2,}/)) a.append(node("p", para));
  if (turn.citations?.length) {
    const cites = node("div", null, "cites");
    turn.citations.forEach((c, i) => {
      const text = c.quote.length > 60 ? c.quote.slice(0, 59) + "…" : c.quote;
      cites.append(button(`${i + 1}. “${text}”`, () => {
        app.selection = { kind: "range", start: c.start, end: c.end, id: `cite${i}` };
        renderMap();
        paintSelection(true);
      }, ""));
    });
    a.append(cites);
  }
  wrap.append(q, a);
  return wrap;
}

async function chatBookId() {
  if (app.book.id !== "sample") return app.book.id;
  if (!app.sampleCopy) {
    const { id } = await post("/api/books/sample", {});
    app.sampleCopy = id;
  }
  for (let i = 0; i < 20; i++) {
    const r = await post(`/api/books/${app.sampleCopy}/index`, {}, RECIPE);
    if (r.indexed >= r.chunk_count) break;
  }
  return app.sampleCopy;
}

$("ask-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question) return;
  if (!app.session) return login({ action: "ask", question });
  if (app.sending) return;
  app.sending = true;
  $("ask-send").disabled = true;
  $("ask-send").textContent = "찾는 중";
  const pending = message({ question, answer: "원고에서 근거를 찾고 있습니다.", citations: [] });
  $("messages").append(pending);
  try {
    const id = await chatBookId();
    const turn = await post(`/api/books/${id}/chat`, { id: crypto.randomUUID(), question });
    app.book.turns = [...(app.book.turns ?? []), turn];
    $("question").value = "";
    renderChat();
  } catch (e) {
    pending.remove();
    report(e);
  } finally {
    app.sending = false;
    $("ask-send").disabled = false;
    $("ask-send").textContent = "묻기";
  }
});

/* ---------- 노선도 그리기(서사 분석) ---------- */
function missingOrdinals() {
  const done = new Set((app.book.analysis ?? []).map((r) => r.ordinal));
  const total = app.book.chunk_count ?? app.book.layout.length;
  return Array.from({ length: total }, (_, i) => i).filter((i) => !done.has(i));
}

async function drawMissing() {
  if (app.drawing) return;
  app.drawing = true;
  const book = app.book;
  const todo = missingOrdinals();
  renderMap();
  try {
    let n = 0;
    for (const ordinal of todo) {
      if (!app.drawing || app.book !== book) break;
      const row = await post(`/api/books/${book.id}/analysis/${ordinal}`, {});
      book.analysis = [...(book.analysis ?? []), row].sort((a, b) => a.ordinal - b.ordinal);
      n++;
      const bar = $("map-empty").querySelector(".progress span");
      if (bar) bar.style.width = `${Math.round((n / todo.length) * 100)}%`;
      if (n % 3 === 0 || n === todo.length) {
        rebuild();
        renderMap();
        renderMeta();
        if (!app.selection && app.story.lanes[0]) app.selection = { kind: "entity", name: app.story.lanes[0].name };
        renderDetail();
        const span = $("map-empty").querySelector(".progress span");
        if (span) span.style.width = `${Math.round((n / todo.length) * 100)}%`;
      }
    }
  } finally {
    app.drawing = false;
    rebuild();
    renderAll();
    renderMeta();
  }
}

async function resumeIndex() {
  const book = app.book;
  let r;
  do {
    r = await post(`/api/books/${book.id}/index`, {}, RECIPE);
    book.indexed = r.indexed;
    renderMap();
  } while (r.indexed < r.chunk_count && app.book === book);
}

/* ---------- 원고 올리기 ---------- */
const dialog = $("upload");
$("upload-open").addEventListener("click", () => {
  if (!app.session) return login({ action: "upload" });
  $("upload-status").textContent = "";
  $("upload-progress").hidden = true;
  dialog.showModal();
});
$("upload-cancel").addEventListener("click", () => dialog.close());
$("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("upload-file").files[0];
  const title = $("upload-name").value.trim();
  if (!file || !title || !$("upload-approve").checked) return;
  const submit = $("upload-submit");
  submit.disabled = true;
  try {
    $("upload-status").textContent = "원고를 저장하고 있습니다.";
    const { id } = await api(`/api/books?title=${encodeURIComponent(title)}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8", ...RECIPE },
      body: await file.arrayBuffer(),
    });
    const bar = $("upload-progress");
    bar.hidden = false;
    let r;
    do {
      r = await post(`/api/books/${id}/index`, {}, RECIPE);
      bar.firstElementChild.style.width = `${Math.round((r.indexed / r.chunk_count) * 100)}%`;
      $("upload-status").textContent = `검색 색인을 만들고 있습니다. 구간 ${fmt.format(r.chunk_count)}개 중 ${fmt.format(r.indexed)}개`;
    } while (r.indexed < r.chunk_count);
    dialog.close();
    await refreshBooks();
    await openBook(id);
    toast("원고를 올렸습니다. 이야기 노선도 그리기를 누르면 인물과 사건을 분석합니다.");
  } catch (e) {
    $("upload-status").textContent = e.message;
  } finally {
    submit.disabled = false;
  }
});

/* ---------- 작품 목록 ---------- */
async function refreshBooks() {
  const picker = $("book-picker");
  picker.replaceChildren(new Option("운수 좋은 날 (공개 예시)", "sample"));
  app.books = [];
  if (app.session) {
    try {
      app.books = await api("/api/books");
    } catch (e) {
      report(e);
    }
    const group = document.createElement("optgroup");
    group.label = "내 원고";
    for (const b of app.books) group.append(new Option(b.title, b.id));
    if (app.books.length) picker.append(group);
  }
  if (app.book) picker.value = app.book.id;
}
$("book-picker").addEventListener("change", (event) => openBook(event.target.value).catch(report));

/* ---------- 로그인 ---------- */
const INTENT = "sd.google.intent.v2";
function hasGoogleSession(value) {
  if (!value?.user?.identities?.some((id) => id.provider === "google")) return false;
  if (value.user.identities.some((id) => !["google", "email", "phone"].includes(id.provider))) return false;
  try {
    const payload = value.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).amr?.some((entry) => entry.method === "oauth");
  } catch {
    return false;
  }
}
function takeIntent() {
  try {
    const raw = sessionStorage.getItem(INTENT);
    sessionStorage.removeItem(INTENT);
    const value = JSON.parse(raw);
    if (value?.until > Date.now()) return value;
  } catch { /* 무시 */ }
  return null;
}
async function login(intent) {
  if (STATIC) return toast("공개 시연판입니다. 원고에 묻기와 원고 올리기는 작가 작업실에서 Google로 로그인한 뒤 쓸 수 있습니다.");
  if (app.session || app.redirecting) return;
  if (!app.auth || app.googleEnabled === false) {
    if (!app.cfg?.supabase_url) return toast("이 서버에는 Google 로그인이 설정되지 않았습니다. 노선도와 원고 읽기는 로그인 없이 쓸 수 있습니다.");
    return toast(app.googleEnabled === false
      ? "Google 로그인이 아직 연결되지 않았습니다. 노선도와 원고 읽기는 로그인 없이 쓸 수 있습니다."
      : "로그인 연결을 확인하고 있습니다. 잠시 후 다시 시도해 주세요.");
  }
  app.redirecting = true;
  refreshAuthButton();
  try {
    sessionStorage.setItem(INTENT, JSON.stringify({ ...intent, book: app.book?.id, until: Date.now() + 15 * 60_000 }));
    const { data, error } = await app.auth.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + "/", skipBrowserRedirect: true },
    });
    if (error || !data?.url) throw Error("Google 로그인을 시작하지 못했습니다.");
    location.assign(data.url);
  } catch (e) {
    takeIntent();
    app.redirecting = false;
    refreshAuthButton();
    report(e);
  }
}
function refreshAuthButton() {
  $("auth-button").textContent = app.session ? "로그아웃" : "Google로 로그인";
  $("auth-button").disabled = app.redirecting;
}
$("auth-button").addEventListener("click", async () => {
  if (!app.session) return login({ action: "library" });
  await app.auth.auth.signOut().catch(() => {});
  app.session = null;
  app.sampleCopy = null;
  refreshAuthButton();
  await refreshBooks();
  await openBook("sample").catch(report);
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && app.redirecting) {
    app.redirecting = false;
    takeIntent();
    refreshAuthButton();
  }
});

async function startAuth() {
  const cfg = app.cfg;
  if (!cfg?.supabase_url || !cfg?.publishable_key || !window.supabase) return null;
  app.googleEnabled = cfg.google_login_enabled;
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const hash = new URLSearchParams(url.hash.slice(1));
  const denied = url.searchParams.has("error") || hash.has("error");
  if (code || denied) {
    for (const key of ["code", "error", "error_code", "error_description"]) url.searchParams.delete(key);
    if (hash.has("error")) url.hash = "";
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }
  app.auth = window.supabase.createClient(cfg.supabase_url, cfg.publishable_key, {
    auth: { flowType: "pkce", detectSessionInUrl: false },
  });
  const intent = takeIntent();
  if (denied) toast("Google 로그인이 취소되었거나 승인되지 않았습니다.");
  if (code && !denied) {
    const { error } = await app.auth.auth.exchangeCodeForSession(code);
    if (error) toast("Google 로그인을 완료하지 못했습니다. 다시 로그인해 주세요.");
  }
  const { data } = await app.auth.auth.getSession();
  if (hasGoogleSession(data?.session)) {
    const verified = await app.auth.auth.getUser();
    if (!verified.error && verified.data?.user?.id === data.session.user.id) app.session = data.session;
  }
  app.auth.auth.onAuthStateChange((event, s) => {
    if (event === "INITIAL_SESSION") return;
    const next = hasGoogleSession(s) ? s : null;
    const changed = (next?.user.id || null) !== (app.session?.user.id || null);
    app.session = next;
    refreshAuthButton();
    if (changed) refreshBooks().then(renderChat);
  });
  return intent;
}

/* ---------- 시작 ---------- */
new ResizeObserver(() => {
  if (!app.story) return;
  renderMap();
  if (app.tab === "sky") renderSky();
}).observe($("map-scroll"));

async function boot() {
  try {
    app.cfg = await api("/api/config").catch(() => ({}));
    let intent = null;
    try {
      intent = await startAuth();
    } catch (e) {
      report(e);
    }
    refreshAuthButton();
    await refreshBooks();
    let first = intent?.book || "sample";
    try {
      const last = localStorage.getItem("sd.lastBook");
      if (!intent?.book && last && (last === "sample" || app.books.some((b) => b.id === last))) first = last;
    } catch { /* 무시 */ }
    await openBook(first).catch(async (e) => {
      report(e);
      await openBook("sample");
    });
    if (intent?.action === "upload" && app.session) $("upload-open").click();
    if (intent?.action === "ask" && app.session) {
      setTab("chat");
      if (intent.question) $("question").value = intent.question;
      $("question").focus();
    }
  } catch (e) {
    report(e);
  }
}
boot();
