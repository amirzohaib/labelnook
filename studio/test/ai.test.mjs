import test from "node:test"; import assert from "node:assert/strict";
import { readAnswer, instructions, fixRequest, EXAMPLE, LIMITS } from "../src/ai.js";
const opt = { len: 30, tape: 14, fonts: ["Barlow"], icons: ["nut"], findIcon: (n) => (n === "nut" || n === "screw countersunk" || n === "resistor" ? n : n === "bolt" ? "nut" : null) };
const read = (x) => readAnswer(typeof x === "string" ? x : JSON.stringify(x), opt);
const one = (label) => read({ labels: [label] }).items[0];
const L = (text) => ({ lines: [{ type: "text", text }] });

test("reads its own example without complaints", () => {
  const r = read(EXAMPLE);
  assert.equal(r.set, "Workshop"); assert.equal(r.items.length, 2); assert.deepEqual(r.items.flatMap((i) => i.issues), []);
});
test("finds JSON inside a chatty answer with braces in the prose", () => {
  const r = read(`Sure! I used {date} and [1] as you asked.\n\`\`\`json\n${JSON.stringify(EXAMPLE)}\n\`\`\`\nAnything else? {smile}`);
  assert.equal(r.items.length, 2); assert.deepEqual(r.problems, []);
});
test("accepts one label, a bare array and several blocks", () => {
  assert.equal(read(L("a")).items.length, 1); assert.equal(read([L("a"), L("b")]).items.length, 2);
  assert.equal(read(`${JSON.stringify(L("a"))}\nand\n${JSON.stringify(L("b"))}`).items.length, 2);
});
test("repairs trailing commas and curly quotes, but not inside text", () => {
  assert.equal(read('{"labels":[{"lines":[{"text":"a,]"},]},]}').items[0].label.lines[0].text, "a,]");
  assert.equal(read("{“labels”:[{“lines”:[{“text”:“b”}]}]}").items[0].label.lines[0].text, "b");
});
test("keeps complete labels from a cut-off answer and says so", () => {
  const s = JSON.stringify({ set: "Cut", labels: [L("a"), L("b"), L("c")] }), r = read(s.slice(0, -14));
  assert.equal(r.items.length, 2); assert.equal(r.set, "Cut"); assert.match(r.problems[0], /cut off/);
});
test("explains when there is nothing to read", () => {
  assert.match(read("Sorry, I can't do that.").error, /no labels/);
  assert.match(read('{"labels":[{"lines":[{"text":a}]}]}').error, /mistake/);
  assert.match(read('{"labels":[{"lines":[').error, /cut off/);
  assert.match(read(instructions("x", opt)).error, /instructions/);
  assert.equal(read("  ").error, "");
});
test("drops unknown and dangerous fields", () => {
  const it = read('{"labels":[{"__proto__":{"x":1},"constructor":"y","onclick":"alert(1)","lines":[{"text":"a","html":"<b>"}]}]}').items[0];
  assert.deepEqual(it.label, { lines: [{ type: "text", text: "a" }], len: 30 }); assert.equal({}.x, undefined); assert.match(it.issues[0], /Unknown field/);
});
test("clamps numbers and rejects wrong values", () => {
  const it = one({ ...L("a"), len: 9999, margin: "wide", turn: 45, frame: "gold", font: 'x"; url(evil)', invert: "yes" });
  assert.deepEqual(it.label, { lines: [{ type: "text", text: "a" }], len: 200 }); assert.equal(it.issues.length, 6);
});
test("never loads pictures from the web", () => {
  for (const img of ["https://evil.example/x.png", "data:image/svg+xml;base64,AAAA", "javascript:alert(1)"]) {
    const it = one({ ...L("a"), side: { type: "image", img } }); assert.equal(it.label.side, undefined); assert.equal(it.issues.length, 1);
  }
  assert.ok(one({ ...L("a"), side: { type: "image", img: "data:image/png;base64,AAAA" } }).label.side);
});
test("icons: closest match is reported, unknown is dropped", () => {
  assert.equal(one({ ...L("a"), side: { type: "icon", icon: "bolt" } }).label.side.icon, "nut");
  const it = one({ ...L("a"), side: { type: "icon", icon: "constructor" } }); assert.equal(it.label.side, undefined); assert.match(it.issues[0], /no icon/);
});
test("text: line breaks become lines, control characters go, long text is cut", () => {
  assert.deepEqual(one(L("a\nb")).label.lines.map((l) => l.text), ["a", "b"]);
  assert.equal(one(L("a\u202eb\u0007")).label.lines[0].text, "a b ");
  assert.equal(one(L("x".repeat(500))).label.lines[0].text.length, LIMITS.text);
});
test("empty labels and too many labels are reported", () => {
  assert.equal(one({ lines: [] }).label, null); assert.equal(one("hi").label, null);
  const r = read({ labels: Array(LIMITS.labels + 5).fill(L("a")) }); assert.equal(r.items.length, LIMITS.labels); assert.equal(r.problems.length, 1);
});
test("hostile input stays fast", () => {
  const t = Date.now(); read("[".repeat(300000)); read('{"'.repeat(200000)); read("{}".repeat(300000)); assert.ok(Date.now() - t < 3000);
});
test("instructions carry the request and the label size", () => {
  const t = instructions("ten screws", { ...opt, len: 40 }); assert.match(t, /ten screws/); assert.match(t, /40 x 14 mm/); assert.match(fixRequest(["x"]), /- x/);
});
test("a picture-only label from an export is kept", () => {
  const it = one({ only: true, lines: [{ type: "text", text: "" }], side: { type: "image", img: "data:image/png;base64,AAAA", photo: true, cover: false, x: 0.2, zoom: 9, bright: 10 } });
  assert.equal(it.issues.length, 1); assert.equal(it.label.side.zoom, 4); assert.equal(it.label.only, true); assert.equal(it.label.side.cover, false); assert.equal(it.label.side.x, 0.2);
  assert.equal(one({ only: true, lines: [{ text: "a" }] }).label.only, false);
});
