// The page's localStorage for the settings, or null where there is none or it may not be read (a
// locked-down window): the settings then last this visit only.
import type { SettingStore } from '../core/settings.ts';

export function pageSettingStore(): SettingStore | null {
    try {
        const store = globalThis.localStorage;
        // reading a key proves it may be used (Safari's private windows used to throw here)
        store.getItem('aetherwild.settings');
        return store;
    } catch {
        return null;
    }
}
