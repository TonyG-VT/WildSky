// Exercise the real buttons in Node. The browser suite also checks native tab order and background focus.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readParams } from '../../src/core/params.ts';
import { BUILD } from '../../src/core/build.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, newSave, type SaveData, type SaveStore } from '../../src/core/save.ts';
import { createStoryRun, migrateRunSave, RUN_SAVE_SECTION, type RunManifest } from '../../src/core/story-run.ts';
import { mountGrownUp } from '../../src/ui/grown-up/grown-up.ts';
import { hideProblem, showProblem } from '../../src/ui/problem.ts';
import { mountSaveNotice } from '../../src/ui/save-notice.ts';

class Control extends EventTarget {
    dataset: Record<string, string> = {};
    attributes = new Map<string, string>();
    children: Control[] = [];
    parent?: Control;
    id = '';
    className = '';
    hidden = false;
    disabled = false;
    modal = false;
    textContent = '';
    constructor(readonly tag: string) { super(); }
    append(...nodes: Control[]) { nodes.forEach((n) => this.appendChild(n)); }
    appendChild(n: Control) { n.parent = this; this.children.push(n); return n; }
    replaceChildren(...nodes: Control[]) { this.children = []; this.append(...nodes); }
    setAttribute(k: string, v: string) { this.attributes.set(k, v); }
    removeAttribute(k: string) { this.attributes.delete(k); }
    focus() { focused = this; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
    showModal() { this.modal = true; }
    close() { this.modal = false; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((n) => n !== this); }
}
let focused: Control | undefined;
let body: Control;
let address: URL;
let reloaded: string | undefined;
const url = 'https://example.test/game/?fresh=1&seed=7&fresh=1#roost';
function find(node: Control, name: string): Control | undefined {
    if (node.className.split(' ').includes(name)) return node;
    for (const child of node.children) { const found = find(child, name); if (found) return found; }
}
beforeEach(() => {
    body = new Control('body');
    focused = undefined;
    reloaded = undefined;
    address = new URL(url);
    const location = {
        get href() { return address.href; }, reload() { reloaded = address.href; },
        replace(to: string) { address = new URL(to, address); reloaded = address.href; }
    };
    const history = { state: null, replaceState(_state: unknown, _title: string, to: string) { address = new URL(to, address); } };
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location, history }));
    vi.stubGlobal('document', {
        body, createElement: (tag: string) => new Control(tag), createElementNS: (_ns: string, tag: string) => new Control(tag),
        getElementById: () => null, querySelector: (s: string) => find(body, s.slice(1)), get activeElement() { return focused; }
    });
});
afterEach(() => { hideProblem(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('recovery', () => {
    it('hides the child’s recovery banner when the replacement commits and keeps one grown-up line', async () => {
        const disk = memoryStore(undefined, { ...newSave('Fern'), ended: 'damaged' });
        const keeper = await openKeeper(disk);
        expect(await disk.read()).toMatchObject({ player: 'Fern', ended: false, recovered: true });
        const notice = mountSaveNotice({ save: keeper, stop: vi.fn() });
        expect(notice.state().shown).toBe(false);
        expect(notice.grownUpFacts()).toEqual([expect.stringMatching(/couldn’t read.*start/i)]);
        await keeper.setSection('practice', { perched: 1 });
        expect(notice.state().shown).toBe(false);
        await keeper.startOver();
        expect(notice.grownUpFacts()).toEqual([]);
    });

    it('selects memory before opening the save database for a fresh visit', () => {
        expect(readParams('?fresh=1').memorySave).toBe(true);
    });

    it('Try again after a failed opening read reloads the stored child and lesson', async () => {
        const disk = memoryStore();
        const first = await openKeeper(disk);
        await first.write((s) => ({ ...s, name: 'Fern', sections: { roost: { perched: 7 } } }));
        const offline = await openKeeper({ ...disk, async read() { throw new Error('temporarily unavailable'); } });
        const notice = mountSaveNotice({ save: offline, stop: vi.fn() });
        expect(notice.state().again).toBe(true);
        find(body, 'aw-save-notice-again')!.click();
        expect(reloaded).toBe('https://example.test/game/?seed=7#roost');
        const reopened = await openKeeper(disk, { fresh: readParams(new URL(reloaded!).search).fresh });
        await reopened.write((s) => ({ ...s, place: 'roost' }));
        expect(await disk.read()).toMatchObject({ player: first.current().player, name: 'Fern', sections: { roost: { perched: 7 } } });
    });

    it('retry discards fresh for both reload and an in-page retry', () => {
        showProblem('graphics');
        find(body, 'aw-problem-again')!.click();
        expect(reloaded).toBe('https://example.test/game/?seed=7#roost');
        address = new URL(url);
        let retriedAt: string | undefined;
        showProblem('load', () => { retriedAt = address.href; });
        find(body, 'aw-problem-again')!.click();
        expect(retriedAt).toBe(reloaded);
    });

    it('the load-failure button also drops fresh when the game script never loads', () => {
        const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
        const handler = /<button[^>]*onclick="([^"]+)"/.exec(html)![1]!;
        runInNewContext(handler, { location: window.location, history: window.history, URL });
        expect(reloaded).toBe('https://example.test/game/?seed=7#roost');
    });

    it('keeps Escape, Tab and presenter shortcuts at the visible modal until retry', () => {
        const box = showProblem('elsewhere') as unknown as Control;
        const button = find(box, 'aw-problem-again');
        expect(box.tag).toBe('dialog');
        expect(box.modal).toBe(true);
        expect(focused).toBe(button);
        for (const key of ['Escape', 'Tab', 'n']) {
            const e = Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), { key });
            const stop = vi.spyOn(e, 'stopPropagation');
            box.dispatchEvent(e);
            expect(stop).toHaveBeenCalled();
            expect(focused).toBe(button);
        }
        expect(box.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
        hideProblem();
        expect(find(body, 'aw-problem')).toBeUndefined();
    });

    it('shows the browser guidance even when native dialogs are unavailable', () => {
        Object.defineProperty(document, 'createElement', { value: (tag: string) => {
            const control = new Control(tag);
            if (tag === 'dialog') Object.assign(control, { showModal: undefined, close: undefined });
            return control;
        } });
        const box = showProblem('browser', null) as unknown as Control;
        expect(box.attributes.has('open')).toBe(true);
        expect(find(box, 'aw-problem-words')?.textContent).toMatch(/Chrome/);
        expect(find(box, 'aw-problem-again')?.hidden).toBe(true);
    });

    it('keeps an in-page retry modal until entry finishes and accepts only one retry at a time', async () => {
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => { finish = resolve; });
        const retry = vi.fn(() => pending);
        showProblem('load', retry);
        const button = find(body, 'aw-problem-again')!;
        button.click();
        button.click();
        expect(retry).toHaveBeenCalledOnce();
        expect(find(body, 'aw-problem')?.modal).toBe(true);
        finish();
        await pending;
        expect(find(body, 'aw-problem')).toBeUndefined();
    });

    it('asks for a reload immediately when a newer copy takes over', () => {
        const stop = vi.fn();
        mountSaveNotice({ save: {
            health: () => ({ state: 'newer-copy', kept: false, retry: true, why: 'version change' }),
            current: () => newSave('child'), onHealth: () => () => {}
        }, stop });
        expect(stop).toHaveBeenCalledOnce();
        expect(find(body, 'aw-problem-words')?.textContent).toMatch(/reload/i);
        expect(find(body, 'aw-problem-again')).toBe(focused);
    });

    it('shows the recovery line on the grown-up page after reopening and clears it for a new child', () => {
        let child: SaveData = { ...newSave('Fern'), recovered: true };
        const notice = mountSaveNotice({ save: {
            health: () => ({ state: 'ok', kept: true, retry: false, why: null }),
            current: () => child, onHealth: () => () => {}
        }, stop: vi.fn() });
        expect(notice.grownUpFacts()).toHaveLength(1);
        expect(notice.grownUpFacts()[0]).toMatch(/couldn’t read.*start/i);
        child = newSave('Ash');
        expect(notice.grownUpFacts()).toEqual([]);
    });

    it('keeps the grown-up screen until New Player is stored, including on failure', async () => {
        let rejectReset!: (error: Error) => void;
        const pending = new Promise<void>((_resolve, reject) => { rejectReset = reject; });
        const newPlayer = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(undefined);
        const close = vi.fn();
        const panel = mountGrownUp({
            random: () => 0.35, build: BUILD, newPlayer, roost: vi.fn(), canRoost: () => true,
            facts: () => [], keys: [], onClose: close
        }, body as unknown as HTMLElement);
        panel.openGate();
        expect(panel.answer(48)).toBe(true);
        const button = find(body, 'aw-grownup-new-player')!;
        button.click();
        button.click();
        button.click();
        expect(newPlayer).toHaveBeenCalledTimes(1);
        expect(panel.state()).toMatchObject({ open: true, view: 'actions' });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        rejectReset(new Error('quota'));
        await pending.catch(() => {});
        await Promise.resolve();
        expect(panel.isOpen()).toBe(true);
        expect(close).not.toHaveBeenCalled();
        button.click();
        button.click();
        await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    });

    it('keeps the save notice up through an unrelated section save and lets Try again advance the story without reloading (S2)', async () => {
        const inner = memoryStore();
        let failWrite = false;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            async write(...args) {
                if (failWrite) throw new Error('the disk is full');
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const started: string[] = [];
        const stopped: string[] = [];
        const keeper = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const notice = mountSaveNotice({ save: keeper, stop: vi.fn() });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'mill-1', heading: 'Mill', ready: true, spot: null },
                { id: 'bakery-2', heading: 'Bakery 2', ready: true, spot: null }
            ]
        };
        let millHandle: { finished(): void } | null = null;
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save: keeper,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) {
                    started.push(id);
                    if (id === 'mill-1') millHandle = handle;
                },
                async stopPart(id) { stopped.push(id); },
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        expect(notice.state()).toMatchObject({ shown: false, again: false });

        // Story save fails at end of mill-1: notice shows with Try again offered.
        failWrite = true;
        millHandle!.finished();
        await run.settled();
        expect(run.state().current).toBe('mill-1');
        expect(notice.state()).toMatchObject({ shown: true, words: 'save.failed', again: true, stopped: false });

        // An unrelated section write succeeds once disk recovers, but must NOT hide the story's failure notice.
        failWrite = false;
        await keeper.setSection('morning-evidence', { ok: true });
        expect(notice.state()).toMatchObject({ shown: true, words: 'save.failed', again: true, stopped: false });
        expect(run.state().current).toBe('mill-1');

        // Clicking Try again while writes fail again keeps the notice up without reloading.
        failWrite = true;
        const againBtn = find(body, 'aw-save-notice-again')!;
        againBtn.click();
        await vi.waitFor(() => expect(keeper.report().failed).toBe(2));
        await run.settled();
        expect(reloaded).toBeUndefined();
        expect(run.state().current).toBe('mill-1');
        expect(notice.state()).toMatchObject({ shown: true, words: 'save.failed', again: true, stopped: false });

        // Once writes work, clicking Try again retries the story's move without reloading the page.
        failWrite = false;
        againBtn.click();
        againBtn.click(); // rapid double click must not double-advance
        await vi.waitFor(() => expect(run.state().current).toBe('bakery-2'));
        await run.settled();

        expect(reloaded).toBeUndefined();
        expect(started).toEqual(['mill-1', 'bakery-2']);
        expect(stopped).toEqual(['mill-1']);
        expect(notice.state()).toMatchObject({ shown: false, words: null, again: false, stopped: false });
        expect(keeper.health().state).toBe('ok');
    });
});
