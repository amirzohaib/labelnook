# LabelNook

An unofficial label designer for the **Fichero D11s** Bluetooth label printer (sold at Action). Design and print labels from your computer with one HTML file that works offline. There is nothing to install, no account and no phone app.

![The designer, with a live preview on a millimetre mat](docs/images/designer.png)

This is an unofficial fork of [0xMH/fichero-printer](https://github.com/0xMH/fichero-printer), which worked out the printer's Bluetooth protocol. This fork adds a new line-based designer on top of it.

**[Open LabelNook in your browser](https://amirzohaib.github.io/labelnook/)**, or download it to use it offline.

## Get started

1. Open the [web version](https://amirzohaib.github.io/labelnook/), or download [`LabelNook.html`](studio/dist/LabelNook.html) (use the **Download raw file** button).
2. Use Chrome or Edge on a computer with Bluetooth. Firefox and Safari can't print, because they don't support Web Bluetooth. Chrome on Android supports it too, but printing from a phone is untested.
3. Turn the printer on, and close the Fichero app on your phone so it lets go of the printer.
4. Click **Connect printer** and pick the device starting with `FICHERO` or `D11s`.

If the print sits off-centre, open **Printer settings**, print the alignment test, and enter the gaps you measure.

## What it does

![Sample labels, drawn dot for dot as they are sent to the printer](docs/images/labels.png)

- **Lines:** click **+ Line** or press Enter. Text resizes to fill the label and spaces itself evenly. Each line has its own size, weight and alignment.
- **Layouts:** bullet, numbered and checkbox lists, text turned left or right, left and right columns, write-on lines, borders, white on black, and cable flags.
- **Icons and signs:** over 7,000 searchable icons, which you can turn into warning, prohibition, mandatory or GHS-style signs.
- **Codes and pictures:** QR codes, Code 128 barcodes, and your own SVG or PNG files.
- **Photo labels:** choose **Only a picture** to print a photo without text. Drag it on the label to move it, scroll or pinch to resize it, and turn or brighten it if needed.
- **Series:** number labels automatically, or paste a list from a spreadsheet to get one label per row. If the labels run out, it can continue where it stopped.
- **Create with AI:** describe the labels you want, copy the instructions into any AI chat, and paste its answer back.
- **Dates:** `{date}` prints today's date, and `{date+90}` the date 90 days from now.
- **Library:** save labels in your browser, search them, and export or import them as JSON.

| Print a list | Label library |
|---|---|
| ![Printing one label per row of a list](docs/images/batch.png) | ![Saved labels with search and import](docs/images/library.png) |

### Create with AI

![Labels from an AI answer, ready to check and add](docs/images/create-with-ai.png)

1. Click **Create with AI**, say what you need, and copy the instructions. They describe the label format, your label size and the available icons.
2. Paste them into the AI chat of your choice, then paste its whole answer back into LabelNook.
3. Check the previews and add the labels. If something doesn't fit, copy the list of problems back to the AI.

LabelNook doesn't contact any AI service itself, so it needs no account or API key.

It follows your system's dark mode:

![The designer in dark mode](docs/images/dark.png)

## Ready-made templates

Download a file from [`studio/templates`](studio/templates), then choose **My labels** and **Import**.

| File | Labels |
|---|---|
| `label-templates-40.json` | 40 for workshop, electronics, cables, car and kitchen |
| `label-templates-maker-40.json` | 40 for 3D printing and electronics |
| `layout-templates.json` | 82 blank layouts |
| `safety-labels-en.json`, `safety-labels-de.json` | 150 signs, in English and German |

> [!WARNING]
> The safety labels are simplified black-and-white symbols for private use. They are not certified signs and do not replace legally required safety or chemical labelling.

## Good to know

- Made for the **D11s**, with 14 mm wide labels. Other Fichero printers are untested, and some use different commands.
- The alignment defaults were measured on one printer, so yours may need a small correction.
- Labels are stored in your browser, also when you use the web version, and are not uploaded. The web version and the downloaded file keep separate lists. Clearing its site data deletes them, so use **Export** for a backup.

## Build it yourself

You need Node.js.

```sh
cd studio
npm install
npm run build
npm test   # optional
```

The result is `studio/dist/LabelNook.html`.

| Folder | Contents |
|---|---|
| `studio/` | LabelNook, new in this fork |
| `web/` | The original drag-and-drop web designer |
| `fichero/` | The original Python command-line tool, see its [guide](docs/ORIGINAL_README.md) |
| `docs/` | The [protocol reference](docs/PROTOCOL.md) and the images on this page |

Compared with the original, this fork adds `studio/`, replaces the logo in `web/`, and leaves out the GitHub Pages workflow.

## Credits and license

- [Hamza (0xMH)](https://github.com/0xMH/fichero-printer) reverse-engineered the protocol and wrote the Python tool and original designer. This fork would not exist without that work.
- [NiimBlue](https://github.com/MultiMote/niimblue) by MultiMote is where the original web designer comes from.
- Icons are from [Material Design Icons](https://pictogrammers.com/library/mdi/). Fonts are Barlow, JetBrains Mono and Zilla Slab.

Released under the [MIT license](LICENSE). The bundled fonts and icons keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This project is not affiliated with, or endorsed by, Fichero, Action or the printer's manufacturer. Product names belong to their owners.
