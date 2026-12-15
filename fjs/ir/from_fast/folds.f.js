/**
 * The common runtime's fold in a program: the compiler reads the call of
 * the canonical text below as the EDAG's `tryFold` node, which the lowering
 * binds to L1's body of the same name. The [host proof](./proof.mjs)
 * lowers this text as [closures.f.js](./closures.f.js) is lowered, and
 * runs it as WASM against the functions themselves.
 *
 * @module
 */

/** A sum of the numbers of an array or a string's code points counted. @type {(source: any) => unknown} */
export const sum = source => ((step,complete,source,initial)=>{let state=initial;for(const item of (source instanceof Array?source:[...source])){const iteration=step(item,state);if(iteration[0]){return iteration[1];}state=iteration[1];}return complete(state);})((/** @type {any} */ x, /** @type {any} */ s) => [false, typeof x === 'number' ? s + x : s + 1], (/** @type {any} */ s) => ['done', s], source, 0)

/** The first item past `limit`, with the count before it, or the count. @type {(source: any, limit: any) => unknown} */
export const firstPast = (source, limit) => ((step,complete,source,initial)=>{let state=initial;for(const item of (source instanceof Array?source:[...source])){const iteration=step(item,state);if(iteration[0]){return iteration[1];}state=iteration[1];}return complete(state);})((/** @type {any} */ x, /** @type {any} */ s) => x > limit ? [true, ['found', x, s]] : [false, s + 1], (/** @type {any} */ s) => ['done', s], source, 0)
