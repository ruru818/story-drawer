// 서사 분석 결과(구간별 인물·상태·사건·관계)를 이야기 노선도와 관계 성좌도가 쓰는 모양으로 바꾼다.
// 화면 코드와 분리된 순수 함수만 둔다. 모든 위치는 원고 전체 기준 유니코드 문자 위치다.

export const PALETTE = [
  "#2457C5", // 파랑
  "#E0701A", // 주황
  "#1E9466", // 초록
  "#C2307E", // 자홍
  "#6E4FC4", // 보라
  "#A98400", // 황토
  "#14879E", // 청록
  "#8A4F2C", // 갈색
];

// 대명사만으로는 같은 대상인지 알 수 없어 노선을 만들지 않는다.
export const PRONOUNS = new Set([
  "그", "그녀", "그이", "그들", "나", "너", "저", "이", "우리", "자기", "당신", "누구",
]);

const usable = (a) =>
  a && Number.isInteger(a.start) && Number.isInteger(a.end) && a.end > a.start && typeof a.quote === "string";

// merges: { "그의 아내": "김 첨지의 아내" }처럼 작가가 같은 대상이라고 묶은 이름.
export function canonicalName(raw, merges = {}) {
  let name = String(raw ?? "").trim();
  for (let hop = 0; hop < 8 && Object.hasOwn(merges, name) && merges[name] !== name; hop++) name = merges[name];
  return name;
}

export function buildStory(rows, length, { maxLanes = 8, merges = {} } = {}) {
  const byName = new Map();
  const entity = (raw, type = "") => {
    const original = String(raw ?? "").trim();
    const name = canonicalName(original, merges);
    if (!name) return null;
    let e = byName.get(name);
    if (!e) {
      e = { name, type: "", aliases: new Set(), marks: [], first: Infinity, last: -Infinity };
      byName.set(name, e);
    }
    if (original !== name) e.aliases.add(original);
    if (type && !e.type) e.type = type;
    return e;
  };
  const marks = [];
  const add = (mark) => {
    const names = [...new Set(mark.entities.map((n) => entity(n)?.name).filter(Boolean))];
    if (!names.length) return;
    mark.entities = names;
    mark.id = `m${marks.length}`;
    marks.push(mark);
    for (const name of names) {
      const e = byName.get(name);
      e.marks.push(mark);
      e.first = Math.min(e.first, mark.start);
      e.last = Math.max(e.last, mark.end);
    }
  };

  for (const row of rows ?? []) {
    const result = row?.result ?? {};
    for (const item of result.entities ?? []) {
      const e = entity(item.name, item.type);
      if (!e) continue;
      for (const a of item.aliases ?? []) if (a && a !== e.name) e.aliases.add(a);
      for (const s of item.states ?? []) {
        if (!usable(s)) continue;
        add({
          kind: "state", start: s.start, end: s.end, quote: s.quote, ordinal: s.ordinal ?? row.ordinal,
          entities: [e.name], label: s.attribute || "상태", detail: s.value || "", source: s.source || "",
        });
      }
    }
    for (const ev of result.events ?? []) {
      if (!usable(ev)) continue;
      add({
        kind: "event", start: ev.start, end: ev.end, quote: ev.quote, ordinal: ev.ordinal ?? row.ordinal,
        entities: ev.participants ?? [], label: ev.title || "사건", detail: [ev.place, ev.time].filter(Boolean).join(", "),
        mode: ev.temporal_mode || "불명",
      });
    }
    for (const rel of result.relations ?? []) {
      for (const ev of rel.evidence ?? []) {
        if (!usable(ev)) continue;
        add({
          kind: "relation", start: ev.start, end: ev.end, quote: ev.quote, ordinal: ev.ordinal ?? row.ordinal,
          entities: [rel.source, rel.target], label: rel.type || "관계", detail: ev.predicate || "",
          from: canonicalName(rel.source, merges), to: canonicalName(rel.target, merges),
        });
      }
    }
  }

  marks.sort((a, b) => a.start - b.start || a.end - b.end);
  const entities = [...byName.values()]
    .filter((e) => e.marks.length)
    .map((e) => ({ ...e, aliases: [...e.aliases], weight: e.marks.length }))
    .sort((a, b) => b.weight - a.weight || a.first - b.first || a.name.localeCompare(b.name, "ko"));
  for (const e of entities) e.marks.sort((a, b) => a.start - b.start);

  const lanes = entities
    .filter((e) => !PRONOUNS.has(e.name))
    .slice(0, maxLanes)
    .sort((a, b) => a.first - b.first || b.weight - a.weight)
    .map((e, index) => ({ ...e, index, color: PALETTE[index % PALETTE.length] }));
  const laneOf = new Map(lanes.map((l) => [l.name, l]));

  return {
    length: Math.max(length || 0, ...marks.map((m) => m.end), 1),
    marks,
    entities,
    lanes,
    laneOf,
    counts: {
      states: marks.filter((m) => m.kind === "state").length,
      events: marks.filter((m) => m.kind === "event").length,
      relations: marks.filter((m) => m.kind === "relation").length,
    },
  };
}

