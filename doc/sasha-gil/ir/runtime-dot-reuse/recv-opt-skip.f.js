/** Throw `t` on the tag the witness passes, else answer it. @type {(t: string) => unknown} */
const boom = t => {
    if (t === 'skipped') { throw t }
    return t
}

/** Optional receiver: a nullish `xs` skips the argument. @type {(xs: any) => unknown} */
export const main = xs => xs?.map?.(boom('skipped'))
