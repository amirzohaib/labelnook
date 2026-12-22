import { setPrintArea, render, paint, calibrate, newDoc, newLine, hasColumns, STEPS } from "./layout.js";
import { findIcons, iconPath, iconLabel, iconCount, iconNames, closestIcon, UI } from "./icons.js";
import { instructions, readAnswer, fixRequest } from "./ai.js";
import { Printer } from "./printer.js";

const $ = (id) => document.getElementById(id);
const svg = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); const p = document.createElementNS(s.namespaceURI, "path"); p.setAttribute("d", d); s.append(p); return s; };
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith("on") ? e.addEventListener(k.slice(2), v) : k in e ? (e[k] = v) : v != null && e.setAttribute(k, v);
  e.append(...kids.flat().filter((x) => x != null)); return e;
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("fls." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("fls." + k, JSON.stringify(v)); return true; } catch { return false; } },
};

/* ---------- state ---------- */
const merge = (d) => { const b = newDoc(); return { ...b, ...d, side: { ...b.side, ...d?.side }, lines: (d?.lines?.length ? d.lines : b.lines).map((l) => newLine(l.text, l)) }; };
const starter = () => newDoc({ lines: [newLine("M3 × 20"), newLine("Countersunk", { size: 2 })], side: { ...newDoc().side, type: "icon" } });
let doc = merge(store.get("doc", null) ?? starter());
const prefs = { copies: 1, density: 1, paper: 0, dx: 0, dy: 0, flip: false, off: 20, ...store.get("prefs", {}) };
if (prefs.lead == null) { prefs.lead = 10; prefs.dx = 0; prefs.dy = -3; } // measured on a D11s; replaces any earlier manual shift
const lead = () => (prefs.paper === 2 ? 0 : prefs.lead); // continuous tape has no label start
const series = { mode: "one", from: 1, to: 10, step: 1, pad: 1, list: "", ...store.get("series", {}) };
let page = 0, image = null, resumeAt = 0, job = null, msg = null, busy = false;
const printer = new Printer();

let past = [], future = [], last = JSON.stringify(doc), timer = 0;
function changed() {
  resumeAt = 0; if (!busy) msg = null;
  draw(); clearTimeout(timer); timer = setTimeout(commit, 350);
}
function commit() {
  clearTimeout(timer);
  const now = JSON.stringify(doc);
  if (now !== last) { past.push(last); if (past.length > 100) past.shift(); future = []; last = now; store.set("doc", doc); }
  store.set("prefs", prefs); store.set("series", series); undoState();
}
function undoState() { $("undo").disabled = !past.length; $("redo").disabled = !future.length; }
function travel(a, b) { commit(); if (!a.length) return; b.push(last); last = a.pop(); doc = merge(JSON.parse(last)); store.set("doc", doc); loadImage(); build(); undoState(); }
function setDoc(d) { commit(); doc = merge(d); loadImage(); build(); changed(); }

function loadImage() {
  image = null;
  if (doc.side.type !== "image" || !doc.side.img) return;
  const src = doc.side.img, i = new Image();
  i.onload = () => { if (doc.side.img === src) { image = i; draw(); } };
  i.src = src;
}

