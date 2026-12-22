// "Create with AI": the instructions an AI needs, and a strict reader for its answer.
// The answer is untrusted text. Every label is rebuilt from known fields only; nothing is copied over as is.

export const LIMITS = { chars: 5_000_000, labels: 200, lines: 12, text: 120, qr: 400, img: 400_000 };
const START = "Create labels for my label printer";
const ENUM = {
  fit: ["fill", "same", "fixed"], align: ["left", "center", "right", "justify"], valign: ["even", "top", "middle", "bottom"],
  frame: ["none", "thin", "thick", "round"], list: ["none", "dot", "dash", "number", "check"], turn: [0, 90, 270],
  type: ["text", "code", "rule"], side: ["none", "icon", "qr", "image"], pos: ["left", "right"], shape: ["none", "warn", "ban", "must", "ghs", "square"],
};
const NUMBER = { len: [10, 200], margin: [0, 6], gap: [0, 24], fixed: [12, 110] };
const YESNO = ["bold", "italic", "upper", "invert", "flag", "heading", "only"];
const EXPORTED = ["id", "name", "tape", "autoLen", "set"]; // in every export; set by the app, so dropped without comment

/* ---------- instructions ---------- */
export function instructions(wish, { len, tape, icons, fonts }) {
  const wide = Math.max(8, Math.round((len - 2.5) * 0.75)), beside = Math.max(6, Math.round(wide * 0.6));
  return `${START}, as JSON for the app LabelNook.

WHAT I WANT
${wish.trim() || "I haven't said yet. Ask me which labels I need before you write any JSON."}

THE LABEL
- ${len} x ${tape} mm, black on white, no grey, 203 dpi. About ${Math.max(5, len - 2.5)} x 11 mm of it can be printed.
- Text resizes itself to fit, so short text prints large. Text under 2 mm tall is hard to read.
- Aim for 1 to 3 lines, with up to about ${wide} characters each, or ${beside} next to an icon. Shorten or split anything longer.
- Make one label per item. Write the labels in the language I used above.

ANSWER
Reply with one JSON code block and nothing else. No comments and no trailing commas:
{"set": "Short name for this group", "labels": [ ...one object per label, at most ${LIMITS.labels}... ]}

LABEL FIELDS (only "lines" is required; leave out what you don't need)
- "lines": array, top to bottom. Each line is one of:
  {"type": "text", "text": "M3 x 20", "size": 3, "bold": true, "align": "left"}
    size is relative, a whole number from 0 (tiny) to 6 (huge). 3 is normal; use 2 for a second line. bold and align are optional.
  {"type": "code", "text": "BOX001"}  a Code 128 barcode, up to about 12 plain characters, no accents
  {"type": "rule"}  a divider line
- In text: "Left||Right" puts the second part at the right edge. A trailing "__" draws a line to write on. {date} prints today's date and {date+90} the date 90 days from now.
- "side": something next to the text, one of:
  {"type": "icon", "icon": "nut", "pos": "left", "shape": "none", "scale": 1}
    shape turns the icon into a sign: "warn" (triangle), "ban" (crossed circle), "must" (solid disc), "ghs" (diamond) or "square". scale is 0.4 to 1.
  {"type": "qr", "qr": "https://example.com", "pos": "right"}  keep the content short
- "align": "center" (default), "left", "right" or "justify"
- "valign": "even" (default), "top", "middle" or "bottom"
- "fit": "fill" (default, each line as large as possible), "same" (all lines equally large) or "fixed" (use "fixed": 12 to 110, the text height in dots, for a matching set)
- "list": "none" (default), "dot", "dash", "number" or "check". "heading": true keeps the first line out of the list.
- "frame": "none" (default), "thin", "thick" or "round"
- "invert": true for white on black, "upper": true for capitals, "italic": true, "bold": false for lighter text
- "turn": 0 (default), 90 or 270 to turn the text
- "flag": true prints the same text on both halves, to fold around a cable
- "font": ${fonts.map((f) => `"${f}"`).join(", ")}
- "len": label length in mm. Leave it out, because my labels are ${len} mm long.

ICONS
Use one of these names: ${icons.join(", ")}.
If none fits, use "mdi:" plus the name of a Material Design Icon, such as "mdi:guitar-electric".

EXAMPLE
${JSON.stringify(EXAMPLE, null, 1)}
`;
}
export const EXAMPLE = { set: "Workshop", labels: [
  { lines: [{ type: "text", text: "M3 x 20" }, { type: "text", text: "Countersunk", size: 2 }], side: { type: "icon", icon: "screw countersunk" } },
  { align: "left", lines: [{ type: "text", text: "Resistors" }, { type: "text", text: "10 kOhm||1 %", size: 2 }], side: { type: "icon", icon: "resistor", pos: "right", scale: 0.6 } },
] };

