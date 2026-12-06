// The grown-up step's question (the contract's "adult gate": "a small lock button that asks a written
// question a six-year-old can't read", the direction section 6). The question's words are open for the
// lead; this is the smallest neutral one: a two-digit number written as words ("forty-seven"), to be
// found among four numerals. A first grader who can't read "forty-seven" picks it 1 time in 4 by
// chance; a wrong pick asks a new question. Engine-free and page-free: randomness is handed in.
import { numberWord } from './words.ts';

export interface GateQuestion {
    /** The number to find. */
    readonly answer: number;
    /** It, written as words. */
    readonly words: string;
    /** Four numerals to pick from, the answer among them. */
    readonly options: readonly number[];
}

/** A whole number from `lo` to `hi` from a random source returning [0, 1). */
const between = (random: () => number, lo: number, hi: number): number => lo + Math.min(hi - lo, Math.floor(random() * (hi - lo + 1)));

/** A new question. Its four numerals look alike (the answer, its digits swapped, ten more or less), so a guess isn't easy. */
export function gateQuestion(random: () => number): GateQuestion {
    let answer = 0;
    // two different digits, neither 0, so the swapped numeral is a different two-digit number
    do answer = between(random, 21, 98); while (answer % 10 === 0 || Math.floor(answer / 10) === answer % 10);
    const swapped = (answer % 10) * 10 + Math.floor(answer / 10);
    const options = new Set<number>([answer, swapped]);
    for (const n of [answer + 10, answer - 10, swapped + 10, swapped - 10, answer + 1, answer - 1]) {
        if (options.size >= 4) break;
        if (n >= 11 && n <= 99) options.add(n);
    }
    const list = [...options];
    for (let i = list.length - 1; i > 0; i--) {
        const j = between(random, 0, i);
        [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return { answer, words: numberWord(answer), options: list };
}
