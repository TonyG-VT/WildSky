/**
 * Whole numbers as English words, for the number-clip bank: the text sent to the voice
 * is spelled out, so ElevenLabs never has to guess how to read a numeral.
 * American style by default: 101 is "one hundred one" (no "and"); 21 is "twenty-one".
 */

const SMALL = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
] as const;
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'] as const;
const SCALES = [
  [1_000_000, 'million'],
  [1_000, 'thousand'],
] as const;

export interface NumberWordOptions {
  /** Say "and" after hundreds, as in British English: "one hundred and one". Off by default. */
  readonly and?: boolean;
}

function word(list: readonly string[], index: number): string {
  const value = list[index];
  if (value === undefined) throw new RangeError(`no word for ${index}`);
  return value;
}

function underThousand(n: number, and: boolean): string {
  if (n < 20) return word(SMALL, n);
  if (n < 100) {
    const ones = n % 10;
    const tens = word(TENS, Math.floor(n / 10));
    return ones === 0 ? tens : `${tens}-${word(SMALL, ones)}`;
  }
  const hundreds = `${word(SMALL, Math.floor(n / 100))} hundred`;
  const rest = n % 100;
  if (rest === 0) return hundreds;
  return `${hundreds} ${and ? 'and ' : ''}${underThousand(rest, and)}`;
}

/** 0 to 999,999,999 as words. */
export function numberToWords(n: number, options: NumberWordOptions = {}): string {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1_000_000_000) {
    throw new RangeError(`numberToWords takes whole numbers from 0 to 999,999,999, not ${n}`);
  }
  const and = options.and === true;
  if (n < 1000) return underThousand(n, and);
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of SCALES) {
    if (rest >= size) {
      parts.push(`${underThousand(Math.floor(rest / size), and)} ${name}`);
      rest %= size;
    }
  }
  if (rest > 0) parts.push(and && rest < 100 ? `and ${underThousand(rest, and)}` : underThousand(rest, and));
  return parts.join(' ');
}

export function capitalize(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toUpperCase() + text.slice(1);
}
