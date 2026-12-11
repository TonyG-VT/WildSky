import type { Morning } from './play.ts';
import type { Stop } from './route.ts';

// The first line of each round was spoken after the return trip to its speaker.
export function introductionAt(game: Morning): Stop {
    const problem = game.state().round?.problem;
    if (problem?.kind === 'balance') return 'scale';
    return problem?.mode === 'gauge' ? 'brake' : 'rack';
}

export function destinationOf(game: Morning): Stop {
    const s = game.hands(), p = game.state().round?.problem;
    if (!p) return s.finalProblem?.kind === 'balance' ? 'scale' : 'brake';
    if (!s.introduced) return introductionAt(game);
    if (s.phase === 'return') return p.kind === 'balance' ? 'weights' : p.mode === 'gauge' ? 'pier' : 'rack';
    if (s.phase === 'show') return introductionAt(game);
    if (s.phase === 'answer') return p.mode === 'order' ? 'rail' : game.site();
    if (p.mode === 'show') return 'scale';
    if (p.kind === 'balance') return s.hand?.kind === 'weight' || s.loads.length ? 'scale' : 'weights';
    if (p.mode === 'gauge') return 'brake';
    if (p.mode === 'order')
        return game.state().round?.template !== 'rack-show' && (s.hand || s.order.length === p.pieces.length)
            ? 'rail' : 'rack';
    if (s.hand?.kind === 'stick') return s.measured ? 'rack' : game.site();
    return s.hand?.kind === 'spare' ? game.site() : 'rack';
}

/**
 * Everything destinationOf reads except the object in the child's hands.
 * A moment with nothing in hand, as when a piece is lined up, does not change this.
 */
export function destinationRules(game: Morning): string {
    const s = game.hands();
    const round = game.state().round;
    const p = round?.problem;
    const pieces = p && 'pieces' in p ? String(p.pieces.length) : '';
    return [
        s.introduced ? '1' : '0',
        s.phase,
        s.measured ? '1' : '0',
        String(s.order.length),
        String(s.loads.length),
        s.finalProblem?.kind ?? '',
        p?.kind ?? '',
        p?.mode ?? '',
        pieces,
        round?.template ?? '',
        game.site(),
    ].join('|');
}
