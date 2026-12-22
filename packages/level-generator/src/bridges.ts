import type { Crossing, Deck } from './types';

const CELL = 16;
/** Height of one bridge level and the steepness of its ramps. */
const LEVEL_HEIGHT = 8;
const RAMP = 0.17;
/** Two stretches closer than this overlap. */
const OVERLAP = 9.6;
/** Neighbouring metres are always close; only distant ones count. */
const MIN_INDEX_GAP = 40;
const NO_DECKS: readonly Deck[] = [];

export interface RoadArrays {
  curvature: number[];
  /** Height without bridges, and the final one. */
  baseHeight: number[];
  height: number[];
  x: number[];
  y: number[];
  heading: number[];
}

/**
 * Gives every metre a place on the map. Where the road meets its own earlier part,
 * the later part climbs onto a bridge with ramps on both sides.
 */
export class BridgeBuilder {
  readonly crossings: Crossing[] = [];
  /** Metre of the upper road to the metres right under it. */
  readonly overlaps = new Map<number, number[]>();
  private readonly lift: number[] = [];
  private readonly levels: number[] = [];
  private readonly cells = new Map<number, number[]>();
  private readonly deckCache = new Map<number, readonly Deck[]>();

  constructor(
    private readonly road: RoadArrays,
    private readonly startAngle: number,
  ) {}

  /** Places the metres added to the road since the last call. */
  commit(): void {
    const { road } = this;
    const from = road.x.length;
    const to = road.curvature.length;
    if (from === to) return;
    for (let i = from; i < to; i++) this.placeMetre(i);
    this.settle(Math.max(0, from - 160), from);
  }

  private placeMetre(i: number): void {
    const { road, lift } = this;
    const heading = (i ? road.heading[i - 1]! : this.startAngle) + road.curvature[i]!;
    const x = (i ? road.x[i - 1]! : 0) + Math.sin(heading);
    const y = (i ? road.y[i - 1]! : 0) + Math.cos(heading);
    road.heading.push(heading);
    road.x.push(x);
    road.y.push(y);
    road.height.push(0);
    lift.push(i ? Math.max(0, lift[i - 1]! - RAMP) : 0);

    const below: number[] = [];
    let top = 0;
    this.forEachNear(x, y, OVERLAP, (j, distance) => {
      if (j < i - MIN_INDEX_GAP && distance < OVERLAP) {
        below.push(j);
        top = Math.max(top, this.levels[j] ?? 0);
      }
    });
    this.levels.push(below.length ? top + 1 : 0);
    if (below.length) {
      this.overlaps.set(i, below);
      if (!this.overlaps.has(i - 1) || top + 1 > this.levels[i - 1]!) {
        this.crossings.push({ index: i, level: top + 2 });
      }
    }
    const key = this.cellKey(Math.floor(x / CELL), Math.floor(y / CELL));
    const cell = this.cells.get(key);
    if (cell) cell.push(i);
    else this.cells.set(key, [i]);
    if (i % 4 === 0 && this.deckCache.size) {
      this.forEachNear(x, y, 52, (j) => this.deckCache.delete(j));
    }
  }

  private cellKey(cx: number, cy: number): number {
    return cx * 65536 + cy;
  }

  private forEachNear(
    x: number,
    y: number,
    reach: number,
    visit: (index: number, distance: number) => void,
  ): void {
    const { road } = this;
    const toX = Math.floor((x + reach) / CELL);
    const toY = Math.floor((y + reach) / CELL);
    for (let cx = Math.floor((x - reach) / CELL); cx <= toX; cx++) {
      for (let cy = Math.floor((y - reach) / CELL); cy <= toY; cy++) {
        for (const j of this.cells.get(this.cellKey(cx, cy)) ?? []) {
          visit(j, Math.hypot(road.x[j]! - x, road.y[j]! - y));
        }
      }
    }
  }

