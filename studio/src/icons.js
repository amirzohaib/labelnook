import * as m from "@mdi/js";
import all from "./all-icons.json";
// Icons that can go on a label. Names double as search words.
export const LABEL_ICONS = {
  "screw countersunk": m.mdiScrewFlatTop, "screw machine flat": m.mdiScrewMachineFlatTop, "screw machine round": m.mdiScrewMachineRoundTop,
  "screw round head": m.mdiScrewRoundTop, "screw lag wood": m.mdiScrewLag, "nut": m.mdiNut, "wrench spanner": m.mdiWrench, "pipe wrench": m.mdiPipeWrench,
  "screwdriver": m.mdiScrewdriver, "hammer": m.mdiHammer, "tools": m.mdiHammerWrench, "toolbox": m.mdiToolbox, "hand saw": m.mdiHandSaw,
  "circular saw": m.mdiCircularSaw, "saw blade": m.mdiSawBlade, "ruler": m.mdiRuler, "tape measure": m.mdiTapeMeasure, "knife cutter": m.mdiBoxCutter,
  "scissors": m.mdiContentCut, "magnet": m.mdiMagnet, "spring clip": m.mdiPaperclip, "cog gear": m.mdiCog, "pipe": m.mdiPipe, "valve": m.mdiPipeValve,
  "resistor": m.mdiResistor, "led": m.mdiLedOn, "chip ic": m.mdiChip, "integrated circuit": m.mdiIntegratedCircuitChip, "memory": m.mdiMemory,
  "raspberry pi": m.mdiRaspberryPi, "sensor thermometer": m.mdiThermometer, "gauge": m.mdiGauge, "battery": m.mdiBattery, "fuse": m.mdiFuse,
  "power plug": m.mdiPowerPlug, "socket": m.mdiPowerSocketDe, "switch": m.mdiLightSwitch, "flash electric": m.mdiFlash, "usb": m.mdiUsb,
  "usb c": m.mdiUsbCPort, "hdmi": m.mdiVideoInputHdmi, "ethernet cable": m.mdiEthernetCable, "ethernet port": m.mdiEthernet, "cable": m.mdiCableData,
  "antenna wifi": m.mdiWifi, "bluetooth": m.mdiBluetooth, "server": m.mdiServer, "hard disk": m.mdiHarddisk, "sd card": m.mdiSd, "fan": m.mdiFan,
  "3d printer": m.mdiPrinter3dNozzle, "soldering iron": m.mdiSolderingIron, "light bulb": m.mdiLightbulb, "headphones": m.mdiHeadphones, "speaker": m.mdiSpeaker, "camera": m.mdiCamera,
  "car": m.mdiCar, "car battery": m.mdiCarBattery, "oil": m.mdiOil, "engine": m.mdiEngine, "tyre tire": m.mdiTire, "bike": m.mdiBike,
  "glue bottle": m.mdiBottleTonic, "spray": m.mdiSpray, "paint brush": m.mdiBrush, "paint": m.mdiFormatPaint, "first aid": m.mdiMedicalBag,
  "warning": m.mdiAlert, "fire": m.mdiFire, "fragile glass": m.mdiGlassFragile, "this side up arrow": m.mdiArrowUpBold, "arrow right": m.mdiArrowRightBold, "arrow left": m.mdiArrowLeftBold, "arrow down": m.mdiArrowDownBold,
  "recycle": m.mdiRecycle, "trash": m.mdiTrashCan, "key": m.mdiKey, "lock": m.mdiLock, "box package": m.mdiPackageVariant, "archive": m.mdiArchive,
  "home": m.mdiHome, "garage": m.mdiGarage, "freezer snow": m.mdiSnowflake, "fridge": m.mdiFridge, "food": m.mdiSilverwareForkKnife, "coffee": m.mdiCoffee,
  "leaf plant": m.mdiLeaf, "flower": m.mdiFlower, "book": m.mdiBookOpenVariant, "gift": m.mdiGift, "christmas tree": m.mdiPineTree, "heart": m.mdiHeart, "star": m.mdiStar, "check": m.mdiCheckBold, "cross": m.mdiCloseThick, "phone": m.mdiPhone, "calendar": m.mdiCalendar, "dog": m.mdiDog, "cat": m.mdiCat,
};
for (const k in LABEL_ICONS) if (!LABEL_ICONS[k]) throw new Error("missing icon " + k);
const ALL = new Map(); // "mdi:hand-wash" -> { words, path }
for (const row of all) { const [name, words, path] = row.split("|"); ALL.set("mdi:" + name, { words: name.replace(/-/g, " ") + " " + words, path }); }
export const iconCount = ALL.size;
const own = (name) => Object.hasOwn(LABEL_ICONS, name);
export const iconNames = Object.keys(LABEL_ICONS);
/** The icon with this name, or the closest one for a word. Null when nothing fits. */
export const closestIcon = (name) => (own(name) || ALL.has(name) ? name : ALL.has("mdi:" + name) ? "mdi:" + name : findIcons(name.replace(/^mdi:/, "").replace(/-/g, " "))[0] ?? null);
export const iconPath = (name) => (own(name) ? LABEL_ICONS[name] : null) ?? ALL.get(name)?.path ?? m.mdiHelpCircleOutline;
export const iconLabel = (name) => name.replace(/^mdi:/, "").replace(/-/g, " ");
/** Hand-picked icons first, then the full set; names that start with the search word come before looser matches. */
export function findIcons(query) {
  const q = query.toLowerCase().split(/\s+/).filter(Boolean), mine = Object.keys(LABEL_ICONS);
  if (!q.length) return mine;
  const first = mine.filter((k) => q.every((w) => k.includes(w))), used = new Set(first.map((k) => LABEL_ICONS[k]));
  const rest = [];
  for (const [k, v] of ALL) if (!used.has(v.path) && q.every((w) => v.words.includes(w))) rest.push([(iconLabel(k).split(" ").includes(q[0]) ? 0 : 2) + (k.endsWith("-outline") ? 1 : 0), k.length, k]);
  return [...first, ...rest.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((r) => r[2])];
}
export const UI = {
  plus: m.mdiPlus, close: m.mdiClose, drag: m.mdiDragVertical, bold: m.mdiFormatBold, italic: m.mdiFormatItalic,
  left: m.mdiFormatAlignLeft, center: m.mdiFormatAlignCenter, right: m.mdiFormatAlignRight, justify: m.mdiFormatAlignJustify,
  vtop: m.mdiFormatVerticalAlignTop, vmid: m.mdiFormatVerticalAlignCenter, vbot: m.mdiFormatVerticalAlignBottom, veven: m.mdiDistributeVerticalCenter,
  undo: m.mdiUndo, redo: m.mdiRedo, bt: m.mdiBluetooth, print: m.mdiPrinter, folder: m.mdiFolderOutline, save: m.mdiContentSaveOutline,
  prev: m.mdiChevronLeft, next: m.mdiChevronRight, minus: m.mdiMinus, barcode: m.mdiBarcode, text: m.mdiFormatText, download: m.mdiDownload, copy: m.mdiContentCopy, ai: m.mdiCreation,
};
