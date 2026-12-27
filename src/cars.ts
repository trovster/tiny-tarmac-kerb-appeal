import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { roundel } from './roundel'
import { Batch, flat, shade } from './Shapes'
import type { Colour, Place } from './Shapes'
import type { Car, CarDef, Model } from './game/Car'

const DARK = 0x26272d, BLACK = 0x15161a, CHROME = 0xd3d8dd, STEEL = 0x8f959d, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, SMOKE = 0x223240, LEATHER = 0x8a5533
const BODY = 0xffffff // in the painted parts, white is whatever colour the car is
const WHEEL = 0.39, AXLES = [-1.4, 1.42], ARCH = 0.455, WELL = 0.55 // radius of a wheel, where they are, the hole each sits in, and how deep that goes (m from the middle)

type V = [x: number, y: number, z: number]
type Keys = number | [at: number, value: number][]
type Line = (at: number) => number
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n))
/** A smooth line through some points that never overshoots them. */
function line(keys: Keys): Line {
  if (typeof keys === 'number') return () => keys
  const n = keys.length, d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]))
  const m = keys.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))
  return at => {
    if (at <= keys[0][0]) return keys[0][1]
    if (at >= keys[n - 1][0]) return keys[n - 1][1]
    const i = keys.findIndex(([x]) => x > at) - 1, w = keys[i + 1][0] - keys[i][0], t = (at - keys[i][0]) / w, u = 1 - t
    return keys[i][1] * (1 + 2 * t) * u * u + m[i] * w * t * u * u + keys[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * w * t * t * u
  }
}

/** The lines a body is drawn from, each along the car from back to front (m). */
interface Lines {
  z: [back: number, front: number]
  /** Half the width at its widest, the sill, where the sides turn into the top, and the height along the middle. */
  waist: Keys; low: Keys; shoulder: Keys; deck: Keys
  /** How square the shoulders are, how far the sides lean in, and how much the arches swell. */
  square: number; lean: number; flare?: number
  /** Raised front wings, and how far out they are. */
  wing?: [x: number, height: Keys]
  /** The cockpit, from back to front. */
  pit: [number, number]
}
/** The glass and roof on top. `sides`, `rear` and `screen` are where the windows are. */
interface Top { z: [number, number]; height: Keys; base: Keys; edge: Keys; rear?: [number, number]; screen: [number, number]; sides: [number, number][] }
type Pick = (k: number, j: number) => [Batch, Colour]

/** Everything that goes into a car, sorted by what it is made of. */
class Kit {
  /** Painted, matt, shiny, and see-through. */
  paint = new Batch(); trim = new Batch(); shine = new Batch(); glass = new Batch()
  head = new Batch(); tail = new Batch()
  badges: { p: number[]; uv: number[] } = { p: [], uv: [] }
  private lines!: Lines
  private waist!: Line; private low!: Line; private shoulder!: Line; private deck!: Line; private wing!: Line
  private roof?: { height: Line; base: Line; edge: Line }

  /** Half the width of the body at a height. */
  side = (y: number, z: number) => {
    const lo = this.low(z), hi = this.shoulder(z), mid = mix(lo, hi, 0.58), w = this.waist(z) + (this.lines.flare ?? 0) * AXLES.reduce((n, a) => n + Math.exp(-(((z - a) / 0.42) ** 2)), 0)
    return w - (y < mid ? 0.07 * ((mid - y) / (mid - lo)) ** 2 : this.lines.lean * Math.min(1, (y - mid) / (hi - mid)) ** 2)
  }
  /** Height of the bodywork, without the roof. */
  top = (x: number, z: number) => {
    const s = this.shoulder(z), edge = this.side(s, z), u = Math.min(1, Math.abs(x) / edge), p = this.lines.square
    return s + (this.deck(z) - s) * (1 - u ** p) ** (1 / p) + this.wing(z) * Math.exp(-(((Math.abs(x) - (this.lines.wing?.[0] ?? 0)) / 0.17) ** 2))
  }
  /** Height of the roof and windows. */
  over = (x: number, z: number) => {
    const { height, base, edge } = this.roof!, foot = this.top(base(z), z) - 0.03, rim = mix(foot, height(z), 0.84), u = Math.min(1, Math.abs(x) / edge(z))
    return rim + (height(z) - rim) * (1 - u ** 3) ** (1 / 3)
  }