  private smooth(from: number, to: number): void {
    const { lift, road } = this;
    const count = lift.length;
    for (let i = Math.max(0, from); i < Math.min(count, to); i++) {
      let sum = 0;
      let n = 0;
      for (let k = Math.max(0, i - 8); k <= Math.min(count - 1, i + 8); k++, n++) sum += lift[k]!;
      road.height[i] = road.baseHeight[i]! + sum / n;
    }
  }

  /** Lifts the upper roads until every crossing has enough room under it. */
  private settle(from: number, firstNew: number): void {
    const { lift } = this;
    const count = lift.length;
    this.smooth(Math.min(from, firstNew - 9), count);
    if (!this.overlaps.size) return;
    for (let pass = 0; pass < 12; pass++) {
      const before = lift.slice();
      let low = Infinity;
      let high = -1;
      for (let i = from; i < count; i++) {
        const need = this.missingHeight(i);
        const target = before[i]! + need + 0.15;
        if (need < 0.05 || lift[i]! >= target) continue;
        const [start, end] = this.raise(i, target);
        low = Math.min(low, start);
        high = Math.max(high, end);
      }
      if (high < 0) break;
      this.smooth(low - 9, high + 10);
    }
  }

  private missingHeight(i: number): number {
    const below = this.overlaps.get(i);
    if (!below) return 0;
    const { height } = this.road;
    let y = height[i]!;
    for (const h of below.map((j) => height[j]!).sort((a, b) => a - b)) {
      if (y > h - LEVEL_HEIGHT && y < h + LEVEL_HEIGHT) y = h + LEVEL_HEIGHT;
    }
    return y - height[i]!;
  }

  /** Raises one metre and builds the ramps. Returns the changed range. */
  private raise(i: number, target: number): [number, number] {
    const { lift } = this;
    lift[i] = target;
    let start = i - 1;
    for (; start >= 0 && lift[start]! < target - (i - start) * RAMP; start--) {
      lift[start] = target - (i - start) * RAMP;
    }
    let end = i + 1;
    for (; end < lift.length && lift[end]! < target - (end - i) * RAMP; end++) {
      lift[end] = target - (end - i) * RAMP;
    }
    return [start, end];
  }

  /** Other stretches of the road seen from metre i. */
  decksAt(i: number): readonly Deck[] {
    if (i < 0 || i >= this.road.x.length) return NO_DECKS;
    const cached = this.deckCache.get(i);
    if (cached) return cached;
    const decks = this.findDecks(i);
    this.deckCache.set(i, decks);
    return decks;
  }

  private findDecks(i: number): readonly Deck[] {
    const { x, y, heading, height } = this.road;
    const near: number[] = [];
    this.forEachNear(x[i]!, y[i]!, 50, (j, distance) => {
      if (distance < 50 && Math.abs(j - i) > 70) near.push(j);
    });
    if (!near.length) return NO_DECKS;
    const cos = Math.cos(heading[i]!);
    const sin = -Math.sin(heading[i]!);
    const decks: Deck[] = [];
    let open: Deck[] = [];
    for (let u = -44; u <= 44; u++) {
      const px = x[i]! + u * cos;
      const py = y[i]! + u * sin;
      const heights: number[] = [];
      for (const j of near) {
        const h = height[j]!;
        const inside = (x[j]! - px) ** 2 + (y[j]! - py) ** 2 < 18.5;
        if (inside && !heights.some((other) => Math.abs(other - h) < 3)) heights.push(h);
      }
      const current: Deck[] = [];
      for (const h of heights) {
        let deck = open.find((d) => Math.abs(d.height - h) < 2.5 && !current.includes(d));
        if (deck) {
          deck.right = u + 0.5;
          deck.height = h;
        } else {
          deck = { left: u - 0.5, right: u + 0.5, height: h };
          decks.push(deck);
        }
        current.push(deck);
      }
      open = current;
    }
    return decks.length ? decks : NO_DECKS;
  }
}
