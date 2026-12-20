/** Identity callback. @type {(x: unknown) => unknown} */
const id = x => x

/** Optional receiver then optional `map`. @type {(xs: any) => unknown} */
export const main = xs => xs?.map?.(id)
