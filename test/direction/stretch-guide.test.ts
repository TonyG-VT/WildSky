import { expect, it } from 'vitest';
import { controlGuide } from '../../src/direction/stretch-guide.ts';

it.each(['keyboard','mouse','touch','pen'])('dismisses the %s card after a few steps without a drag', device => {
    const touch = device === 'touch' || device === 'pen';
    const guide = controlGuide(!touch, () => 0, null);
    guide.select(device);
    expect(guide.step('title.Ready',[0,0,0],false,false)).toBe('');
    const text = guide.step('aboard.Dawn',[0,0,0],false,false);
    expect(text).toContain(touch ? 'stick' : 'WASD');
    guide.select(touch ? 'mouse' : 'touch');
    expect(guide.permits('0.11')).toBe(touch);
    expect(guide.permits('0.09')).toBe(!touch);
    expect(guide.step('aboard.Stand',[0,0,0],true,false)).toBe(text);
    expect(guide.step('greeting.Greet',[.65,0,0],true,false)).toBe(text);
    expect(guide.step('greeting.Greet',[0,0,0],true,false)).toBe('');
    for (const tag of ['greeting.Choose','gap.Ready','climb.Crates','rafi.Upset','aboard.Dawn'])
        expect(guide.step(tag,[0,0,0],false,false)).toBe('');
    guide.reset();
    expect(guide.step('aboard.Dawn',[0,0,0],false,false)).toBe('');
    expect(guide.text).toBe(text);
});

it.each([false,true])('times out ten seconds after play starts, even when standing still (touch %s)', touch => {
    let ms = 0;
    const guide = controlGuide(touch, () => ms, null);
    guide.step('title.Ready',[0,0,0],false,false);
    ms = 36_000;
    expect(guide.step('aboard.Dawn',[0,0,0],false,false)).toBe(guide.text);
    ms += 9999;
    expect(guide.step('aboard.Stand',[0,2,0],false,true)).toBe(guide.text);
    ms++;
    expect(guide.step('aboard.Stand',[0,2,0],false,false)).toBe('');
});

it('remembers a reload during the card, even on a different input device', () => {
    const data = new Map<string,string>();
    const store = { getItem: (k:string) => data.get(k) ?? null, setItem: (k:string,v:string) => data.set(k,v) };
    const first = controlGuide(false, () => 0, store);
    expect(first.step('aboard.Dawn',[0,0,0],false,false)).toContain('WASD');
    const reload = controlGuide(true, () => 0, store);
    expect(reload.step('aboard.Dawn',[0,0,0],false,false)).toBe('');
    expect(reload.text).toContain('stick');
});

it('never starts on a later save or reappears after skipping ahead', () => {
    const later = controlGuide(false, () => 0, null);
    expect(later.step('horn.Ready',[0,0,0],false,false)).toBe('');
    const skip = controlGuide(true, () => 0, null);
    expect(skip.step('aboard.Dawn',[0,0,0],false,false)).toContain('stick');
    expect(skip.step('job.Turn',[0,0,0],false,false)).toBe('');
    expect(skip.step('aboard.Step',[0,0,0],false,false)).toBe('');
});
