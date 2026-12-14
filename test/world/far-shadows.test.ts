// The town's joined far shadows (src/world/far-shadows.ts) only save time: a town opens without them too.
import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { expect, it, vi } from 'vitest';

it('says what went wrong, and the town opens with the shadows it had', async () => {
    // By its name only: the tests' type check doesn't take haven.ts, which reads a place's own .mjs.
    const haven: string = '../../src/game/morning/haven.ts', { joinShadows } = await import(/* @vite-ignore */ haven);
    const graphicsDevice = new NullGraphicsDevice(), options = Object.assign(new AppOptions(), { graphicsDevice, componentSystems: [RenderComponentSystem] });
    const app = new AppBase(graphicsDevice.canvas), town = new Entity('town'), onError = vi.fn();
    app.init(options);
    town.findComponents = () => { throw new Error('a piece it can\'t read'); };
    await joinShadows({ stage: { app }, onError }, { sun: { light: { light: {} } } }, town);
    expect(onError.mock.calls).toEqual([['Far shadows: Error: a piece it can\'t read']]);
});
