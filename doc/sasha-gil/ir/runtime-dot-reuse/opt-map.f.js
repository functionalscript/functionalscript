/** Identity callback. @type {(x: unknown) => unknown} */
const id = x => x

/** Optional `map`. @type {(xs: any) => unknown} */
export const main = xs => xs.map?.(id)
