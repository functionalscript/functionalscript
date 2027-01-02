/**
 * The inline pass: a function's body in place of each call of it that the
 * function's hint asks for, `inline: 'always'`, in the plain stage, after
 * the runtime modules are linked and before the
 * [lifetime pass](../lifetime/module.f.js), which then counts the copies
 * as it counts any other term, and whose answer the checker checks again.
 *
 * - **A copy is its body, bound to the arguments.** A call `self.f(a, b)`
 *   becomes `let #i0.a = a in let #i0.b = b in body`, every local and
 *   label of the body with the call's own prefix, `#i0.`, which no name
 *   of the function starts with, so nothing that the copy binds is bound
 *   twice. Where the body has a `br return`, or is narrower than `f`'s
 *   result `R`, the copy is `block #i0.return: R (...)`, which the `br`
 *   leaves, with the arguments bound inside it, in their order, so that
 *   the body consumes what it owns there.
 * - **A borrow of a value already made is passed in place.** A parameter
 *   that the function borrows, given a local, a literal, a constant, a
 *   function's code, or a field of one of those, of its own type, reads that term itself, so the copy
 *   lends it as the call did, and the lifetime pass writes no `dup` of it.
 *   An integer that the body compares is the exception unless it is a
 *   local: the checker narrows only a local that a comparison reads, so a
 *   `let` binds the literal, the constant or the field, and the copy's
 *   comparison narrows that `let` as the body's narrowed the parameter.
 * - **An argument narrower than its parameter is widened** by a `block` of
 *   the parameter's type, since the body was checked at that type, and a
 *   `match` of it may name variants that the argument does not hold.
 *   A linear value is no such argument, since the `let` of the copy would
 *   own what the call only lent, and nothing may copy it: the pass refuses
 *   such a call.
 * - **A repeat of a loop of the body names the loop's parameters** with
 *   the prefix too.
 * - **A copy holds the copies of its own calls.** The pass writes the body
 *   of each function that it inlines with its calls inlined too, which ends
 *   since the checker refuses a hint that reaches itself.
 * - **A function inlined everywhere goes.** One hinted `always` that the
 *   module does not export has no call left, and the module has no use
 *   for it. One that it exports stays, for its importers.
 *
 * - **A hook is copied by the emitter.** A `dup` or `drop` of a type that
 *   the module defines keeps its calls here, since the lifetime pass writes
 *   more of them later: {@link inlineHooks}, which the emitter runs on the
 *   checked module, copies one hinted `always` into each. A `kind` stays a
 *   call: the checker refuses `always` on it.
 *
 * The two passes are one walk of typed terms, `write`. They differ in which
 * functions they copy and in how a copy takes its arguments, `_Copying`,
 * and the plain pass drops the types of what it wrote, which the checker
 * has not seen: only `plainOf` reads that term.
 *
 * Which calls are inlined is one function's answer, `inlined`, which reads
 * the hints alone. A function hinted `never`, or not at all, keeps its
 * calls, until a later source of decisions, as a profile, answers for the
 * functions with no hint.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { StringSet } from '../../types/string_set/types.ts'
 * @import { Known } from '../check/typing/types.ts'
 * @import { Fact } from '../facts/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { Checked, CheckedFn, ConstantOf, Fn, Module, Param, Term, Type, Typed, TypedTerm } from '../types.ts'
 * @import { _Copying, _Inlined, _Names, _Pass, _Write, _Written } from './private.ts'
 */

import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { error, mapOk, ok, okList } from '../../types/result/module.f.js'
import { fromBottom } from '../../types/stack_walk/module.f.js'
import { contains, fromValues } from '../../types/string_set/module.f.js'
import { checkKnownSplit } from '../check/module.f.js'
import { after, untyped } from '../check/typing/module.f.js'
import { binders, collectTyped, equal, freshName, inside, isOwn, leaves, plainOf, withInside } from '../module.f.js'
import { done, settleSplit, splitMap, splitOk } from '../split/module.f.js'
import { definitionOf, isCounted, moduleView } from '../view/module.f.js'

// names