/* ---------- finding the JSON ---------- */
/** End of the bracketed block starting at i, or -1 if it never closes. */
function blockEnd(s, i) {
  let depth = 0, quoted = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (quoted) { if (c === "\\") j++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return j + 1;
  }
  return -1;
}
function tryParse(s) {
  // Small slips that AIs and chat apps make: trailing commas and curly quotes.
  const comma = (t) => t.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, (m) => (m === "," ? "" : m));
  let first;
  for (const f of [(t) => t, comma, (t) => comma(t.replace(/[\u201c\u201d\u201e]/g, '"').replace(/\u00a0/g, " "))]) {
    try { return { value: JSON.parse(f(s)) }; } catch (e) { first ??= e; }
  }
  return { error: first };
}
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isLabel = (v) => isObj(v) && (Array.isArray(v.lines) || isObj(v.side));
function labelsIn(v) {
  if (isObj(v) && Array.isArray(v.labels)) return { set: v.set, labels: v.labels };
  if (isLabel(v)) return { labels: [v] };
  if (Array.isArray(v) && v.some(isLabel)) return { labels: v };
  return null;
}
function findLabels(raw) {
  const out = { set: undefined, labels: [], cut: false, broken: null };
  let i = 0;
  for (let tries = 0; tries < 2000; tries++) {
    const next = raw.slice(i).search(/[{[]/);
    if (next < 0) break;
    i += next;
    const end = blockEnd(raw, i);
    if (end < 0) { // cut off: step inside and keep the labels that are complete
      if (/^[{[]\s*["{[]/.test(raw.slice(i, i + 40))) out.cut = true;
      if (tries > 50 && !out.labels.length) break;
      i++; continue;
    }
    const block = raw.slice(i, end), { value, error } = tryParse(block);
    if (error) { if (/"(labels|lines|side)"/.test(block)) out.broken ??= String(error.message); i = end; continue; }
    const found = labelsIn(value);
    if (found) { out.set ??= found.set; for (const l of found.labels) out.labels.push(l); }
    i = end;
  }
  if (out.cut) { const m = raw.match(/"set"\s*:\s*"([^"\\]{1,80})"/); out.set ??= m?.[1]; }
  return out;
}

/* ---------- checking ---------- */
const quote = (v) => { const s = (typeof v === "string" ? v : JSON.stringify(v)) ?? "nothing"; return `"${clean(s).slice(0, 40)}"`; };
/** No control or invisible direction characters: they could make a label look different from what it says. */
const clean = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ");

function readLabel(src, opt, say) {
  if (!isObj(src)) { say("This isn't a label object."); return null; }
  const out = { lines: [] }, has = (k) => Object.hasOwn(src, k) && src[k] != null;
  const pick = (from, key, list, where = key) => {
    if (from[key] == null) return undefined;
    const v = typeof list[0] === "number" ? Number(from[key]) : String(from[key]).toLowerCase();
    if (list.includes(v)) return v;
    say(`${where} can't be ${quote(from[key])}. Use ${list.join(", ")}.`); return undefined;
  };
  const within = (v, [lo, hi], where) => {
    if ((typeof v !== "number" && typeof v !== "string") || v === "" || !Number.isFinite(+v)) { say(`${where} must be a number, not ${quote(v)}.`); return undefined; }
    if (+v < lo || +v > hi) say(`${where} must be from ${lo} to ${hi}, not ${+v}.`);
    return Math.max(lo, Math.min(hi, +v));
  };
  const set = (o, k, v) => { if (v !== undefined) o[k] = v; };

  for (const k of ["fit", "align", "valign", "frame", "list", "turn"]) if (has(k)) set(out, k, pick(src, k, ENUM[k]));
  for (const k in NUMBER) if (has(k)) set(out, k, within(src[k], NUMBER[k], k));
  for (const k of YESNO) if (has(k)) { if (typeof src[k] === "boolean") out[k] = src[k]; else say(`${k} must be true or false.`); }
  if (has("font")) { const f = opt.fonts.find((x) => x.toLowerCase() === String(src.font).toLowerCase()); f ? (out.font = f) : say(`The font ${quote(src.font)} isn't available.`); }
  if (out.turn && out.flag) { out.flag = false; say("flag doesn't work with turned text."); }
  const known = [...Object.keys(NUMBER), ...YESNO, ...EXPORTED, "fit", "align", "valign", "frame", "list", "turn", "font", "lines", "side"];
  const extra = Object.keys(src).filter((k) => !known.includes(k));
  if (extra.length) say(`Unknown field ${extra.slice(0, 3).map(quote).join(", ")} was ignored.`);

  // Lines
  const lines = has("lines") ? src.lines : [];
  if (!Array.isArray(lines)) say('"lines" must be an array.');
  else for (const raw of lines) {
    const l = typeof raw === "string" || typeof raw === "number" ? { text: raw } : raw;
    if (!isObj(l)) { say("A line isn't an object."); continue; }
    const type = l.type == null ? "text" : pick(l, "type", ENUM.type, "line type");
    if (!type) continue;
    const base = { type };
    if (l.size != null) set(base, "size", within(l.size, [0, 6], "size"));
    if (base.size != null) base.size = Math.round(base.size);
    if (typeof l.bold === "boolean") base.bold = l.bold;
    if (l.align != null) set(base, "align", pick(l, "align", ENUM.align, "line align"));
    if (type === "rule") { out.lines.push({ ...base, text: "" }); continue; }
    if (typeof l.text !== "string" && typeof l.text !== "number") { say("A line has no text."); continue; }
    for (const part of type === "code" ? [String(l.text)] : String(l.text).split(/\r?\n/)) {
      const t = clean(part);
      if (t.length > LIMITS.text) say(`${quote(t)} is too long and was cut to ${LIMITS.text} characters.`);
      out.lines.push({ ...base, text: t.slice(0, LIMITS.text) });
    }
  }
  if (out.lines.length > LIMITS.lines) { out.lines.length = LIMITS.lines; say(`Only the first ${LIMITS.lines} lines were kept.`); }

  // Icon, QR code or picture
  if (has("side")) {
    const s = src.side, type = isObj(s) ? pick(s, "type", ENUM.side, "side type") : say('"side" must be an object.');
    if (type && type !== "none") {
      const side = { type };
      if (s.pos != null) set(side, "pos", pick(s, "pos", ENUM.pos, "side pos"));
      if (s.scale != null) set(side, "scale", within(s.scale, [0.4, 1], "scale"));
      let ok = false;
      if (type === "icon") {
        if (s.shape != null) set(side, "shape", pick(s, "shape", ENUM.shape, "shape"));
        const name = typeof s.icon === "string" ? s.icon.trim().toLowerCase() : "", best = name && opt.findIcon(name);
        if (best) { side.icon = best; ok = true; if (best !== name && best !== "mdi:" + name) say(`There is no icon ${quote(name)}, so ${quote(best)} is used.`); }
        else say(`There is no icon ${quote(s.icon)}.`);
      }
      if (type === "qr") {
        const t = typeof s.qr === "string" ? clean(s.qr).trim() : "";
        if (!t) say("The QR code has no content.");
        else if (t.length > LIMITS.qr) say(`The QR code content is longer than ${LIMITS.qr} characters.`);
        else { side.qr = t; ok = true; }
      }
      if (type === "image") { // only pictures that are inside the text, never a web address
        if (typeof s.img === "string" && s.img.length <= LIMITS.img && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s.img)) { side.img = s.img; side.photo = s.photo === true; if (typeof s.cover === "boolean") side.cover = s.cover; for (const [k, r] of [["zoom", [0.2, 4]], ["x", [0, 1]], ["y", [0, 1]]]) if (s[k] != null) set(side, k, within(s[k], r, k)); if (s.bright != null) set(side, "bright", within(s.bright, [-50, 50], "bright")); ok = true; }
        else say("Pictures can't be loaded from an answer. Use an icon instead.");
      }
      if (ok) out.side = side;
    }
  }
  if (out.only && !out.side) out.only = false;
  if (!out.side && !out.lines.some((l) => l.type !== "rule" && l.text.trim())) { say("There is nothing to print on this label."); return null; }
  if (!out.lines.length) out.lines.push({ type: "text", text: "" });
  out.len ??= opt.len;
  return out;
}

/**
 * Reads an AI's answer. Returns { set, items: [{ n, label, issues }], error, problems }.
 * label is null when it can't be used; issues are things that were changed or left out.
 */
export function readAnswer(raw, opt) {
  const fail = (error, problems = []) => ({ set: "", items: [], error, problems });
  if (!raw.trim()) return fail("");
  if (raw.length > LIMITS.chars) return fail("That's too much text to read.");
  if (raw.trimStart().startsWith(START)) return fail("These are the instructions. Send them to your AI first, then paste its answer here.");
  const found = findLabels(raw);
  if (!found.labels.length) {
    if (found.cut) return fail("The answer is cut off before the first label is complete. Copy all of it, or ask for fewer labels.", ["Your JSON was cut off. Send it again in full, or with fewer labels."]);
    if (found.broken) return fail("The JSON in this answer has a mistake in it.", [`Your JSON can't be read: ${clean(found.broken).slice(0, 160)}`]);
    return fail("There are no labels in this text. Paste the AI's whole answer, including the part in { }.", ['I found no labels in your answer. Reply with one JSON object like {"set": "...", "labels": [...]}.']);
  }
  const problems = [];
  if (found.cut) problems.push("The answer was cut off, so labels at the end are missing.");
  if (found.broken) problems.push("Part of the JSON couldn't be read and was left out.");
  if (found.labels.length > LIMITS.labels) problems.push(`There are ${found.labels.length} labels, but only the first ${LIMITS.labels} can be read at once.`);
  const items = found.labels.slice(0, LIMITS.labels).map((l, i) => {
    const issues = [], label = readLabel(l, opt, (t) => { if (!issues.includes(t)) issues.push(t); });
    return { n: i + 1, label, issues };
  });
  const set = typeof found.set === "string" ? clean(found.set).trim().slice(0, 40) : "";
  return { set, items, error: "", problems };
}

/** Text to send back to the AI so it can correct its answer. */
export const fixRequest = (list) => `Some of the labels need fixing. Please correct these problems and reply with the complete JSON again, in one code block, with all labels:\n\n${list.map((t) => `- ${t}`).join("\n")}\n`;
