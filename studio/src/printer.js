// Bluetooth driver for the Fichero D11s. Command bytes come from the original project.
import { CMD, SERVICE_UUID, WRITE_CHAR_UUID, NOTIFY_CHAR_UUID, BYTES_PER_ROW, CHUNK_SIZE, CHUNK_DELAY_MS } from "../../web/src/lib/fichero/constants";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const HEAD = BYTES_PER_ROW * 8;

/** Landscape 1-bit bitmap {w,h,px} (1 = black, h = 96) -> raster rows, rotated 90° clockwise as the printer expects. */
export function toRaster({ w, h, px }) {
  const out = new Uint8Array(w * BYTES_PER_ROW);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[y * w + x]) { const col = h - 1 - y; out[x * BYTES_PER_ROW + (col >> 3)] |= 0x80 >> (col & 7); }
  return out;
}

function problem(b) {
  if (b & 0x02) return "The printer cover is open. Close it and try again.";
  if (b & 0x04) return "The printer is out of labels.";
  if (b & 0x50) return "The printer is too hot. Give it a minute to cool down.";
  return null;
}

export class Printer extends EventTarget {
  device = null; write = null; info = {}; busy = false;
  #buf = []; #waiter = null; #queue = Promise.resolve(); #timer = 0;

  get supported() { return !!navigator.bluetooth; }
  get connected() { return !!this.write && !!this.device?.gatt?.connected; }
  #changed() { this.dispatchEvent(new Event("change")); }

  async connect() {
    if (this.connected) return;
    if (!this.device) {
      const dev = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: "FICHERO" }, { namePrefix: "D11s" }],
        optionalServices: [SERVICE_UUID],
      });
      dev.addEventListener("gattserverdisconnected", () => this.#lost());
      this.device = dev;
    }
    try {
      const server = await this.device.gatt.connect();
      const svc = await server.getPrimaryService(SERVICE_UUID);
      const write = await svc.getCharacteristic(WRITE_CHAR_UUID);
      const notify = await svc.getCharacteristic(NOTIFY_CHAR_UUID);
      notify.addEventListener("characteristicvaluechanged", (e) => {
        const v = e.target.value;
        this.#buf.push(...new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        this.#waiter?.resolve();
      });
      await notify.startNotifications();
      this.write = write;
      const text = (r) => new TextDecoder().decode(r).trim();
      this.info = { name: this.device.name, model: text(await this.cmd(CMD.getModel, 2000)), firmware: text(await this.cmd(CMD.getFirmware, 2000)) };
      await this.poll();
    } catch (e) {
      const dev = this.device;
      this.device = null;             // next click shows the picker again
      this.write = null;
      try { dev?.gatt?.disconnect(); } catch {}
      this.#changed();
      throw e;
    }
    clearInterval(this.#timer);
    this.#timer = setInterval(() => { if (!this.busy && this.connected) this.poll().catch(() => {}); }, 15000);
    this.#changed();
  }

  disconnect() { const d = this.device; this.#lost(); this.device = null; d?.gatt?.disconnect(); this.#changed(); }

  #lost() {
    clearInterval(this.#timer);
    this.write = null;
    this.#waiter?.reject(new Error("The printer disconnected."));
    this.#changed();
  }

  /** Commands run strictly one after another, so a battery check can never land inside a print job. */
  #exclusive(fn) { const p = this.#queue.then(fn); this.#queue = p.catch(() => {}); return p; }

  cmd(bytes, waitMs = 0) {
    return this.#exclusive(async () => {
      if (!this.write) throw new Error("The printer is not connected.");
      if (!waitMs) { await this.write.writeValueWithoutResponse(new Uint8Array(bytes)); return new Uint8Array(); }
      this.#buf = [];
      let timer;
      // Listen before writing: a fast reply must not be missed.
      const reply = new Promise((resolve, reject) => {
        this.#waiter = { resolve, reject };
        timer = setTimeout(resolve, waitMs);
      });
      reply.catch(() => {});
      try {
        await this.write.writeValueWithoutResponse(new Uint8Array(bytes));
        await reply;
        if (this.#buf.length) await sleep(50);
      } finally { clearTimeout(timer); this.#waiter = null; }
      return new Uint8Array(this.#buf);
    });
  }

  async status() { const r = await this.cmd(CMD.getStatus, 2000); return r.length ? r[r.length - 1] : null; }

  async poll() {
    const b = await this.cmd(CMD.getBattery, 2000);
    if (b.length >= 2) { this.info.battery = b[b.length - 1]; this.info.charging = b[b.length - 2] !== 0; }
    const s = await this.status();
    this.info.problem = s === null ? null : problem(s);
    this.#changed();
  }

  setAutoOff(min) { return this.cmd(CMD.setShutdownTime(min), 2000); }

  /** labels: array of functions returning a bitmap. Resolves with how many were printed; throws with .done set. */
  async print(labels, { density, paper, onProgress, signal }) {
    this.busy = true;
    let done = 0;
    try {
      await this.cmd(CMD.setDensity(density), 2000);
      await sleep(100);
      for (const make of labels) {
        if (signal?.aborted) break;
        onProgress?.(done, labels.length);
        const s = await this.status();
        const why = s === null ? null : problem(s);
        if (why) throw new Error(why);

        const bmp = make();
        const raster = toRaster(bmp);
        await this.cmd(CMD.setPaperType(paper), 2000);
        await sleep(50);
        await this.cmd(new Array(12).fill(0));
        await sleep(50);
        await this.cmd(CMD.enablePrinter);
        await sleep(50);
        const data = new Uint8Array(8 + raster.length);
        data.set([0x1d, 0x76, 0x30, 0, BYTES_PER_ROW, 0, bmp.w & 255, bmp.w >> 8]);
        data.set(raster, 8);
        for (let i = 0; i < data.length; i += CHUNK_SIZE) {
          await this.cmd(data.slice(i, i + CHUNK_SIZE));
          await sleep(CHUNK_DELAY_MS);
        }
        await sleep(500);
        await this.cmd(CMD.formFeed);
        await sleep(300);
        const r = await this.cmd(CMD.stopPrint, 60000);
        if (r[0] === 0xff && r.length > 1) {
          const e = r[1];
          throw new Error(problem((e & 2 ? 2 : 0) | (e & 4 ? 4 : 0) | (e & 1 ? 0x40 : 0)) ?? "The printer battery is too low to print.");
        }
        if (!r.length) throw new Error("The printer didn't confirm the label. Check whether it came out.");
        done++;
        onProgress?.(done, labels.length);
      }
      return done;
    } catch (e) { e.done = done; throw e; }
    finally { this.busy = false; this.#changed(); }
  }
}