/* ---------- series ---------- */
function rows() {
  if (series.mode === "count") {
    const out = [], a = +series.from || 0, b = +series.to || 0, st = Math.max(1, Math.abs(+series.step || 1));
    for (let n = a; a <= b ? n <= b : n >= b; n += a <= b ? st : -st) { out.push({ n: String(n).padStart(series.pad, "0") }); if (out.length >= 500) break; }
    return out;
  }
  if (series.mode === "list") {
    const ls = series.list.split(/\r?\n/).filter((x) => x.trim());
    const sep = ls.some((l) => l.includes("\t")) ? "\t" : ";";
    const out = ls.slice(0, 500).map((l, i) => ({ n: String(i + 1), cols: l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1")) }));
    return out.length ? out : [{}];
  }
  return [{}];
}

/* ---------- preview ---------- */
let shown = null;
const RX = 34, RY = 24; // ruler thickness: left, top
function rulers(ox, oy, mm, len, tall) {
  const w = $("stage").clientWidth, h = $("stage").clientHeight, every = mm < 5 ? 10 : 5;
  const R = (x, y, a, b, c) => `<rect x="${x}" y="${y}" width="${a}" height="${b}" class="${c}"/>`;
  let out = R(0, 0, w, RY, "strip") + R(0, 0, RX, h, "strip") + R(ox, 0, len * mm, RY, "span") + R(0, oy, RX, tall * mm, "span"), d = "";
  for (let i = Math.ceil((RX - ox) / mm); ox + i * mm < w; i++) {
    const x = ox + i * mm, l = i % 5 ? 4 : i % 10 ? 7 : 9; if (i % 5 && mm < 3) continue;
    d += `M${x} ${RY}v${-l}`;
    if (i >= 0 && i % every === 0 && x < w - 10) out += `<text x="${x}" y="11" text-anchor="middle">${i}</text>`;
  }
  for (let i = Math.ceil((RY - oy) / mm); oy + i * mm < h; i++) {
    const y = oy + i * mm, l = i % 5 ? 4 : i % 10 ? 7 : 9; if (i % 5 && mm < 3) continue;
    d += `M${RX} ${y}h${-l}`;
    if (i >= 0 && i % every === 0 && y < h - 6) out += `<text x="${RX - 13}" y="${y + 4}" text-anchor="end">${i}</text>`;
  }
  $("rulers").innerHTML = out + `<path d="${d}"/>` + R(0, 0, RX, RY, "corner") + `<text x="${RX / 2}" y="${RY / 2 + 4}" text-anchor="middle">mm</text>`;
}
function draw() {
  setPrintArea(lead(), Math.abs(prefs.dy));
  const rs = rows(); page = Math.min(page, rs.length - 1);
  shown = render(doc, rs[page], image);
  const st = $("stage"), len = shown.w / 8;
  const mm = Math.max(1.5, Math.min((st.clientWidth - RX - 32) / len, (st.clientHeight - RY - 56) / doc.tape, 15));
  st.style.setProperty("--mm", mm + "px");
  $("sticker").classList.toggle("grab", movable());
  paint($("preview"), shown);
  $("preview").style.width = len * mm + "px"; $("preview").style.height = 12 * mm + "px";
  $("sticker").style.width = len * mm + "px"; $("sticker").style.height = Math.max(12, doc.tape) * mm + "px";
  // Everything on the mat is measured from the label's top left corner.
  const tall = Math.max(12, doc.tape), ox = Math.round(RX + (st.clientWidth - RX - len * mm) / 2), oy = Math.round(RY + (st.clientHeight - RY - tall * mm) / 2 - 6);
  $("sticker").style.left = ox + "px"; $("sticker").style.top = oy + "px";
  st.style.backgroundPosition = `${ox}px ${oy}px`;
  rulers(ox, oy, mm, len, tall);
  $("dims").textContent = `${+len.toFixed(1)} × ${doc.tape} mm`;
  $("pager").hidden = rs.length < 2;
  $("page").textContent = `${page + 1} of ${rs.length}`;
  $("prev").disabled = page === 0; $("next").disabled = page >= rs.length - 1;
  for (const b of document.querySelectorAll("[data-bigger]")) {
    const l = doc.lines.find((x) => x.id === b.dataset.bigger), lim = shown.limited[b.dataset.bigger] && l?.size >= 3;
    b.disabled = lim || l?.size === STEPS.length - 1; b.title = lim ? "Already as wide as the label" : "Bigger";
  }
  const tc = document.querySelector(".test"); if (tc) paint(tc, testLabel(), false);
  bar(rs);
}
const blank = () => !shown.px.some(Boolean);
function bar(rs = rows()) {
  const total = (resumeAt ? rs.length * prefs.copies - resumeAt : rs.length * prefs.copies);
  const m = msg ?? (shown?.warnings[0] ? { bad: true, text: shown.warnings[0] } : { text: doc.only && doc.side.type === "image" && !doc.side.img ? "Choose a photo to print." : "" });
  $("msg").textContent = m.text; $("msg").className = m.bad ? "bad" : "";
  $("print").replaceChildren(svg(UI.print), busy ? "Printing…" : resumeAt ? `Continue (${total} left)` : total > 1 ? `Print ${total} labels` : "Print");
  $("print").disabled = busy || !printer.supported || blank();
  $("stop").hidden = !busy; $("one").hidden = busy || rs.length < 2; $("one").disabled = !printer.supported || blank();
  const c = $("connect"), on = printer.connected, i = printer.info;
  c.toggleAttribute("data-on", on);
  c.replaceChildren(svg(UI.bt), on ? `${i.name || "Printer"}${i.battery != null ? `, ${i.battery}%${i.charging ? " charging" : ""}` : ""}` : "Connect printer");
  c.title = on ? "Click to disconnect" : ""; c.disabled = busy || !printer.supported;
}

/* ---------- small controls ---------- */
const seg = (label, opts, get, set) => {
  const box = el("div", { className: "seg", role: "group", "aria-label": label });
  const paintIt = () => box.replaceChildren(...opts.map(([v, text, ic]) => el("button", { type: "button", "aria-pressed": String(get() === v), title: ic ? text : "", "aria-label": text, onclick: () => { set(v); paintIt(); box.querySelector("[aria-pressed=true]")?.focus(); } }, ic ? svg(ic) : text)));
  paintIt(); return box;
};
const field = (label, ...c) => el("div", { className: "f" }, el("span", {}, label), c.length > 1 ? el("div", { className: "row" }, c) : c[0]);
const check = (label, get, set) => el("label", { className: "chk" }, el("input", { type: "checkbox", checked: get(), onchange: (e) => set(e.target.checked) }), label);
const range = (label, min, max, step, get, set, unit) => {
  const o = el("output", {}, get() + unit);
  return el("div", { className: "rng" }, el("input", { type: "range", min, max, step, value: get(), "aria-label": label, oninput: (e) => { set(+e.target.value); o.textContent = e.target.value + unit; } }), o);
};
const num = (label, get, set, o = {}) => el("input", { type: "number", className: "n", "aria-label": label, value: get(), ...o, oninput: (e) => { if (e.target.value !== "") set(+e.target.value); } });
const D = (k) => [() => doc[k], (v) => { doc[k] = v; changed(); }];

/* ---------- lines ---------- */
function focusLine(i, end = true) { const inp = $("lines").children[i]?.querySelector("input"); if (inp) { inp.focus(); if (end) inp.setSelectionRange(inp.value.length, inp.value.length); } }
function addLine(at, type = "text", text = "") { doc.lines.splice(at, 0, newLine(text, { type, size: type === "code" ? 3 : 3 })); lines(); changed(); if (type !== "rule") focusLine(at); }
function moveLine(from, to) { if (to < 0 || to >= doc.lines.length) return; doc.lines.splice(to, 0, ...doc.lines.splice(from, 1)); lines(); changed(); }
let lastInput = null;
function lines() {
  $("lines").replaceChildren(...doc.lines.map((l, i) => {
    const row = el("div", { className: "line" });
    const grip = el("span", { className: "grip", title: "Drag to reorder (or Alt+↑/↓)" }, svg(UI.drag));
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId); let to = i;
      const all = [...$("lines").children];
      const mv = (ev) => { to = all.findIndex((r) => ev.clientY < r.getBoundingClientRect().bottom); if (to < 0) to = all.length - 1; all.forEach((r, j) => r.classList.toggle("over", j === to && to !== i)); };
      const up = () => { grip.removeEventListener("pointermove", mv); all.forEach((r) => r.classList.remove("over")); if (to !== i) moveLine(i, to); };
      grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up, { once: true }); grip.addEventListener("pointercancel", up, { once: true });
    });
    const size = (d) => () => { l.size = Math.max(0, Math.min(STEPS.length - 1, l.size + d)); small.disabled = l.size === 0; changed(); };
    const small = el("button", { className: "sz", title: "Smaller", "aria-label": `Line ${i + 1} smaller`, disabled: l.size === 0, onclick: size(-1) }, "A");
    const big = el("button", { className: "sz", title: "Bigger", "aria-label": `Line ${i + 1} bigger`, "data-bigger": l.id, onclick: size(1) }, "A");
    const bold = l.type === "text" && el("button", { title: "Bold", "aria-label": `Line ${i + 1} bold`, "aria-pressed": String(l.bold ?? doc.bold), onclick: () => { l.bold = !(l.bold ?? doc.bold); bold.setAttribute("aria-pressed", l.bold); changed(); } }, svg(UI.bold));
    const order = [null, "left", "center", "right", "justify"].filter((a) => l.type === "text" || a !== "justify");
    const names = { left: "left", center: "centred", right: "right", justify: "edge to edge" };
    const al = l.type !== "rule" && el("button", { onclick: () => { l.align = order[(order.indexOf(l.align) + 1) % order.length]; alPaint(); changed(); } });
    const alPaint = () => { if (!al) return; al.replaceChildren(svg(UI[l.align ?? doc.align])); al.setAttribute("aria-pressed", String(!!l.align)); al.title = l.align ? `This line: ${names[l.align]}` : "Same alignment as the label. Click to change this line"; al.setAttribute("aria-label", `Line ${i + 1} alignment: ${l.align ? names[l.align] : "same as label"}`); };
    alPaint();
    const inp = l.type === "rule" ? el("span", { className: "rule" }) : el("input", {
      value: l.text, placeholder: l.type === "code" ? "Barcode content" : `Line ${i + 1}`, "aria-label": l.type === "code" ? "Barcode content" : `Line ${i + 1} text`, spellcheck: false, autocomplete: "off",
      onfocus: () => (lastInput = l.id),
      oninput: (e) => { l.text = e.target.value; changed(); },
      onpaste: (e) => {
        const t = e.clipboardData.getData("text").replace(/\r?\n$/, "").split(/\r?\n/);
        if (t.length < 2) return;
        e.preventDefault(); const a = e.target;
        l.text = a.value.slice(0, a.selectionStart) + t[0]; const rest = a.value.slice(a.selectionEnd);
        const extra = t.slice(1).map((x) => newLine(x)); extra.at(-1).text += rest;
        doc.lines.splice(i + 1, 0, ...extra); lines(); changed(); focusLine(i + extra.length);
      },
      onkeydown: (e) => {
        if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); const p = e.target.selectionStart, tail = l.type === "text" ? l.text.slice(p) : ""; if (tail) l.text = l.text.slice(0, p); addLine(i + 1, "text", tail); if (tail) $("lines").children[i + 1].querySelector("input").setSelectionRange(0, 0); }
        else if (e.key === "Backspace" && !l.text && doc.lines.length > 1) { e.preventDefault(); doc.lines.splice(i, 1); lines(); changed(); focusLine(Math.max(0, i - 1)); }
        else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); const to = i + (e.key === "ArrowUp" ? -1 : 1); moveLine(i, to); focusLine(Math.max(0, Math.min(doc.lines.length - 1, to))); }
        else if (e.key === "ArrowUp") { e.preventDefault(); focusLine(i - 1); }
        else if (e.key === "ArrowDown") { e.preventDefault(); focusLine(i + 1); }
      },
    });
    row.append(grip, ...(l.type === "code" ? [Object.assign(svg(UI.barcode), {})] : []), inp, small, big, ...[bold, al].filter(Boolean),
      el("button", { title: "Remove line", "aria-label": `Remove line ${i + 1}`, disabled: doc.lines.length === 1, onclick: () => { doc.lines.splice(i, 1); lines(); changed(); } }, svg(UI.close)));
    return row;
  }));
}
function insert(token) {
  const i = Math.max(0, doc.lines.findIndex((l) => l.id === lastInput && l.type !== "rule"));
  const l = doc.lines[i], inp = $("lines").children[i].querySelector("input");
  if (!inp) return addLine(doc.lines.length, "text", token);
  const p = inp.selectionStart ?? l.text.length; l.text = l.text.slice(0, p) + token + l.text.slice(inp.selectionEnd ?? p);
  lines(); changed(); focusLine(i, false); $("lines").children[i].querySelector("input").setSelectionRange(p + token.length, p + token.length);
}

