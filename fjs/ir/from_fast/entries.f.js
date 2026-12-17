/**
 * The FunctionalScript originals of the language's helpers `entry` and
 * `hasEntry` in a program: the compiler reads each canonical body below as
 * the helper itself, which the lowering binds to L1's body of the same
 * name, called or read as a value. The [host proof](./proof.mjs) lowers
 * this text as [closures.f.js](./closures.f.js) is lowered, and runs it as
 * WASM against the functions themselves on values of every kind.
 *
 * @module
 */

/** The `entry` helper, spelled as the compiler recognizes it. @type {(a: unknown, b: any) => any} */
const entry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable ? x.value : undefined;
};

/** The `hasEntry` helper, spelled as the compiler recognizes it. @type {(a: unknown, b: any) => boolean} */
const hasEntry = (a, b) => {
    const x = Object.getOwnPropertyDescriptor(a, b);
    return x?.enumerable === true;
};

/** A call of `entry`. @type {(o: any, k: any) => any} */
export const read = (o, k) => entry(o, k)

/** A call of `hasEntry`. @type {(o: any, k: any) => boolean} */
export const has = (o, k) => hasEntry(o, k)

/** A missing key and a key holding `undefined` read alike, and only `hasEntry` tells them apart. @type {() => readonly unknown[]} */
export const held = () => {
    const a = /** @type {const} */ ([undefined, 7])
    return [entry(a, 0), hasEntry(a, 0), entry(a, 2), hasEntry(a, 2), entry(a, '1'), entry('xy', '0'), hasEntry(a, 'length'), entry(a, 1.5)]
}

/** Each helper read as a value is one function, of two parameters, that answers as its call does. @type {(o: any) => readonly unknown[]} */
export const asValue = o => {
    const r = /** @type {(a: unknown, b?: any) => unknown} */ (entry)
    const h = hasEntry
    return [r === entry, h === hasEntry, r === h, r.length, h.length, r(o, 'a'), h(o, 'a'), r(o)]
}

/** Each helper passed to a function and called there. @type {(o: any) => readonly unknown[]} */
export const passed = o => {
    /** @type {(f: (a: unknown, b: any) => unknown) => unknown} */
    const apply = f => f(o, 'a')
    return [apply(entry), apply(hasEntry)]
}
