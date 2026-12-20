/** Shadowing `map` answers `7` for any argument. @type {(v: unknown) => number} */
const seven = v => 7

/** Own `map` shadows the built-in. @type {(v: unknown) => unknown} */
export const main = v => ({ map: seven }).map(v)
