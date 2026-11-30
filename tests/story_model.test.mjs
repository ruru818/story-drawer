import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildStory, canonicalName, constellation, layoutGraph, mergeRanges, rangesFor, seenBy, ticks,
} from "../web/story-model.mjs";

const sample = JSON.parse(readFileSync(new URL("../data/demo/lucky-analysis.json", import.meta.url)));
const source = readFileSync(new URL("../data/demo/lucky-half.txt", import.meta.url), "utf8");

test("every mark keeps its verified quote at its code-point position", () => {
  const story = buildStory(sample.rows, Array.from(source).length);
  const chars = Array.from(source);
  assert.equal(story.marks.length, 122);
  assert.deepEqual(story.counts, { states: 64, events: 31, relations: 27 });
  for (const m of story.marks) assert.equal(chars.slice(m.start, m.end).join(""), m.quote);
});

test("lanes skip pronouns, follow first appearance and take distinct colours", () => {
  const rows = [
    { ordinal: 0, result: { entities: [
      { name: "그", type: "인물", states: [{ start: 0, end: 1, quote: "a" }, { start: 2, end: 3, quote: "b" }, { start: 4, end: 5, quote: "c" }] },
      { name: "민서", type: "인물", states: [{ start: 10, end: 11, quote: "d" }] },
      { name: "열쇠", type: "사물", states: [{ start: 5, end: 6, quote: "e" }] },
    ], relations: [], events: [] } },
  ];
  const story = buildStory(rows, 20);
  assert.deepEqual(story.lanes.map((l) => l.name), ["열쇠", "민서"]);
  assert.notEqual(story.lanes[0].color, story.lanes[1].color);
});

test("merged names become one lane and remember their aliases", () => {
  const merges = { "그의 아내": "김 첨지의 아내", "앓는 이": "김 첨지의 아내" };
  const story = buildStory(sample.rows, 5085, { merges });
  const wife = story.lanes.find((l) => l.name === "김 첨지의 아내");
  assert.ok(wife);
  assert.deepEqual([...wife.aliases].sort(), ["그의 아내", "앓는 이"]);
  assert.ok(!story.entities.some((e) => e.name === "그의 아내"));
  assert.equal(canonicalName("앓는 이", merges), "김 첨지의 아내");
  assert.equal(canonicalName("a", { a: "b", b: "a" }), "a"); // 순환해도 멈춘다
});

test("events tie every named participant into one station", () => {
  const story = buildStory(sample.rows, 5085);
  const ev = story.marks.find((m) => m.kind === "event" && m.entities.length >= 2);
  for (const name of ev.entities) assert.ok(story.entities.find((e) => e.name === name).marks.includes(ev));
});

test("the constellation grows with the written part and drops isolated names", () => {
  const story = buildStory(sample.rows, 5085);
  const early = constellation(story, 600);
  const full = constellation(story);
  assert.ok(early.edges.length < full.edges.length);
  for (const e of early.edges) for (const m of e.marks) assert.ok(seenBy(m, 600));
  assert.ok(full.nodes.every((n) => n.degree > 0));
});

test("graph layout is deterministic and stays inside the frame", () => {
  const story = buildStory(sample.rows, 5085);
  const { nodes, edges } = constellation(story);
  const a = layoutGraph(nodes, edges, 500, 400);
  const b = layoutGraph(nodes, edges, 500, 400);
  assert.deepEqual([...a.entries()], [...b.entries()]);
  for (const p of a.values()) {
    assert.ok(p.x >= 56 && p.x <= 444 && p.y >= 56 && p.y <= 344);
  }
});

test("ticks use episode names when the manuscript has them", () => {
  const layout = [[0, 10, "<1편>"], [10, 20, "<1편>"], [20, 30, "<2편>"]];
  assert.deepEqual(ticks(layout, 30), [{ pos: 0, label: "<1편>" }, { pos: 20, label: "<2편>" }]);
  assert.equal(ticks(Array.from({ length: 100 }, (_, i) => [i, i + 1, ""]), 100, { max: 10 }).length, 10);
});

test("highlight ranges merge when quotes overlap", () => {
  assert.deepEqual(mergeRanges([{ start: 5, end: 9, id: "a" }, { start: 0, end: 6, id: "b" }, { start: 20, end: 22, id: "c" }]), [
    { start: 0, end: 9, ids: ["b", "a"] },
    { start: 20, end: 22, ids: ["c"] },
  ]);
  const story = buildStory(sample.rows, 5085);
  const name = story.lanes[0].name;
  assert.equal(rangesFor(story, { kind: "entity", name }).length, story.lanes[0].marks.length);
});
