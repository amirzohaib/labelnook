# LabelNook: source

A line-based label designer for the Fichero D11s, added to this fork of
[0xMH/fichero-printer](https://github.com/0xMH/fichero-printer) (MIT). It shares the
protocol constants and barcode encoder in `../web/src`. The original designer is unchanged.

Open `dist/LabelNook.html` in Chrome or Edge. It is one file and works offline.

    npm install
    npm run build

- `src/layout.js` label description to 1-bit bitmap (fitting, spacing, QR, barcode, series)
- `src/printer.js` Web Bluetooth driver (queued commands, status check before every label)
- `src/app.js` interface

Labels are stored in the browser; use Export in My labels for a backup.
