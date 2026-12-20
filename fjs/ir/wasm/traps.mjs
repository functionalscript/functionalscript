/**
 * Reads why a debug build trapped: the module's `fjs.traps` section and the
 * code that its `trap_reason` global holds after a trap
 * ([host-contract.md R8](../../../doc/sasha-gil/ir/host-contract.md#5-rules)). Only the engine's
 * `customSections` and the instance's global live here;
 * [the codec](./traps/module.f.js) reads the bytes.
 *
 * @module
 */

import { fromSections, name, textOf } from './traps/module.f.js'

/**
 * What a trap of an instance of `compiled` with `exports` reads as: the
 * engine's `RuntimeError` `e`, as it is, unless the instance's
 * `trap_reason` names a site of `compiled`'s `fjs.traps`. Then it is a
 * `RuntimeError` whose message is the site's text, `where: reason`, with
 * `e` as its cause, and `trap_reason` is 0 again, so that a later trap
 * with no reason reads as the engine's. A release build has no section and
 * no global, so each of its traps reads as it is. A malformed section, or
 * more than one, throws.
 *
 * @type {(compiled: WebAssembly.Module, exports: WebAssembly.Exports) => (e: unknown) => unknown}
 */
export const reasonsOf = (compiled, exports) => {
    const [tag, sites] = fromSections(WebAssembly.Module.customSections(compiled, name).map(s => [...new Uint8Array(s)]))
    if (tag === 'error') { throw new Error(sites) }
    const reason = exports.trap_reason
    if (sites.length === 0 || !(reason instanceof WebAssembly.Global)) { return e => e }
    return e => {
        if (!(e instanceof WebAssembly.RuntimeError)) { return e }
        const text = textOf(sites, reason.value)
        if (text === null) { return e }
        reason.value = 0
        return Object.assign(new WebAssembly.RuntimeError(text), { cause: e })
    }
}
