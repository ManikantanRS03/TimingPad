# Vendored libraries (§3.3)

Used only for vector PDF export (Phase 2). The app works without them and
falls back to the browser print dialog ("Save as PDF").

| File | Package | Version | License | sha256 |
|------|---------|---------|---------|--------|
| `jspdf.umd.min.js` | [jsPDF](https://github.com/parallax/jsPDF) | 2.5.2 | MIT (`LICENSE-jspdf.txt`) | `85ba2cc3ff858a20fa49fe6e457bec863ea40b55a9f3725e58a940e62f6f61a4` |
| `svg2pdf.umd.min.js` | [svg2pdf.js](https://github.com/yWorks/svg2pdf.js) | 2.2.4 | MIT (`LICENSE-svg2pdf.txt`) | `fdfbbf24d434fe653f7a553bd52093177702ddb285a57508f28cba3f303a33f6` |

Taken unmodified from the npm tarballs (`npm pack jspdf@2.5.2 svg2pdf.js@2.2.4`, `dist/` folder).