  /** Joins rings of points into a surface, on both sides of the car. Each ring goes from the middle underneath, out and up to the middle on top. */
  private skin(rings: V[][], pick: Pick) {
    const lots = new Map<Batch, Map<Colour, number[]>>()
    const lot = ([b, c]: [Batch, Colour]) => { let m = lots.get(b); if (!m) lots.set(b, m = new Map()); let p = m.get(c); if (!p) m.set(c, p = []); return p }
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < rings[k].length - 1; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j + 1], d = rings[k + 1][j], p = lot(pick(k, j))
      for (const [q, r, s] of [[a, b, c], [a, c, d]]) { p.push(...q, ...r, ...s); p.push(-q[0], q[1], q[2], -s[0], s[1], s[2], -r[0], r[1], r[2]) }
    }
    for (const [b, m] of lots) for (const [c, p] of m) b.add(solid(p), c)
  }
  body(l: Lines) {
    this.lines = l; [this.waist, this.low, this.shoulder, this.deck] = [l.waist, l.low, l.shoulder, l.deck].map(line); this.wing = line(l.wing?.[1] ?? 0)
    const [z0, z1] = l.z, across = [0.985, 0.95, 0.89, 0.8, 0.7, 0.62, 0.62, 0.45, 0.25, 0], FIRST = 10 + 6
    // Slices are closer round the arches. There are two in the same place where an arch or the cockpit starts, one each side of the step.
    const cuts: { z: number; arch: number; pit: boolean }[] = [], inPit = (z: number) => z > l.pit[0] && z < l.pit[1]
    for (const a of AXLES) for (const t of steps(0, Math.PI, 14)) cuts.push({ z: a - Math.cos(t) * ARCH, arch: a, pit: false })
    for (const a of AXLES) for (const s of [-1, 1]) cuts.push({ z: a + s * (ARCH + 1e-5), arch: NaN, pit: false })
    l.pit.forEach((z, i) => { for (const s of [-1, 1]) cuts.push({ z: z + s * 1e-5, arch: NaN, pit: i ? s < 0 : s > 0 }) })
    for (const z of steps(z0, z1, 40)) if (cuts.every(c => Math.abs(c.z - z) > 0.025)) cuts.push({ z, arch: AXLES.find(a => Math.abs(a - z) < ARCH) ?? NaN, pit: inPit(z) })
    cuts.sort((a, b) => a.z - b.z)
    const slice = ({ z, arch, pit }: typeof cuts[number]): V[] => {
      const lo = this.low(z), hi = this.shoulder(z), e = Number.isNaN(arch) ? lo : Math.max(lo, WHEEL + Math.sqrt(Math.max(0, ARCH ** 2 - (z - arch) ** 2))), out = this.side(hi, z)
      return [[0, lo, z], [WELL, lo, z], [WELL, e > lo ? Math.min(e, this.top(WELL, z) - 0.03) : e, z], ...steps(e, hi, 6).map((y): V => [this.side(y, z), y, z]), ...across.map((u, i): V => [u * out, pit && i > 5 ? 0.5 : this.top(u * out, z), z])]
    }
    const rings = cuts.map(slice), ends = (at: number, way: number) => steps(0, Math.PI / 2, 5).slice(1).map(t => { // the nose and tail are rounded off
      const r = 0.1, cy = (this.low(at) + this.deck(at)) / 2, pull = r * (1 - Math.cos(t)), w = this.waist(at), h = (this.deck(at) - this.low(at)) / 2
      return slice({ z: at, arch: NaN, pit: false }).map(([x, y]): V => [x * (1 - pull / w), cy + (y - cy) * (1 - pull / h), at + way * r * Math.sin(t)])
    })
    const back = ends(z0, -1).reverse(), front = ends(z1, 1), flat = (r: V[]): V[] => r.map(([, , z]) => [0, (this.low(z) + this.deck(z)) / 2, z])
    const all = [flat(back[0]), ...back, ...rings, ...front, flat(front[front.length - 1])], skip = back.length + 1
    this.skin(all, (k, j) => j < 3 && k > back.length && k < all.length - front.length - 1 ? [this.trim, BLACK] : j >= FIRST - 1 && (cuts[k - skip]?.pit || cuts[k + 1 - skip]?.pit) ? [this.trim, 0x33343c] : [this.paint, BODY])
    for (const a of AXLES) this.onSide(steps(0.08, Math.PI - 0.08, 18).map(t => [a - Math.cos(t) * (ARCH + 0.02), WHEEL + Math.sin(t) * (ARCH + 0.02)]), 0.04, this.paint, shade(BODY, 0.72), 0.01)
    return this
  }
  cabin(t: Top) {
    const height = line(t.height), base = line(t.base), edge = line(t.edge), within = (r: [number, number] | undefined, z: number) => !!r && z > r[0] && z < r[1]
    this.roof = { height, base, edge }
    const marks = [...t.z, ...t.screen, ...(t.rear ?? []), ...t.sides.flat()], cuts = [...marks, ...steps(...t.z, 30).filter(z => marks.every(m => Math.abs(m - z) > 0.03))].sort((a, b) => a - b)
    const rings = cuts.map(z => {
      const foot = this.top(base(z), z) - 0.03, rim = this.over(edge(z), z)
      return [...[0, 0.1, 0.3, 0.6, 0.88, 1].map((v): V => [mix(base(z), edge(z), v) + 0.025 * Math.sin(v * Math.PI), mix(foot, rim, v), z]), ...[0.985, 0.95, 0.88, 0.74, 0.6, 0.45, 0.3, 0].map((u): V => [u * edge(z), this.over(u * edge(z), z), z])]
    })
    this.skin(rings, (k, j) => {
      const z = (cuts[k] + cuts[k + 1]) / 2
      return j > 0 && j < 4 && t.sides.some(s => within(s, z)) || j > 7 && (within(t.screen, z) || within(t.rear, z)) ? [this.glass, SMOKE] : [this.paint, BODY]
    })
    // Black rubber round the windscreen, and two wipers.
    const [a, b] = t.screen, up = (x: number, z: number, lift = 0.02): V => [x, this.over(x, z) + lift, z]
    pair(s => this.rod(up(s * 0.22 + 0.2, b - 0.04), up(s * 0.22 - 0.2, mix(a, b, 0.74)), 0.011, this.trim, BLACK))
    return this
  }

  /** A strip of paint or a gap between panels that follows the bodywork, through [z, y] on both sides. */
  onSide(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, lift = 0.009) {
    this.strip(path, wide, (z, y, s) => [s * (this.side(y, z) + lift), y, z], b, colour); return this
  }
  /** The same on top, through [x, z]. `both` repeats it on the other side. */
  onTop(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, both = true, height = this.top) {
    const lift = b === this.shine ? 0.007 : 0.011 // gaps between panels go over stripes
    this.strip(path, wide, (x, z, s) => [s * x, height(x, z) + lift, z], b, colour, both); return this
  }
  private strip(path: [number, number][], wide: number, at: (u: number, v: number, side: number) => V, b: Batch, colour: Colour, both = true) {
    const fine = path.flatMap(([u, v], i) => { if (!i) return [[u, v]]; const [a, c] = path[i - 1], n = Math.ceil(Math.hypot(u - a, v - c) / 0.07); return steps(0, 1, n).slice(1).map(t => [mix(a, u, t), mix(c, v, t)]) })
    const across = Math.max(1, Math.ceil(wide / 0.08))
    for (const s of both ? [-1, 1] : [1]) {
      const rows = fine.map(([u, v], i) => { const [a, c] = fine[Math.max(0, i - 1)], [e, f] = fine[Math.min(fine.length - 1, i + 1)], l = Math.hypot(e - a, f - c) || 1; return steps(-wide / 2, wide / 2, across).map(o => at(u - (f - c) / l * o, v + (e - a) / l * o, s)) })
      b.add(sheet(rows), colour)
    }
  }
  /** White circles for the number: one lying on top, read from behind, and one on each door. */
  number(top: [z: number, r: number, on: 'roof' | 'body'], door: [z: number, y: number, r: number]) {
    const { p, uv } = this.badges, n = 8, [tz, tr, on] = top, [dz, dy, dr] = door, up = on === 'roof' ? this.over : this.top
    const patch = (at: (u: number, v: number) => V) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { p.push(...at(a / n * 2 - 1, b / n * 2 - 1)); uv.push(a / n, b / n) } }
    patch((u, v) => [-u * tr, up(u * tr, tz + v * tr) + 0.018, tz + v * tr])
    pair(s => patch((u, v) => [s * (this.side(dy + v * dr, dz - s * u * dr) + 0.014), dy + v * dr, dz - s * u * dr]))
    return this
  }

  /** A box with soft edges. Its `y` is the middle, unlike Batch's boxes. */
  soft(b: Batch, colour: Colour, w: number, h: number, d: number, place: Place = {}, r = Math.min(w, h, d) * 0.32) { b.add(new RoundedBoxGeometry(w, h, d, 2, r), colour, place); return this }
  ring(b: Batch, colour: Colour, r: number, thick: number, place: Place = {}) { b.add(new TorusGeometry(r, thick, 8, 22), colour, place); return this }
  ball(b: Batch, colour: Colour, r: number, place: Place = {}) { b.add(new SphereGeometry(r, 18, 12), colour, place); return this }
  rod(a: V, b: V, r: number, to = this.shine, colour: Colour = CHROME) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], flat = Math.hypot(x, z)
    to.add(new CylinderGeometry(r, r, Math.hypot(flat, y), 8).translate(0, Math.hypot(flat, y) / 2, 0), colour, { x: a[0], y: a[1], z: a[2], ry: Math.atan2(x, z), rx: Math.atan2(flat, y) }); return this
  }
  /** A round lamp in a chrome ring, facing forwards or (`way` -1) backwards. */
  lamp(b: Batch, x: number, y: number, z: number, r: number, way = 1, rx = 0) {
    pair(s => { b.add(new SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), 0xffffff, { x: s * x, y, z, rx: way * Math.PI / 2 + rx }); this.ring(this.shine, CHROME, r, r * 0.13, { x: s * x, y, z, rx }) }); return this
  }
  /** Two seats, a dashboard, and somebody in a yellow helmet on the right-hand side. */
  crew(z: number, dash: number, seat: Colour = LEATHER) {
    pair(s => this.soft(this.trim, seat, 0.46, 0.14, 0.5, { x: s * 0.32, y: 0.57, z: z + 0.12 }).soft(this.trim, seat, 0.46, 0.56, 0.14, { x: s * 0.32, y: 0.82, z: z - 0.14, rx: -0.16 }))
    this.soft(this.trim, DARK, 1.16, 0.2, 0.22, { y: 0.88, z: dash })
    this.soft(this.trim, 0x3f7f6e, 0.38, 0.44, 0.24, { x: -0.32, y: 0.8, z: z + 0.03, rx: -0.1 }).ball(this.shine, YELLOW, 0.185, { x: -0.32, y: 1.12, z: z + 0.04 })
    this.trim.add(new SphereGeometry(0.19, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x: -0.32, y: 1.12, z: z + 0.04, ry: 0 })
    const wheel = dash - 0.2
    this.ring(this.trim, BLACK, 0.16, 0.022, { x: -0.32, y: 0.9, z: wheel, rx: 0.35 })
    pair(s => this.rod([-0.32 + s * 0.2, 0.93, z + 0.06], [-0.32 + s * 0.15, 0.9, wheel], 0.05, this.trim, 0x3f7f6e))
    return this
  }
  /** Gaps round the doors, and handles. */
  doors(back: number, front: number, foot = 0.36, handle: Colour = CHROME) {
    const top = (z: number) => this.shoulder(z) - 0.01, r = 0.08
    this.onSide([[back, top(back)], [back + 0.02, foot + r], [back + 0.02 + r, foot], [front - r, foot], [front, foot + r], [front, top(front)]], 0.02)
    pair(s => this.soft(this.shine, handle, 0.035, 0.035, 0.17, { x: s * (this.side(top(back) - 0.09, back + 0.13) + 0.015), y: top(back) - 0.09, z: back + 0.13 }))
    return this
  }
  mirrors(z: number, y: number, colour: Colour | null = null) {
    pair(s => { const x = this.side(this.shoulder(z), z); this.rod([s * (x - 0.05), y - 0.1, z], [s * (x + 0.07), y, z], 0.016, this.trim, BLACK).soft(colour === null ? this.paint : this.shine, colour ?? BODY, 0.17, 0.11, 0.1, { x: s * (x + 0.12), y, z }).soft(this.shine, 0x9db4be, 0.13, 0.08, 0.02, { x: s * (x + 0.12), y, z: z - 0.045 }) })
    return this
  }
  plates(front: V, back: V) { return this.soft(this.trim, 0xffffff, 0.5, 0.12, 0.025, { x: front[0], y: front[1], z: front[2] }, 0.01).soft(this.trim, YELLOW, 0.5, 0.12, 0.025, { x: back[0], y: back[1], z: back[2] }, 0.01) }
  pipes(x: number, y: number, z: number, r = 0.055) { pair(s => { this.shine.add(new CylinderGeometry(r, r, 0.26, 14, 1, true), CHROME, { x: s * x, y, z, rx: Math.PI / 2 }); this.trim.add(new CylinderGeometry(r * 0.86, r * 0.86, 0.02, 14), BLACK, { x: s * x, y, z: z - 0.1, rx: Math.PI / 2 }) }); return this }
}
const solid = (p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); return g }
/** Rows of points as a surface that faces away from the middle of the car. */
function sheet(rows: V[][]) {
  const p: number[] = []
  const tri = (a: V, b: V, c: V) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    p.push(...a, ...((u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * (a[1] - 0.3) > 0 ? [...b, ...c] : [...c, ...b]))
  }
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < rows[k].length - 1; j++) { tri(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1]); tri(rows[k][j], rows[k + 1][j + 1], rows[k + 1][j]) }
  return solid(p)
}