// 원고의 cutoff 위치까지 쓴 내용에서 확인되는 표시만 남긴다.
export const seenBy = (mark, cutoff) => mark.start < cutoff;

// 관계 성좌도: 노드 = 대상, 선 = 같은 쌍의 관계 근거를 모은 것.
export function constellation(story, cutoff = Infinity, { maxNodes = 18 } = {}) {
  const pairs = new Map();
  for (const m of story.marks) {
    if (m.kind !== "relation" || !seenBy(m, cutoff) || !m.from || !m.to || m.from === m.to) continue;
    const [a, b] = [m.from, m.to].sort((x, y) => x.localeCompare(y, "ko"));
    const key = `${a}\u0000${b}`;
    let p = pairs.get(key);
    if (!p) pairs.set(key, (p = { key, a, b, types: new Map(), marks: [] }));
    p.marks.push(m);
    p.types.set(m.label, (p.types.get(m.label) ?? 0) + 1);
  }
  const weight = new Map();
  for (const e of story.entities) {
    const seen = e.marks.filter((m) => seenBy(m, cutoff)).length;
    if (seen && !PRONOUNS.has(e.name)) weight.set(e.name, seen);
  }
  const ranked = [...weight.entries()].sort((x, y) => y[1] - x[1]).slice(0, maxNodes).map(([n]) => n);
  const keep = new Set(ranked);
  const edges = [...pairs.values()]
    .filter((p) => keep.has(p.a) && keep.has(p.b))
    .map((p) => ({ ...p, types: [...p.types.entries()].sort((x, y) => y[1] - x[1]) }));
  const all = ranked.map((name) => ({
    name,
    weight: weight.get(name),
    color: story.laneOf.get(name)?.color ?? null,
    degree: edges.filter((e) => e.a === name || e.b === name).length,
  }));
  // 관계로 이어지지 않은 대상은 성좌에서 빼고 수만 알린다.
  const nodes = all.filter((n) => n.degree > 0);
  return { nodes, edges, isolated: all.length - nodes.length };
}

