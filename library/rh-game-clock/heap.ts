/**
 * A binary min-heap. `less(a, b)` must be a strict total order for results to be deterministic.
 * Entries must never change their sort key while inside the heap; the clock pushes a fresh
 * entry instead and skips stale ones when they reach the top.
 */
export class MinHeap<T> {
  private items: T[] = [];
  private readonly less: (a: T, b: T) => boolean;

  constructor(less: (a: T, b: T) => boolean) {
    this.less = less;
  }

  get size(): number {
    return this.items.length;
  }

  peek(): T | undefined {
    return this.items[0];
  }

  push(item: T): void {
    this.items.push(item);
    this.up(this.items.length - 1);
  }

  pop(): T | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0 && last !== undefined) {
      items[0] = last;
      this.down(0);
    }
    return top;
  }

  /** Replaces the contents in O(n). */
  reset(items: readonly T[]): void {
    this.items = [...items];
    for (let i = (this.items.length >> 1) - 1; i >= 0; i--) this.down(i);
  }

  private up(index: number): void {
    const items = this.items;
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const a = items[i] as T;
      const b = items[parent] as T;
      if (!this.less(a, b)) break;
      items[i] = b;
      items[parent] = a;
      i = parent;
    }
  }

  private down(index: number): void {
    const items = this.items;
    const n = items.length;
    let i = index;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n && this.less(items[left] as T, items[smallest] as T)) smallest = left;
      if (right < n && this.less(items[right] as T, items[smallest] as T)) smallest = right;
      if (smallest === i) return;
      const tmp = items[i] as T;
      items[i] = items[smallest] as T;
      items[smallest] = tmp;
      i = smallest;
    }
  }
}
