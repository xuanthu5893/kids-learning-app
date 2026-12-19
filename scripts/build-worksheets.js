#!/usr/bin/env node
// Turns the printable worksheet PDFs in "Data hoc cho be/" into page images the app shows
// as writable worksheets, following the sections and order in scripts/worksheets-catalog.json.
//
// Usage:  node scripts/build-worksheets.js [book-id ...]
// Needs Ghostscript (gs) and ImageMagick (magick). Output goes to web/tailieu/ (git-ignored:
// the materials are third-party works for family use, served only from the local machine):
//   web/tailieu/catalog.json            sections → books → page count and page size
//   web/tailieu/<book-id>/001.webp ...  one image per page, long side PAGE_PX pixels
// A book whose images already exist is skipped unless named on the command line.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const CATALOG = require('./worksheets-catalog.json');
const SRC_DIR = path.join(ROOT, CATALOG.source);
const OUT_DIR = path.join(ROOT, 'web', 'tailieu');
const PAGE_PX = 1600;  // sharp on a 12.9" iPad when the page fills the screen height
const QUALITY = '72';  // webp quality: clear lines, ~100-200 KB per page

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// Each page's size in points as shown (crop box if the book uses it, else media box) and its
// /Rotate. Ghostscript's PNG output ignores /Rotate here, so pages are turned back afterwards.
function pdfPageSizes(file, useCropBox) {
  const box = useCropBox ? '/CropBox' : '/MediaBox';
  const out = run('gs', ['-q', '-dNODISPLAY', '-dNOSAFER', '-sFile=' + file, '-c',
    `File (r) file runpdfbegin 1 1 pdfpagecount { pdfgetpage dup ${box} pget pop aload pop ` +
    '4 { = } repeat /Rotate pget { = } { 0 = } ifelse } for quit']);
  // Per page: y1 x1 y0 x0 rotate (a box need not start at 0,0).
  const nums = out.trim().split(/\s+/).map(Number);
  const sizes = [];
  for (let i = 0; i + 4 < nums.length; i += 5) {
    const [y1, x1, y0, x0] = nums.slice(i, i + 4);
    const rotate = ((nums[i + 4] % 360) + 360) % 360;
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    sizes.push(rotate % 180 ? { w: h, h: w, rotate } : { w, h, rotate });
  }
  return sizes;
}

function buildBook(book) {
  const src = path.join(SRC_DIR, book.file);
  if (!fs.existsSync(src)) throw new Error('missing source ' + book.file);
  const dir = path.join(OUT_DIR, book.id);
  const sizes = pdfPageSizes(src, book.cropBox);
  const done = fs.existsSync(dir) && fs.readdirSync(dir).filter(f => f.endsWith('.webp')).length === sizes.length;
  const forced = process.argv.slice(2).includes(book.id);
  if (!done || forced) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-'));
    sizes.forEach((s, i) => {
      const dpi = Math.round(PAGE_PX * 72 / Math.max(s.w, s.h));
      const png = path.join(tmp, 'p.png');
      run('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=png16m', '-r' + dpi,
        '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-dFirstPage=${i + 1}`, `-dLastPage=${i + 1}`,
        ...(book.cropBox ? ['-dUseCropBox'] : []), '-o', png, src]);
      run('magick', [png, ...(s.rotate ? ['-rotate', String(-s.rotate)] : []), '-strip', '-quality', QUALITY, path.join(dir, String(i + 1).padStart(3, '0') + '.webp')]);
    });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const first = sizes[0];
  return { id: book.id, title: book.title, pages: sizes.length, aspect: +(first.w / first.h).toFixed(3) };
}

function main() {
  for (const tool of ['gs', 'magick']) {
    try { run(tool, ['--version']); } catch (_) { console.error(`"${tool}" not found (brew install ghostscript imagemagick)`); process.exit(2); }
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const sections = CATALOG.sections.map(sec => ({
    id: sec.id, subject: sec.subject, title: sec.title, icon: sec.icon,
    books: sec.books.map(b => {
      const t = Date.now();
      const r = buildBook(b);
      console.log(`${sec.title} / ${r.title}: ${r.pages} trang (${((Date.now() - t) / 1000).toFixed(0)}s)`);
      return r;
    }),
  }));
  fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify({ sections }, null, 1) + '\n');
  const pages = sections.reduce((a, s) => a + s.books.reduce((b, x) => b + x.pages, 0), 0);
  console.log(`Done: ${sections.length} sections, ${pages} pages → web/tailieu/`);
}

main();