/** The names of the locals and the labels that a typed term binds. @type {(t: Typed) => readonly string[]} */
const bound = collectTyped(([, t]) => [...(t[0] === 'block' || t[0] === 'loop' ? [t[1]] : []), ...binders(t)])

/**
 * The prefixes that names start with as those of a copy do: `#i`, and all
 * up to the first `.`. A prefix holds one `.`, its last character, so a
 * name starts with a prefix only where that is the name's own here.
 *
 * @type {(names: readonly string[]) => StringSet}
 */
const prefixesOf = names => fromValues(names.flatMap(x => x.startsWith('#i') ? [x.slice(0, x.indexOf('.') + 1)] : []))

/**
 * The first prefix `#i<k>.`, from `k = n`, that is not in `taken`, and the
 * number after it. No two prefixes start one another, so the names of two
 * copies never meet.
 *
 * @type {(taken: StringSet, n: number) => readonly [string, number]}
 */
const fresh = (taken, n) => freshName(p => !contains(p)(taken), k => `#i${k}.`, n)

/** Names inside a region of the label `label`, a loop's or not, which hides any other region of that label. @type {(names: _Names | null, label: string, loop: boolean) => _Names | null} */
const within = (names, label, loop) => names === null ? null : ({ ...names, loops: [...names.loops.filter(l => l !== label), ...(loop ? [label] : [])] })

/**
 * Whether a copy of `f`'s body needs a `block` around it: the body leaves
 * by a `br return`, or it is of a narrower type than `f`'s result, which a
 * caller may `match` on in full. A `block` lends the locals around it, so
 * a copy has none where it need not.
 *
 * @type {(f: CheckedFn) => boolean}
 */
const blocked = f => leaves(f.body).includes('return') || !equal(f.body[0], f.result)

/**
 * Whether a term is a value already made, which a borrow may read in place: a local, a literal, a constant
 * that the module does not guard, a function's code, or a field of such a value. A guarded constant's read
 * may trap before `init` evaluates it, so the copy binds it, which reads it even where the body does not.
 *
 * @type {(guarded: readonly string[]) => (t: Typed) => boolean}
 */
const madeOf = guarded => {
    /** @type {(t: Typed) => boolean} */
    const made = ([, t]) => t[0] === 'get' || t[0] === 'lit' || t[0] === 'code' || (t[0] === 'field' && made(t[1]))
        || (t[0] === 'constant' && !(t[1] === 'self' && guarded.includes(t[2])))
    return made
}

/**
 * Whether a typed term compares the local `x` as an integer, by `lt`, `le`
 * or `eq`, where the checker narrows it
 * ([type-system.md: Flow refinement](../../../doc/sasha-gil/ir/type-system.md#flow-refinement-is-two-rules)).
 *
 * @type {(x: string) => (t: Typed) => boolean}
 */
const compares = x => {
    /** @type {(t: Typed) => boolean} */
    const go = ([, t]) => (t[0] === 'op' && (t[1] === 'lt' || t[1] === 'le' || t[1] === 'eq')
        && t[2].some(([type, a]) => type[0] === 'int' && a[0] === 'get' && a[1] === x))
        || inside(t).some(go)
    return go
}

// terms

/**
 * A copy of `f`'s body in place of a call of it, of the arguments `args` as
 * the pass wrote them: each parameter that the pass does not read in place
 * is bound to its argument, in the parameters' order.
 *
 * @type {(write: _Write, pass: _Pass, f: CheckedFn, args: readonly Typed[], n: number) => _Written}
 */
const copy = (write, pass, f, args, n) => {
    const { taken, copying: { inPlace, widens, wraps } } = pass
    const [p, n1] = fresh(taken, n)
    const read = inPlace(f, args)
    /** @type {_Names} */
    const names = {
        local: (x, type) => [type, read.find(([k]) => k === x)?.[1][1] ?? ['get', `${p}${x}`]],
        rename: x => `${p}${x}`,
        loops: [],
    }
    const [body, n2] = write(pass, names, f.body, n1)
    /** @type {(b: Typed, param: Param, j: number) => Typed} */
    const bind = (b, [k, t], j) => {
        if (read.some(([x]) => x === k)) { return b }
        const a = args[Number(j)]
        return [b[0], ['let', `${p}${k}`, widens && !equal(a[0], t) ? [t, ['block', p, t, a]] : a, b]]
    }
    const bound = f.params.reduceRight(bind, body)
    return [wraps(f) ? [f.result, ['block', `${p}return`, f.result, bound]] : bound, n2]
}

