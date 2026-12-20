/**
 * Call `map` on a receiver TypeScript would refuse, so the runtime throw
 * remains observable.
 *
 * @type {(o: any, v: unknown) => unknown}
 */
const callMap = (o, v) => o.map(v)

/** Own `undefined` shadows `map`. @type {(v: unknown) => unknown} */
export const main = v => callMap({ map: undefined }, v)
