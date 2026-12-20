/** Throw `t` on the tag the witness passes, else answer it. @type {(t: string) => unknown} */
const boom = t => {
    if (t === 'skipped') { throw t }
    return t
}

/**
 * Optional-call `map` on a receiver TypeScript would refuse. The thrower
 * is an argument of `map`, so a skipped optional call must not evaluate it.
 *
 * @type {(o: any) => unknown}
 */
const callMap = o => o.map?.(boom('skipped'))

/** Own `undefined` skips the optional argument. @type {(v: unknown) => unknown} */
export const main = v => callMap({ map: undefined })
