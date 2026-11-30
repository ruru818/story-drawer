// 관계 성좌도: 진행 위치까지 확인된 관계만으로 대상들을 잇는다.
import { constellation, layoutGraph } from "./story-model.mjs";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};

export function drawSky(svg, story, { cutoff, focus, width, height = 440 }) {
  svg.replaceChildren();
  const W = Math.max(320, Math.round(width));
  svg.setAttribute("viewBox", `0 0 ${W} ${height}`);
  const { nodes, edges, isolated } = constellation(story, cutoff);
  if (!nodes.length) {
    const t = el("text", { x: W / 2, y: height / 2, "text-anchor": "middle", fill: "#7d8696", "font-size": 14 }, svg);
    t.textContent = "이 지점까지는 관계가 확인되지 않았습니다.";
    return { nodes, edges, isolated };
  }
  const pos = layoutGraph(nodes, edges, W, height, { pad: 70 });
  const edgeLayer = el("g", {}, svg);
  for (const e of edges) {
    const a = pos.get(e.a), b = pos.get(e.b);
    const on = focus && (e.a === focus || e.b === focus);
    const line = el("line", {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      class: "sky-edge" + (on ? " on" : ""),
      "stroke-width": 1.2 + Math.log2(1 + e.marks.length) * 1.4,
      "data-edge": e.key,
    }, edgeLayer);
    el("title", {}, line).textContent = `${e.a} — ${e.b}: ${e.types.map(([t, n]) => `${t} ${n}`).join(", ")}`;
  }
  const nodeLayer = el("g", {}, svg);
  for (const n of nodes) {
    const p = pos.get(n.name);
    const g = el("g", { class: "sky-node" + (n.name === focus ? " on" : ""), "data-entity": n.name, tabindex: 0, role: "button" }, nodeLayer);
    const r = 5 + Math.sqrt(n.weight) * 2.1;
    el("circle", { cx: p.x, cy: p.y, r, fill: n.color ?? "#9aa3b2" }, g);
    const label = el("text", { x: p.x, y: p.y + r + 15, "text-anchor": "middle" }, g);
    label.textContent = n.name.length > 10 ? n.name.slice(0, 9) + "…" : n.name;
    if (n.name.length > 10) el("title", {}, g).textContent = n.name;
  }
  return { nodes, edges, isolated };
}
