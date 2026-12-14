// A first visit shows the page's dark loading card from the page's own first bytes: nothing in the built page's head makes the browser
// wait for another file before it paints (vite.config.ts, styles-in-the-page).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { build, type Plugin } from 'vite';
import settings from '../../vite.config.ts';

/** The built page of a tiny game whose main stylesheet is this one, its head, and every stylesheet file beside it. */
async function pageWith(styles: string) {
    const root = mkdtempSync(join(tmpdir(), 'aw-first-paint-'));
    try {
        writeFileSync(join(root, 'index.html'), '<!doctype html><html><head><style>html{background:#1b1f24}</style>'
            + '<script type="module" src="./main.js"></script></head><body></body></html>');
        writeFileSync(join(root, 'main.js'), "import './main.css'; void import('./later.js');");
        writeFileSync(join(root, 'main.css'), styles);
        writeFileSync(join(root, 'later.js'), "import './later.css';");
        writeFileSync(join(root, 'later.css'), '.later { color: red }');
        const plugins = (settings.plugins as Plugin[]).filter(({ name }) => name === 'styles-in-the-page');
        const output = await build({ root, configFile: false, base: settings.base!, plugins, logLevel: 'silent', build: { write: false } });
        const built = Array.isArray(output) ? output[0] : output;
        if (!built || !('output' in built)) throw new Error('Vite produced no bundle');
        const files = built.output.filter((item) => item.type === 'asset').map((item) => ({ name: item.fileName, text: String(item.source) }));
        const page = files.find(({ name }) => name === 'index.html')!.text;
        return { page, head: page.slice(0, page.indexOf('</head>')), sheets: files.filter(({ name }) => name.endsWith('.css')).map(({ text }) => text) };
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
}

it('carries its own styles in their place, and leaves the parts that load later their files', async () => {
    const { page, head, sheets } = await pageWith('.main { content: "$& kept" }');
    expect(head).not.toContain('rel="stylesheet"');
    expect([...head.matchAll(/<style>([^<]*)<\/style>/g)].map(([, styles]) => styles)).toEqual([expect.stringContaining('#1b1f24'), expect.stringContaining('"$& kept"')]);
    expect(page).not.toContain('.later');
    expect(sheets.map((text) => text.includes('.later'))).toEqual(expect.arrayContaining([true, false]));
});

it('leaves a stylesheet that names other files where it can find them', async () => {
    const { head } = await pageWith('.main { background: url("https://a.test/dot.png") }');
    expect(head).toContain('rel="stylesheet"');
    expect(head).not.toContain('a.test');
});
