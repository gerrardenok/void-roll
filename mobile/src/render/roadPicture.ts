import { ClipOp, PaintStyle, Skia } from '@shopify/react-native-skia';
import type { SkCanvas, SkPicture } from '@shopify/react-native-skia';
import type { RoadPlan } from '../game/trail';
import { getTypeface } from '../theme/fonts';
import type { Colors } from '../theme/useColors';

type Point = [number, number];

export interface RoadPictureOptions {
  width: number;
  height: number;
  colors: Colors;
  /** Metres from the start; without it the whole road is shown with its ends. */
  distance?: number;
  /** Turns the road so that it goes from side to side and fills a wide map. */
  turn?: boolean;
}

/** Maps wider than this have room for the details. */
const LARGE_WIDTH = 150;
/** Metres shown when only a little was rolled. */
const MIN_WALKED_SPAN = 90;

function turned(points: readonly Point[]): Point[] {
  const end = points.at(-1) ?? [0, 0];
  const start = points[0] ?? [0, 0];
  const angle = -Math.atan2(end[1] - start[1], end[0] - start[0]);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return points.map(([x, y]) => [x * c - y * s, x * s + y * c]);
}

/** Moves the road into the picture and keeps its proportions. */
function fit(
  points: readonly Point[],
  width: number,
  height: number,
  margin: number,
  span: number,
) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const roadWidth = Math.max(...xs) - left;
  const roadHeight = Math.max(...ys) - top;
  const extra = Math.max(0, span - Math.max(roadWidth, roadHeight));
  const scale = Math.min(
    (width - 2 * margin) / (roadWidth + extra || 1),
    (height - 2 * margin) / (roadHeight + extra || 1),
  );
  const x0 = (width - roadWidth * scale) / 2;
  const y0 = (height - roadHeight * scale) / 2;
  return points.map(([x, y]): Point => [x0 + (x - left) * scale, y0 + (y - top) * scale]);
}

class RoadPainter {
  private readonly large: boolean;
  private readonly road: Point[];
  private readonly paint = Skia.Paint();
  private readonly font;

  constructor(
    private readonly canvas: SkCanvas,
    private readonly plan: RoadPlan,
    private readonly options: RoadPictureOptions,
  ) {
    const { width, height, turn } = options;
    this.large = width > LARGE_WIDTH;
    const points = turn ? turned(plan.points) : plan.points;
    const span = plan.walked ? MIN_WALKED_SPAN : 0;
    this.road = fit(points, width, height, this.large ? 18 : 7, span);
    this.font = Skia.Font(getTypeface(), this.large ? 11 : 9);
    this.paint.setAntiAlias(true);
    this.paint.setStyle(PaintStyle.Fill);
  }

  draw(): void {
    this.drawRoad();
    this.drawCrossings();
    this.drawMarks();
  }

  private get position(): number {
    const { distance } = this.options;
    if (distance === undefined) return -1;
    return Math.min(this.road.length - 1, Math.floor(distance / this.plan.step));
  }

  private use(color: string, alpha = 1): void {
    this.paint.setColor(Skia.Color(color));
    this.paint.setAlphaf(alpha);
  }

  private text(text: string, x: number, y: number, size: number, font = this.font): void {
    this.canvas.drawText(text, x - size * 0.3 * text.length, y + size * 0.36, this.paint, font);
  }

  private dot([x, y]: Point, radius: number): void {
    this.canvas.drawCircle(x, y, radius, this.paint);
  }

  private drawRoad(): void {
    const gap = this.large ? 6 : 5;
    const { position } = this;
    let last: Point = [-99, -99];
    this.road.forEach((point, i) => {
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) < gap) return;
      last = point;
      this.use(this.options.colors.ink, i < position ? 0.35 : 0.95);
      this.text(this.large ? '#' : '+', point[0], point[1], this.large ? 11 : 9);
    });
  }

  /** The lower road is cut, the upper one goes over it with the number of its level. */
  private drawCrossings(): void {
    const half = this.large ? 9 : 5;
    const { ink, hot } = this.options.colors;
    const tags: { x: number; y: number; level: number }[] = [];
    for (const { index, level } of this.plan.crossings) {
      const center = this.road[index];
      if (!center) continue;
      const [x, y] = center;
      this.use('black');
      this.canvas.drawRect(Skia.XYWHRect(x - half, y - half, half * 2, half * 2), this.paint);
      this.use(ink);
      for (const point of this.road.slice(Math.max(0, index - 40), index + 40)) {
        const near = Math.hypot(point[0] - x, point[1] - y) < half + 2;
        if (near) this.dot(point, this.large ? 2.6 : 1.5);
      }
      tags.push({ x, y, level });
    }
    if (!this.large) return;
    this.use(hot);
    tags.sort((a, b) => b.level - a.level);
    tags
      .filter((tag, i) => !tags.slice(0, i).some((t) => Math.hypot(t.x - tag.x, t.y - tag.y) < 20))
      .forEach(({ x, y, level }) => this.text(String(level), x + 11, y - 10, 11));
  }

  private drawMarks(): void {
    const { road, plan, large } = this;
    const { ink, hot } = this.options.colors;
    const start = road[0];
    const end = road.at(-1);
    if (!start || !end) return;
    this.use(hot);
    if (plan.walked) {
      if (large) this.drawCrash(start, end, ink, hot);
      else this.dot(end, 4);
      return;
    }
    if (this.position >= 0) {
      this.dot(road[this.position]!, 4);
      return;
    }
    this.dot(start, 5);
    this.dot(end, 5);
    for (const gate of plan.gates) {
      this.dot(road[Math.min(road.length - 1, Math.floor(gate / plan.step))]!, 3);
    }
  }

  private drawCrash(start: Point, end: Point, ink: string, hot: string): void {
    this.use('black');
    this.canvas.drawRect(Skia.XYWHRect(end[0] - 8, end[1] - 8, 16, 16), this.paint);
    this.use(hot);
    this.text('X', end[0], end[1], 20, Skia.Font(getTypeface(), 20));
    this.use(ink);
    this.dot(start, 5);
  }
}

export function roadPicture(plan: RoadPlan, options: RoadPictureOptions): SkPicture {
  const recorder = Skia.PictureRecorder();
  const bounds = Skia.XYWHRect(0, 0, options.width, options.height);
  const canvas = recorder.beginRecording(bounds);
  canvas.clipRect(bounds, ClipOp.Intersect, true);
  if (plan.points.length > 1) new RoadPainter(canvas, plan, options).draw();
  return recorder.finishRecordingAsPicture();
}

/** The line under the finger. */
export function linePicture(
  line: readonly (readonly [number, number])[],
  options: RoadPictureOptions,
): SkPicture {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, options.width, options.height));
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(options.colors.ink));
  const font = Skia.Font(getTypeface(), 12);
  let last: readonly [number, number] = [-99, -99];
  for (const point of line) {
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) <= 6) continue;
    last = point;
    canvas.drawText('#', point[0] - 3.6, point[1] + 4.3, paint, font);
  }
  paint.setColor(Skia.Color(options.colors.hot));
  if (line[0]) canvas.drawCircle(line[0][0], line[0][1], 5, paint);
  return recorder.finishRecordingAsPicture();
}
