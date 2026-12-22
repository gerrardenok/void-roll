import { clamp } from './math';
import { isPit, updateObstacle } from './obstacles';
import type { Track } from './track';
import { ObstacleType } from './types';
import type { Gate, Obstacle, Spark } from './types';

/** Length of one physics step, seconds. */
export const STEP = 1 / 120;
const CRUISE = 1.15;
const BALL_RADIUS = 0.75;
const ROAD_AHEAD = 400;

export type CrashReason = 'wall' | 'beam' | 'boulder' | 'pit' | 'edge';

export interface SimulationEvents {
  onSpark?: (spark: Spark) => void;
  onGate?: (gate: Gate) => void;
}

export type RotationMatrix = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const identity = (): RotationMatrix => [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Turns the ball: first by the angle it rolled forward, then sideways. */
export function rotateBall(m: RotationMatrix, forward: number, sideways: number): void {
  const c = Math.cos(forward);
  const s = Math.sin(forward);
  const e = Math.cos(sideways);
  const f = Math.sin(sideways);
  for (let i = 0; i < 3; i++) {
    const x = m[i]!;
    const y = m[3 + i]!;
    const z = m[6 + i]!;
    const y1 = y * c - z * s;
    m[i] = x * e + y1 * f;
    m[3 + i] = y1 * e - x * f;
    m[6 + i] = y * s + z * c;
  }
}

/** The ball on the road. Knows nothing about the screen or the player. */
export class Simulation {
  /** Metres from the start, and metres from the middle of the road. */
  distance = 0;
  x = 0;
  speed = 0;
  topSpeed = 0;
  sideSpeed = 0;
  /** Height above the road. Below zero while falling. */
  height = 0;
  time = 0;
  slope = 0;
  /** Grows from 0 to 1 while the ball rolls without touching the rails. */
  flow = 0;
  touchingRail = false;
  railTouches = 0;
  sparksTaken = 0;
  crash: CrashReason | null = null;
  falling = false;
  finished = false;
  throttle = 0;
  roll: RotationMatrix = identity();
  events: SimulationEvents = {};

  /** Seconds since the jump began, 0 on the ground. */
  private airTime = 0;
  private jumpRequest = 0;
  private fallSpeed = 0;
  private slideOut = 0;
  private firstObstacle = 0;
  private nextGate = 0;

  constructor(readonly track: Track) {}

  get airborne(): boolean {
    return this.airTime > 0;
  }

  get over(): boolean {
    return this.finished || this.crash !== null;
  }

  /** The request lives for a moment, so a tap just before landing still works. */
  jump(): void {
    this.jumpRequest = 0.2;
  }

  /** Puts the ball back on the road after a crash. Used by the tutorial. */
  recover(speed: number): void {
    this.crash = null;
    this.falling = false;
    this.fallSpeed = this.slideOut = this.airTime = this.jumpRequest = 0;
    this.height = this.x = this.sideSpeed = 0;
    this.speed = speed;
  }

  /** Call after the obstacles of the track were replaced by hand. */
  resetObstacles(): void {
    this.firstObstacle = 0;
  }

  /** steer: -1 is left, 1 is right. throttle: -1 slows down, 1 speeds up. */
  step(steer: number, throttle = 0): void {
    this.throttle = throttle;
    if (this.over) {
      this.stepAfterEnd();
      return;
    }
    const { track } = this;
    track.ensure(this.distance + ROAD_AHEAD);
    this.time += STEP;
    this.updateSpeed(throttle);
    this.move(steer);
    this.updateJump();
    if (this.checkEdges() || this.checkObstacles()) return;
    this.takeSparks();
    this.passGates();
  }

  private stepAfterEnd(): void {
    if (this.falling) {
      this.fallSpeed += STEP * 22;
      this.height -= this.fallSpeed * STEP;
    }
    if (this.slideOut) {
      this.x += this.slideOut * STEP;
      this.distance += this.speed * STEP * 0.7;
    }
  }

  private updateSpeed(throttle: number): void {
    const { track, distance } = this;
    const base = track.speedAt(distance);
    this.flow = this.touchingRail
      ? Math.max(0, this.flow - STEP * 1.6)
      : Math.min(1, this.flow + STEP / 14);
    this.slope = (track.heightAt(distance + 2) - track.heightAt(distance - 2)) / 4;
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    // Climbs brake the ball, descents push it.
    const wanted = base * (CRUISE + 0.35 * throttle) * clamp(1 - 1.5 * this.slope, 0.68, 1.6);
    this.speed += (clamp(wanted, base * 0.62, base * 2.05) - this.speed) * STEP * 2.2;
  }

  private get drift(): number {
    const grip = this.track.options.mode === 'path' ? 0.2 : 0.36;
    return -this.track.curvatureAt(this.distance) * this.speed ** 2 * grip;
  }

  private move(steer: number): void {
    const { drift } = this;
    const curvature = this.track.curvatureAt(this.distance);
    this.sideSpeed += (steer * (6.2 + this.speed * 0.18) - this.sideSpeed) * STEP * 11;
    // The inner side of a bend is shorter than the outer one.
    const forward = this.speed * STEP * (1 + clamp(2.5 * curvature * this.x, -0.2, 0.2));
    const sideways = (this.sideSpeed + drift) * STEP;
    this.x += sideways;
    this.distance += forward;
    rotateBall(this.roll, forward / BALL_RADIUS, sideways / BALL_RADIUS);
  }

  private updateJump(): void {
    this.jumpRequest -= STEP;
    if (this.jumpRequest > 0 && !this.airTime) {
      this.airTime = STEP;
      this.jumpRequest = 0;
    }
    if (!this.airTime) return;
    this.airTime += STEP;
    this.height = 10 * this.airTime * (1 - this.airTime);
    if (this.height <= 0) this.height = this.airTime = 0;
  }

  /** Returns true when the ball rolled off the road. */
  private checkEdges(): boolean {
    const side = Math.abs(this.x);
    const wasTouching = this.touchingRail;
    this.touchingRail = false;
    if (this.track.rails[Math.floor(this.distance)] && side < 4.6) {
      if (side > 3.3) {
        this.x = Math.sign(this.x) * Math.max(3.3, side - STEP * 14);
        this.touchingRail = true;
        if (!wasTouching) this.railTouches++;
        this.speed *= 1 - STEP * 0.8;
      }
      return false;
    }
    if (side <= 4.15 || this.height) return false;
    this.slideOut = Math.sign(this.x) * Math.max(3, Math.abs(this.sideSpeed + this.drift));
    this.end('edge');
    return true;
  }

  private checkObstacles(): boolean {
    const { obstacles } = this.track;
    const { distance } = this;
    while (this.firstObstacle < obstacles.length) {
      const o = obstacles[this.firstObstacle]!;
      if (o.z + o.length >= distance - 1) break;
      this.firstObstacle++;
    }
    for (let n = this.firstObstacle; n < obstacles.length; n++) {
      const o = obstacles[n]!;
      if (o.z >= distance + 2) break;
      updateObstacle(o, distance, this.time);
      const reason = this.hits(o);
      if (reason) {
        this.end(reason);
        return true;
      }
    }
    return false;
  }

  private hits(o: Obstacle): CrashReason | null {
    const ahead = o.liveZ - this.distance;
    const pit = isPit(o);
    let margin = 0.45;
    if (pit) margin = -0.3;
    else if (o.type === ObstacleType.Boulder) margin = 0.35;
    if (this.x <= o.liveLeft - margin || this.x >= o.liveRight + margin) return null;
    if (pit) return ahead < -0.1 && ahead > -o.length && this.height < 0.01 ? 'pit' : null;
    if (ahead >= 0.4 || ahead <= -o.length - 0.4) return null;
    if (o.type === ObstacleType.Beam) return this.height > 0.4 ? 'beam' : null;
    if (o.liveHeight <= 0.2 || this.height >= o.liveHeight) return null;
    return o.type === ObstacleType.Boulder ? 'boulder' : 'wall';
  }

  private takeSparks(): void {
    for (const spark of this.track.sparks) {
      const near =
        Math.abs(spark.z - this.distance) < 0.7 &&
        Math.abs(spark.x - this.x) < 1.05 &&
        this.height < 1.4;
      if (spark.taken || !near) continue;
      spark.taken = true;
      this.sparksTaken++;
      this.events.onSpark?.(spark);
    }
  }

  private passGates(): void {
    const { gates } = this.track;
    while (this.nextGate < gates.length && gates[this.nextGate]!.z <= this.distance) {
      const gate = gates[this.nextGate++]!;
      if (gate.kind === 'finish') this.finished = true;
      this.events.onGate?.(gate);
    }
  }

  private end(reason: CrashReason): void {
    this.crash = reason;
    if (reason === 'pit' || reason === 'edge') {
      this.falling = true;
      this.fallSpeed = 1;
      this.height = Math.min(this.height, -0.01);
    }
  }
}
