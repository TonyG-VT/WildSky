const counts = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// Read only the known weights on the pans. The covered amount stays a question.
export function speakAmounts(
    line: string,
    pans: { left: readonly (number | '?')[]; right: readonly (number | '?')[] },
) {
    return line.replace(/\{([LR])(\d+)\}/g, (_, side: string, position: string, offset: number) => {
        const amount = (side === 'L' ? pans.left : pans.right)[Number(position)];
        if (typeof amount !== 'number') throw new Error('Caption needs a visible weight');
        const word = counts[amount] ?? String(amount);
        return offset === 0 || line.slice(0, offset).endsWith('. ')
            ? word[0]!.toUpperCase() + word.slice(1)
            : word;
    });
}