const BODIES: Record<Model, (k: Kit) => void> = {
  /** A grand tourer: a long bonnet, a cabin far back, and a lot of chrome. */
  duchess(k) {
    k.body({
      z: [-2.12, 2.12], square: 2.5, lean: 0.07, flare: 0.03, pit: [-0.88, 0.4],
      waist: [[-2.12, 0.7], [-1.75, 0.9], [-1.3, 0.98], [-0.3, 0.95], [0.6, 0.95], [1.4, 0.97], [1.85, 0.86], [2.12, 0.62]], low: [[-2.12, 0.42], [-1.85, 0.3], [-1, 0.23], [1, 0.23], [1.9, 0.3], [2.12, 0.4]],
      shoulder: [[-2.12, 0.72], [-1.7, 0.89], [-1.2, 0.95], [-0.2, 0.87], [0.8, 0.87], [1.4, 0.9], [1.85, 0.8], [2.12, 0.64]], deck: [[-2.12, 0.8], [-1.6, 0.98], [-0.9, 1.02], [0.3, 0.99], [1.2, 0.98], [1.8, 0.88], [2.12, 0.74]],
      wing: [0.7, [[0.8, 0], [1.4, 0.05], [1.95, 0.03], [2.1, 0]]],
    }).cabin({ z: [-1.8, 0.66], height: [[-1.8, 0.9], [-1.15, 1.23], [-0.55, 1.41], [-0.1, 1.42], [0.66, 0.94]], base: [[-1.8, 0.46], [-1, 0.76], [0, 0.79], [0.66, 0.72]], edge: [[-1.8, 0.36], [-0.8, 0.56], [0, 0.6], [0.66, 0.62]], rear: [-1.55, -0.72], screen: [-0.04, 0.58], sides: [[-1.2, -0.66], [-0.58, 0.34]] })
    for (const x of [0.2]) k.onTop([[x, 0.72], [x, 2.08]], 0.15, k.shine, CREAM).onTop([[x, -0.62], [x, -0.12]], 0.15, k.shine, CREAM, true, k.over).onTop([[x, -2.1], [x, -1.72]], 0.15, k.shine, CREAM)
    k.onTop([[0.62, 0.72], [0.58, 1.5], [0.44, 1.92], [0, 1.98]], 0.016).onTop([[0.5, -1.62], [0.46, -2], [0, -2.05]], 0.016)
    for (let i = 0; i < 4; i++) k.onTop([[0.42, 0.86 + i * 0.1], [0.54, 0.84 + i * 0.1]], 0.035)
    k.doors(-0.62, 0.52).mirrors(0.42, 1.06, CHROME).crew(-0.42, 0.28)
    pair(s => { k.soft(k.trim, BLACK, 0.03, 0.16, 0.24, { x: s * k.side(0.66, 0.78), y: 0.66, z: 0.78 }); for (const y of [0.62, 0.7]) k.soft(k.shine, CHROME, 0.04, 0.022, 0.26, { x: s * (k.side(0.66, 0.78) + 0.006), y, z: 0.78 }) })
    k.onSide([[-0.9, 0.31], [0.9, 0.31]], 0.035, k.shine, CHROME)
    k.soft(k.trim, BLACK, 0.74, 0.2, 0.06, { y: 0.58, z: 2.2 }, 0.03).soft(k.shine, CHROME, 0.8, 0.035, 0.08, { y: 0.68, z: 2.2 }).soft(k.shine, CHROME, 0.8, 0.035, 0.08, { y: 0.48, z: 2.2 })
    for (let i = -3; i <= 3; i++) k.soft(k.shine, CHROME, 0.018, 0.18, 0.07, { x: i * 0.1, y: 0.58, z: 2.205 })
    pair(s => { k.soft(k.shine, CHROME, 0.6, 0.09, 0.1, { x: s * 0.5, y: 0.42, z: 2.13, ry: s * 0.36 }).soft(k.shine, CHROME, 0.66, 0.09, 0.1, { x: s * 0.52, y: 0.44, z: -2.16, ry: s * -0.3 }); k.soft(k.shine, CHROME, 0.06, 0.2, 0.12, { x: s * 0.3, y: 0.44, z: 2.24 }).soft(k.shine, CHROME, 0.06, 0.2, 0.12, { x: s * 0.36, y: 0.46, z: -2.24 }) })
    pair(s => k.ball(k.paint, BODY, 0.15, { x: s * 0.6, y: 0.72, z: 1.94, sz: 1.2 })); k.lamp(k.head, 0.6, 0.72, 2.09, 0.14).lamp(k.head, 0.36, 0.5, 2.23, 0.05).lamp(k.tail, 0.5, 0.64, -2.215, 0.08, -1).lamp(k.tail, 0.33, 0.64, -2.225, 0.05, -1)
    k.shine.add(new CylinderGeometry(0.075, 0.08, 0.03, 18), CHROME, { x: 0.6, y: k.top(0.6, -1.55) + 0.01, z: -1.55, rz: -0.35 })
    k.plates([0, 0.36, 2.2], [0, 0.6, -2.23]).pipes(0.42, 0.3, -2.16).number([-0.34, 0.31, 'roof'], [-0.06, 0.62, 0.25])
  },
  /** An open two-seater with its eyes on top. */
  pippin(k) {
    k.body({
      z: [-1.94, 1.94], square: 2.3, lean: 0.08, flare: 0.05, pit: [-0.92, 0.26],
      waist: [[-1.94, 0.6], [-1.65, 0.84], [-1.25, 0.94], [-0.2, 0.88], [0.6, 0.9], [1.4, 0.94], [1.75, 0.84], [1.94, 0.64]], low: [[-1.94, 0.42], [-1.75, 0.3], [-1, 0.24], [1, 0.24], [1.75, 0.3], [1.94, 0.4]],
      shoulder: [[-1.94, 0.68], [-1.4, 0.92], [-0.35, 0.8], [0.6, 0.84], [1.4, 0.91], [1.75, 0.78], [1.94, 0.62]], deck: [[-1.94, 0.76], [-1.4, 0.98], [-0.6, 0.94], [0.3, 0.96], [1.2, 0.97], [1.7, 0.84], [1.94, 0.7]],
    })
    const pane = (t: number) => steps(-0.62, 0.62, 12).map((x): V => [x, mix(k.top(x, 0.32) - 0.02, 1.27 - x * x * 0.1, t), mix(0.4, 0.2, t) - x * x * 0.22]), rows = [0, 0.5, 1].map(pane), rim = rows[2]
    k.glass.add(sheet(rows), SMOKE).add(sheet(rows.map(r => r.map(([x, y, z]): V => [x, y - 0.001, z - 0.004]).reverse())), SMOKE)
    for (let i = 1; i < rim.length; i++) k.rod(rim[i - 1], rim[i], 0.02)
    pair(s => k.rod(rows[0][s < 0 ? 0 : 12], rim[s < 0 ? 0 : 12], 0.022).rod([s * 0.3, 0.98, 0.38], [s * 0.3 - 0.2, 1.12, 0.3], 0.01, k.trim, BLACK))
    k.crew(-0.52, 0.12, 0xa3643c)
    pair(s => k.rod([-0.32 + s * 0.17, 0.92, -0.98], [-0.32 + s * 0.17, 1.2, -0.94], 0.03)); k.rod([-0.49, 1.2, -0.94], [-0.15, 1.2, -0.94], 0.03) // roll hoop
    k.soft(k.trim, 0xc9b28c, 1.2, 0.12, 0.3, { y: 0.98, z: -1.08 }, 0.055) // the hood, folded
    k.onTop([[0, 0.52], [0, 1.92]], 0.34, k.shine, CREAM, false).onTop([[0, -1.92], [0, -1.28]], 0.34, k.shine, CREAM, false)
    k.onTop([[0.56, 0.5], [0.54, 1.2]], 0.016).onTop([[0.56, 0.5], [0, 0.46]], 0.016).onTop([[0.42, -1.3], [0.4, -1.78], [0, -1.82]], 0.016)
    k.onTop([[0.28, 0.5], [0.28, 1.72]], 0.05, k.trim, LEATHER) // bonnet straps
    pair(s => k.soft(k.shine, CHROME, 0.08, 0.02, 0.07, { x: s * 0.28, y: k.top(0.28, 1.35) + 0.02, z: 1.35, rx: 0.2 }))
    k.doors(-0.62, 0.22, 0.38).mirrors(0.36, 1.02, CHROME)
    pair(s => { k.paint.add(new SphereGeometry(0.2, 18, 12).scale(1, 1, 1.45), BODY, { x: s * 0.44, y: 0.93, z: 1.32 }) })
    k.lamp(k.head, 0.44, 0.94, 1.57, 0.15).lamp(k.tail, 0.54, 0.64, -1.95, 0.075, -1).lamp(k.tail, 0.54, 0.5, -1.97, 0.045, -1)
    k.soft(k.trim, BLACK, 0.86, 0.17, 0.06, { y: 0.56, z: 2.02 }, 0.03).ring(k.shine, CHROME, 0.2, 0.024, { y: 0.56, z: 2.05, sx: 2.2, sy: 0.5 })
    for (let i = -4; i <= 4; i++) k.soft(k.shine, CHROME, 0.016, 0.13, 0.03, { x: i * 0.085, y: 0.56, z: 2.05 })
    pair(s => k.soft(k.shine, CHROME, 0.07, 0.2, 0.1, { x: s * 0.52, y: 0.44, z: 2 }).soft(k.shine, CHROME, 0.07, 0.2, 0.1, { x: s * 0.36, y: 0.46, z: -2.04 }))
    k.plates([0, 0.4, 2.02], [0, 0.56, -2.05]).pipes(0.42, 0.3, -1.98, 0.045).number([-1.5, 0.32, 'body'], [-0.16, 0.56, 0.21])
  },
  /** All wedge, with a wing it doesn't need. */
  cheddar(k) {
    k.body({
      z: [-2.1, 2.14], square: 6, lean: 0.12, flare: 0.06, pit: [-0.72, 0.66],
      waist: [[-2.1, 0.88], [-1.4, 0.98], [-0.5, 0.95], [0.5, 0.94], [1.4, 0.96], [1.85, 0.93], [2.14, 0.84]], low: [[-2.1, 0.4], [-1.88, 0.26], [0, 0.2], [1.88, 0.2], [2.14, 0.28]],
      shoulder: [[-2.1, 0.92], [-1.4, 0.97], [-0.4, 0.9], [0.8, 0.85], [1.4, 0.87], [1.85, 0.66], [2.14, 0.44]], deck: [[-2.1, 0.97], [-1.2, 1.03], [-0.5, 0.98], [0.7, 0.85], [1.3, 0.76], [1.85, 0.58], [2.14, 0.46]],
      wing: [0.74, [[0.8, 0], [1.42, 0.08], [1.8, 0]]],
    }).cabin({ z: [-1.75, 1.2], height: [[-1.75, 0.98], [-0.8, 1.3], [-0.3, 1.35], [0.02, 1.34], [1.2, 0.72]], base: [[-1.75, 0.6], [-0.7, 0.8], [0.3, 0.8], [1.2, 0.68]], edge: [[-1.75, 0.54], [-0.5, 0.5], [0.05, 0.52], [1.2, 0.62]], screen: [0.06, 1.1], sides: [[-1.05, -0.68], [-0.6, 0.72]] })
    for (let i = 0; i < 6; i++) k.soft(k.trim, BLACK, 0.92 - i * 0.02, 0.03, 0.13, { y: k.over(0, -1.62 + i * 0.16) + 0.035, z: -1.62 + i * 0.16, rx: 0.12 })
    k.crew(-0.24, 0.52, 0x2f3038).doors(-0.6, 0.7, 0.34, BLACK).mirrors(0.6, 1.0)
    pair(s => {
      const x = k.side(0.62, -0.78)
      k.soft(k.trim, BLACK, 0.05, 0.24, 0.42, { x: s * (x - 0.005), y: 0.64, z: -0.8, rx: 0 }, 0.02); for (let i = 0; i < 3; i++) k.soft(k.paint, shade(BODY, 0.8), 0.06, 0.025, 0.4, { x: s * x, y: 0.57 + i * 0.07, z: -0.8 }, 0.01)
      k.soft(k.trim, BLACK, 0.07, 0.36, 0.34, { x: s * 0.66, y: 1.14, z: -1.9, rx: -0.2 }, 0.02).soft(k.paint, BODY, 0.05, 0.26, 0.6, { x: s * 1.0, y: 1.36, z: -1.98 }, 0.022)
      k.soft(k.paint, BODY, 0.4, 0.13, 0.3, { x: s * 0.58, y: k.top(0.58, 1.6) + 0.045, z: 1.58, rx: 0.12 }, 0.035); k.soft(k.head, 0xffffff, 0.34, 0.1, 0.03, { x: s * 0.58, y: k.top(0.58, 1.6) + 0.035, z: 1.735 }, 0.012) // lights that pop up
      k.soft(k.trim, 0xff9d2e, 0.24, 0.05, 0.05, { x: s * 0.66, y: 0.4, z: 2.21 }, 0.015)
    })
    k.soft(k.paint, BODY, 2.02, 0.055, 0.5, { y: 1.36, z: -1.98, rx: -0.1 }, 0.025).soft(k.trim, BLACK, 1.9, 0.03, 0.06, { y: 1.4, z: -2.21 }, 0.012) // the wing
    k.onTop([[0.36, 1.24], [0.3, 1.98], [0, 2.02]], 0.018).onTop([[0.18, 1.34], [0.2, 1.62]], 0.12).onTop([[0.8, -1.05], [0.8, -1.95]], 0.018).onTop([[0.74, -1.2], [0.74, -1.8]], 0.09)
    k.onSide([[-1, 0.27], [0.9, 0.27]], 0.09, k.trim, BLACK)
    k.soft(k.trim, BLACK, 1.72, 0.05, 0.3, { y: 0.22, z: 2.16 }, 0.02).soft(k.trim, BLACK, 1.1, 0.09, 0.04, { y: 0.33, z: 2.225 }, 0.015).soft(k.trim, BLACK, 1.6, 0.2, 0.05, { y: 0.75, z: -2.18 }, 0.02).soft(k.trim, BLACK, 1.6, 0.16, 0.12, { y: 0.38, z: -2.12 }, 0.03)
    pair(s => { for (let i = 0; i < 3; i++) k.soft(k.tail, 0xffffff, 0.18, 0.12, 0.04, { x: s * (0.32 + i * 0.2), y: 0.75, z: -2.2 }, 0.015) })
    for (const x of [-0.45, -0.15, 0.15, 0.45]) k.soft(k.trim, DARK, 0.03, 0.14, 0.2, { x, y: 0.34, z: -2.14 }, 0.01)
    k.plates([0, 0.42, 2.235], [0, 0.56, -2.2]).pipes(0.42, 0.36, -2.18, 0.075).number([-0.32, 0.32, 'roof'], [0.04, 0.6, 0.24])
  },
  /** A curvy coupé with the engine in the wrong place. */
  sloane(k) {
    k.body({
      z: [-2.06, 2.06], square: 2.3, lean: 0.1, flare: 0.08, pit: [-0.86, 0.46],
      waist: [[-2.06, 0.7], [-1.75, 0.9], [-1.35, 0.98], [-0.5, 0.92], [0.5, 0.9], [1.4, 0.91], [1.8, 0.84], [2.06, 0.64]], low: [[-2.06, 0.42], [-1.85, 0.3], [-1, 0.24], [1, 0.24], [1.85, 0.28], [2.06, 0.38]],
      shoulder: [[-2.06, 0.66], [-1.65, 0.87], [-1.2, 0.93], [-0.3, 0.84], [0.7, 0.83], [1.4, 0.89], [1.8, 0.76], [2.06, 0.58]], deck: [[-2.06, 0.74], [-1.7, 0.95], [-1.1, 1.04], [0, 0.97], [0.7, 0.92], [1.3, 0.85], [1.8, 0.72], [2.06, 0.62]],
      wing: [0.66, [[0.6, 0], [1.1, 0.05], [1.5, 0.12], [1.8, 0.11], [2.05, 0]]],
    }).cabin({ z: [-1.9, 0.74], height: [[-1.9, 0.8], [-1.2, 1.18], [-0.55, 1.39], [-0.1, 1.41], [0.74, 0.89]], base: [[-1.9, 0.4], [-1, 0.74], [0, 0.77], [0.74, 0.68]], edge: [[-1.9, 0.3], [-0.8, 0.54], [0, 0.58], [0.74, 0.58]], rear: [-1.32, -0.66], screen: [-0.02, 0.66], sides: [[-1.18, -0.62], [-0.54, 0.4]] })
    k.crew(-0.38, 0.32, 0x2f3038).doors(-0.58, 0.56).mirrors(0.46, 1.04)
    k.soft(k.trim, BLACK, 1.24, 0.05, 0.5, { y: 1.02, z: -1.95, rx: 0.1 }, 0.022).soft(k.paint, BODY, 1.12, 0.05, 0.42, { y: 1.04, z: -1.94, rx: 0.1 }, 0.02).soft(k.paint, BODY, 0.9, 0.16, 0.3, { y: 0.95, z: -1.84, rx: 0.25 }, 0.05) // the ducktail
    for (let i = 0; i < 5; i++) k.soft(k.trim, BLACK, 0.52, 0.02, 0.035, { y: k.over(0, -1.7 + i * 0.075) + 0.012, z: -1.7 + i * 0.075, rx: -0.4 }, 0.008)
    k.onTop([[0, 0.8], [0, 2.02]], 0.28, k.shine, CREAM, false).onTop([[0, -0.56], [0, -0.1]], 0.28, k.shine, CREAM, false, k.over)
    k.onTop([[0.46, 0.8], [0.42, 1.5], [0.34, 1.86], [0, 1.92]], 0.016)
    k.onSide([[-0.92, 0.35], [0.94, 0.35]], 0.09, k.trim, BLACK).onSide([[-0.92, 0.42], [0.94, 0.42]], 0.025, k.shine, CREAM)
    pair(s => { k.soft(k.trim, BLACK, 0.55, 0.14, 0.12, { x: s * 0.42, y: 0.43, z: 2.1, ry: s * 0.24 }, 0.04).soft(k.trim, BLACK, 0.6, 0.14, 0.12, { x: s * 0.42, y: 0.46, z: -2.12, ry: s * -0.2 }, 0.04).soft(k.trim, 0xff9d2e, 0.16, 0.07, 0.05, { x: s * 0.6, y: 0.55, z: 2.09, ry: s * 0.3 }, 0.02) })
    k.soft(k.paint, BODY, 1.0, 0.05, 0.1, { y: 0.51, z: 2.13 }, 0.02).soft(k.tail, 0xffffff, 1.1, 0.1, 0.05, { y: 0.65, z: -2.14 }, 0.02).soft(k.trim, BLACK, 1.2, 0.14, 0.05, { y: 0.65, z: -2.125 }, 0.02)
    pair(s => k.ball(k.paint, BODY, 0.165, { x: s * 0.66, y: 0.76, z: 1.76, sz: 1.1 })); k.lamp(k.head, 0.66, 0.79, 1.95, 0.155, 1, -0.3).lamp(k.head, 0.26, 0.45, 2.17, 0.055)
    k.shine.add(new CylinderGeometry(0.06, 0.06, 0.02, 16), BODY, { x: 0.6, y: k.top(0.6, 1.02) + 0.005, z: 1.02, rz: -0.2 })
    k.plates([0, 0.36, 2.17], [0, 0.52, -2.2]).pipes(0.42, 0.29, -2.1).number([1.32, 0.3, 'body'], [0, 0.62, 0.23])
  },
}

