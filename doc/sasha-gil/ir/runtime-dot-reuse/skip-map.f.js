/** Throw `t` on the tag the witness passes, else answer it. @type {(t: string) => unknown} */
const boom = t => {
    if (t === 'skipped') { throw t }
    return t
}

/** Optional `map` must evaluate the argument when `map` is present. @type {(xs: any) => unknown} */
export const main = xs => xs.map?.(boom('skipped'))