/* ---------- text or only a picture ---------- */
let sideBefore = "none"; // what was beside the text before switching to a picture
function modeUI() {
  $("mode").replaceChildren(seg("What is on the label", [[false, "Text"], [true, "Only a picture"]], () => doc.only, (v) => {
    if (v === doc.only) return;
    doc.only = v;
    if (v) { sideBefore = doc.side.type; doc.side.type = "image"; } else if (doc.side.type === "image" && !doc.side.img) doc.side.type = sideBefore;
    loadImage(); layoutUI(); side(); stylePanel(); changed();
  }));
  layoutUI();
}
function layoutUI() { $("textpart").hidden = doc.only; $("sidehead").textContent = doc.only ? "Picture" : "Beside the text"; }

/* ---------- beside the text ---------- */
const ZOOM = [0.2, 4];
/** The picture's position as seen on the label: turning the label swaps the axes. */
function onScreen() {
  const s = doc.side, of = (k, back) => (v) => (v === undefined ? (back ? 1 - s[k] : s[k]) : (s[k] = Math.max(0, Math.min(1, back ? 1 - v : v))));
  return doc.turn === 90 ? { x: of("y", true), y: of("x") } : doc.turn === 270 ? { x: of("y"), y: of("x", true) } : { x: of("x"), y: of("y") };
}
const movable = () => doc.only && doc.side.type === "image" && !!image;
/** Drag, pinch and scroll on the label itself. */
function pictureGestures() {
  const box = $("sticker"), down = new Map(); let wait = 0;
  const settle = () => { clearTimeout(wait); wait = setTimeout(() => { if (doc.only) side(); }, 200); };
  const zoom = (k) => { doc.side.zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], doc.side.zoom * k)); changed(); settle(); };
  const spread = () => { const [a, b] = [...down.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  box.addEventListener("pointerdown", (e) => { if (!movable() || (e.pointerType === "mouse" && e.button)) return; e.preventDefault(); box.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  box.addEventListener("pointermove", (e) => {
    const was = down.get(e.pointerId); if (!was || !movable()) return;
    const before = down.size === 2 ? spread() : 0; down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.size === 2) { if (before > 10) zoom(spread() / before); return; }
    if (down.size > 2 || !shown.pic) return;
    const dot = $("preview").clientWidth / shown.w, at = onScreen(), [w, h] = doc.turn ? [shown.pic.h, shown.pic.w] : [shown.pic.w, shown.pic.h];
    if (Math.abs(w) > 1) at.x(at.x() + (e.clientX - was.x) / dot / w);
    if (Math.abs(h) > 1) at.y(at.y() + (e.clientY - was.y) / dot / h);
    changed(); settle();
  });
  for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, (e) => down.delete(e.pointerId));
  box.addEventListener("wheel", (e) => { if (!movable()) return; e.preventDefault(); zoom(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) / 500)); }, { passive: false });
}
const slider = (label, min, max, get, set, unit) => range(label, min, max, 1, get, set, unit);
function side() {
  const s = doc.side, only = doc.only, set = (k) => (v) => { s[k] = v; changed(); };
  const kids = [seg(only ? "Picture" : "Beside the text", only ? [["image", "Photo or picture"], ["icon", "Icon"], ["qr", "QR code"]] : [["none", "Nothing"], ["icon", "Icon"], ["qr", "QR code"], ["image", "Picture"]], () => s.type, (v) => { s.type = v; loadImage(); side(); if (only) stylePanel(); changed(); })];
  if (s.type === "icon") {
    const grid = el("div", { className: "icons" }), note = el("p", { className: "hint", style: "margin:6px 0 0" });
    const list = (q = "") => { const found = findIcons(q), hit = found.slice(0, 160);
      note.textContent = found.length > hit.length ? `Showing 160 of ${found.length}. Add a word to narrow it down.` : q ? `${found.length} found.` : `A selection of ${iconCount.toLocaleString("en")} icons. Search in English to see the rest.`;
      grid.replaceChildren(...(hit.length ? hit.map((k) => el("button", { title: iconLabel(k), "aria-label": iconLabel(k), "aria-pressed": String(s.icon === k), onclick: (e) => { s.icon = k; for (const b of grid.children) b.setAttribute("aria-pressed", b === e.currentTarget); changed(); } }, svg(iconPath(k)))) : [el("span", { className: "hint", style: "grid-column:1/-1;margin:4px" }, "No icon matches that. Try another English word, or load your own under Picture.")])); };
    list(); kids.push(el("div", {}, el("input", { type: "search", placeholder: "Search icons, e.g. motorcycle, guitar, gamepad", "aria-label": "Search icons", oninput: (e) => list(e.target.value) }), grid, note));
    kids.push(seg("Sign shape", [["none", "Plain"], ["warn", "Warning"], ["ban", "Ban"], ["must", "Must do"], ["ghs", "GHS"], ["square", "Square"]], () => s.shape, set("shape")));
  }
  if (s.type === "qr") kids.push(el("input", { type: "text", value: s.qr, placeholder: "Link or text for the QR code", "aria-label": "QR code content", oninput: (e) => { s.qr = e.target.value; changed(); } }));
  if (s.type === "image") {
    const f = el("input", { type: "file", accept: "image/*,.svg", hidden: true, onchange: () => f.files[0] && pickImage(f.files[0]) });
    const pick = el("button", { className: only && !s.img ? "main" : "box", onclick: () => f.click() }, s.img ? "Change picture" : only ? "Choose a photo" : "Choose picture");
    kids.push(el("div", { className: "row" }, f, pick, check("Photo shading", () => s.photo, (v) => { s.photo = v; side(); changed(); }), el("span", { className: "hint", style: "margin:0" }, "Off is sharper for icons and logos. SVG and PNG files work; you can also drop or paste one here.")));
    if (only && s.img) {
      const at = onScreen();
      kids.push(field("Fit", el("div", { className: "row" }, [["Fill the label", true], ["Show all of it", false]].map(([t, v]) => el("button", { className: "box", onclick: () => { s.cover = v; s.zoom = 1; s.x = s.y = 0.5; side(); changed(); } }, t)))),
        field("Size", slider("Picture size", ZOOM[0] * 100, ZOOM[1] * 100, () => Math.round(s.zoom * 100), (v) => { s.zoom = v / 100; changed(); }, "%")),
        field("Left, right", slider("Move left or right", 0, 100, () => Math.round(at.x() * 100), (v) => { at.x(v / 100); changed(); }, "%")),
        field("Up, down", slider("Move up or down", 0, 100, () => Math.round(at.y() * 100), (v) => { at.y(v / 100); changed(); }, "%")),
        el("p", { className: "hint", style: "margin:0" }, "You can also drag the photo on the label, and scroll or pinch to resize it."));
    }
    if (s.img && s.photo) kids.push(field("Brightness", slider("Brightness", -50, 50, () => s.bright, set("bright"), "")));
  }
  if (only && s.type !== "image") kids.push(field("Size", range("Size", 0.4, 1, 0.05, () => s.scale, set("scale"), "×")));
  else if (!only && s.type !== "none") kids.push(el("div", { className: "row" }, seg("Position", [["left", "Left"], ["right", "Right"]], () => s.pos, set("pos")), el("div", { style: "flex:1;min-width:160px" }, range("Size", 0.4, 1, 0.05, () => s.scale, set("scale"), "×"))));
  $("side").className = "stack"; $("side").style.marginTop = 0; $("side").replaceChildren(...kids);
}
async function pickImage(file) {
  try {
    const isSvg = /svg/.test(file.type), b = new Image(), url = URL.createObjectURL(file);
    b.src = url; await b.decode();
    const most = doc.only ? 800 : 480, bw = b.naturalWidth || 480, bh = b.naturalHeight || 480, k = (isSvg ? 1 : Math.min(1, most / Math.max(bw, bh))) * (isSvg ? most / Math.max(bw, bh) : 1);
    const c = el("canvas", { width: Math.max(1, bw * k), height: Math.max(1, bh * k) }), x = c.getContext("2d");
    x.imageSmoothingQuality = "high"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    Object.assign(doc.side, { zoom: 1, x: 0.5, y: 0.5, bright: 0 });
    if (isSvg) doc.side.photo = false;
    doc.side.type = "image"; doc.side.img = isSvg ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9); loadImage(); side(); changed();
  } catch { say("That file couldn't be opened as a picture.", true); }
}

