/**
 * Which functions of a module a C compiler may call once in place of twice,
 * or not at all: what the C emitter writes as `__attribute__((const))` and
 * `__attribute__((pure))` before a prototype, since a unit does not see
 * the body of another unit's function.
 *
 * - **`const`**: the answer comes from the arguments alone.
 * - **`pure`**: the function also reads the memory or the program's state,
 *   and writes neither.
 * - A function gets no mark where it may do more: write, trap, call the
 *   host or a code value; where it may not end, since it has a loop or
 *   reaches itself by its calls; and where it answers nothing.
 *
 * A load past the memory traps, and a function with a load is `pure` still:
 * a C compiler may drop a load whose value nothing uses in a release build
 * already (c-backend.md, choice C2). In a debug build each load checks its
 * address, so there it is an effect.
 *
 * The pass reads each term once.
 *
 * @module
 *
 * @import { Checked, Type } from '../../types.ts'
 * @import { Fact, ModuleFacts } from '../../facts/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { _Level, _Own } from './private.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { at, empty, fromEntries, setReplace } from '../../../types/ordered_map/module.f.js'
import { kindOf } from '../../check/order/module.f.js'
import { definedBy } from '../../module.f.js'
import { moduleView } from '../../view/module.f.js'

/** @type {(level: _Level) => _Own} */
const only = level => ({ level, calls: [] })

/** @type {(name: string) => _Own} */
const calling = name => ({ level: 0, calls: [name] })

/** @type {(a: _Level, b: _Level) => _Level} */
const worse = (a, b) => a > b ? a : b

/** The functions of L0's `Memory` that only read. */
const reads = /** @type {const} */ (['load8', 'load16', 'load32', 'load64', 'size'])

/**
 * The mark of each function of a module that has one, by its name.
 * `known(name)` says whether a constant of the module, and
 * `literal(type, text)` whether a string literal, is a constant of C, which
 * no code sets.
 *
 * @type {(m: Checked, facts: ModuleFacts, debug: boolean, known: (name: string) => boolean, literal: (type: Type, text: string) => boolean) => OrderedMap<'const' | 'pure'>}
 */
export const effectsOf = (m, facts, debug, known, literal) => {
    const defined = definedBy(m)
    const instructions = fromEntries(m.imports.flatMap(([name, x]) => x.instructions === true ? [/** @type {const} */ ([name, true])] : []))
    const view = moduleView(m)
    const guarded = fromEntries(m.constants.flatMap(([name, c]) => c.guarded === true ? [/** @type {const} */ ([name, true])] : []))
    /** What a term does by one of its facts. @type {(f: Fact) => _Own} */
    const here = f => {
        switch (f[0]) {
            case 'text': { return only(literal(f[1], f[2]) ? 0 : 1) }
            case 'call': {
                return f[1] === 'self' ? calling(f[2])
                    : only(at(f[1])(instructions) !== null && reads.some(k => k === f[2]) && !(debug && f[2] !== 'size') ? 1 : 2)
            }
            // A constant of an interface is an `extern const`; a read of a guarded one may trap.
            case 'constant': { return only(f[1] !== 'self' || known(f[2]) ? 0 : at(f[2])(guarded) !== null ? 2 : 1) }
            // A `match` of a sealed type calls its `kind`, where it has an arm to pick.
            case 'kind': { return f[1] !== defined ? only(2) : calling(kindOf(view, f)) }
            case 'trap': case 'run': case 'unknown': case 'loop': { return only(2) }
            default: { return only(0) }
        }
    }
    /** What a function does by its facts: the most of any, and the functions that they call. @type {(facts: readonly Fact[]) => _Own} */
    const all = facts => {
        const owns = facts.map(here)
        return { level: owns.reduce((a, { level }) => worse(a, level), /** @type {_Level} */ (0)), calls: owns.flatMap(({ calls }) => calls) }
    }
    const functions = fromEntries(facts.functions)
    /**
     * The levels of the functions seen, with `name`'s. A function is `2`
     * while its calls are read, so each function of a cycle, which reaches
     * one that is still read, is `2` in the end.
     *
     * @type {(levels: OrderedMap<_Level>, name: string) => OrderedMap<_Level>}
     */
    const visit = (levels, name) => {
        if (at(name)(levels) !== null) { return levels }
        const own = all(assertNotNullish(at(name)(functions)))
        /** @type {OrderedMap<_Level>} */
        const open = setReplace(name)(/** @type {_Level} */ (2))(levels)
        // A function that does more by itself needs no look at its calls.
        if (own.level === 2) { return open }
        const after = own.calls.reduce(visit, open)
        const level = own.calls.reduce((a, k) => worse(a, assertNotNullish(at(k)(after))), /** @type {_Level} */ (own.level))
        return setReplace(name)(/** @type {_Level} */ (level))(after)
    }
    const levels = m.functions.map(([name]) => name).reduce(visit, /** @type {OrderedMap<_Level>} */ (empty))
    return fromEntries(m.functions.flatMap(([name, { result }]) => {
        const level = at(name)(levels)
        const answers = !(result[0] === 'product' && result[1].length === 0) && !(result[0] === 'sum' && result[1].length === 0)
        return level === 2 || !answers ? [] : [/** @type {const} */ ([name, level === 0 ? 'const' : 'pure'])]
    }))
}