/** A different wheel for each car: how many spokes, how wide each is, and its colour. */
const WHEELS: Record<Model, [spokes: number, wide: number, colour: number]> = { duchess: [16, 0.018, CHROME], pippin: [8, 0.05, 0xe9e4d6], cheddar: [5, 0.12, 0xd8a13a], sloane: [5, 0.085, 0xb9bec5] }
function wheel([spokes, wide, colour]: typeof WHEELS[Model]) {
  const b = new Batch(), lay = { rz: Math.PI / 2 }, spin = (c: number, p: [r: number, x: number][]) => b.add(new LatheGeometry(p.map(([r, x]) => new Vector2(r, x)), 32), c, lay)
  spin(0x1d1e23, [[0.265, -0.14], [0.33, -0.158], [0.37, -0.145], [WHEEL, -0.105], [WHEEL, 0.105], [0.37, 0.145], [0.33, 0.158], [0.265, 0.14]])
  pair(s => { spin(colour, s < 0 ? [[0.235, 0.09], [0.24, 0.13], [0.262, 0.15], [0.275, 0.14]] : [[0.275, -0.14], [0.262, -0.15], [0.24, -0.13], [0.235, -0.09]]); b.cylinder(CHROME, 0.045, 0.16, { rz: s * -Math.PI / 2 }, 12) })
  b.cylinder(0x2b2c33, 0.24, 0.04, { x: 0.02, rz: Math.PI / 2 }, 28).cylinder(STEEL, 0.17, 0.09, { x: 0.045, rz: Math.PI / 2 }, 24).cylinder(colour, 0.075, 0.25, { x: 0.125, rz: Math.PI / 2 }, 16)
  for (let i = 0; i < spokes; i++) pair(s => { const a = i / spokes * Math.PI * 2; b.box(colour, 0.03, 0.245, wide, { x: s * 0.108, rx: a, rz: 0 }) })
  return toCreasedNormals(b.geometry(), 0.7)
}

