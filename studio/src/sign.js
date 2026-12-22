// Puts an icon into a safety-sign shape, drawn for a 90-dot high printable area.
import { iconPath } from "./icons.js";
const cache = {};
export function sign(shape, icon) {
  const key = shape + icon;
  if (cache[key]) return cache[key];
  const W = shape === "warn" ? 100 : 90, H = 90, K = 4;
  const c = Object.assign(document.createElement("canvas"), { width: W * K, height: H * K }), x = c.getContext("2d");
  x.scale(K, K); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.fillStyle = x.strokeStyle = "#000"; x.lineJoin = "round";
  const put = (cx, cy, w, h, color = "#000") => {
    const n = 384, t = Object.assign(document.createElement("canvas"), { width: n, height: n }), y = t.getContext("2d");
    y.scale(16, 16); y.fillStyle = color; y.fill(new Path2D(iconPath(icon)));
    const d = y.getImageData(0, 0, n, n).data; let a = n, b = n, r = 0, q = 0;
    for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 60) { const X = i % n, Y = (i / n) | 0; a = Math.min(a, X); r = Math.max(r, X + 1); b = Math.min(b, Y); q = Math.max(q, Y + 1); }
    const f = Math.min(w / (r - a), h / (q - b)), dw = (r - a) * f, dh = (q - b) * f;
    x.drawImage(t, a, b, r - a, q - b, cx - dw / 2, cy - dh / 2, dw, dh);
  };
  const poly = (...p) => { x.beginPath(); p.forEach(([a, b]) => x.lineTo(a, b)); x.closePath(); x.stroke(); };
  const ring = (fill) => { x.beginPath(); x.arc(45, 45, fill ? 45 : 41, 0, 7); fill ? x.fill() : x.stroke(); };
  if (shape === "warn") { x.lineWidth = 6; poly([50, 5], [96, 85], [4, 85]); put(50, 58, 38, 39); }
  if (shape === "ban") {
    put(45, 45, 50, 50);
    for (const [w, col] of [[13, "#fff"], [7, "#000"]]) { x.lineWidth = w; x.strokeStyle = col; x.beginPath(); x.moveTo(16, 16); x.lineTo(74, 74); x.stroke(); }
    x.lineWidth = 7; ring(false);
  }
  if (shape === "must") { ring(true); put(45, 45, 56, 56, "#fff"); }
  if (shape === "ghs") { x.lineWidth = 4; poly([45, 3], [87, 45], [45, 87], [3, 45]); put(45, 45, 46, 46); }
  if (shape === "square") { x.beginPath(); x.roundRect(0, 0, 90, 90, 10); x.fill(); put(45, 45, 66, 66, "#fff"); }
  const o = Object.assign(document.createElement("canvas"), { width: W, height: H }), y = o.getContext("2d");
  y.imageSmoothingQuality = "high"; y.drawImage(c, 0, 0, W, H);
  return (cache[key] = o);
}
