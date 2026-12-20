/** Throw `t` on the tag the witness passes, else answer it. @type {(t: string) => unknown} */
const boom = t => {
    if (t === 'arg') { throw t }
    return t
}

/** Receiver is resolved before the argument. @type {(xs: any) => unknown} */
export const main = xs => xs.map(boom('arg'))
