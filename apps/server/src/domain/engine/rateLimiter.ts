/**
 * At most `max` takes per key in any window of `windowMs`. A refused take is not counted, so
 * waiting out the window always works. Pure: the caller supplies the time.
 */
export class RateLimiter {
  private taken = new Map<string, number[]>();
  private sweptAt = 0;

  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  tryTake(key: string, now: number): boolean {
    if (this.isFull(key, now)) return false;
    this.record(key, now);
    return true;
  }

  /** True when the key has used up its takes in the window. Counts nothing. */
  isFull(key: string, now: number): boolean {
    return this.recent(key, now).length >= this.max;
  }

  /** Keys held. */
  get size(): number {
    return this.taken.size;
  }

  /** Counts one take, whether or not the key is full. */
  record(key: string, now: number): void {
    this.sweep(now);
    this.taken.set(key, [...this.recent(key, now), now]);
  }

  /** Gives back one take made at `at`. */
  release(key: string, at: number): void {
    const taken = this.taken.get(key);
    const index = taken?.indexOf(at) ?? -1;
    if (index >= 0) taken!.splice(index, 1);
    if (taken?.length === 0) this.taken.delete(key);
  }

  /** Once a window, forgets keys with nothing left in it: a key may be a name a caller made up. */
  private sweep(now: number): void {
    if (now - this.sweptAt < this.windowMs) return;
    this.sweptAt = now;
    for (const [key, takes] of this.taken) {
      if (takes.every((at) => now - at >= this.windowMs)) this.taken.delete(key);
    }
  }

  private recent(key: string, now: number): number[] {
    return (this.taken.get(key) ?? []).filter((at) => now - at < this.windowMs);
  }
}