/** A node with the names that it binds or leaves to as `names` reads them. @type {(names: _Names, t: TypedTerm) => TypedTerm} */
const renamed = ({ rename, loops }, t) => {
    switch (t[0]) {
        case 'let': { return ['let', rename(t[1]), t[2], t[3]] }
        case 'match': { return ['match', t[1], t[2].map(([variants, binder, body, written]) => [variants, binder === null ? null : rename(binder), body, written])] }
        case 'block': { return ['block', rename(t[1]), t[2], t[3]] }
        case 'loop': { return ['loop', rename(t[1]), t[2].map(([k, type, first]) => [rename(k), type, first]), t[3]] }
        case 'br': {
            const [type, e] = t[2]
            // A repeat names the loop's parameters, which are locals of the body.
            return ['br', rename(t[1]), e[0] === 'make' && loops.includes(t[1]) ? [type, ['make', e[1].map(([k, x]) => [rename(k), x])]] : t[2]]
        }
        default: { return t }
    }
}

/**
 * A typed term with its names as `names` reads them, or as they are where
 * `names` is `null`, and each call that `pass` inlines replaced by a copy of
 * the function's body, from the prefix number `n`, and the number after the
 * last. The parts of a node are written in their order, so the copies are
 * numbered in the term's order. A term with its names as they are and no
 * copy in it is answered itself.
 *
 * @type {_Write}
 */
const write = (pass, names, x, n) => {
    const [type, t] = x
    if (t[0] === 'get') { return [names === null ? x : names.local(t[1], type), n] }
    const parts = inside(t)
    if (parts.length === 0 && t[0] !== 'call') { return [x, n] }
    // The body of a `block` and of a `loop`, the last part of each, is in the region of its label.
    const last = t[0] === 'block' || t[0] === 'loop' ? within(names, t[1], t[0] === 'loop') : names
    /** @type {Stack<Typed>} */
    let done = null
    let same = names === null
    let next = n
    let j = 0
    while (j < parts.length) {
        const part = parts[Number(j)]
        const [y, after] = write(pass, j === parts.length - 1 ? last : names, part, next)
        done = { top: y, rest: done }
        same = same && y === part
        next = after
        j = j + 1
    }
    const f = t[0] === 'call' && t[1] === 'self' ? pass.inlined(t[2]) : null
    return f !== null ? copy(write, pass, f, fromBottom(done), next)
        : same ? [x, next]
        : [[type, names === null ? withInside(t, fromBottom(done)) : renamed(names, withInside(t, fromBottom(done)))], next]
}

/**
 * How the plain pass copies: a borrow of a value already made is read in
 * place, an argument narrower than its parameter is widened to it, and the
 * copy is a `block` only where it has to be.
 *
 * @type {(guarded: readonly string[]) => _Copying}
 */
const lending = guarded => {
    const made = madeOf(guarded)
    return {
        inPlace: (f, args) => {
            const parts = f.params.map((param, j) => /** @type {const} */ ([param, args[Number(j)]]))
            // A parameter that the body compares narrows in place only as a local that no other compared parameter
            // receives: `lt(a, b)` of one local twice would narrow it twice, and the second range would hide the first.
            const compared = parts.flatMap(([[k], [, a]]) => compares(k)(f.body) ? [/** @type {const} */ ([k, a])] : [])
            /** @type {(k: string, a: TypedTerm) => boolean} */
            const alone = (k, a) => a[0] === 'get' && !compared.some(([q, b]) => q !== k && b[0] === 'get' && b[1] === a[1])
            return parts.flatMap(([param, a]) => !isOwn(param) && made(a) && equal(a[0], param[1])
                && (compared.every(([q]) => q !== param[0]) || alone(param[0], a[1])) ? [/** @type {const} */ ([param[0], a])] : [])
        },
        widens: true,
        wraps: blocked,
    }
}

