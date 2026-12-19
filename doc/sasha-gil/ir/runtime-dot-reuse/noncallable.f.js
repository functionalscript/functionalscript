/**
 * Call `map` on a receiver TypeScript would refuse.
 *
 * @type {(o: any, v: unknown) => unknown}
 */
const callMap = (o, v) => o.map(v)

/** Own non-callable `map`. @type {(v: unknown) => unknown} */
export const main = v => callMap({ map: 1 }, v)
