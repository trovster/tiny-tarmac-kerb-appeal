const FONT = 'font-family="Barlow, sans-serif" font-weight="900" font-style="italic"'
/** A waving chequered flag, 5 squares by 3: `at` is a point on the cloth, from 0 to 1 each way. */
const at = (u: number, v: number) => `${(-17 + 122 * u - 9 * v).toFixed(1)} ${(46 + 72 * v - 8 * Math.sin(2 * Math.PI * u)).toFixed(1)}`
const cloth = (u0: number, u1: number, v0: number, v1: number) => {
  const across = Array.from({ length: 9 }, (_, i) => u0 + (u1 - u0) * i / 8)
  return `M${[...across.map(u => at(u, v0)), ...across.reverse().map(u => at(u, v1))].join('L')}z`
}
const SQUARES = Array.from({ length: 15 }, (_, i) => [i % 5, Math.floor(i / 5)]).filter(([x, y]) => (x + y) % 2 === 0).map(([x, y]) => cloth(x / 5, (x + 1) / 5, y / 3, (y + 1) / 3)).join('')
const POLE = 'M-35 168L-16 42'
/** The Flat Out flag, the same on every game in the series. */
export const FLAG = `<path d="${POLE}" stroke="#1d1e23" stroke-width="18" stroke-linecap="round"/><path d="${POLE}" stroke="#7b8594" stroke-width="7" stroke-linecap="round"/>
    <path fill="#fff" d="${cloth(0, 1, 0, 1)}"/><path fill="#1d1e23" d="${SQUARES}"/><path fill="none" stroke="#1d1e23" stroke-width="7" stroke-linejoin="round" d="${cloth(0, 1, 0, 1)}"/>`
/** The app icon: a low sports car with a wing on the back and two wheels on the kerb, about 270 × 200 from the origin. */
const BODY = 'M2 160L-4 130q0-9 12-11l38-5q32-26 72-26 34 0 64 28 50 3 74 22 10 8 6 22z', WING = 'M-14 84h52v14H24l4 22H8l-4-22h-18z'
/** The car on its own, without the flag or the ground, and the white border that goes behind it: for the icon and the logo. */
const CAR = `<g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#ff8f7a" d="${WING}"/><path fill="#ff8f7a" d="${BODY}"/>
    <path fill="#9fd0d8" d="M68 116q22-15 46-16v16zM130 100q21 3 38 16h-38z"/>
    <path fill="#fff6e4" stroke-width="6" d="M220 126q20 4 32 14l-24 1z"/>
    <path fill="none" stroke-width="7" stroke-linecap="round" d="M104 130l-6 14M118 130l-6 14"/><path fill="#2f3138" d="M84 152h94v12H84z"/>
    <circle cx="56" cy="156" r="29" fill="#2f3138"/><circle cx="206" cy="156" r="29" fill="#2f3138"/><circle cx="56" cy="156" r="13" fill="#f3ead6"/><circle cx="206" cy="156" r="13" fill="#f3ead6"/>
  </g>`
const OUTLINE = `<path d="${BODY}"/><path d="${WING}"/><circle cx="56" cy="156" r="29"/><circle cx="206" cy="156" r="29"/>`
export const ICON = `
  <g fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"><path d="M-6 184h272v26H-6zM112 60h50v50h-50z"/>${OUTLINE}<path transform="translate(128 -52) scale(1.02)" d="${cloth(0, 1, 0, 1)}"/><path d="M112 -9L92 119" stroke-linecap="round"/></g>
  <g transform="translate(128 -52) scale(1.02)">${FLAG}</g>
  <g stroke="#1d1e23" stroke-width="8" stroke-linejoin="round">
    <path fill="#fff" d="M-6 184h272v26H-6z"/><path fill="#d8352c" stroke="none" d="M2 188h42v18H2zM88 188h42v18H88zM174 188h42v18h-42z"/><path fill="none" d="M-6 184h272v26H-6z"/>
  </g>
  ${CAR}`
/** Where they stand on the logo: the flag is in the same place on every Flat Out game, and stays inside the end of the slab under it. */
const CAR_AT = 'translate(541 12) scale(1)', FLAG_AT = 'translate(860 34) scale(.95)'
/** The tagline, and again with a narrower outline: the wide one alone leaves see-through specks inside letters like o. The words are a little closer together than usual, or there would be more between them. */
const outlined = (text: string) => text + text.replace('stroke-width="14"', 'stroke-width="7"')
/** The title lockup: Tiny Tarmac's road-sign slabs with the car and the Flat Out flag, and a plate for the game's name. */
export const LOGO = `<svg class="logo-art" viewBox="0 -4 1000 604" role="img" aria-label="Tiny Tarmac: Kerb Appeal">
  <g transform="rotate(-3 500 300)">
    <g fill="#fff" stroke="#fff" stroke-width="34" stroke-linejoin="round"><path d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/><g transform="${FLAG_AT}"><path d="${cloth(0, 1, 0, 1)}"/><path d="${POLE}" stroke-width="50" stroke-linecap="round"/></g><g transform="${CAR_AT}">${OUTLINE}<path d="M62 131h144v54H62z"/></g><path d="M196 414h610l-14 102H182z"/></g>
    <path fill="#26272d" d="M78 66h432l-22 146H56zM52 200h922l-34 224H18z"/>
    <path fill="#34353d" d="M66 372h880l-8 52H18l4-24z"/>
    <g fill="#f3ead6"><path d="M66 387h70l-2 12H64zM186 387h70l-2 12h-70zM306 387h70l-2 12h-70zM426 387h70l-2 12h-70zM546 387h70l-2 12h-70zM666 387h70l-2 12h-70zM786 387h70l-2 12h-70z"/></g>
    <g ${FONT}>
      <text x="92" y="190" font-size="156" fill="#ffbe3d" textLength="372" lengthAdjust="spacingAndGlyphs">TINY</text>
      <text x="58" y="364" font-size="216" fill="#fff" textLength="872" lengthAdjust="spacingAndGlyphs">TARMAC</text>
    </g>
    <g transform="${FLAG_AT}">${FLAG}</g>
    <g transform="${CAR_AT}">${CAR}</g>
    <path fill="#ff8f7a" stroke="#26272d" stroke-width="10" stroke-linejoin="round" d="M196 416h610l-14 100H182z"/>
    <text x="494" y="497" text-anchor="middle" ${FONT} font-size="90" fill="#26272d" textLength="520" lengthAdjust="spacingAndGlyphs">KERB APPEAL</text>
    ${outlined(`<text x="494" y="578" text-anchor="middle" ${FONT} font-size="44" fill="#fff6e4" stroke="#26272d" stroke-width="14" word-spacing="-3" stroke-linejoin="round" paint-order="stroke">Park the manners.</text>`)}
  </g></svg>`
