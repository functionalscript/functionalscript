/**
 * Optional-call `map` on a receiver TypeScript would refuse.
 *
 * @type {(o: any, v: unknown) => unknown}
 */
const callMap = (o, v) => o.map?.(v)

/** Optional call of own `undefined`. @type {(v: unknown) => unknown} */
export const main = v => callMap({ map: undefined }, v)
