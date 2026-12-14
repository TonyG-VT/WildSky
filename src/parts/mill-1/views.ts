import type { MillState } from './lesson.ts';

const wood = ['rack','block','groove','lay','send'];
const control = ['brake','scan','recount','result','sumOffer','release'];
export function shotFor(s: MillState, moving: boolean) {
    const line = s.lines[0] ?? '';
    // Let the child see the direction of travel before Mara invites a move.
    if (['6.09','6.25','6.26','6.33','6.34','6.46','6.70','6.71'].includes(line)) return 'behind';
    if (line === '6.01' || line === '6.02' || line === '6.03' || line === '6.84' || line === '6.85') return 'sails';
    if (/^6\.0[4-9]$/.test(line)) return 'welcome';
    if (/^6\.(1\d|2[0-2])$/.test(line)) return s.stone ? 'guess' : 'align';
    if (/^6\.(3[2-4]|62|63|64)$/.test(line)) return 'joint';
    if (/^6\.4[0-6]$/.test(line)) return 'rack';
    if (line === '6.86' || line === '6.87' || s.phase === 'clock') return 'clock';
    if (line === '6.88') return 'wheel';
    if (line.startsWith('6.89')) return 'tree';
    if (line === '6.90') return 'beads';
    if (moving && s.phase !== 'slide') return s.level === 0 ? 'apron' : s.level === 1 ? 'ladder' : 'deck';
    if (control.includes(s.phase)) return 'split';
    if (wood.includes(s.phase)) return 'rack';
    if (['stub','hook','stretch','pinch'].includes(s.phase)) return 'joint';
    if (['crawler','rope','tie'].includes(s.phase)) return 'rope';
    if (s.phase==='slide') return 'slide';
    if (['workers','lower','hoist'].includes(s.phase)) return 'hoist';
    if (['inspect','unfasten','second','insert'].includes(s.phase)) return s.bar ? 'bars' : 'inspect';
    if (s.phase === 'ladder' || s.phase === 'climb') return s.level ? 'ladder' : 'apron';
    if (s.phase === 'align') return 'align';
    if (s.phase === 'stone' || s.phase === 'guess') return 'guess';
    if (s.phase === 'take') return 'welcome';
    if (s.phase === 'basket') return 'basket';
    if (s.phase === 'down') return 'down';
    if (s.phase === 'rotate') return 'sails';
    if (s.phase === 'crank' || s.phase === 'frame' || s.phase === 'hatch') return 'deck';
    return 'fit';
}
