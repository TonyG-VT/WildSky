#!/usr/bin/env node
// Contact sheets: a folder's pictures small in a grid, in name order, each captioned with its file name,
// so a person or a check job can look through a whole run in a few images and then open the full-size
// pictures that need a closer look. Name pictures plainly (such as 07-first-ask--choices.png): the name
// is the caption.
//
// The studio's one contact-sheet maker (2026-11-26). Its base is Hey Doodle's sheet.mjs
// (~/.claude/skills/hey-doodle-lessons/scripts/sheet.mjs, every lesson batch since 2026-11-12): several
// sheets of COLS x ROWS each, so a long run stays readable, and --only to pick pictures. From Riverheart's
// tools/build/contact-sheet.mjs (Builds 1 to 4, 2026-11-24 to 26) it takes JPEG pictures, a title, tidy
// captions and one sheet for everything (--rows 0). Nothing is written into the pictures' folder unless
// --out points there.
//
//   node contact_sheet.mjs DIR [--out DIR/sheets] [--cols 4] [--rows 3] [--width 2400] [--only REGEX]
//                              [--title TEXT] [--raw-names] [--png] [--playwright DIR]
// --rows 0     one sheet with every picture
// --raw-names  captions are the file names as they are (default: "07-first-ask--choices" reads "07  first ask · choices")
// --png        PNG sheets (default JPEG, quality 85, much smaller)
// Writes OUT/sheet-01.jpg, sheet-02.jpg ... and prints their paths. Exit 0 done, 1 no pictures or a failure, 2 a wrong call.
// Playwright: run from a folder whose node_modules has it, or pass --playwright DIR (scripts/pw.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPlaywright, takePlaywrightArg } from './pw.mjs';

const PICTURE = /\.(png|jpe?g|webp)$/i;

/** The caption for a picture's file name. */
export function caption(file, raw = false) {
    if (raw) return file;
    return file.replace(PICTURE, '').replace(/^(\d+)-/, '$1  ').replace(/--/g, ' · ').replace(/-/g, ' ');
}

/** The pictures in `dir` to put on sheets, in name order: not earlier sheets, and only those matching `only`. */
export function picturesIn(dir, only = null) {
    return fs.readdirSync(dir)
        .filter((f) => PICTURE.test(f) && !/^(contact-sheet|sheet-\d+)/.test(f) && !f.startsWith('.') && (!only || only.test(f)))
        .sort();
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function main(argv) {
    const [pwDir, args] = takePlaywrightArg(argv);
    const valued = ['--out', '--cols', '--rows', '--width', '--only', '--title'];
    const opt = (name, fallback) => {
        const i = args.indexOf(`--${name}`);
        return i >= 0 ? args[i + 1] : fallback;
    };
    const plain = args.filter((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]));
    const unknown = args.filter((a) => a.startsWith('--') && !valued.includes(a) && a !== '--raw-names' && a !== '--png');
    const cols = Number(opt('cols', '4')), rows = Number(opt('rows', '3')), width = Number(opt('width', '2400'));
    if (plain.length !== 1 || unknown.length || !(cols >= 1) || !(rows >= 0) || !(width >= 200)) {
        console.error('usage: node contact_sheet.mjs DIR [--out DIR/sheets] [--cols 4] [--rows 3] [--width 2400] [--only REGEX] [--title TEXT] [--raw-names] [--png] [--playwright DIR]');
        return 2;
    }
    const dir = path.resolve(plain[0]);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        console.error(`contact_sheet: no such folder: ${dir}`);
        return 2;
    }
    const files = picturesIn(dir, opt('only') ? new RegExp(opt('only')) : null);
    if (!files.length) {
        console.error(`contact_sheet: no pictures in ${dir}`);
        return 1;
    }
    const out = path.resolve(opt('out', path.join(dir, 'sheets')));
    fs.mkdirSync(out, { recursive: true });
    const title = opt('title', '');
    const raw = args.includes('--raw-names');
    const png = args.includes('--png');
    const per = rows === 0 ? files.length : cols * rows;
    const sheets = Math.ceil(files.length / per);

    const { chromium } = loadPlaywright(pwDir);
    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
    // The page is a file beside the sheets, so the browser reads the pictures from disk, not as text in the page.
    const html = path.join(out, '.contact-sheet.html');
    const written = [];
    try {
        for (let s = 0; s < sheets; s++) {
            const chunk = files.slice(s * per, (s + 1) * per);
            const head = title ? `${title}${sheets > 1 ? ` (${s + 1} of ${sheets})` : ''}` : '';
            fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; padding: 16px; background: #14171b; color: #e8edf3; font: 15px system-ui, sans-serif; }
    h1 { margin: 0 0 14px; font-size: 22px; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(${cols}, 1fr); gap: 12px; }
    figure { margin: 0; }
    img { width: 100%; display: block; border-radius: 4px; border: 1px solid #333a43; }
    figcaption { padding: 5px 2px 0; color: #c9d1db; overflow-wrap: anywhere; }
</style>${head ? `<h1>${esc(head)}</h1>` : ''}<div class="grid">${chunk.map((f) => `<figure><img src="${pathToFileURL(path.join(dir, f)).href}"><figcaption>${esc(caption(f, raw))}</figcaption></figure>`).join('')}</div>`);
            await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
            const broken = await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().then(() => null, () => img.getAttribute('src')))).then((r) => r.filter(Boolean)));
            if (broken.length) throw new Error(`these pictures didn't load: ${broken.join(', ')}`);
            const file = path.join(out, `sheet-${String(s + 1).padStart(2, '0')}.${png ? 'png' : 'jpg'}`);
            await page.screenshot({ path: file, fullPage: true, ...(png ? {} : { type: 'jpeg', quality: 85 }) });
            written.push(file);
        }
    } finally {
        fs.rmSync(html, { force: true });
        await browser.close();
    }
    console.log(written.join('\n'));
    console.error(`contact_sheet: ${files.length} pictures on ${written.length} sheet${written.length === 1 ? '' : 's'} in ${out}`);
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    process.exitCode = await main(process.argv.slice(2)).catch((e) => { console.error(`contact_sheet: ${e.message}`); return 1; });
}
