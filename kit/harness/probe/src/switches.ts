// The switches (DESIGN.md §5.2) and what a run is made of once they are read: the sequence's mode, the
// device, the tier, and whether its window is checked. Pure code, tested in Node.

import type { SeqDef } from './sequences.ts';
import type { DeviceName, ModeName, Switches, Tier } from './types.ts';

const MODES: ModeName[] = ['measure', 'check', 'capture'];
const DEVICES: DeviceName[] = ['pad', 'keys', 'touch'];

export function parseSwitches(search: string): Switches {
  const q = new URLSearchParams(search);
  const str = (k: string): string | null => {
    const v = q.get(k);
    return v === null || v === '' ? null : v.slice(0, 200);
  };
  const fallRaw = str('m1-fall');
  const fall = fallRaw !== null && /^[0-9]{1,3}$/.test(fallRaw) && Number(fallRaw) >= 1 && Number(fallRaw) <= 100 ? Number(fallRaw) : null;
  const hzRaw = str('m1-hz');
  const hz = hzRaw !== null && /^[0-9]{1,4}(\.[0-9]+)?$/.test(hzRaw) && Number(hzRaw) > 0 ? Number(hzRaw) : null;
  return {
    route: str('route'),
    tier: str('tier'),
    run: str('m1-run'),
    mode: str('m1-mode'),
    input: str('m1-input'),
    fall,
    hz,
    setup: str('m1-setup'),
    path: str('m1-path'),
  };
}

export interface RunPlan {
  mode: ModeName;
  device: DeviceName;
  tier: Tier;
  firstPlayFlow: boolean;
  /** 'start': measured runs check the window first; 'load': download checks what it saw at load; 'none'. */
  windowCheck: 'start' | 'load' | 'none';
  /** A switch the sequence can't run with: the run ends with this error. */
  problem: { code: string; detail: unknown } | null;
  notes: string[];
}

/** The mode (m1-mode, or the sequence's own), the device (the sequence's own, or m1-input, or pad) and the tier. */
export function resolveRun(sw: Switches, def: SeqDef | null): RunPlan {
  const notes: string[] = [];
  const asMode = MODES.find((m) => m === sw.mode) ?? null;
  const asInput = DEVICES.find((d) => d === sw.input) ?? null;
  if (sw.mode !== null && !asMode) notes.push(`m1-mode ${sw.mode} is not a mode`);
  if (sw.input !== null && !asInput) notes.push(`m1-input ${sw.input} is not an input`);
  const tier: Tier = sw.tier === 'lowest' ? 'lowest' : 'top'; // "top when absent" (quality_tiers.choosing)
  if (sw.tier !== null && sw.tier !== 'top' && sw.tier !== 'lowest') notes.push(`tier ${sw.tier} is not a tier`);
  if (!def) {
    return {
      mode: asMode ?? 'check',
      device: asInput ?? 'pad',
      tier,
      firstPlayFlow: false,
      windowCheck: 'none',
      problem: { code: 'unknown-sequence', detail: sw.route },
      notes,
    };
  }
  let problem: RunPlan['problem'] = null;
  let mode = def.modes[0];
  if (sw.mode !== null) {
    if (asMode && def.modes.includes(asMode)) mode = asMode;
    else problem = { code: 'mode-not-allowed', detail: { mode: sw.mode, modes: def.modes } };
  }
  const device = def.device ?? asInput ?? 'pad';
  if (def.device && asInput && asInput !== def.device) notes.push(`${def.id} plays with ${def.device} alone; m1-input ${asInput} is left unused`);
  const windowCheck = def.window ?? (mode === 'measure' ? 'start' : 'none');
  return { mode, device, tier, firstPlayFlow: !!def.firstPlayFlow, windowCheck, problem, notes };
}
