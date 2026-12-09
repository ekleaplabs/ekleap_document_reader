// Generates test PDFs that exercise the risky parts of the viewer:
// external/internal/blocked links, CJK text (needs bundled CMaps), a JPEG 2000 image (needs wasm),
// many pages (lazy rendering) and a corrupt file. The JPEG 2000 image needs macOS `sips`; elsewhere
// a plain image takes its place, so the wasm decoder is only exercised on macOS.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = new URL("fixtures/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

function jp2Image() {
  const w = 64, h = 64;
  const bmp = Buffer.alloc(54 + w * h * 3);
  bmp.write("BM", 0);
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(w, 18);
  bmp.writeInt32LE(h, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = 54 + (y * w + x) * 3; // BGR
      bmp[o] = x * 4;
      bmp[o + 1] = 40;
      bmp[o + 2] = 255 - y * 4;
    }
  const tmp = join(tmpdir(), `ekleap-labs-fixture-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  writeFileSync(join(tmp, "img.bmp"), bmp);
  try {
    execFileSync("sips", ["-s", "format", "jp2", join(tmp, "img.bmp"), "--out", join(tmp, "img.jp2")], { stdio: "ignore" });
    return readFileSync(join(tmp, "img.jp2"));
  } catch {
    return undefined;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function image() {
  const jp2 = jp2Image();
  if (jp2) return { dict: "/Filter/JPXDecode", data: jp2 };
  return { dict: "/ColorSpace/DeviceRGB/BitsPerComponent 8", data: Buffer.alloc(64 * 64 * 3, 0x80) };
}
const img = image();

function writePdf(file, pageCount) {
  const objs = []; // index = object number - 1
  const set = (n, body) => (objs[n - 1] = Buffer.isBuffer(body) ? body : Buffer.from(body, "latin1"));
  const stream = (dict, data) =>
    Buffer.concat([Buffer.from(`<<${dict}/Length ${data.length}>>\nstream\n`, "latin1"), data, Buffer.from("\nendstream")]);

  const firstPage = 8;
  const pageRef = (i) => `${firstPage + i * 2} 0 R`; // page i (0-based) object, its content is the next number
  const kids = Array.from({ length: pageCount }, (_, i) => pageRef(i)).join(" ");

  set(1, "<</Type/Catalog/Pages 2 0 R>>");
  set(2, `<</Type/Pages/Kids[${kids}]/Count ${pageCount}>>`);
  set(3, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  set(4, "<</Type/Font/Subtype/Type0/BaseFont/STSong-Light-UniGB-UCS2-H/Encoding/UniGB-UCS2-H/DescendantFonts[5 0 R]>>");
  set(5, "<</Type/Font/Subtype/CIDFontType0/BaseFont/STSong-Light/CIDSystemInfo<</Registry(Adobe)/Ordering(GB1)/Supplement 2>>/FontDescriptor 6 0 R/DW 1000>>");
  set(6, "<</Type/FontDescriptor/FontName/STSong-Light/Flags 6/FontBBox[-25 -254 1000 880]/ItalicAngle 0/Ascent 880/Descent -120/CapHeight 880/StemV 93>>");
  set(7, stream(`/Type/XObject/Subtype/Image/Width 64/Height 64${img.dict}`, img.data));

  const text = (x, y, size, s) => `BT /F1 ${size} Tf ${x} ${y} Td (${s.replace(/[()\\]/g, "\\$&")}) Tj ET\n`;
  const link = (rect, action) => `<</Type/Annot/Subtype/Link/Rect[${rect}]/Border[0 0 1]/C[0 0 1]/${action}>>`;

  for (let i = 0; i < pageCount; i++) {
    let content = text(72, 750, 12, `Page ${i + 1} of ${pageCount}`);
    let annots = "";
    if (i === 0) {
      content += text(72, 700, 24, "ekleap labs PDF Reader fixture");
      content += text(72, 660, 14, "External link: https://example.com/");
      content += text(72, 630, 14, "Internal link: go to page 3");
      content += text(72, 600, 14, "Blocked link: javascript:alert(1)");
      content += text(72, 570, 14, "Search word: zebrafish");
      annots = `/Annots[${link("68 655 330 676", "A<</S/URI/URI(https://example.com/)>>")} ${link(
        "68 625 250 646",
        `Dest[${pageRef(2)}/XYZ null null null]`,
      )} ${link("68 595 300 616", "A<</S/URI/URI(javascript:alert\\(1\\))>>")}]`;
    } else if (i === 1) {
      content += text(72, 720, 14, "CJK text below needs the bundled CMaps:");
      content += "BT /F2 32 Tf 72 660 Td <4F60597D4E16754C> Tj ET\n"; // 你好世界
    } else if (i === 2) {
      content += text(72, 720, 14, "JPEG 2000 image below needs the wasm decoder:");
      content += "q 200 0 0 200 72 480 cm /Im1 Do Q\n";
    } else if (i === 119) {
      content += text(72, 700, 14, "Second match for the search word: zebrafish");
    }
    set(
      firstPage + i * 2,
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>/XObject<</Im1 7 0 R>>>>/Contents ${
        firstPage + i * 2 + 1
      } 0 R${annots}>>`,
    );
    set(firstPage + i * 2 + 1, stream("", Buffer.from(content, "latin1")));
  }

  const parts = [Buffer.from("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets = [];
  let pos = parts[0].length;
  objs.forEach((body, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from("\nendobj\n")]);
    offsets.push(pos);
    parts.push(chunk);
    pos += chunk.length;
  });
  const xref =
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${pos}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  writeFileSync(join(dir, file), Buffer.concat(parts));
}

writePdf("fixture.pdf", 150);
writePdf("large.pdf", 2000);
writeFileSync(join(dir, "broken.pdf"), "%PDF-1.7\nthis is not a real pdf\n");
const longCell = "A long cell that must wrap inside its column instead of stretching the table off screen. ".repeat(4);
writeFileSync(
  join(dir, "sample.md"),
  `# Markdown preview sample

Intro paragraph with \`inline code\`, **bold**, a [link](https://example.com/) and <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd>.

## Wide table

| # | Item | Details | Owner | Amount |
|:-:|------|---------|-------|-------:|
| 1 | Scope | ${longCell} | Team A | 1,200 |
| 2 | Build | Short | Team B | 35,000 |
| 3 | Launch | Line one<br>line two | Team C | 9 |

## Other blocks

> A quote with a second sentence.

\`\`\`ts
const answer: number = 42;
\`\`\`

- One
- Two

---

### Heading three

> [!TIP]
> Callouts use the GitHub alert syntax.

> [!WARNING]
> Second callout.

- [x] Done task
- [ ] Open task

Text with a footnote.[^1]

![Diagram](image.svg "A caption for the image")

<details><summary>More details</summary>

Hidden content.

</details>

[^1]: The footnote text.
`,
);
writeFileSync(
  join(dir, "image.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="360"><rect width="960" height="360" fill="#386bd9"/><circle cx="480" cy="180" r="110" fill="#fff" opacity=".85"/></svg>`,
);
try {
  // Optional: needs macOS Swift + PDFKit. The password test is skipped without it.
  execFileSync("swift", [new URL("encrypt.swift", import.meta.url).pathname, join(dir, "fixture.pdf"), join(dir, "encrypted.pdf")], {
    stdio: "ignore",
  });
} catch {
  rmSync(join(dir, "encrypted.pdf"), { force: true });
}
console.log(`fixtures written to ${dir}`);
