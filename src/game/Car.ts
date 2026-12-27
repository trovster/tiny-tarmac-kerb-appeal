import { clamp, wrap } from './Track.ts'
import type { Track } from './Track.ts'

export interface Drive { steer: number; throttle: number; brake: number; boost: number; handbrake: number }
export const COAST: Drive = { steer: 0, throttle: 0, brake: 0, boost: 0, handbrake: 0 }

/** What every car shares. Oversized for the road, like everything in Tiny Tarmac. */
export const CAR = {
  halfWidth: 1.05, halfLength: 2.25,
  top: 37, // m/s
  accel: 17, // m/s² from rest, falling to nothing at top speed
  braking: 32,
  reverse: 8,
  corner: 23, // the most the tyres turn the car (m/s²)
  steer: 2.9, // the most the nose turns (rad/s)
  /** Boost: more push and more speed. A full gauge lasts `lasts` seconds, and takes about three good kerbs to fill. */
  boost: { push: 15, top: 1.22, lasts: 2, fill: 0.34 },
}
export type Model = 'duchess' | 'pippin' | 'cheddar' | 'sloane'
export interface CarDef { id: Model; name: string; note: string; colour: number; number: number; top: number; accel: number; corner: number; boost: number }
/** A little better at one thing each, as a share of the standard car. */
export const CARS: CarDef[] = [
  { id: 'duchess', name: 'Duchess', note: 'Good at everything, and knows it', colour: 0x3f7fd0, number: 7, top: 1, accel: 1, corner: 1, boost: 1 },
  { id: 'pippin', name: 'Pippin', note: 'Loves a corner, hates a straight', colour: 0x37b78c, number: 12, top: 0.965, accel: 1.08, corner: 1.06, boost: 1 },
  { id: 'cheddar', name: 'Cheddar', note: 'Very fast, in one direction', colour: 0xffc23d, number: 66, top: 1.045, accel: 1, corner: 0.95, boost: 1 },
  { id: 'sloane', name: 'Sloane', note: 'Slow to leave, lots of boost', colour: 0xff8f7a, number: 53, top: 1, accel: 0.92, corner: 1, boost: 1.3 },
]

/** What the garage has in stock. Each car comes in one of these. */
export const PAINTS: [name: string, colour: number][] = [
  ['Coral', 0xff8f7a], ['Post box', 0xd8352c], ['Marmalade', 0xf08a2c], ['Custard', 0xffc23d],
  ['Pistachio', 0x37b78c], ['Duck egg', 0x7ccbd6], ['Council blue', 0x3f7fd0], ['Plum', 0x8d5bd1],
]

/**
 * An arcade car. It has a speed, a way it is going and a way it is pointing: the tyres pull the first of those round to the
 * second, but only so hard, so going in too fast runs wide. The handbrake lets the tail go.
 */
export class Car {
  readonly track: Track
  readonly def: CarDef
  x = 0; z = 0
  /** Where the nose points, and which way the car is going. They differ in a slide. */
  yaw = 0; way = 0
  v = 0
  /** On the track: how far round (m) and how far right of the middle (m). */
  s = 0; d = 0
  /** Angle from the road's direction. */
  angle = 0
  curve = 0
  steer = 0; throttle = 0
  braking = false; boosting = false
  /** 0 to 1. */
  charge = 0
  /** How hard the tyres are sliding, 0 to 1. */
  slide = 0
  /** Which kerb two of the wheels are on: 1 right, -1 left, 0 neither. */
  kerb = 0
  /** Two wheels up on the pavement, where there's no kerb. */
  paved = false
  /** Hardest knock since the game last read it (m/s). */
  hit = 0
  /** Share of the standard power: how rivals are made slower. */
  power = 1

  constructor(track: Track, def: CarDef) { this.track = track; this.def = def }

  reset(s: number, d: number) {
    const p = this.track.beside(s, d)
    Object.assign(this, { x: p.x, z: p.z, yaw: p.yaw, way: p.yaw, v: 0, steer: 0, throttle: 0, slide: 0, hit: 0, braking: false, boosting: false, s: this.track.lap(s) })
    this.settle()
  }
  get top() { return CAR.top * this.def.top * this.power }
  get grip() { return CAR.corner * this.def.corner * this.track.def.grip }
  /** How much of the car reaches out sideways across the road (m). */
  private get reach() { return Math.abs(Math.cos(this.angle)) * CAR.halfWidth + Math.abs(Math.sin(this.angle)) * CAR.halfLength }

