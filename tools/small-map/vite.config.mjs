// The lane's own Vite settings (vite.config.ts) with live reloading off, for the small map's tools (serve.mjs):
// a page under check must not reload in the middle of a run when someone saves a file the page uses.
import { mergeConfig } from 'vite';
import base from '../../vite.config.ts';

export default mergeConfig(base, { server: { hmr: false } });