/* ---------- series ---------- */
function seriesUI() {
  const set = (k) => (v) => { series[k] = v; changed(); };
  const kids = [seg("Series", [["one", "Single label"], ["count", "Numbered"], ["list", "From a list"]], () => series.mode, (v) => {
    series.mode = v; page = 0; seriesUI(); 
    if (v === "count" && ![...doc.lines.map((l) => l.text), doc.side.qr].some((t) => /\{n\}/i.test(t))) { const l = doc.lines.findLast((x) => x.type === "text"); if (l) { l.text = `${l.text} {n}`.trim(); lines(); } }
    changed();
  })];
  if (series.mode === "count") kids.push(el("div", { className: "row" }, "From", num("From", () => series.from, set("from")), "to", num("To", () => series.to, set("to")), "step", num("Step", () => series.step, set("step"), { min: 1 }), "digits", num("Digits", () => series.pad, set("pad"), { min: 1, max: 8 })),
    el("p", { className: "hint", style: "margin:0" }, "The number goes wherever you type ", el("code", {}, "{n}"), ". Digits 3 gives 001, 002, 003."));
  if (series.mode === "list") kids.push(el("textarea", { value: series.list, "aria-label": "List, one label per row", spellcheck: false, placeholder: "M3 × 10; Countersunk\nM3 × 16; Countersunk\nM4 × 20; Hex head", oninput: (e) => { series.list = e.target.value; changed(); } }),
    el("p", { className: "hint", style: "margin:0" }, "One label per row. Paste from Excel, or separate columns with a semicolon. Column 1 fills line 1, column 2 fills line 2. To place columns yourself, type ", el("code", {}, "{1}"), " and ", el("code", {}, "{2}"), " in the lines."));
  $("series").className = "stack"; $("series").style.marginTop = 0; $("series").replaceChildren(...kids);
}