// 결정적 Fruchterman-Reingold 배치. 같은 입력이면 같은 그림이 나온다.
export function layoutGraph(nodes, edges, width, height, { iterations = 320, pad = 56 } = {}) {
  const n = nodes.length;
  const pos = new Map();
  if (!n) return pos;
  const cx = width / 2, cy = height / 2;
  const r0 = Math.min(width, height) / 2 - pad;
  nodes.forEach((node, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    const ring = i === 0 ? 0 : r0 * (0.55 + 0.45 * ((i % 3) / 2));
    pos.set(node.name, { x: cx + ring * Math.cos(angle), y: cy + ring * Math.sin(angle) });
  });
  if (n === 1) return pos;
  const k = Math.sqrt(((width - 2 * pad) * (height - 2 * pad)) / n) * 0.62;
  let temp = Math.min(width, height) / 8;
  for (let it = 0; it < iterations; it++) {
    const disp = new Map(nodes.map((node) => [node.name, { x: 0, y: 0 }]));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos.get(nodes[i].name), b = pos.get(nodes[j].name);
        let dx = a.x - b.x, dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = 0.01 * (i - j); dy = 0.01; d = Math.hypot(dx, dy); }
        const f = (k * k) / d;
        const da = disp.get(nodes[i].name), db = disp.get(nodes[j].name);
        da.x += (dx / d) * f; da.y += (dy / d) * f;
        db.x -= (dx / d) * f; db.y -= (dy / d) * f;
      }
    }
    for (const e of edges) {
      const a = pos.get(e.a), b = pos.get(e.b);
      if (!a || !b) continue;
      const dx = a.x - b.x, dy = a.y - b.y;
      const d = Math.max(Math.hypot(dx, dy), 0.01);
      const f = ((d * d) / k) * (1 + Math.log2(e.marks.length));
      const da = disp.get(e.a), db = disp.get(e.b);
      da.x -= (dx / d) * f; da.y -= (dy / d) * f;
      db.x += (dx / d) * f; db.y += (dy / d) * f;
    }
    for (const node of nodes) {
      const p = pos.get(node.name), d = disp.get(node.name);
      // 연결이 없는 대상도 화면 밖으로 밀려나지 않게 가운데로 약하게 당긴다.
      d.x += (cx - p.x) * 0.012 * k;
      d.y += (cy - p.y) * 0.012 * k;
      const len = Math.max(Math.hypot(d.x, d.y), 0.01);
      p.x += (d.x / len) * Math.min(len, temp);
      p.y += (d.y / len) * Math.min(len, temp);
      p.x = Math.min(width - pad, Math.max(pad, p.x));
      p.y = Math.min(height - pad, Math.max(pad, p.y));
    }
    temp *= 0.985;
  }
  return pos;
}

// 원고 눈금: 회차 제목이 있으면 회차, 없으면 400토큰 구간 번호.
export function ticks(layout, length, { max = 24 } = {}) {
  const rows = (layout ?? []).map(([start, , section], i) => ({ start, section: section || "", i }));
  if (!rows.length) return [];
  const named = rows.some((r) => r.section);
  let out;
  if (named) {
    out = [];
    let last = null;
    for (const r of rows) {
      if (r.section !== last) out.push({ pos: r.start, label: r.section });
      last = r.section;
    }
  } else {
    out = rows.map((r) => ({ pos: r.start, label: String(r.i + 1) }));
  }
  if (out.length > max) {
    const step = Math.ceil(out.length / max);
    out = out.filter((_, i) => i % step === 0);
  }
  return out.filter((t) => t.pos <= length);
}

// 화면에 강조할 원문 범위.
export function rangesFor(story, selection) {
  if (!selection) return [];
  if (selection.kind === "mark") {
    const m = story.marks.find((x) => x.id === selection.id);
    return m ? [{ start: m.start, end: m.end, id: m.id }] : [];
  }
  if (selection.kind === "entity") {
    const e = story.entities.find((x) => x.name === selection.name);
    return e ? e.marks.map((m) => ({ start: m.start, end: m.end, id: m.id })) : [];
  }
  if (selection.kind === "range") return [{ start: selection.start, end: selection.end, id: selection.id }];
  return [];
}

// 겹치는 강조 범위를 합쳐 한 번에 칠할 수 있게 한다.
export function mergeRanges(ranges) {
  const sorted = ranges.filter((r) => r.end > r.start).sort((a, b) => a.start - b.start);
  const out = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r.start <= last.end) {
      last.end = Math.max(last.end, r.end);
      last.ids.push(r.id);
    } else out.push({ start: r.start, end: r.end, ids: [r.id] });
  }
  return out;
}
