/** Identity predicate. @type {(x: unknown) => unknown} */
const id = x => x

/** Optional `filter`. @type {(xs: any) => unknown} */
export const main = xs => xs.filter?.(id)
