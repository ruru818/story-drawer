// 이야기 노선도: 가로축은 원고 위치, 노선은 인물·사물, 역은 상태 변화와 사건.
import { seenBy } from "./story-model.mjs";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};

export function drawStoryline(svg, story, { width, ticks, cutoff, selection }) {
  svg.replaceChildren();
  const W = Math.max(760, Math.round(width));
  const left = 158, right = 30, top = 22, rhythmY = 52, laneTop = 96, gap = 44;
  const lanes = story.lanes;
  const H = laneTop + Math.max(lanes.length, 1) * gap + 10;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("height", H);
  const span = W - left - right;
  const X = (pos) => left + (Math.min(Math.max(pos, 0), story.length) / story.length) * span;
  const laneY = (lane) => laneTop + lane.index * gap;
  const picked = selection?.kind === "mark" ? selection.id : null;
  const focus = selection?.kind === "entity" ? selection.name : null;
  const touches = (m) => !focus || m.entities.includes(focus);
  const cls = (m, base) =>
    [base, seenBy(m, cutoff) ? "" : "future", touches(m) ? "" : "dim", m.id === picked ? "picked" : ""]
      .filter(Boolean)
      .join(" ");

  // 눈금: 구간 번호 또는 회차 이름
  const tickLayer = el("g", { class: "tick" }, svg);
  for (const t of ticks) {
    const x = X(t.pos);
    el("line", { x1: x, x2: x, y1: top + 6, y2: H - 4 }, tickLayer);
    const label = el("text", { x: x + 3, y: top }, tickLayer);
    label.textContent = t.label;
  }

  // 사건 리듬: 모든 사건을 한 줄에 찍어 이야기의 밀도를 본다.
  const rhythm = el("g", {}, svg);
  const rl = el("text", { x: 16, y: rhythmY + 4, class: "rhythm-label" }, rhythm);
  rl.textContent = "사건 흐름";
  el("line", { x1: left, x2: W - right, y1: rhythmY, y2: rhythmY, class: "lane-track" }, rhythm);
  for (const m of story.marks) {
    if (m.kind !== "event") continue;
    const x = X(m.start);
    const recall = m.mode === "회상" || m.mode === "예상";
    el("line", { x1: x, x2: x, y1: rhythmY - 9, y2: rhythmY + 9, class: cls(m, recall ? "rhythm recall" : "rhythm"), "data-mark": m.id }, rhythm);
    el("rect", { x: x - 5, y: rhythmY - 12, width: 10, height: 24, class: "hit", "data-mark": m.id }, rhythm);
  }

  if (!lanes.length) return { height: H };

  // 노선
  const laneLayer = el("g", {}, svg);
  for (const lane of lanes) {
    const y = laneY(lane);
    el("line", { x1: left, x2: W - right, y1: y, y2: y, class: "lane-track" }, laneLayer);
    const x1 = X(lane.first), x2 = X(lane.last);
    const dim = focus && focus !== lane.name ? " dim" : "";
    const seenEnd = Math.min(x2, X(cutoff));
    if (lane.first < cutoff) {
      el("line", { x1, x2: Math.max(seenEnd, x1 + 0.1), y1: y, y2: y, class: "lane-line" + dim, stroke: lane.color }, laneLayer);
    }
    if (lane.last > cutoff) {
      el("line", { x1: Math.max(x1, seenEnd), x2, y1: y, y2: y, class: "lane-line future" + dim, stroke: lane.color }, laneLayer);
    }
    el("circle", { cx: 26, cy: y, r: 6, class: "lane-swatch", fill: lane.color }, laneLayer);
    const name = el("text", { x: 40, y: y + 5, class: "lane-name" + dim, "data-entity": lane.name, tabindex: 0, role: "button" }, laneLayer);
    name.textContent = lane.name.length > 9 ? lane.name.slice(0, 8) + "…" : lane.name;
    if (lane.name.length > 9) el("title", {}, name).textContent = lane.name;
  }

  // 관계: 두 노선을 잇는 곡선
  const relLayer = el("g", {}, svg);
  for (const m of story.marks) {
    if (m.kind !== "relation") continue;
    const a = story.laneOf.get(m.from), b = story.laneOf.get(m.to);
    if (!a || !b || a === b) continue;
    const x = X(m.start), ya = laneY(a), yb = laneY(b);
    const d = `M${x - 10} ${ya} C ${x + 4} ${ya}, ${x - 4} ${yb}, ${x + 10} ${yb}`;
    el("path", { d, class: cls(m, "rel-arc"), "data-mark": m.id }, relLayer);
  }

  // 사건: 참여한 노선을 하나의 역으로 묶는다.
  const eventLayer = el("g", {}, svg);
  for (const m of story.marks) {
    if (m.kind !== "event") continue;
    const ys = m.entities.map((n) => story.laneOf.get(n)).filter(Boolean).map(laneY);
    if (!ys.length) continue;
    const x = X(m.start);
    const y1 = Math.min(...ys) - 10, y2 = Math.max(...ys) + 10;
    const mode = m.mode === "회상" ? " recall" : m.mode === "예상" ? " expect" : "";
    el("rect", { x: x - 5, y: y1, width: 10, height: y2 - y1, rx: 5, class: cls(m, "interchange" + mode), "data-mark": m.id }, eventLayer);
  }

  // 상태 변화: 노선 위의 역
  const stateLayer = el("g", {}, svg);
  for (const m of story.marks) {
    if (m.kind !== "state") continue;
    const lane = story.laneOf.get(m.entities[0]);
    if (!lane) continue;
    el("circle", { cx: X(m.start), cy: laneY(lane), r: 5, class: cls(m, "station"), stroke: lane.color, "data-mark": m.id }, stateLayer);
  }

  // 여기까지 쓴 원고
  if (cutoff < story.length) {
    const x = X(cutoff);
    el("line", { x1: x, x2: x, y1: top + 6, y2: H - 4, class: "cut-line" }, svg);
    const t = el("text", { x: Math.min(x + 6, W - right - 50), y: rhythmY - 18, class: "cut-label" }, svg);
    t.textContent = "여기까지";
  }
  return { height: H, xToPos: (px) => ((px - left) / span) * story.length };
}
