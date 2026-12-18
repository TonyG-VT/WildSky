import { expect, it } from 'vitest';
import { controlGuide } from '../../src/direction/stretch-guide.ts';

it.each(['keyboard','mouse','touch'])('teaches %s through the greeting until both a walk and a look', device => {
    const guide = controlGuide(device !== 'touch');
    guide.select(device);
    expect(guide.step('title.Ready',[0,0,0],false,false)).toBe('');
    const text = guide.step('aboard.Dawn',[0,0,0],false,false);
    expect(text).toContain(device === 'touch' ? 'stick' : 'WASD');
    guide.select(device === 'touch' ? 'mouse' : 'touch');
    expect(guide.permits('0.11')).toBe(device === 'touch');
    expect(guide.permits('0.09')).toBe(device !== 'touch');
    expect(guide.step('aboard.Stand',[0,0,0],true,false)).toBe(text);
    expect(guide.step('greeting.Greet',[.2,0,0],true,false)).toBe(text);
    expect(guide.step('greeting.Choose',[.2,0,0],false,true)).toBe('');
    expect(guide.step('gap.Ready',[21,0,13],false,false)).toBe(device === 'touch' ? 'Tap Jump.' : 'Space jumps.');
    guide.reset();
    expect(guide.step('horn.Ready',[0,0,0],false,false)).toBe('');
});