/**
 * The first call in a typed term, or in the copies that the pass writes of
 * it, that the pass cannot copy, as the reason, or `null`. A copy binds
 * what it does not pass in place to a `let` that owns it, so a call may
 * lend it no linear value narrower than its parameter; and a copy in a
 * `block` lends the caller's locals to the arguments, so a linear value
 * that the function owns may not move into one.
 *
 * @type {(inlined: _Inlined, linear: (t: Type) => boolean) => (t: Typed) => string | null}
 */
const uncopied = (inlined, linear) => {
    /** @type {(t: Typed) => string | null} */
    const go = ([, t]) => {
        const f = t[0] === 'call' && t[1] === 'self' ? inlined(t[2]) : null
        if (f === null || t[0] !== 'call') { return inside(t).map(go).find(x => x !== null) ?? null }
        const lent = f.params.find((param, k) => !isOwn(param) && linear(param[1]) && !equal(t[3][Number(k)][0], param[1]))
        const moved = blocked(f) ? f.params.find(param => isOwn(param) && linear(param[1])) : undefined
        return lent !== undefined ? `${t[2]} is inline always, and a call lends its ${lent[0]} a linear value narrower than its parameter, which a copy would own`
            : moved !== undefined ? `${t[2]} is inline always and owns its linear ${moved[0]}, which a copy in a block could not take over`
            : [...t[3], f.body].map(go).find(x => x !== null) ?? null
    }
    return go
}

/** A body or a constant's term, its own names as they are, with the copies that a pass writes in it. @type {(inlined: _Inlined, copying: _Copying, names: readonly string[], t: Typed) => Typed} */
const top = (inlined, copying, names, t) => write({ inlined, copying, taken: prefixesOf(names) }, null, t, 0)[0]

/**
 * The hooks of the types that a module defines: each `kind`, `dup` and
 * `drop` that the lifetime pass and the emitter call. The checker refuses
 * a hint on a `kind`, whose calls the emitter writes in each `match`.
 *
 * @type {(m: { readonly defines?: Module['defines'] }) => readonly (string | undefined)[]}
 */
const hooksOf = m => (m.defines?.types ?? []).flatMap(([, { kind, dup, drop }]) => [kind, dup, drop])

/**
 * A module's plain stage with each call of a function hinted `always`
 * replaced by a copy of its body, and each such function that it does not
 * export left out, or why the checker refuses the plain stage, among its
 * reasons a hint that the pass could not keep. A term that calls none of the
 * copied functions stays the very term that it was, so what the check typed
 * of it stands for the next one.
 *
 * @type {(known: Known) => Split<Result<Known, string>>}
 */
