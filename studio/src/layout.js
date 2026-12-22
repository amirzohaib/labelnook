// Turns a label description into a 1-bit bitmap, exactly as it will be printed.
import qrcode from "qrcode-generator";
import { code128b } from "../../web/src/utils/barcode";
import { iconPath } from "./icons.js";
import { sign } from "./sign.js";

export const DPMM = 8, H = 96;
// The D11s starts printing about 1.25 mm into a label, so that strip stays white. The layout keeps
// the same strip free at the far end, which keeps borders and centred text symmetrical.
let lead = 10;
// Centring the print across the label costs the same few rows at the top and bottom.
let trim = 3;
export const setPrintArea = (start, across) => { lead = start; trim = across; };
export const STEPS = [0.4, 0.55, 0.75, 1, 1.35, 1.8, 2.4];
export const newLine = (text = "", o = {}) => ({ id: Math.random().toString(36).slice(2, 9), type: "text", text, size: 3, bold: null, align: null, ...o });
export const newDoc = (o = {}) => ({
  name: "", len: 30, tape: 14, autoLen: false, margin: 1.5, flag: false,
  font: "Barlow Condensed", bold: true, italic: false, upper: false,
  fit: "fill", fixed: 32, gap: 6, align: "center", valign: "even", frame: "none", invert: false,
  turn: 0, list: "none", heading: false,
  only: false, // true: just the picture, icon or QR code; the lines are kept but not printed
  lines: [newLine("")],
  side: { type: "none", pos: "left", icon: "screw countersunk", shape: "none", qr: "", img: null, photo: true, scale: 1, cover: true, zoom: 1, x: 0.5, y: 0.5, bright: 0 },
  ...o,
});

qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)];
const scratch = document.createElement("canvas").getContext("2d");