/* ---------- style panel ---------- */
const FONTS = ["Barlow Condensed", "Barlow", "Zilla Slab", "JetBrains Mono", "Arial", "Arial Narrow", "Impact", "Verdana", "Georgia", "Times New Roman", "Courier New", "Comic Sans MS"];
let extra = [];
function stylePanel() {
  const std = [30, 40, 50].includes(doc.len) && !doc.autoLen ? doc.len : doc.autoLen ? "auto" : "custom";
  const sel = el("select", { "aria-label": "Font", onchange: async (e) => {
    if (e.target.value === "+") { try { extra = [...new Set((await window.queryLocalFonts()).map((f) => f.family))]; } catch { say("Chrome didn't allow access to your installed fonts.", true); } stylePanel(); return; }
    doc.font = e.target.value; changed(); } },
    [...new Set([...FONTS, doc.font, ...extra])].map((f) => el("option", { value: f, selected: f === doc.font, style: `font-family:"${f}"` }, f)),
    "queryLocalFonts" in window && !extra.length ? el("option", { value: "+" }, "Show all my fonts…") : null);
  const adv = $("style").querySelector("details")?.open;
  const p = (k) => [() => prefs[k], (v) => { prefs[k] = v; changed(); }];
  $("style").replaceChildren(...[
    el("h2", {}, "Label"),
    field("Length", el("div", { style: "width:100%" }, seg("Length", [[30, "30"], [40, "40"], [50, "50"], ["custom", "Other"], ["auto", "Auto"]], () => std, (v) => { doc.autoLen = v === "auto"; if (doc.autoLen) { doc.flag = false; doc.turn = 0; } if (typeof v === "number") doc.len = v; else if (v === "custom" && [30, 40, 50].includes(doc.len)) doc.len += 5; side(); stylePanel(); changed(); }))),
    std === "custom" ? field("", num("Length in mm", ...[() => doc.len, (v) => { if (v >= 10 && v <= 200) { doc.len = v; changed(); } }], { min: 10, max: 200 }), "mm") : null,
    doc.autoLen ? el("p", { className: "hint", style: "margin:0 0 10px" }, "Grows with the text. Only for continuous tape; set the paper type below.") : null,
    field(doc.only ? "Turn" : "Text runs", seg(doc.only ? "Turn" : "Text runs", [[0, doc.only ? "Not turned" : "Along"], [90, "Turned right"], [270, "Turned left"]], () => doc.turn, (v) => { doc.turn = v; if (v) doc.autoLen = false; stylePanel(); if (doc.only) side(); changed(); })),
    field("Border", seg("Border", [["none", "None"], ["thin", "Thin"], ["thick", "Thick"], ["round", "Round"]], ...D("frame"))),
    doc.only && doc.side.type === "image" ? null : field("Side margin", range("Side margin", 0, 6, 0.5, ...D("margin"), " mm")),
    check(doc.only ? "Swap black and white" : "White text on black", ...D("invert")),
    doc.autoLen ? null : check(doc.only ? "Cable flag (same picture on both halves)" : "Cable flag (same text on both halves)", ...D("flag")),
    ...(doc.only ? [] : [el("h2", {}, "Text"),
    field("List", seg("List", [["none", "None"], ["dot", "•"], ["dash", "–"], ["number", "1."], ["check", "☐"]], () => doc.list, (v) => { doc.list = v; stylePanel(); changed(); })),
    doc.list !== "none" ? check("First line is a heading", ...D("heading")) : null,
    field("Font", sel),
    field("Style", ...[["bold", "Bold"], ["italic", "Italic"], ["upper", "CAPITALS"]].map(([k, t]) => check(t, () => doc[k], (v) => { doc[k] = v; if (k === "bold") { for (const l of doc.lines) l.bold = null; lines(); } changed(); }))),
    field("Size", seg("Size", [["fill", "Fill label"], ["same", "Same size"], ["fixed", "Fixed"]], () => doc.fit, (v) => { doc.fit = v; stylePanel(); changed(); })),
    el("p", { className: "hint", style: "margin:-4px 0 10px" }, { fill: "Each line grows as large as it can.", same: "All lines share one size, as large as fits.", fixed: "Stays the same on every label, good for matching drawers." }[doc.fit]),
    doc.fit === "fixed" ? field("Font size", range("Font size", 12, 110, 1, ...D("fixed"), " px")) : null,
    field("Left to right", seg("Left to right", [["left", "Left", UI.left], ["center", "Centre", UI.center], ["right", "Right", UI.right], ["justify", "Edge to edge", UI.justify]], () => doc.align, (v) => { doc.align = v; for (const l of doc.lines) l.align = null; lines(); changed(); })),
    field("Top to bottom", seg("Top to bottom", [["even", "Equal spacing", UI.veven], ["top", "Top", UI.vtop], ["middle", "Middle", UI.vmid], ["bottom", "Bottom", UI.vbot]], ...D("valign"))),
    field("Smallest gap", range("Smallest gap between lines", 0, 24, 1, ...D("gap"), " px"))]),
    el("details", { open: !!adv }, el("summary", {}, "Printer settings"),
      field("Darkness", seg("Darkness", [[0, "Light"], [1, "Normal"], [2, "Dark"]], ...p("density"))),
      field("Paper", seg("Paper", [[0, "Labels"], [1, "Black mark"], [2, "Continuous"]], ...p("paper"))),
      field("Tape width", num("Tape width in mm", () => doc.tape, (v) => { if (v >= 12 && v <= 16) { doc.tape = v; changed(); } }, { min: 12, max: 16 }), "mm"),
      field("Blank start", range("Blank strip at the label start", 0, 3, 0.125, () => prefs.lead / 8, (v) => { prefs.lead = Math.round(v * 8); changed(); }, " mm")),
      field("Shift along", range("Shift along the label", -16, 16, 1, ...p("dx"), " px")),
      field("Shift across", range("Shift across the label", -8, 8, 1, ...p("dy"), " px")),
      check("Print upside down", ...p("flip")),
      field("Turn off after", num("Turn off after, minutes", ...p("off"), { min: 1, max: 480 }), "min", el("button", { className: "box", onclick: () => run(async () => { await printer.setAutoOff(Math.max(1, Math.min(480, Math.round(prefs.off)))); say("Saved on the printer."); }) }, "Set")),
      alignmentUI()),
    el("div", { className: "row", style: "margin-top:16px" }, el("button", { className: "box", onclick: png }, svg(UI.download), "Save as PNG")),
  ].filter(Boolean));
}
// 3x5 pixel glyphs at double size: every stroke is 2 dots wide, so digits stay readable at 203 dpi.
const GLYPH = { 0: "75557", 1: "26227", 2: "71747", 3: "71717", 4: "55711", 5: "74717", 6: "74757", 7: "71122", 8: "75757", 9: "75717", T: "72222", O: "75557", P: "75744" };
function pixelText(x, text, cx, cy) {
  const str = String(text); let X = Math.round(cx - (str.length * 8 - 2) / 2);
  for (const ch of str) { [...GLYPH[ch]].forEach((v, r) => { for (let q = 0; q < 3; q++) if (v & (4 >> q)) x.fillRect(X + q * 2, Math.round(cy) - 5 + r * 2, 2, 2); }); X += 8; }
}
/** Rulers count millimetres from the label's own left and top edge, so a correct print can be checked with any ruler. */
function testLabel() {
  const w = Math.round(doc.len * 8), a = lead(), z = w - a, t = Math.abs(prefs.dy), b = 96 - t;
  const c = el("canvas", { width: w, height: 96 }), x = c.getContext("2d"), box = (...r) => x.fillRect(...r);
  x.fillStyle = "#fff"; box(0, 0, w, 96); x.fillStyle = "#000";
  box(a, t, z - a, 2); box(a, b - 2, z - a, 2); box(a, t, 2, b - t); box(z - 2, t, 2, b - t);
  const mx = Math.round(w / 2), row = (mm) => Math.round(48 + (mm - doc.tape / 2) * 8);
  box(mx - 1, t, 2, b - t); box(a, 47, z - a, 2);
  for (let mm = 1; mm * 8 < z - 2; mm++) {
    const X = mm * 8; if (X < a + 2) continue;
    const n = mm % 5 ? 5 : 10; box(X, t, 1, n); box(X, b - n, 1, n); box(X, 48 - (mm % 5 ? 2 : 5), 1, mm % 5 ? 4 : 10);
    if (mm % 5 === 0 && X < z - 14 && Math.abs(X - mx) > 12) pixelText(x, mm, X, t + 18);
  }
  for (let mm = 1; mm < doc.tape; mm++) {
    const Y = row(mm); if (Y < t + 2 || Y > b - 3) continue;
    const n = mm % 2 ? 5 : 9; box(a, Y, n, 1); box(z - n, Y, n, 1); box(mx - (mm % 2 ? 3 : 6), Y, mm % 2 ? 6 : 12, 1);
    if (mm % 2 === 0 && Y - 5 > t + 3 && Y + 5 < b - 3) pixelText(x, mm, a + (mm > 9 ? 19 : 15), Y);
  }
  if (w >= 200) pixelText(x, "TOP", (mx + z) / 2, 35);
  const d = x.getImageData(0, 0, w, 96).data, px = new Uint8Array(w * 96);
  for (let k = 0; k < px.length; k++) px[k] = d[k * 4] < 150 ? 1 : 0;
  return { w, h: 96, px };
}
const measured = { left: "", top: "", bottom: "" };
function alignmentUI() {
  const c = el("canvas", { className: "test", role: "img", "aria-label": "Alignment test preview" });
  paint(c, testLabel(), false);
  const gap = (k, t) => el("label", { className: "gap" }, t, el("input", { type: "number", className: "n", min: 0, max: 5, step: 0.1, value: measured[k], oninput: (e) => (measured[k] = e.target.value) }));
  return el("div", { className: "stack align" }, el("h3", {}, "Alignment test"), c,
    el("p", { className: "hint", style: "margin:0" }, "The numbers are millimetres from the left and top edge of the label. If the print is off, measure the white gap outside the frame and enter it here."),
    el("div", { className: "row" }, el("button", { className: "box", onclick: () => printJob([testLabel]) }, "Print alignment test")),
    el("div", { className: "row" }, gap("left", "Left"), gap("top", "Top"), gap("bottom", "Bottom"), "mm",
      el("button", { className: "box", onclick: () => {
        const v = (k) => (measured[k] === "" ? null : +measured[k]), l = v("left"), tp = v("top"), bt = v("bottom");
        if (l === null && (tp === null || bt === null)) return say("Enter the left gap, or both the top and bottom gaps.", true);
        // The frame's left side always lands where the printer starts, so the gap is the blank strip itself.
        if (l !== null) { prefs.lead = Math.max(0, Math.min(24, Math.round(l * 8))); prefs.dx = 0; }
        if (tp !== null && bt !== null) prefs.dy = Math.max(-8, Math.min(8, prefs.dy + Math.round((bt - tp) * 4)));
        measured.left = measured.top = measured.bottom = ""; stylePanel(); changed(); commit(); say("Position corrected. Print the test again to check.");
      } }, "Correct")));
}

