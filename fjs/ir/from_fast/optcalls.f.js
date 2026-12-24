/**
 * Guarded calls, `f?.(x)`: `undefined` where the callee is `undefined` or
 * `null`, whose arguments and further steps are then not evaluated, and
 * else the call. The [host proof](./proof.mjs) runs these as WASM against
 * the functions themselves.
 *
 * @module
 */

/** A guarded call of a value. @type {(g: any, a: any) => unknown} */
export const call = (g, a) => g?.(a)

/** A guarded call of a member. @type {(o: any, a: any) => unknown} */
export const member = (o, a) => o.f?.(a)

/** A guarded call of a guarded member read. @type {(o: any, a: any) => unknown} */
export const chain = (o, a) => o?.f?.(a)

/** A guarded call and a read of what it answers, which the guard short-circuits too. @type {(g: any, a: any) => unknown} */
export const thenRead = (g, a) => g?.(a)?.x ?? g?.(a).length

/** A guarded call of a method that L1 has a body for: an array's or a string's own, else the member's. @type {(o: any, a: any) => unknown} */
export const method = (o, a) => o.at?.(a)

/** The same after a guarded read of the receiver. @type {(o: any, a: any) => unknown} */
export const methodChain = (o, a) => o?.at?.(a)

/** Of `x` and `y`, the ones given: `y` is `undefined` where the call gives one argument. @type {(x: unknown, y?: unknown) => readonly unknown[]} */
const given = (x, y) => y === undefined ? [x] : [x, y]

/**
 * Calls with fewer arguments than the parameters, of a function that the
 * call inlines and of one of the module: the parameter given no argument
 * is `undefined`, as in JavaScript.
 *
 * @type {(a: unknown) => readonly unknown[]}
 */
export const fewer = a => {
    /** @type {(x: unknown, y?: unknown, z?: unknown) => readonly unknown[]} */
    const picked = (x, y, z) => z === undefined ? [x, y] : [x, y, z]
    return [picked(a), picked(a, a), given(a), given(a, a)]
}

/** @type {(n: unknown, acc?: unknown) => unknown} */
const depth = (n, acc) => typeof n === 'number' && n > 0 && n < 5 ? [depth(n - 1)] : acc === undefined ? 0 : acc

/**
 * Calls with fewer arguments than the parameters of a function of the
 * module that calls itself, not last, so that a program makes it a function
 * of the IR of its own: each missing argument is `undefined`, the first
 * call's and its own.
 *
 * @type {(a: unknown) => unknown}
 */
export const fewerSelf = a => [depth(a), depth(2), depth(3, 10)]

/**
 * Calls with a spread argument of functions that the call would inline and
 * of one of the module that calls itself: in a program each is called as
 * its value, its arguments the array that the spread makes, as JavaScript
 * reads them, a string's characters too.
 *
 * @type {(a: unknown) => readonly unknown[]}
 */
export const spreadKnown = a => {
    // A local function, which reads `a`: the call inlines a local function, not one of the module.
    /** @type {(x: unknown, ...r: readonly unknown[]) => readonly unknown[]} */
    const rest = (x, ...r) => [x, r.length, a]
    return [given(...[a, a]), given(...[a]), rest(1, ...[a, 2], a), rest(.../** @type {[string]} */ (/** @type {unknown} */ ('ab'))), depth(...[2, a])]
}

/** A spread of any value: a value that is not iterable throws. @type {(a: any) => readonly unknown[]} */
export const spreadAny = a => given(.../** @type {[unknown]} */ (a))

/** A guarded call of a string's method: an array has no `charCodeAt`, so its call is `undefined`. @type {(o: any, a: any) => unknown} */
export const stringMethod = (o, a) => o.charCodeAt?.(a)

/** A guarded call of an array's method: a string has no `every`, so its call is `undefined`. @type {(o: any, a: any) => unknown} */
export const arrayMethod = (o, a) => o.every?.(a)

/** The same of `filter`. @type {(o: any, a: any) => unknown} */
export const arrayFilter = (o, a) => o.filter?.(a)

/**
 * A call of a guarded chain in parentheses, which a short circuit does not
 * skip: where `o` is `undefined` or `null`, the call of `undefined`.
 *
 * @type {(o: any, a: any) => unknown}
 */
export const escaped = (o, a) => (o?.f)(a)

/** The same after further steps, with a spread. @type {(o: any, a: any) => unknown} */
export const escapedSpread = (o, a) => (o?.a.f)(...[a, 2])

/** The same after a guarded call. @type {(o: any, a: any) => unknown} */
export const escapedCall = (o, a) => (o.f?.(a).f)(a)

/** The same of methods, an L1 body of one argument and one of any. @type {(o: any, a: any) => unknown} */
export const escapedMethod = (o, a) => [(o?.at)(a), (o?.slice)(a)]

/** The arguments are done before the call of `undefined` throws: `a.x` throws first where `a` is `undefined`. @type {(o: any, a: any) => unknown} */
export const escapedOrder = (o, a) => (o?.f)(a.x)

/** A call after a short circuit that is always taken. @type {(a: any) => unknown} */
export const escapedNone = a => (/** @type {any} */ (undefined)?.f)(a)