  step(dt: number, { steer, throttle, brake, boost, handbrake }: Drive) {
    this.steer = steer; this.throttle = throttle
    this.boosting = boost > 0 && this.charge > 0 && this.v > 2
    if (this.boosting) this.charge = Math.max(0, this.charge - dt / (CAR.boost.lasts * this.def.boost))
    this.braking = brake > 0 && this.v > 0.5

    // Pedals.
    const top = this.top * (this.boosting ? CAR.boost.top : 1) * (this.paved ? 0.72 : 1)
    if (brake > 0) this.v = this.v > 0.3 ? Math.max(0, this.v - CAR.braking * brake * dt) : Math.max(-CAR.reverse, this.v - CAR.accel * 0.5 * dt)
    else if ((throttle > 0 || this.boosting) && !handbrake) {
      const push = CAR.accel * this.def.accel * (0.55 + 0.45 * this.power) * throttle * Math.max(0, 1 - (Math.max(0, this.v) / top) ** 2) * 1.3 + (this.boosting ? CAR.boost.push * Math.max(0, 1 - this.v / top) * 2 : 0)
      this.v += (this.v < 0 ? CAR.braking : push) * dt
    } else this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 5 * dt)
    if (handbrake > 0) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 13 * dt)
    if (this.v > top) this.v = Math.max(top, this.v - (this.paved ? 22 : 9) * dt)

    // Steering turns the nose. The tyres then turn the car, as hard as they can and no harder.
    const speed = Math.abs(this.v), loose = handbrake > 0 && speed > 6, grip = this.grip
    const slip = wrap(this.yaw - this.way), most = loose ? 1 : 0.42, turning = -steer * Math.sign(this.v || 1)
    let turn = turning * Math.min(CAR.steer * clamp(speed / 5, 0, 1), grip * (loose ? 2.3 : 1.32) / Math.max(speed, 1))
    if (turn * slip > 0) turn *= Math.max(0, 1 - Math.abs(slip) / most) // the further out the tail, the less it turns
    this.yaw = wrap(this.yaw + turn * dt)
    const pull = Math.min(grip * (loose ? 0.75 : 1) / Math.max(speed, 1), 9)
    const off = wrap(this.yaw - this.way), fix = clamp(off, -pull * dt, pull * dt)
    this.way = wrap(this.way + fix)
    if (speed < 3) this.way = this.yaw
    this.v -= this.v * Math.sin(off - fix) ** 2 * 1.5 * dt // tyres going sideways slow it down
    this.slide = speed < 5 ? 0 : clamp((Math.abs(slip) - 0.16) * 3.4, 0, 1)
    if (loose) this.slide = Math.max(this.slide, 0.45)
    if (this.braking && speed > 20 && brake > 0.7) this.slide = Math.max(this.slide, 0.35)

    this.x += Math.sin(this.way) * this.v * dt; this.z += Math.cos(this.way) * this.v * dt
    this.settle()
    this.barrier(dt)

    // Two wheels on a kerb fill the boost. Two wheels on the pavement only slow the car down.
    const side = Math.sign(this.d) || 1, up = Math.abs(this.d) + this.reach - 0.25 > this.track.half
    this.kerb = up && this.track.kerb(this.s, side) ? side : 0
    this.paved = up && !this.kerb
    if (this.kerb && this.v > 8) this.charge = Math.min(1, this.charge + CAR.boost.fill * dt)
  }

  /** Works out where on the track the car is. */
  settle() {
    const at = this.track.locate(this.x, this.z, this.s)
    this.s = at.s; this.d = at.d; this.curve = at.frame.curve; this.angle = wrap(this.yaw - at.frame.yaw)
  }
  /** Keeps the whole car, not just its middle, inside the barriers. A graze costs little, and head-on costs nearly everything. */
  private barrier(dt: number) {
    const limit = this.track.edge - this.reach
    if (Math.abs(this.d) <= limit) return
    const side = Math.sign(this.d), road = wrap(this.yaw - this.angle), rx = -Math.cos(road), rz = Math.sin(road), over = Math.abs(this.d) - limit
    this.x -= rx * side * over; this.z -= rz * side * over; this.d = side * limit
    let vx = Math.sin(this.way) * this.v, vz = Math.cos(this.way) * this.v
    const into = (vx * rx + vz * rz) * side
    if (into > 0) {
      this.hit = Math.max(this.hit, into)
      vx -= rx * side * into * 1.25; vz -= rz * side * into * 1.25
      this.head(vx, vz)
      this.v *= 1 - Math.min(0.35, into * 0.018)
    }
    this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 14 * dt) // scraping along it
    // Swing the nose back towards the road.
    const along = Math.cos(this.angle) < 0 ? Math.PI : 0, turn = wrap(along - this.angle) * Math.min(1, 5 * dt)
    this.yaw = wrap(this.yaw + turn); this.angle = wrap(this.angle + turn)
  }
  /** Sets the speed and direction from a velocity, keeping reverse as reverse. */
  private head(vx: number, vz: number) {
    const back = vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw) < 0 ? -1 : 1
    this.v = Math.hypot(vx, vz) * back
    if (Math.abs(this.v) > 0.5) this.way = Math.atan2(vx * back, vz * back)
  }
  get velocity(): [number, number] { return [Math.sin(this.way) * this.v, Math.cos(this.way) * this.v] }
  /** A bump from another car: moved apart by (px, pz), and its velocity changed by (dx, dz). */
  knock(px: number, pz: number, dx: number, dz: number) {
    const [vx, vz] = this.velocity
    this.x += px; this.z += pz
    this.hit = Math.max(this.hit, Math.hypot(dx, dz))
    this.head(vx + dx, vz + dz)
    this.settle(); this.barrier(0)
  }
}