/* ---------- placeholders ---------- */
export function fill(text, vars) {
  return text
    .replace(/\{date([+-]\d+)?\}/gi, (_, d) => { const t = new Date(); t.setDate(t.getDate() + (+d || 0)); return t.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit", year: "numeric" }); })
    .replace(/\{n\}/gi, (m) => vars.n ?? m)
    .replace(/\{(\d+)\}/g, (m, i) => (vars.cols ? vars.cols[i - 1] ?? "" : m));
}
export const hasColumns = (doc) => [...doc.lines.map((l) => l.text), doc.side.type === "qr" ? doc.side.qr : ""].some((t) => /\{\d+\}/.test(t));

/* ---------- measuring ---------- */
const fontOf = (doc, line, px) => `${doc.italic ? "italic " : ""}${(line.bold ?? doc.bold) ? 700 : 500} ${px}px "${doc.font}", "Barlow", sans-serif`;
function measure(doc, line, px) {
  scratch.font = fontOf(doc, line, px);
  let w = 0, up = 0, down = 0;
  const parts = line.parts.map((t) => {
    const m = scratch.measureText(t);
    up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
    const p = { t, l: m.actualBoundingBoxLeft, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight };
    w += p.w; return p;
  });
  if (parts.length > 1) w += px * 0.5;
  if (line.field) w += px * (line.str ? 2.4 : 2);
  const cap = scratch.measureText("H").actualBoundingBoxAscent;
  if (line.mark || line.field) up = Math.max(up, cap);
  const lead = line.mark ? markWidth(line, px) : 0; w += lead;
  if (line.field) down = Math.max(down, 3);
  return { px, w, up: Math.ceil(up), down: Math.ceil(down), h: Math.ceil(up) + Math.ceil(down), parts, lead, cap };
}
const markWidth = (line, px) => (line.mark === "number" ? Math.max(scratch.measureText("0.").width, scratch.measureText(line.no + ".").width) + px * 0.2 : px * (line.mark === "check" ? 0.95 : 0.55));

/** Find font sizes so every line fits the box, then space them. */
function layoutLines(doc, lines, W, boxH, edge, warn) {
  const k = (l) => STEPS[l.size];
  const gapMin = doc.gap, pad = doc.frame === "none" ? 1 : 0;
  for (const l of lines) {
    if (l.type === "text") l.max = W === Infinity ? 999 : (100 * W) / Math.max(1, measure(doc, l, 100).w) * 0.995;
    if (l.type === "code") {
      try { l.bars = code128b(l.str); } catch { l.bars = ""; }
      if (!l.bars || /[^\x20-\x7e]/.test(l.str)) { l.bars = ""; warn.push("Barcodes can only hold plain letters, digits and symbols (no umlauts)."); }
      l.mod = W === Infinity ? 2 : Math.min(3, Math.floor(W / Math.max(1, l.bars.length)));
      if (l.bars && l.mod < 1) { warn.push("The barcode is too long for this label."); l.bars = ""; }
      else if (l.bars && l.mod < 2) warn.push("The barcode bars are very thin and may not scan. Shorten it or use a longer label.");
    }
  }
  const uniform = Math.min(...lines.filter((l) => l.type === "text").map((l) => l.max / k(l)), 999);
  const at = (s) => lines.map((l) => {
    if (l.type === "rule") return { h: Math.max(1, Math.round(2 * k(l))), w: 0 };
    if (l.type === "code") return { h: Math.max(8, Math.round((doc.fit === "fixed" ? doc.fixed : s) * k(l) * 0.8)), w: l.bars.length * l.mod };
    let px = s * k(l);
    if (doc.fit === "fill") px = Math.min(px, l.max * Math.min(1, k(l)));
    if (doc.fit === "same") px = Math.min(s, uniform) * k(l);
    return { ...measure(doc, l, Math.max(4, px)), limited: doc.fit === "fill" && s * k(l) >= l.max };
  });
  const total = (m) => m.reduce((a, b) => a + b.h, 0) + gapMin * (m.length - 1) + 2 * pad;
  let m;
  if (doc.fit === "fixed") m = at(doc.fixed);
  else {
    let lo = 1, hi = 300;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; total(at(mid)) <= boxH ? (lo = mid) : (hi = mid); }
    m = at(lo);
  }
  const ink = m.reduce((a, b) => a + b.h, 0), n = m.length;
  if (total(m) > boxH + 1 || (W !== Infinity && m.some((x) => x.w > W + (doc.fit === "fixed" ? 1 : 3)))) warn.push("Some text is cut off. Pick a smaller size or let it fill the label.");
  else if (m.some((x) => x.px && x.px < 13)) warn.push("Some text is under 2 mm tall and may be hard to read. Split it over more lines.");

  // Vertical spacing. "even" makes the white gaps above, between and below equal on the physical
  // label, counting the strip at each edge that the print head can't reach.
  let gap = gapMin, y;
  if (doc.valign === "even") {
    const g = (boxH + 2 * edge - ink) / (n + 1);
    if (g >= edge + pad) { gap = g; y = g - edge; }
    else { y = pad; gap = n > 1 ? (boxH - 2 * pad - ink) / (n - 1) : 0; if (n === 1) y = (boxH - ink) / 2; }
  } else {
    const t = ink + gap * (n - 1);
    y = doc.valign === "top" ? pad : doc.valign === "bottom" ? boxH - pad - t : (boxH - t) / 2;
  }
  return m.map((x) => { const o = { ...x, y: Math.round(y) }; y += x.h + gap; return o; });
}

/* ---------- drawing ---------- */
function drawText(ctx, doc, line, m, x0, y0, W) {
  ctx.font = fontOf(doc, line, m.px);
  const base = y0 + m.y + m.up, align = line.align ?? (m.lead ? "left" : doc.align);
  const put = (p, x) => ctx.fillText(p.t, x + p.l, base);
  if (m.lead) { // bullets are drawn, not typed, so they look the same in every font
    const c = m.cap, X = Math.round(x0);
    if (line.mark === "dot") { ctx.beginPath(); ctx.arc(X + c * 0.24, base - c * 0.48, c * 0.22, 0, 7); ctx.fill(); }
    if (line.mark === "dash") ctx.fillRect(X, Math.round(base - c * 0.55), Math.round(c * 0.5), Math.max(2, Math.round(c * 0.14)));
    if (line.mark === "check") { const q = Math.round(c), t = 2; ctx.fillRect(X, base - q, q, t); ctx.fillRect(X, base - t, q, t); ctx.fillRect(X, base - q, t, q); ctx.fillRect(X + q - t, base - q, t, q); }
    if (line.mark === "number") ctx.fillText(line.no + ".", X, base);
    x0 += m.lead; W -= m.lead;
  }
  if (line.field) { // write-on line from the end of the text to the edge
    if (line.str) put(m.parts[0], x0);
    const from = x0 + (line.str ? m.parts[0].w + m.px * 0.25 : 0);
    ctx.fillRect(Math.round(from), base + 1, Math.round(x0 + W - from), 2); return;
  }
  if (m.parts.length > 1) { put(m.parts[0], x0); put(m.parts[1], x0 + W - m.parts[1].w); return; }
  const p = m.parts[0];
  if (align === "justify") {
    let bits = p.t.split(/\s+/).filter(Boolean);
    if (bits.length === 1) bits = [...p.t.trim()];
    if (bits.length > 1) {
      const ms = bits.map((t) => { const q = ctx.measureText(t); return { t, l: q.actualBoundingBoxLeft, w: q.actualBoundingBoxLeft + q.actualBoundingBoxRight }; });
      const space = (W - ms.reduce((a, b) => a + b.w, 0)) / (ms.length - 1);
      let x = x0;
      for (const b of ms) { put(b, x); x += b.w + space; }
      return;
    }
  }
  put(p, align === "left" ? x0 : align === "right" ? x0 + W - p.w : x0 + (W - p.w) / 2);
}

/** place: [x, y, w, h] of the picture inside w x h; the rest stays white. bright: -50 to 50. Placed photos use the full range from black to white. */
function ditherImage(img, w, h, photo, { place, bright = 0 } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
  if (place) { x.imageSmoothingQuality = "high"; x.drawImage(img, ...place); } else x.drawImage(img, 0, 0, w, h);
  const [L, T, R, B] = place ? [Math.max(0, Math.round(place[0])), Math.max(0, Math.round(place[1])), Math.min(w, Math.round(place[0] + place[2])), Math.min(h, Math.round(place[1] + place[3]))] : [0, 0, w, h];
  const d = x.getImageData(0, 0, w, h), g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.3 * d.data[i * 4] + 0.59 * d.data[i * 4 + 1] + 0.11 * d.data[i * 4 + 2];
  if (photo && place) {
    const s = []; for (let yy = T; yy < B; yy++) for (let xx = L; xx < R; xx++) s.push(g[yy * w + xx]);
    s.sort((a, b) => a - b); const lo = s[Math.floor(s.length * 0.01)], hi = s[Math.floor(s.length * 0.99)];
    if (hi - lo > 20) for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, ((g[i] - lo) * 255) / (hi - lo)));
  }
  if (bright) for (let i = 0; i < g.length; i++) g[i] = 255 * (g[i] / 255) ** (2 ** (-bright / 25));
  for (let yy = T; yy < B; yy++) for (let xx = L; xx < R; xx++) {
    const i = yy * w + xx, v = g[i] < 128 ? 0 : 255, e = g[i] - v;
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v;
    if (!photo) continue;
    if (xx + 1 < w) g[i + 1] += (e * 7) / 16;
    if (yy + 1 < h) { if (xx) g[i + w - 1] += (e * 3) / 16; g[i + w] += (e * 5) / 16; if (xx + 1 < w) g[i + w + 1] += e / 16; }
  }
  x.putImageData(d, 0, 0);
  return c;
}

