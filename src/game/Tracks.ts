/** A track is a closed loop of corners: [x, z, radius of the middle of the road], in metres, east and south. */
export type Corner = [x: number, z: number, radius: number]
export type Light = 'morning' | 'noon' | 'sunset' | 'grey' | 'rain' | 'night'
export type Area = [x0: number, z0: number, x1: number, z1: number]
export interface TrackDef {
  id: string; name: string
  light: Light
  laps: number
  /** From the middle of the road to the kerb (m). */
  half: number
  /** Tyre grip, 1 = dry tarmac. */
  grip: number
  /** The start line, from the first corner along the first straight (m). */
  start: number
  corners: Corner[]
  /** What the blocks are made of, most common first. */
  blocks: ('shops' | 'terrace' | 'tower' | 'green')[]
  water?: Area
  parks?: Area[]
  cobbled?: boolean
}

export const TRACKS: TrackDef[] = [
  {
    id: 'high-street', name: 'High Street', light: 'morning', laps: 3, half: 7.5, grip: 1, start: 95,
    corners: [[-110, 62, 24], [112, 62, 22], [112, -4, 24], [52, -64, 26], [-110, -64, 24]],
    blocks: ['shops', 'terrace', 'shops', 'green'], parks: [[-62, -28, 10, 28]],
  },
  {
    id: 'market-day', name: 'Market Day', light: 'noon', laps: 3, half: 7, grip: 1, start: 90,
    corners: [[-125, 75, 24], [40, 75, 16], [40, 32, 16], [125, 32, 20], [125, -75, 24], [25, -75, 18], [25, -28, 18], [-45, -28, 18], [-45, -75, 18], [-125, -75, 24]],
    blocks: ['shops', 'shops', 'terrace', 'green'], parks: [[-105, -10, -10, 45]],
  },
  {
    id: 'embankment', name: 'Embankment', light: 'sunset', laps: 3, half: 7, grip: 1, start: 110,
    corners: [[-185, 62, 22], [185, 62, 17], [185, 20, 17], [70, 20, 34], [12, -46, 32], [-90, -46, 34], [-185, -8, 24]],
    blocks: ['terrace', 'shops', 'green', 'terrace'], water: [-330, 82, 330, 170], parks: [[-140, -6, -20, 40]],
  },
  {
    id: 'cobbles', name: 'Cobbles', light: 'grey', laps: 3, half: 5.8, grip: 0.86, start: 85,
    corners: [[-120, 84, 18], [18, 84, 14], [40, 44, 16], [104, 50, 15], [122, -14, 15], [72, -32, 13], [84, -88, 15], [2, -96, 15], [-10, -34, 13], [-58, -20, 13], [-72, -80, 15], [-138, -66, 18]],
    blocks: ['terrace', 'terrace', 'shops', 'green'], cobbled: true,
  },
  {
    id: 'square-mile', name: 'Square Mile', light: 'rain', laps: 2, half: 6.4, grip: 0.92, start: 120,
    corners: [[-165, 95, 22], [92, 95, 14], [92, 50, 14], [165, 50, 15], [165, -95, 20], [62, -95, 15], [62, -12, 14], [8, -12, 14], [8, -66, 14], [-64, -66, 14], [-64, 22, 14], [-116, 22, 14], [-116, -95, 20], [-165, -95, 20]],
    blocks: ['tower', 'tower', 'shops', 'tower'],
  },
  {
    id: 'last-orders', name: 'Last Orders', light: 'night', laps: 3, half: 6, grip: 0.97, start: 105,
    corners: [[-150, 104, 20], [58, 104, 18], [84, 58, 20], [152, 52, 20], [168, -96, 20], [124, -96, 20], [112, 0, 20], [44, 10, 18], [20, -98, 18], [-62, -98, 18], [-52, -36, 14], [-96, 2, 15], [-160, -34, 17]],
    blocks: ['shops', 'terrace', 'tower', 'shops'], parks: [[-110, 24, 0, 78]],
  },
]
