import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { build } from 'vite';
import { expect, it } from 'vitest';
import type { VisitId } from '../../src/game/morning/adapter.ts';

// Seed 41. Include wrong answers and corrections, both pans, returning each
// weight, all three undo handles and a full rotation of the measuring foot.
const visits: Record<VisitId, string[]> = {
    'mill-morning': [
        'watch next',
        'elm rail ash rail oak rail releaseRack return retry',
        'oak rail undo rail ash rail elm rail undo rail releaseRack next',
        'ash align ash rail undo rail elm rail undo rail oak rail releaseRack next',
        'inspect ash hold releaseFit return retry inspect ash shelf oak hold lift hold releaseFit next',
        'stick measure start start start start start start start start takeMeasure park oak hold releaseFit next',
        'stick measure collar collar collar collar takeMeasure park oak hold releaseFit next',
        'brake return retry dial dial dial dial dial dial dial brake next exit',
    ],
    'bea-weights': [
        'watch next',
        'weight-0 shelf weight-1 shelf weight-2 shelf weight-3 shelf',
        'weight-4 shelf weight-5 shelf weight-6 shelf weight-7 shelf',
        'weight-0 pan unload pan releaseScale return retry weight-4 pan releaseScale next',
        'weight-2 pan releaseScale next',
        'weight-4 pan unload pan releaseScale next',
        'weight-4 sack weight-1 sack releaseScale next',
        'weight-1 pan releaseScale next exit',
    ],
};

// Only projection is synthetic. Give each real action its own screen position
// so this check can select every alternative, including those sharing a handle
// in different rounds. The island tests cover actual placement and reach.
type LessonPage = typeof window & {
    lesson: typeof import('../../src/game/morning/play.ts');
    controls: typeof import('../../src/game/morning/action-button.ts');
    offer: (id: string) => { x: number; y: number };
    report: () => { used: string[]; untested: string[]; closed: boolean[] };
};

async function bundle(file: string, name: string) {
    const entry = fileURLToPath(new URL('../../src/game/morning/' + file, import.meta.url));
    const result = await build({
        configFile: false, publicDir: false, logLevel: 'silent',
        build: { lib: { entry, name, formats: ['iife'] }, write: false },
    });
    const script = (Array.isArray(result) ? result : [result])
        .flatMap((part) => 'output' in part ? part.output : []).find((item) => item.type === 'chunk');
    if (script?.type !== 'chunk') throw new Error('Missing test bundle for ' + file);
    return script.code;
}

async function play(page: Page, visit: VisitId, keyboard: boolean) {
    await page.evaluate((visit) => {
        const host = window as LessonPage;
        const used: string[] = [], closed: boolean[] = [];
        const seen = new Set<string>(), tried = new Set<string>();
        const game = host.lesson.playMorning(visit, 41, {
            change() {}, sound() {}, close(other) { closed.push(other); },
        });
        const input = host.controls.actionButton(document.querySelector('button')!,
            new AbortController().signal, () => false, document.querySelector('canvas')!);
        host.offer = (id) => {
            game.hands().introduced = true;
            const targets = game.actions().map((action, i) => {
                const handle = action.id + '/' + action.target;
                seen.add(handle);
                return {
                    id: action.id, label: action.label, point: { x: 110 + 115 * i, y: 400 },
                    act() {
                        tried.add(handle);
                        used.push(action.id);
                        action.act();
                        if (action.id === 'watch') game.completeShow();
                    },
                };
            });
            input.update(targets);
            const target = targets.find(t => t.id === id);
            if (!target) throw new Error('Missing ' + id + ' after ' + used.join(' '));
            return target.point;
        };
        host.report = () => ({ used, closed, untested: [...seen].filter(id => !tried.has(id)) });
    }, visit);
    const steps = visits[visit].join(' ').split(' ');
    for (const id of steps) {
        const { x, y } = await page.evaluate((id) => (window as LessonPage).offer(id), id);
        if (keyboard) {
            await page.mouse.move(x, y);
            expect(await page.getAttribute('.morning-key', 'data-for')).toBe(id);
            await page.keyboard.press('e');
        } else await page.mouse.click(x, y);
    }
    expect(await page.evaluate(() => (window as LessonPage).report())).toEqual({
        used: steps, closed: [visit === 'mill-morning'], untested: [],
    });
}

it('E and left click each use every offered mill and market handle exactly once per press', async () => {
    const lesson = await bundle('play.ts', 'lesson');
    const controls = await bundle('action-button.ts', 'controls');
    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    try {
        for (const visit of ['mill-morning', 'bea-weights'] as const) {
            for (const keyboard of [true, false]) {
                const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
                const errors: string[] = [];
                page.on('pageerror', e => errors.push(e.message));
                await page.setContent('<canvas width="1180" height="820"></canvas><div class="morning-ui"><button class="morning-jump"></button></div>');
                await page.addStyleTag({ path: fileURLToPath(new URL('../../src/game/morning/scene.css', import.meta.url)) });
                await page.addScriptTag({ content: lesson });
                await page.addScriptTag({ content: controls });
                await play(page, visit, keyboard);
                expect(errors).toEqual([]);
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

it('a second finger can choose a handle even when the resting thumb landed on another', async () => {
    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    try {
        const page = await browser.newPage({ hasTouch: true, viewport: { width: 1180, height: 820 } });
        await page.setContent('<canvas width="1180" height="820"></canvas><div class="morning-ui"><button></button></div>');
        await page.addStyleTag({ path: fileURLToPath(new URL('../../src/game/morning/scene.css', import.meta.url)) });
        await page.addScriptTag({ content: await bundle('action-button.ts', 'controls') });
        await page.evaluate(() => {
            const input = (window as LessonPage).controls.actionButton(document.querySelector('button')!,
                new AbortController().signal, () => false, document.querySelector('canvas')!);
            input.update(['elm', 'oak'].map((id, i) => ({
                id, label: id, point: { x: 180 + 640 * i, y: 500 },
                act: () => { document.title += id; },
            })));
        });
        const cdp = await page.context().newCDPSession(page);
        const left = { x: 180, y: 500, id: 1 }, right = { x: 820, y: 500, id: 2 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left, right] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        expect(await page.title()).toBe('oak');
    } finally {
        await browser.close();
    }
});