interface Built { paint: BufferGeometry; trim: BufferGeometry; shine: BufferGeometry; glass: BufferGeometry; head: BufferGeometry; tail: BufferGeometry; badges: BufferGeometry; wheel: BufferGeometry }
const built = new Map<Model, Built>() // each car is only made once; its colour and number are added when it's drawn
function build(id: Model) {
  let c = built.get(id)
  if (!c) {
    const k = new Kit(), smooth = (b: Batch) => toCreasedNormals(b.geometry(), 0.62)
    BODIES[id](k)
    const badges = solid(k.badges.p); badges.setAttribute('uv', new BufferAttribute(new Float32Array(k.badges.uv), 2)); badges.computeVertexNormals()
    built.set(id, c = { paint: smooth(k.paint), trim: smooth(k.trim), shine: smooth(k.shine), glass: smooth(k.glass), head: k.head.geometry(), tail: k.tail.geometry(), badges, wheel: wheel(WHEELS[id]) })
  }
  return c
}
const flames = (() => { let g: BufferGeometry | undefined; return () => {
  if (!g) { const b = new Batch(); pair(s => b.cone(0xffd27a, 0.15, 1.3, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9).cone(0xff7a3d, 0.21, 0.8, { x: s * 0.42, y: 0.32, z: -2.2, rx: -Math.PI / 2 }, 9)); g = b.geometry() }
  return g
} })()