/* ---------- printing ---------- */
function say(text, bad = false) { msg = { text, bad }; bar(); }
function friendly(e) {
  if (e.name === "NotFoundError") return /cancel/i.test(e.message) ? "No printer was picked." : "No printer found. Turn it on and make sure Bluetooth is on.";
  if (e.name === "NetworkError") return "Couldn't reach the printer. Turn it on and close the Fichero app on your phone, then try again.";
  if (e.name === "SecurityError") return "This page isn't allowed to use Bluetooth. Open the file directly in Chrome or Edge.";
  return e.message || String(e);
}
async function ensure() { if (!printer.connected) { say("Connecting…"); await printer.connect(); } }
async function run(fn) { if (busy) return; try { await ensure(); await fn(); } catch (e) { say(friendly(e), true); } }
async function printJob(list, from = 0) {
  if (busy) return;
  commit(); busy = true; job = new AbortController(); bar();
  try {
    await ensure();
    const todo = list.slice(from), shift = { dx: prefs.dx - lead(), dy: prefs.dy, flip: prefs.flip };
    const n = await printer.print(todo.map((f) => () => calibrate(f(), shift)), {
      density: prefs.density, paper: prefs.paper, signal: job.signal,
      onProgress: (d) => { if (d < todo.length) { const s = list.length > 1 ? `Printing ${from + d + 1} of ${list.length}…` : "Printing…"; $("sticker").classList.remove("out"); void $("sticker").offsetWidth; $("sticker").classList.add("out"); say(s); } },
    });
    busy = false;
    resumeAt = from + n < list.length ? from + n : 0;
    say(resumeAt ? `Stopped after ${from + n} of ${list.length}.` : list.length > 1 ? `Printed ${list.length} labels.` : "Printed.");
  } catch (e) {
    busy = false; const d = from + (e.done ?? 0);
    resumeAt = list.length > 1 && d ? d : 0;
    say(friendly(e) + (resumeAt ? ` ${d} of ${list.length} printed.` : ""), true);
  } finally { busy = false; bar(); }
}
function all() {
  const snap = JSON.parse(JSON.stringify(doc)), img = image;
  return rows().flatMap((v) => Array(prefs.copies).fill(() => render(snap, v, img)));
}
const printAll = () => { if (!$("print").disabled) printJob(all(), resumeAt); };

