/**
 * The checker's rules on the bodies of a typed module, past the type of each
 * term: which functions may fail, where a hook may call what counts on bits,
 * and which codes a module may make again from their indices. Each reads
 * what [the facts](../../facts/module.f.js) say of a body, and walks the
 * body itself only where the place of a term matters.
 *
 * @module
 *
 * @import { Interface, Signature, Typed } from '../../types.ts'
 * @import { Fact, FactsOf } from '../../facts/types.ts'
 * @import { View } from '../../view/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { StringSet } from '../../../types/string_set/types.ts'
 */

import { at, empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { contains, empty as noNames, set } from '../../../types/string_set/module.f.js'
import { equal, inside } from '../../module.f.js'
import { list, of as namesOf } from '../../names/module.f.js'
import { show } from '../../print/module.f.js'
import { kindOf, signatureOf } from '../../view/module.f.js'
import { runs } from '../order/module.f.js'

// the effect

/**
 * Whether a term may fail itself: by a `trap` that has no mark, by a call
 * of a function of an interface that may fail, or by a call of a code value
 * that is not a known `code(f)`, which may be any. A call of a function of
 * the module fails as that function does ({@link runs}).
 *
 * @type {(view: View, own: string | null) => (f: Fact) => boolean}
 */
const fails = (view, own) => f => {
    switch (f[0]) {
        case 'trap': { return f[1] }
        case 'unknown': { return true }
        case 'call': { return f[1] !== 'self' && signatureOf(view, f[1], f[2]).fails === true }
        // A `match` that tests a tag calls its kind.
        case 'kind': { return f[3] && f[1] !== own && signatureOf(view, f[1], kindOf(view, f)).fails === true }
        default: { return false }
    }
}

/**
 * The functions of a module that may fail: those that may fail by
 * themselves, then each that calls one that may, found from the callee,
 * so that each pair of the two is read once. A function that calls itself
 * and nothing that may fail cannot.
 *
 * @type {(view: View, own: string | null, functions: FactsOf) => StringSet}
 */
export const failing = (view, own, functions) => {
    /** The functions that call each function. @type {OrderedMap<Stack<string>>} */
    let callers = empty
    /** @type {Stack<string>} */
    let pending = null
    for (const [f, facts] of functions) {
        // What a function calls says nothing where it fails by itself, and says it once however often it calls it.
        if (facts.some(fails(view, own))) { pending = { top: f, rest: pending } }
        else {
            for (const g of list(namesOf(facts.flatMap(runs(view, own))))) {
                callers = setReplace(g)(/** @type {Stack<string>} */ ({ top: f, rest: at(g)(callers) }))(callers)
            }
        }
    }
    /** @type {StringSet} */
    let found = noNames
    while (pending !== null) {
        const { top: f, rest } = pending
        pending = rest
        if (!contains(f)(found)) {
            found = set(f)(found)
            let next = at(f)(callers)
            while (next !== null) {
                pending = { top: next.top, rest: pending }
                next = next.rest
            }
        }
    }
    return found
}

// the hooks

/**
 * Whether a function's mark makes it a hook's: `dup` and `drop` count on
 * bits, while `new` answers the bits of a new owner, which a `seal` takes.
 *
 * @type {(counts: Signature['counts']) => boolean}
 */
const countsOnBits = counts => counts === 'dup' || counts === 'drop'

/**
 * A call of a function that counts on bits, of the interfaces `imports`,
 * that a typed term makes where its value is not the term's own, or `null`:
 * such a call stands only as the last term of a hook, so that a `dup`
 * answers the bits that it gives and a `drop` gives one up at most once on
 * each path. The last term of a `let` is its body's, and of a `match` each
 * arm's.
 *
 * @type {(view: View) => (x: Typed, last: boolean) => string | null}
 */
export const misplaced = view => {
    /** @type {(module: string, name: string) => boolean} */
    const counting = (module, name) => module !== 'self' && countsOnBits(signatureOf(view, module, name).counts)
    /** @type {(x: Typed, last: boolean) => string | null} */
    const walk = ([, t], last) => {
        /** Whether the part `j` is the last term of `t`. @type {(j: number) => boolean} */
        const ends = j => (t[0] === 'let' || t[0] === 'match') && j > 0
        const inner = inside(t).map((x, j) => walk(x, last && ends(j))).find(r => r !== null)
        return inner !== undefined ? inner : t[0] === 'call' && !last && counting(t[1], t[2]) ? `${t[1]}.${t[2]}` : null
    }
    return walk
}

// the codes

/** Whether a function of an interface that a module imports answers a code. @type {(imports: readonly (readonly [string, Interface])[]) => boolean} */
const answersCode = imports => imports.some(([, { functions }]) => functions.some(([, { result }]) => result[0] === 'code'))

/** Whether an interface that a module imports gives it a code: a function that answers one, or a constant of a code type. @type {(imports: readonly (readonly [string, Interface])[]) => boolean} */
export const givesCode = imports => answersCode(imports) || imports.some(([, { constants }]) => (constants ?? []).some(([, t]) => t[0] === 'code'))

/**
 * Whether a typed term makes a code with `code_at` anywhere but as the callee
 * of `call_ref` or an argument of an import, the places where `placed` says
 * it may be, and an import only while `kept` is false: while no import that
 * the module calls answers a code. Elsewhere it could reach `code_bits`,
 * which would then keep the very type that it makes as the module's own:
 * directly, through a function of the module, or through an import, which
 * may keep what it takes and answer it later.
 *
 * @type {(kept: boolean) => (x: Typed, placed: boolean) => boolean}
 */
const strayCodeAt = kept => {
    /** @type {(x: Typed, placed: boolean) => boolean} */
    const stray = ([, t], placed) =>
        t[0] === 'op' && t[1] === 'code_at' && !placed
        || (t[0] === 'call_ref' ? stray(t[1], true) || t[2].some(x => stray(x, false))
            : t[0] === 'call' && t[1] !== 'self' ? t[3].some(x => stray(x, !kept))
            : inside(t).some(x => stray(x, false)))
    return stray
}

/**
 * Why a module may not make the code types that it makes with `code_at`, or
 * `null` where it may: each is the very type of a code value that the module
 * keeps as its index with `code_bits`, and each code that `code_at` makes is
 * called with `call_ref` or, while no import answers a code, given to an
 * import, so that no `code_bits` keeps it. `call_indirect` checks only the WASM signature, which tells no `f64c`
 * from an `f64`, no owned parameter from a borrowed one and no sealed type
 * from another of its carrier, so the IR type that an index makes again is
 * the one it was kept as.
 *
 * @type {(imports: readonly (readonly [string, Interface])[], bodies: readonly (readonly [x: Typed, facts: readonly Fact[]])[]) => string | null}
 */
export const uncoded = (imports, bodies) => {
    const making = bodies.filter(([, facts]) => facts.some(([k]) => k === 'makes'))
    if (making.length === 0) { return null }
    const kept = bodies.flatMap(([, facts]) => facts.flatMap(f => f[0] === 'keeps' ? [f[1]] : []))
    const stray = making.flatMap(([, facts]) => facts.flatMap(f => f[0] === 'makes' ? [f[1]] : [])).find(t => !kept.some(k => equal(k, t)))
    return stray !== undefined ? `code_at of ${show(stray)}: the module keeps no code value of that type as its index with code_bits, and code_at makes only such a type`
        : making.some(([x]) => strayCodeAt(answersCode(imports))(x, false)) ? 'code_at: a code that code_at makes is only called with call_ref or given to an import while no import answers a code, so that no code_bits keeps its type'
        : null
}