const trim = flat(), shine = new MeshPhongMaterial({ vertexColors: true, specular: 0x9a9a9a, shininess: 70 }), glass = new MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.66, depthWrite: false })
const lamps = new MeshBasicMaterial({ color: 0xfff2cf }), fire = new MeshBasicMaterial({ vertexColors: true }), lift = new Color(0xffffff)
/** Cars are lifted and warmed at night, so that they still stand out. Goes for every car made after it. */
export const vehicleMood = (glow: number) => { lift.setRGB(1 + glow * 2, 1 + glow * 1.5, 1 + glow * 0.8); for (const m of [trim, shine, glass]) m.color.copy(lift) }

/** A sports car: it leans in corners, dips under braking, and spits flame on the boost. */
export class CarModel {
  readonly root = new Group()
  private body = new Group()
  private wheels: Group[]
  private own: [MeshPhongMaterial, MeshLambertMaterial, MeshBasicMaterial]
  private tail: MeshBasicMaterial
  private flames: Mesh
  private spin = 0; private roll = 0; private dip = 0; private last = 0
  constructor(def: CarDef, colour: number, number: number) {
    const c = build(def.id), coat = new MeshPhongMaterial({ vertexColors: true, color: new Color(colour).multiply(lift), specular: 0x6a6a6a, shininess: 55 }), badge = new MeshLambertMaterial({ map: roundel(number), alphaTest: 0.5, color: lift })
    this.tail = new MeshBasicMaterial({ color: 0x7a1d1a }); this.own = [coat, badge, this.tail]
    const add = (g: BufferGeometry, m: Mesh['material'], cast = true) => { const o = new Mesh(g, m); o.castShadow = cast; o.receiveShadow = cast; this.body.add(o); return o }
    add(c.paint, coat); add(c.trim, trim); add(c.shine, shine); add(c.badges, badge, false).receiveShadow = true; add(c.head, lamps, false); add(c.tail, this.tail, false); add(c.glass, glass, false)
    this.flames = add(flames(), fire, false); this.flames.visible = false
    this.wheels = AXLES.flatMap(z => [-1, 1].map(s => {
      const pivot = new Group(), m = new Mesh(c.wheel, trim)
      m.castShadow = m.receiveShadow = true; pivot.add(m); pivot.position.set(s * 0.84, WHEEL, z); return pivot
    }))
    this.root.add(this.body, ...this.wheels)
  }
  update(c: Car, dt: number, time: number) {
    this.root.position.set(c.x, 0, c.z); this.root.rotation.y = c.yaw
    const push = dt ? Math.max(-32, Math.min(32, (c.v - this.last) / dt)) : 0, ease = 1 - Math.exp(-9 * dt)
    this.last = c.v
    const turn = Math.sin(c.way - c.yaw) * 1.6 + c.steer * Math.min(1, Math.abs(c.v) / 14) * 0.55
    this.roll += (turn * 0.13 + c.kerb * 0.06 - this.roll) * ease; this.dip += (-push * 0.0022 - this.dip) * ease
    const rattle = c.kerb && c.v > 3 ? Math.sin(time * 90) * 0.035 : 0
    this.body.rotation.set(-this.dip * 0.9, 0, this.roll); this.body.position.y = 0.04 + rattle + (c.kerb || c.paved ? 0.06 : 0)
    this.spin += c.v * dt / WHEEL
    this.wheels.forEach((w, i) => { w.rotation.y = i > 1 ? -c.steer * 0.32 : 0; w.children[0].rotation.x = this.spin })
    this.tail.color.set(c.v < -0.2 ? 0xffffff : c.braking ? 0xff4a3a : 0x7a1d1a)
    this.flames.visible = c.boosting; if (c.boosting) { this.flames.scale.set(1, 1, 1 + 0.06 * Math.sin(time * 70)) }
  }
  dispose() { for (const m of this.own) m.dispose() } // the shapes are shared, and stay
}