function save(name, blob) { const a = el("a", { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function png() { const c = el("canvas"); paint(c, shown, false); c.toBlob((b) => save("label.png", b)); }

/* ---------- library ---------- */
const S = (o) => ({ ...newDoc().side, ...o });
const STARTERS = [
  ["Parts box", () => starter()],
  ["Two columns", () => newDoc({ align: "left", lines: [newLine("Resistors"), newLine("0,25 W||1 %", { size: 2 })], side: S({ type: "icon", icon: "resistor", pos: "right", scale: 0.6 }) })],
  ["QR code", () => newDoc({ align: "left", lines: [newLine("Manual"), newLine("Scan me", { size: 2 })], side: S({ type: "qr", qr: "https://example.com" }) })],
  ["Cable flag", () => newDoc({ len: 40, flag: true, lines: [newLine("NAS"), newLine("Port 3", { size: 2 })] })],
  ["Freezer", () => newDoc({ lines: [newLine("Bolognese"), newLine("{date}", { size: 2 })], side: S({ type: "icon", icon: "freezer snow", scale: 0.7 }) })],
  ["Number with barcode", () => newDoc({ len: 40, lines: [newLine("BOX 001"), newLine("BOX001", { type: "code" })] })],
  ["Warning", () => newDoc({ invert: true, upper: true, lines: [newLine("Do not"), newLine("switch off")], side: S({ type: "icon", icon: "warning" }) })],
  ["Shelf heading", () => newDoc({ frame: "round", upper: true, lines: [newLine("Electronics"), newLine("", { type: "rule" }), newLine("Cables and plugs", { size: 2 })] })],
];
const SETS = "Other"; // name for labels that came without a set
const titleOf = (d) => d.only ? { image: "Photo", icon: iconLabel(d.side.icon), qr: "QR code" }[d.side.type] ?? "Untitled" : d.lines.filter((l) => l.type === "text" && l.text.trim()).map((l) => l.text.replace("||", " ")).join(", ") || "Untitled";
function card(name, d, del, note) {
  const c = el("canvas"), go = (img) => paint(c, render(d, { n: "1" }, img));
  c.draw = () => { if (d.side.type === "image" && d.side.img) { const i = new Image(); i.onload = () => go(i); i.src = d.side.img; } else go(null); };
  seen.observe(c); // drawn when scrolled into view, so hundreds of labels open quickly
  return el("div", { className: "card" }, el("button", { onclick: () => { $("lib").close(); $("ai").close(); setDoc(JSON.parse(JSON.stringify(d))); } }, c, name, note), del ? el("button", { className: "del", title: "Delete", "aria-label": `Delete ${name}`, onclick: del }, svg(UI.close)) : null);
}
const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.draw(); } }), { rootMargin: "300px" });
let find = "", inSet = "";
function library(gone = null) {
  const mine = store.get("library", []);
  const f = el("input", { type: "file", accept: ".json", hidden: true, onchange: async () => {
    try { const d = JSON.parse(await f.files[0].text()); if (!Array.isArray(d.labels)) throw 0; if (!store.set("library", [...d.labels.map((x) => ({ ...merge(x), set: x.set ?? d.set })), ...mine])) { note.textContent = "There isn't enough browser storage for that file. Delete some labels first."; return; } find = ""; inSet = d.set ?? ""; library(); } catch { note.textContent = "That isn't a LabelNook backup file."; }
  } });
  const note = el("p", { className: "hint", role: "status" }, gone ? "Deleted. " : mine.length ? "" : "Nothing saved yet. Use Save to keep the label you're working on.");
  if (gone) note.append(el("button", { className: "box", onclick: () => { store.set("library", gone); library(); } }, "Undo"));
  const sets = [...new Set(mine.map((d) => d.set || SETS))];
  if (!sets.includes(inSet)) inSet = "";
  const grid = el("div", { className: "cards" });
  const fillGrid = () => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = mine.map((d, i) => [d, i]).filter(([d]) => (!inSet || (d.set || SETS) === inSet) && words.every((w) => titleOf(d).toLowerCase().includes(w)));
    grid.replaceChildren(...hit.map(([d, i]) => card(titleOf(d), merge(d), () => { const top = $("lib").scrollTop; store.set("library", mine.filter((_, j) => j !== i)); library(mine); $("lib").scrollTop = top; })));
    if (mine.length && !hit.length) grid.append(el("p", { className: "hint" }, "No saved label matches that."));
  };
  const tools = el("div", { className: "row", hidden: mine.length < 9 }, el("input", { type: "search", style: "flex:1;min-width:180px;width:auto", placeholder: `Search ${mine.length} labels`, "aria-label": "Search labels", value: find, oninput: (e) => { find = e.target.value; fillGrid(); } }),
    sets.length > 1 ? el("select", { style: "width:auto", "aria-label": "Set", onchange: (e) => { inSet = e.target.value; fillGrid(); } }, el("option", { value: "" }, "All sets"), sets.map((s) => el("option", { value: s, selected: s === inSet }, s))) : null);
  fillGrid();
  $("lib").replaceChildren(
    el("div", { className: "dh" }, el("h2", {}, "My labels"), f, el("button", { className: "box", onclick: () => f.click() }, "Import"), el("button", { className: "box", disabled: !mine.length, onclick: () => save("labelnook-backup.json", new Blob([JSON.stringify({ labels: mine }, null, 1)], { type: "application/json" })) }, "Export"), el("button", { className: "icon", "aria-label": "Close", onclick: () => $("lib").close() }, svg(UI.close))),
    note, tools, grid,
    el("h2", {}, "Start from an example"), el("div", { className: "cards" }, STARTERS.map(([n, d]) => card(n, d()))));
  if (!$("lib").open) $("lib").showModal();
}