/** Icon paths have uneven empty borders; find the drawn part so it can fill its space. */
const inkCache = {};
function iconInk(name) {
  if (inkCache[name]) return inkCache[name];
  const c = document.createElement("canvas"); c.width = c.height = 96;
  const x = c.getContext("2d"); x.scale(4, 4); x.fill(new Path2D(iconPath(name)));
  const d = x.getImageData(0, 0, 96, 96).data; let a = 96, b = 96, r = 0, q = 0;
  for (let i = 0; i < 9216; i++) if (d[i * 4 + 3] > 40) { const X = i % 96, Y = (i / 96) | 0; a = Math.min(a, X); r = Math.max(r, X + 1); b = Math.min(b, Y); q = Math.max(q, Y + 1); }
  return (inkCache[name] = { x: a / 4, y: b / 4, w: (r - a) / 4, h: (q - b) / 4 });
}

/** Returns {w, h, px, warnings, limited, pic}. pic: how far a picture on its own can move, in dots (negative when it is larger than the space). image: a loaded HTMLImageElement or null. */
export function render(doc, vars = {}, image = null) {
  const warnings = [], keep = [], limited = {};
  let cols = vars.cols;
  // A list without {1} {2} placeholders simply fills the lines top to bottom.
  const direct = cols && !hasColumns(doc);
  let ti = 0;
  const lines = (doc.only ? [] : doc.lines).map((l) => {
    let s = l.text;
    if (direct && l.type !== "rule") s = cols[ti++] ?? "";
    s = fill(s, vars);
    if (doc.upper && l.type === "text") s = s.toUpperCase();
    const field = l.type === "text" && /_{2,}\s*$/.test(s);
    if (field) s = s.replace(/\s*_{2,}\s*$/, "");
    const two = field ? [s] : s.split("||");
    return { ...l, field, str: s, parts: two.length > 1 ? [two[0].trim(), two.slice(1).join(" ").trim()] : [s] };
  }).filter((l) => l.type === "rule" || l.field || l.str.trim());
  let no = 0, texts = 0;
  if (doc.list !== "none") for (const l of lines) if (l.type === "text" && !(doc.heading && texts++ === 0)) { l.mark = doc.list; l.no = ++no; }
  if (direct && !doc.only && cols.length > ti) warnings.push(`Your list has ${cols.length} columns but the label has ${ti} ${ti === 1 ? "line" : "lines"}. Add lines to show them all.`);
  const content = lines.some((l) => l.type !== "rule") ? lines : [];

  const fr = { none: 0, thin: 2, thick: 5, round: 3 }[doc.frame];
  // Turned text is laid out on an upright page (as wide as the print head, as tall as the label) and rotated at the end.
  const turn = doc.turn || 0, strip = (doc.tape * DPMM - H) / 2;
  const offX = turn ? trim : lead, offY = turn ? lead : trim;
  const alone = doc.only && doc.side.type === "image"; // a picture on its own uses everything the printer can reach
  const inY = offY + (alone ? fr : fr ? fr + 4 : 0), inX = alone ? offX + fr : Math.max(Math.round(doc.margin * DPMM) - (turn ? strip : 0), offX + (fr ? fr + (turn ? 4 : 6) : 0));
  const full = Math.round(doc.len * DPMM), fold = doc.flag ? 5 * DPMM : 0;
  const auto = doc.autoLen && !doc.flag && !turn;
  const along = doc.flag ? Math.floor((full - fold) / 2) : full;
  const panel = turn ? H : along, PH = turn ? along : H;
  const boxH = PH - 2 * inY, edge = fr ? 0 : turn ? lead : Math.max(0, strip + trim);

  // Icon, QR code or picture beside the text
  let side = null, pic = null;
  const signed = doc.side.type === "icon" && doc.side.shape && doc.side.shape !== "none";
  if (signed) image = sign(doc.side.shape, doc.side.icon);
  const S = signed ? { ...doc.side, type: "image", photo: false } : doc.side, maxSide = turn ? panel - 2 * inX : content.length && !auto ? Math.floor((panel - 2 * inX) * 0.5) : auto ? 9999 : panel - 2 * inX;
  const sideH = turn && content.length ? boxH * 0.45 : boxH;
  const box = Math.max(8, Math.min(sideH - (fr ? 0 : 4), maxSide) * S.scale);
  if (S.type === "icon") {
    const ink = iconInk(S.icon), f = Math.min(Math.min(sideH - (fr ? 0 : 8), 84) * S.scale / ink.h, (Math.min(maxSide, 110) * S.scale) / ink.w);
    side = { ink, f, w: Math.round(ink.w * f), h: Math.round(ink.h * f) };
  }
  if (S.type === "qr") {
    const t = fill(S.qr, vars).trim();
    if (t) {
      try {
        const q = qrcode(0, "M"); q.addData(t); q.make();
        const n = q.getModuleCount(), mod = Math.floor(box / n);
        if (mod < 1) warnings.push("That's too much text for a QR code this small.");
        else { side = { q, n, mod, w: n * mod, h: n * mod }; if (mod < 2) warnings.push("The QR code is very fine and may not scan. Use a shorter link."); }
      } catch { warnings.push("That's too much text for a QR code."); }
    }
  }
  if (S.type === "image" && image && alone) {
    // Size and position are relative to the space: x and y run from 0 (left, top) to 1 (right, bottom), for pictures larger and smaller than it.
    const iw = image.naturalWidth ?? image.width, ih = image.naturalHeight ?? image.height, bh = boxH, room = auto ? 1600 - 2 * inX : panel - 2 * inX;
    const f = (auto ? bh / ih : S.cover ? Math.max(room / iw, bh / ih) : Math.min(room / iw, bh / ih)) * S.zoom, pw = iw * f, ph = ih * f, bw = auto ? Math.max(1, Math.round(Math.min(room, pw))) : room;
    pic = { w: bw - pw, h: bh - ph };
    side = { w: bw, h: bh, place: [pic.w * S.x, pic.h * S.y, pw, ph] };
  } else if (S.type === "image" && image) {
    const f = Math.min((sideH * S.scale) / (image.naturalHeight ?? image.height), maxSide / (image.naturalWidth ?? image.width));
    side = { w: Math.max(1, Math.round((image.naturalWidth ?? image.width) * f)), h: Math.max(1, Math.round((image.naturalHeight ?? image.height) * f)) };
  }
  const sg = side && content.length ? 10 : 0;
  const textW = auto ? Infinity : panel - 2 * inX - (side && !turn ? side.w + sg : 0);
  const above = turn && side && content.length ? side.h + sg : 0;
  const ms = content.length ? layoutLines(doc, content, textW, boxH - above, above ? 0 : edge, warnings) : [];
  let W = panel, tw = textW;
  if (auto) { tw = Math.ceil(Math.max(0, ...ms.map((m) => m.w))); W = Math.min(1600, Math.max(80, tw + 2 * inX + (side ? side.w + sg : 0))); tw = W - 2 * inX - (side ? side.w + sg : 0); }
  content.forEach((l, i) => { limited[l.id] = !!ms[i].limited; });

  const c = document.createElement("canvas"); c.width = W; c.height = PH;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, PH);
  ctx.fillStyle = "#000"; ctx.imageSmoothingEnabled = false;
  let tx = inX, ty = inY;
  if (side) {
    const x = !content.length || turn ? Math.round((W - side.w) / 2) : S.pos === "left" ? inX : W - inX - side.w;
    const y = !above ? Math.round((PH - side.h) / 2) : S.pos === "left" ? inY : PH - inY - side.h;
    if (above) { if (S.pos === "left") ty = inY + above; }
    else if (S.pos === "left") tx = inX + side.w + sg;
    if (S.type === "icon") { ctx.save(); ctx.translate(x, y); ctx.scale(side.f, side.f); ctx.translate(-side.ink.x, -side.ink.y); ctx.fill(new Path2D(iconPath(S.icon))); ctx.restore(); }
    if (S.type === "qr") {
      for (let r = 0; r < side.n; r++) for (let q = 0; q < side.n; q++) if (side.q.isDark(r, q)) ctx.fillRect(x + q * side.mod, y + r * side.mod, side.mod, side.mod);
      keep.push([x - 4, y - 4, side.w + 8, side.h + 8]);
    }
    if (S.type === "image") { const im = ditherImage(image, side.w, side.h, S.photo, { place: side.place, bright: signed ? 0 : S.bright }); ctx.drawImage(im, x, y); }
  }
  content.forEach((l, i) => {
    const m = ms[i], y = ty + m.y;
    if (l.type === "rule") ctx.fillRect(tx, y, tw, m.h);
    else if (l.type === "code") {
      const a = l.align ?? doc.align, x = Math.round(a === "left" ? tx : a === "right" ? tx + tw - m.w : tx + (tw - m.w) / 2);
      [...l.bars].forEach((b, j) => b === "1" && ctx.fillRect(x + j * l.mod, y, l.mod, m.h));
      keep.push([x - 10 * l.mod, y - 3, m.w + 20 * l.mod, m.h + 6]);
    } else drawText(ctx, doc, l, m, tx, ty, tw);
  });
  if (fr) { ctx.lineWidth = fr; ctx.strokeStyle = "#000"; ctx.beginPath(); ctx.roundRect(offX + fr / 2, offY + fr / 2, W - 2 * offX - fr, PH - 2 * offY - fr, doc.frame === "round" ? 14 : 0); ctx.stroke(); }

  const d = ctx.getImageData(0, 0, W, PH).data;
  let px = new Uint8Array(W * PH);
  for (let i = 0; i < px.length; i++) px[i] = d[i * 4] < 150 ? 1 : 0;
  if (doc.invert) for (let y = offY; y < PH - offY; y++) for (let x = offX; x < W - offX; x++)
    if (!keep.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h)) px[y * W + x] ^= 1;

  if (turn) {
    const o = new Uint8Array(PH * H);
    for (let y = 0; y < PH; y++) for (let x = 0; x < H; x++) if (px[y * H + x]) o[turn === 90 ? x * PH + PH - 1 - y : (H - 1 - x) * PH + y] = 1;
    px = o; W = PH;
  }
  let outW = W;
  if (doc.flag) { // same content on both halves, blank strip in the middle wraps the cable
    outW = full;
    const o = new Uint8Array(full * H);
    for (let y = 0; y < H; y++) { const row = px.subarray(y * W, (y + 1) * W); o.set(row, y * full); o.set(row, y * full + full - W); }
    px = o;
  }
  return { w: outW, h: H, px, warnings: [...new Set(warnings)], limited, pic };
}

/** Apply printer calibration right before printing. */
export function calibrate(b, { dx = 0, dy = 0, flip = false }) {
  const px = new Uint8Array(b.px.length);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.px[y * b.w + x]) {
    const X = (flip ? b.w - 1 - x : x) + dx, Y = (flip ? b.h - 1 - y : y) + dy;
    if (X >= 0 && X < b.w && Y >= 0 && Y < b.h) px[Y * b.w + X] = 1;
  }
  return { ...b, px };
}

export function paint(canvas, b, clear = true) {
  canvas.width = b.w; canvas.height = b.h;
  const x = canvas.getContext("2d"), d = x.createImageData(b.w, b.h);
  for (let i = 0; i < b.px.length; i++) { const v = b.px[i] ? 20 : 255; d.data.set([v, v, v, b.px[i] || !clear ? 255 : 0], i * 4); }
  x.putImageData(d, 0, 0);
}