export const inlineKnownSplit = known => splitOk(([{ functions, constants }, typing]) => {
    const m = known.module
    const hooked = hooksOf(m)
    // The checked functions that the pass copies, by their names: those of the hint `always`, as the plain stage reads
    // it, where a hook's is the emitter's to keep. The pass asks for one at each call of the module, so the names are
    // looked up in a map, not in the list of every function.
    const always = fromEntries(m.functions.flatMap(([k, f], j) => f.inline === 'always' && !hooked.includes(k) ? [/** @type {const} */ ([k, functions[Number(j)][1]])] : []))
    /** @type {_Inlined} */
    const inlined = name => at(name)(always)
    /** Whether the pass copies the function at each of its calls. @type {(name: string) => boolean} */
    const copied = name => inlined(name) !== null
    const view = moduleView(m)
    /** Whether a type is a linear sealed type: one that names no `dup`, with a variant that is not copy. @type {(t: Type) => boolean} */
    const linear = t => isCounted(view, t) && definitionOf(view, t).dup === undefined
    const why = uncopied(inlined, linear)
    /** @type {(facts: readonly Fact[]) => boolean} */
    const copies = facts => facts.some(f => f[0] === 'call' && f[1] === 'self' && copied(f[2]))
    const copying = lending(constants.flatMap(([k, c]) => c.guarded === true ? [k] : []))
    /** Whether the module keeps a function: one inlined everywhere goes, unread. @type {(name: string) => boolean} */
    const kept = name => !copied(name) || m.exports.includes(name)
    /**
     * The body of the function `j` with the copies that it holds, `null`
     * where the body stays as it is or the function goes, or why it cannot
     * be.
     *
     * @type {(entry: readonly [string, Fn], j: number) => Result<Term | null, string>}
     */
    const bodyOf = ([k], j) => {
        const [, [, , facts]] = typing.functions[Number(j)]
        if (!kept(k) || !copies(facts)) { return ok(null) }
        const { params, body } = functions[Number(j)][1]
        const reason = why(body)
        return reason !== null ? error(reason)
            : ok(plainOf(top(inlined, copying, [...params.map(([x]) => x), ...bound(body)], body)))
    }
    /** The module, of the bodies written. @type {(written: readonly Result<Term | null, string>[]) => Split<Result<Known, string>>} */
    const wholeOf = written => {
        const [tag, bodies] = okList(written)
        if (tag === 'error') { return done(error(bodies)) }
        const refused = constants.map(([, c]) => why(c.value)).find(x => x !== null) ?? null
        if (refused !== null) { return done(error(refused)) }
        /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
        const values = constants.map(([k, { type, value, guarded }], j) => {
            const [, [before, , facts]] = typing.constants[Number(j)]
            return [k, { type, value: copies(facts) ? plainOf(top(inlined, copying, bound(value), value)) : before, ...(guarded === true ? { guarded } : {}) }]
        })
        /** @type {Module['functions']} */
        const functions = m.functions.flatMap(([k, f], j) => {
            const body = bodies[Number(j)]
            return !kept(k) ? [] : [[k, body === null ? f : { ...f, body }]]
        })
        return done(ok(after(typing, { ...m, constants: values, functions })))
    }
    return splitMap(bodyOf, m.functions, wholeOf)
}, checkKnownSplit(known))

/** {@link inlineKnownSplit} of a module that no check has typed, one part after another. @type {(m: Module) => Result<Module, string>} */
export const inline = m => mapOk(/** @type {(k: Known) => Module} */ (({ module }) => module))(settleSplit(inlineKnownSplit(untyped(m))))

// hooks

/**
 * How the hook pass copies: a hook's argument is what the lifetime pass
 * writes, `unseal(e)` or `release(x)`, the carrier's bits of the parameter's
 * own type, so each is bound to a `let` as it is. The copy is a `block`,
 * which a `br return` of the body leaves and which widens a body narrower
 * than the result.
 *
 * @type {_Copying}
 */
const binding = { inPlace: () => [], widens: false, wraps: () => true }

/**
 * A checked module with each call of a hook hinted `always` replaced by a
 * typed copy of the hook's body, which the emitter runs first: the lifetime
 * pass writes a hook's calls after the plain pass has run, and the checker
 * checks them in the form that the pass writes, `seal(t, self.dup(unseal(e)))`
 * and `self.drop(release(x))`, so a copy is written only once both have
 * run. The hooks stay, since the emitter calls them too.
 *
 * @type {(m: Checked) => Checked}
 */
export const inlineHooks = m => {
    const hooks = hooksOf(m)
    // The hooks that the pass copies, by their names: it asks for one at each call of the module.
    const hooked = fromEntries(m.functions.filter(([k, f]) => f.inline === 'always' && hooks.includes(k)))
    if (hooked === null) { return m }
    /** @type {_Inlined} */
    const inlined = name => at(name)(hooked)
    return {
        ...m,
        constants: m.constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: top(inlined, binding, bound(c.value), c.value) }])),
        // A hook's own body is written too, with the copies of the other hooks that it calls: the checker refuses a hint that reaches itself.
        functions: m.functions.map(([k, f]) => /** @type {const} */ ([k, { ...f, body: top(inlined, binding, [...f.params.map(([x]) => x), ...bound(f.body)], f.body) }])),
    }
}