/* ---------- create with AI ---------- */
const AI_FONTS = ["Barlow Condensed", "Barlow", "Zilla Slab", "JetBrains Mono"];
let answer = "", dropped = new Set(); // kept while the page is open, so closing the window loses nothing
const loaded = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** Copies text; when the browser refuses, shows it selected so it can be copied by hand. */
async function copyText(text, box, status) {
  try { await navigator.clipboard.writeText(text); status.textContent = "Copied."; return true; }
  catch { box.value = text; box.closest("details").open = true; box.focus(); box.select(); status.textContent = "Your browser blocked copying. Copy the selected text yourself."; return false; }
}
function aiDialog() {
  const opt = { len: doc.autoLen ? 30 : doc.len, tape: doc.tape, fonts: AI_FONTS, icons: iconNames, findIcon: closestIcon };
  const wish = el("textarea", { className: "wish", value: store.get("wish", ""), "aria-label": "What labels do you want?", placeholder: "10 labels for M3 screws, 6 to 30 mm long, countersunk", oninput: () => { store.set("wish", wish.value); show(); } });
  const text = el("textarea", { readOnly: true, spellcheck: false, "aria-label": "Instructions for the AI" });
  const show = () => { text.value = instructions(wish.value, opt); };
  const copied = el("span", { className: "hint", role: "status", style: "margin:0" });
  const paste = el("textarea", { value: answer, spellcheck: false, "aria-label": "The AI's answer", placeholder: "Paste the AI's whole answer here", onpaste: (e) => {
    const t = e.clipboardData.getData("text"); if (t.length < 20000) return;
    e.preventDefault(); paste.setRangeText(t, paste.selectionStart, paste.selectionEnd, "end"); paste.dispatchEvent(new Event("input")); // the browser's own paste takes many seconds for long text
  }, oninput: () => { answer = paste.value; dropped = new Set(); run++; result.replaceChildren(); clearTimeout(wait); wait = setTimeout(check, 250); } });
  const result = el("div", {}); let wait = 0, run = 0;

  async function check() {
    const mine = ++run, r = readAnswer(answer, opt);
    if (!answer.trim()) return result.replaceChildren();
    const status = el("span", { className: "hint", role: "status", style: "margin:0" });
    const manual = el("textarea", { readOnly: true, spellcheck: false, "aria-label": "Message for the AI" });
    const fix = (list) => el("div", {}, el("div", { className: "row" }, el("button", { className: "box", onclick: () => copyText(fixRequest(list), manual, status) }, svg(UI.copy), "Copy problems for the AI"), status), el("details", { className: "plain" }, el("summary", {}, "Show message"), manual));
    if (r.error) return result.replaceChildren(el("p", { className: "bad", role: "alert" }, r.error), ...(r.problems.length ? [fix(r.problems)] : []));

    // Draw every label once: only the real layout knows whether the text fits.
    const items = [];
    for (const it of r.items) {
      if (!it.label) { items.push(it); continue; }
      const d = merge({ ...it.label, tape: opt.tape }), img = d.side.type === "image" ? await loaded(d.side.img) : null;
      if (mine !== run) return;
      if (d.side.type === "image" && !img) it.issues.push("The picture can't be opened.");
      try { items.push({ ...it, d, issues: [...it.issues, ...render(d, {}, img).warnings] }); } catch { items.push({ ...it, label: null, issues: ["This label can't be drawn."] }); }
      if (items.length % 20 === 0) { await new Promise((ok) => setTimeout(ok)); if (mine !== run) return; }
    }
    const list = () => {
      const left = items.filter((it) => !dropped.has(it.n)), good = left.filter((it) => it.d), name = r.set || "From AI";
      const all = [...r.problems, ...left.flatMap((it) => it.issues.map((t) => `Label ${it.n}${it.d ? ` (${titleOf(it.d).slice(0, 40)})` : ""}: ${t}`))];
      const add = el("button", { className: "main", disabled: !good.length, onclick: () => {
        if (!store.set("library", [...good.map((it) => ({ ...it.d, set: name })), ...store.get("library", [])])) { failed.textContent = "There isn't enough browser storage. Delete some saved labels first."; return; }
        answer = ""; dropped = new Set(); $("ai").close(); find = ""; inSet = name; library();
      } }, good.length === 1 ? "Add 1 label" : `Add ${good.length} labels`);
      const failed = el("span", { className: "bad", role: "alert" });
      result.replaceChildren(
        el("h2", {}, "3. Check and add"),
        el("div", { className: "row" }, add, el("span", { className: "hint", style: "margin:0" }, `They go to My labels, in the set "${name}". Click a label to open it in the designer.`), failed),
        ...(all.length ? [el("div", { className: "issues" }, el("p", { role: "status" }, all.length === 1 ? "1 thing to check" : `${all.length} things to check`), el("ul", {}, all.slice(0, 8).map((t) => el("li", {}, t)), all.length > 8 ? el("li", {}, `and ${all.length - 8} more`) : null), fix(all))] : []),
        el("div", { className: "cards" }, good.map((it) => card(titleOf(it.d), it.d, () => { dropped.add(it.n); list(); }, it.issues.length ? el("span", { className: "flagged" }, "Check this one") : null))));
    };
    list();
  }

  show();
  $("ai").replaceChildren(
    el("div", { className: "dh" }, el("h2", {}, "Create with AI"), el("button", { className: "icon", "aria-label": "Close", onclick: () => $("ai").close() }, svg(UI.close))),
    el("p", { className: "hint", style: "margin:0" }, "Works with any AI chat, such as Claude or ChatGPT. You copy the text yourself; LabelNook sends nothing."),
    el("h2", {}, "1. Say what you need"), wish,
    el("div", { className: "row", style: "margin-top:8px" }, el("button", { className: "main", onclick: async () => { if (await copyText(text.value, text, copied)) copied.textContent = "Copied. Paste it into your AI chat."; } }, svg(UI.copy), "Copy instructions for AI"), copied),
    el("details", { className: "plain" }, el("summary", {}, "Show instructions"), text),
    el("h2", {}, "2. Paste the answer"), paste, result);
  $("ai").showModal(); check();
}

/* ---------- wiring ---------- */
function build() { modeUI(); lines(); side(); seriesUI(); stylePanel(); draw(); }
for (const [id, ic] of [["undo", UI.undo], ["redo", UI.redo], ["prev", UI.prev], ["next", UI.next], ["less", UI.minus], ["more", UI.plus]]) $(id).append(svg(ic));
$("undo").onclick = () => travel(past, future); $("redo").onclick = () => travel(future, past);
$("prev").onclick = () => { page--; draw(); }; $("next").onclick = () => { page++; draw(); };
$("new").onclick = () => { setDoc(newDoc({ len: doc.len, tape: doc.tape, font: doc.font })); focusLine(0); };
$("save").onclick = () => { const m = store.get("library", []); const ok = store.set("library", [doc, ...m.filter((d) => JSON.stringify(d) !== JSON.stringify(doc))]); say(ok ? "Saved to My labels." : "Couldn't save: this browser's storage is full or blocked.", !ok); };
$("open").onclick = () => library();
$("make").append(svg(UI.ai), "Create with AI"); $("make").onclick = aiDialog;
$("ai").addEventListener("click", (e) => { if (e.target === $("ai")) $("ai").close(); });
$("lib").addEventListener("click", (e) => { if (e.target === $("lib")) $("lib").close(); });
const setCopies = (n) => { prefs.copies = Math.max(1, Math.min(99, Math.round(n) || 1)); $("copies").value = prefs.copies; changed(); };
$("copies").value = prefs.copies; $("copies").onchange = (e) => setCopies(+e.target.value);
$("less").onclick = () => setCopies(prefs.copies - 1); $("more").onclick = () => setCopies(prefs.copies + 1);
pictureGestures();
$("print").onclick = printAll;
$("one").onclick = () => { const p = page, n = prefs.copies; const l = all().slice(p * n, p * n + n); resumeAt = 0; printJob(l).then(() => { resumeAt = 0; bar(); }); };
$("stop").onclick = () => { job?.abort(); say("Stopping after this label…"); };
$("connect").onclick = async () => { if (printer.connected) return printer.disconnect(); await run(async () => say(printer.info.problem ?? "Connected.", !!printer.info.problem)); };
printer.addEventListener("change", () => bar());
$("adders").append(
  el("button", { className: "main", onclick: () => addLine(doc.lines.length) }, svg(UI.plus), "Line"),
  el("button", { className: "box", onclick: () => addLine(doc.lines.length, "code") }, svg(UI.barcode), "Barcode"),
  el("button", { className: "box", onclick: () => addLine(doc.lines.length, "rule") }, svg(UI.minus), "Divider"),
  el("button", { className: "box", onclick: () => insert("{date}") }, "Insert date"));
addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || $("lib").open || $("ai").open) return; const k = e.key.toLowerCase();
  if (k === "p") { e.preventDefault(); printAll(); } else if (k === "s") { e.preventDefault(); $("save").click(); }
  else if (k === "z") { e.preventDefault(); $(e.shiftKey ? "redo" : "undo").click(); } else if (k === "y") { e.preventDefault(); $("redo").click(); }
});
addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
addEventListener("drop", (e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); pickImage(f); } });
addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f && !$("lib").open && !$("ai").open) { e.preventDefault(); pickImage(f); } });
addEventListener("beforeunload", commit);
new ResizeObserver(() => draw()).observe($("stage"));

(async () => {
  await Promise.all(["Barlow", "Barlow Condensed", "Zilla Slab", "JetBrains Mono"].flatMap((f) => [500, 700].map((w) => document.fonts.load(`${w} 40px "${f}"`)))).catch(() => {});
  loadImage(); build(); undoState();
  if (!printer.supported) say("Printing needs Chrome or Edge on a computer with Bluetooth. You can still design here.", true);
})();
window.__studio = { render, newDoc, newLine, get doc() { return doc; }, printer };
