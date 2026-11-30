// 원고 읽기 창. 서버의 위치는 유니코드 문자(code point) 기준이므로 단락마다 문자 위치를 기록한다.
import { mergeRanges } from "./story-model.mjs";

export function createReader(root, { onMarkClick } = {}) {
  let paragraphs = [];
  let painted = new Set();

  function load(source) {
    root.replaceChildren();
    paragraphs = [];
    painted = new Set();
    let cp = 0;
    for (const raw of source.split("\n")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const chars = Array.from(raw);
      if (line.trim()) {
        const p = document.createElement("p");
        p.textContent = line;
        root.append(p);
        paragraphs.push({ el: p, s: cp, e: cp + Array.from(line).length, text: line });
      }
      cp += chars.length + 1;
    }
    root.scrollTop = 0;
  }

  // 시작 위치가 cp 이하인 마지막 단락
  function find(cp) {
    let lo = 0, hi = paragraphs.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (paragraphs[mid].s <= cp) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function paint(ranges, { strong = null, className = "" } = {}) {
    for (const i of painted) paragraphs[i].el.textContent = paragraphs[i].text;
    painted = new Set();
    const merged = mergeRanges(ranges);
    const perPara = new Map();
    for (const r of merged) {
      let i = Math.max(find(r.start), 0);
      for (; i < paragraphs.length && paragraphs[i].s < r.end; i++) {
        const p = paragraphs[i];
        if (p.e <= r.start) continue;
        if (!perPara.has(i)) perPara.set(i, []);
        perPara.get(i).push({ start: Math.max(r.start, p.s) - p.s, end: Math.min(r.end, p.e) - p.s, ids: r.ids });
      }
    }
    let first = null;
    for (const [i, local] of perPara) {
      const p = paragraphs[i];
      const chars = Array.from(p.text);
      const frag = document.createDocumentFragment();
      let at = 0;
      for (const r of local) {
        if (r.start > at) frag.append(chars.slice(at, r.start).join(""));
        const m = document.createElement("mark");
        m.textContent = chars.slice(r.start, r.end).join("");
        m.dataset.ids = r.ids.filter(Boolean).join(" ");
        if (className) m.className = className;
        if (strong && r.ids.includes(strong)) m.classList.add("strong");
        frag.append(m);
        if (!first || (strong && r.ids.includes(strong) && !first.classList.contains("strong"))) first = m;
        at = r.end;
      }
      if (at < chars.length) frag.append(chars.slice(at).join(""));
      p.el.replaceChildren(frag);
      painted.add(i);
    }
    return first;
  }

  function reveal(node) {
    if (!node) return;
    const top = node.offsetTop - root.clientHeight / 2 + node.offsetHeight / 2;
    root.scrollTo({ top: Math.max(0, top) });
  }

  function search(word) {
    const hits = [];
    if (!word) return { hits, first: paint([]) };
    for (const p of paragraphs) {
      let from = 0, idx;
      while ((idx = p.text.indexOf(word, from)) >= 0 && hits.length < 300) {
        const s = p.s + Array.from(p.text.slice(0, idx)).length;
        hits.push({ start: s, end: s + Array.from(word).length, id: `find${hits.length}` });
        from = idx + word.length;
      }
    }
    const first = paint(hits, { className: "found" });
    reveal(first);
    return { hits, first };
  }

  // 선택한 문장의 원고 위치(문자 기준)
  function selectionRange() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !root.contains(sel.anchorNode)) return null;
    const text = sel.toString().trim();
    return text ? { text: text.slice(0, 600) } : null;
  }

  root.addEventListener("click", (event) => {
    const m = event.target.closest("mark");
    if (m?.dataset.ids) onMarkClick?.(m.dataset.ids.split(" "));
  });

  return { load, paint, reveal, search, selectionRange };
}
