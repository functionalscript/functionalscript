/**
 * The parts of the [lowering](../module.f.js) that lower no value of FAST
 * themselves: the flow of a block (what binds a statement's value, what
 * completes, what a statement narrows, a loop of its body that the caller
 * lowers), how two arms align to one type, and the operators of a program
 * whose operands the caller lowers. Each takes the lowering of a value or a
 * block that it needs as a parameter.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { BindingId, Block, Entry, Exit, Item, Loop, Statement, Value } from '../../../js/ast/types.ts'
 * @import { ArmOf, ConstantOf, Interface, LoopParamOf, Signature, Term, Type } from '../../types.ts'
 * @import { AstImport } from '../../../compiler/ast/types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 * @import { _FirstCast, _Global, _Import, _Sourced, _LowerBlock, _LowerStatement, _LoweredTerm, _LowerValue, _Meaning, _Part, _Scope, _Started, _Tail } from '../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { error, mapOk, ok, okList, okThen, unwrap } from '../../../types/result/module.f.js'
import { exitTypes, joinTypes, typeOf } from '../../check/module.f.js'
import { opType } from '../../check/operators/module.f.js'
import { fits, ifType, loopType, withLabels, withLocals } from '../../check/scope/module.f.js'
import { any, func, kinds, object, string } from '../../l0/module.f.js'
import { block, bool, br, call, cast, collect, constant, eq, equal, exact, f64, false_, field, get, if_, isNever, let_, lit, loop, lt, make, match, n, ne, never, next, not, only, product, return_, someTerm, terms, throw_, true_, u, walked } from '../../module.f.js'
import { asAny, boolean, depthAfter, isAny, isFloat, numbered, numberOps, numberPath, numeric } from '../numbers/module.f.js'
import { bindTerm, casts, depthHint, getOf, inTurn, isPure, isSpread, knowing, l1Of, linking, lowerThen, mapTyped, okCall, okDeep, okTyped, pastOf, pure, refuse, settled, signatureOf, standsFor, typeAt, typeHint, values, wantedOf, withPast, withoutType } from '../scope/module.f.js'
import { objectBuilderOf, objectBuilt } from '../spread/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { show } from '../../print/module.f.js'
import { structurallySame } from '../../../types/object/structurally_same/module.f.js'
import { leftLazy } from '../lazies/module.f.js'
import { localOf } from '../view/module.f.js'
import { empty as noRefs } from '../../../types/ref_map/module.f.js'

/** A count in a message: `one parameter`, `2 values`. @type {(k: number, noun: string) => string} */
export const count = (k, noun) => k === 1 ? `one ${noun}` : `${k} ${noun}s`

/** The type of a lowered term in the scope that it was lowered in: the one that came with it, or the checker's. @type {(scope: _Scope, r: _LoweredTerm) => Result<Type, string>} */
export const typeIn = (scope, r) => {
    const [tag, x] = r
    return tag === 'error' ? error(x) : typeAt(scope, x, typeHint(r))
}

/**
 * The condition of a choice: a `bool`, or, in a program that links L1, L1's
 * `toBoolean` of a value of `any`, or of a float boxed as one, as
 * JavaScript reads one. A value that is neither is itself. It comes with
 * its type, where the value has one.
 *
 * @type {(scope: _Scope, c: Term, known?: Type) => _LoweredTerm}
 */
export const conditionTyped = (scope, c, known) => {
    const t = typeAt(scope, c, known)
    if (t[0] === 'error') { return ok(c) }
    const f = l1Of(scope, 'toBoolean')
    const x = f === null || equal(t[1], bool) ? null : asAny(t[1], c)
    return f === null || x === null ? okTyped(c, t[1]) : okCall(scope, f, [x])
}

/** {@link conditionTyped}'s term. @type {(scope: _Scope, c: Term, known?: Type) => Term} */
export const condition = (scope, c, known) => unwrap(withoutType(conditionTyped(scope, c, known)))

/**
 * The type of a `match` whose arms have these types, as {@link typeHint}
 * gave them, or `null` where one is not known.
 *
 * @type {(scope: _Scope, ts: readonly (Type | undefined)[]) => Type | null}
 */
export const joinHints = (scope, ts) => {
    const known = ts.flatMap(t => t === undefined ? [] : [t])
    return known.length < ts.length ? null : joinTypes(scope.ir)(known)
}

/** What a binding stands for, or `null` for one from outside the function. @type {(scope: _Scope, b: BindingId) => _Meaning | null} */
export const meaning = (scope, b) => {
    // a loop, not `find`: a scope holds many bindings, and each name that a function reads is looked for here
    for (const [x, m] of scope.bindings) { if (x === b) { return m } }
    return scope.outer(b)
}

/** What the callee of a call stands for: a binding, or an import that a constant's term reads where it calls it. @type {(scope: _Scope, callee: Value) => _Meaning | null} */
export const calleeOf = (scope, callee) => callee instanceof Array && callee[0] === 'ref' ? meaning(scope, callee[1]) : scope.imported(callee)

// blocks

/**
 * A term bound to a binding of FAST around the rest of its block: a `let`,
 * or the local itself where the term is a local.
 *
 * @type {(scope: _Scope, b: BindingId, r: _LoweredTerm, rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm}
 */
export const bind = (scope, b, r, rest) => {
    if (r[0] === 'error') { return r }
    const [, x] = r
    const s = knowing(scope, r)
    return x[0] === 'get' ? rest(standsFor(s, b, ['local', x[1]]))
        : bindTerm(s, x, (next, name) => rest(standsFor(next, b, ['local', name])), typeHint(r))
}

/**
 * Whether the end of a block may be reached, and so what follows it: not
 * where it ends in a transfer, nor where one of its statements never
 * completes, a block that never does or an `if` whose arms both never do.
 *
 * @type {(b: Block) => boolean}
 */
export const completes = ({ statements, exit }) => exit[0] === 'yield' && statements.every(s =>
    s[0] === 'block' ? completes(s[2]) : s[0] === 'if' ? completes(s[3]) || completes(s[4]) : true)

/**
 * A value past the blocks that the normalization puts around it, where only
 * the value reads a binding, and the statements of those blocks, which
 * define the bindings: a function that alone reads an import, or a loop
 * that alone reads a `const`, comes in one.
 *
 * @type {(v: Value) => readonly [readonly Statement[], Value]}
 */
export const unwrapped = v => {
    if (!(v instanceof Array) || v[0] !== 'block') { return [[], v] }
    const { statements, exit } = v[1]
    if (exit[0] !== 'yield' || exit[1].length !== 1) { return [[], v] }
    const [inner, w] = unwrapped(exit[1][0])
    return [[...statements, ...inner], w]
}

// casts

/** Whether a local holds a value of a sealed type that has `kind` and other kinds too, which a cast to `kind` narrows. @type {(scope: _Scope, name: string, kind: string) => boolean} */
const wider = (scope, name, kind) => {
    const [, t] = assertNotNullish(scope.ir.locals.find(([k]) => k === name))
    const held = t[0] === 'sealed' ? t[3] ?? kinds : []
    return held.includes(kind) && held.length > 1
}

/** The cast that values do first, in their order. @type {(checkFirst: _FirstCast, scope: _Scope, vs: readonly Item<Value>[]) => readonly [string, string] | 'nothing' | null} */
const firstOf = (checkFirst, scope, vs) => {
    if (vs.length === 0) { return 'nothing' }
    const [v, ...more] = vs
    const first = checkFirst(scope, v)
    return first === 'nothing' ? firstOf(checkFirst, scope, more) : first
}

/**
 * The cast that a value does first, as the local that it narrows and the
 * kind: a cast of the L0 view of a local that holds other kinds too, where
 * it is the first thing that the value does. A reference and a primitive
 * do `'nothing'`, and a call does what its arguments do, in their order,
 * then itself. `null` where the value does something else first, which a
 * call of anything but such a cast is, and so is anything else.
 *
 * @type {_FirstCast}
 */
export const firstCast = (scope, v) => {
    if (!(v instanceof Array) || v[0] === 'ref') { return 'nothing' }
    if (v[0] !== '()') { return null }
    const [, callee, items] = v
    const m = calleeOf(scope, callee)
    const c = m !== null && m[0] === 'l0' ? casts.find(([k]) => k === m[1]) : undefined
    const [x] = items
    const local = items.length === 1 && x instanceof Array && x[0] === 'ref' ? meaning(scope, x[1]) : null
    if (c !== undefined && local !== null && local[0] === 'local' && wider(scope, local[1], c[1])) { return [local[1], c[1]] }
    const first = firstOf(firstCast, scope, items)
    return first === 'nothing' ? null : first
}

/**
 * The rest of a block where a cast narrows a local: a `cast` of the local
 * to the kind, its arm named after the local and the kind, `a.string`,
 * which every binding that read the local reads from then on.
 *
 * @type {(scope: _Scope, c: readonly [string, string], rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm}
 */
export const narrow = (scope, [name, kind], rest) => {
    const binder = `${name}.${kind}`
    const t = only(any, kind)
    const { ir, bindings } = scope
    const body = rest({
        ...scope,
        ir: withLocals(ir, [[binder, t]]),
        bindings: bindings.map(([b, m]) => m[0] === 'local' && m[1] === name ? /** @type {const} */ ([b, ['local', binder]]) : [b, m]),
    })
    return body[0] === 'error' ? body : withPast(okTyped(cast(t, get(name), binder, body[1]), typeHint(body) ?? null), pastOf(body))
}

/**
 * A `br` / `trap`, or `let`s whose body is one: `aligned` cannot type those
 * under `scope.ir`, which has no loop labels. Statements before a continue
 * wrap the `br` in `let`s.
 *
 * @type {(t: Term) => boolean}
 */
export const isTransfer = t => {
    let x = t
    while (x[0] === 'let') { x = x[3] }
    return x[0] === 'br' || x[0] === 'trap'
}

/**
 * A record literal as a Containers object: each field boxed as a value of
 * `any`, and a field that is itself a record literal an object too. Else
 * `null`: a field of a type that no value of `any` holds, or, where only
 * pure fields may be, a field that does something. `known` is the type of
 * the literal, where the caller knows it.
 *
 * @type {(pureOnly: boolean) => (scope: _Scope, x: Term, known?: Type) => Term | null}
 */
const recordObject = pureOnly => (scope, x, known) => {
    if (x[0] !== 'make') {
        const t = typeAt(scope, x, known)
        // A record that a term reads, such as a local, is refused: boxed at each read, it would be a new object each
        // time, where JavaScript's is the same one.
        return t[0] === 'error' || (pureOnly && !isPure(x)) || t[1][0] === 'product' ? null : asAny(t[1], x)
    }
    // a record's type has the type of each of its fields
    const fields = x[1].map(([k, v], j) => /** @type {const} */ ([k, recordObject(pureOnly)(scope, v, known?.[0] === 'product' ? known[1][Number(j)][1] : undefined)]))
    if (fields.some(([, v]) => v === null)) { return null }
    const how = objectBuilderOf(scope.ir.imports)
    return how.seal(fields.reduce(
        (b, [k, v]) => how.put(b, lit(string, k), /** @type {Term} */ (v)),
        how.begin(n(BigInt(fields.length))),
    ), 'object')
}

/**
 * A record literal that an arm makes, in a program, as the object that
 * JavaScript makes there, once each time the arm runs: itself, or each
 * arm of a `match` that does not leave, or the body of a `let`. Else
 * `null`. `known` is the type of the term, where the caller knows it.
 *
 * @type {(scope: _Scope, x: Term, known?: Type) => Term | null}
 */
const madeObject = (scope, x, known) => {
    switch (x[0]) {
        case 'make': { return recordObject(false)(scope, x, known) }
        case 'match': {
            const [, c, arms] = x
            const ys = arms.map(([vs, b, t]) => /** @type {const} */ ([vs, b, isTransfer(t) ? t : madeObject(scope, t)]))
            return ys.some(([, , t]) => t === null) ? null : match(c, /** @type {readonly ArmOf<Term>[]} */ (ys))
        }
        case 'let': {
            const [, k, v, body] = x
            const t = typeOf(scope.ir)(v)
            const y = t[0] === 'error' ? null : madeObject({ ...scope, ir: withLocals(scope.ir, [[k, t[1]]]) }, body, known)
            return y === null ? null : let_(k, v, y)
        }
        default: { return null }
    }
}

/** The local that stands for a term of a known type where a term around it is typed. */
const standInLocal = /** @type {const} */ ('#typed')

/**
 * The type of an arm that {@link alignedTyped} made of one of type `t`: of
 * a float or a boolean boxed, the type of the box of a local of `t`, which
 * reads none of the arm; of a record made an object, that of an object; and
 * of an arm whose every end leaves, which makes no value, its own. `null`
 * where the module imports no `Any` to box it.
 *
 * @type {(scope: _Scope, t: Type) => Type | null}
 */
const boxedType = (scope, t) => {
    const boxed = asAny(t, get(standInLocal))
    if (boxed === null) { return t[0] === 'product' ? object : t }
    const [tag, type] = typeOf(withLocals(scope.ir, [[standInLocal, t]]))(boxed)
    return tag === 'error' ? null : type
}

/**
 * A value boxed as `any` where `asAny` boxes its type, else itself, which
 * the checker refuses where only a value of `any` may be. The type that came
 * with the value goes with it, and with its box the box's type.
 *
 * @type {(scope: _Scope, x: _LoweredTerm) => _LoweredTerm}
 */
const boxedOrSelf = (scope, x) => {
    const [tag, term] = x
    if (tag === 'error') { return x }
    const [typed, t] = typeAt(scope, term, typeHint(x))
    if (typed === 'error') { return x }
    const boxed = asAny(t, term)
    return boxed === null ? x : withPast(okTyped(boxed, boxed === term ? t : boxedType(scope, t)), pastOf(x))
}

/**
 * The value of a function where it returns: a float or a boolean boxed as
 * `any` where the function's result is of `any`, as an untyped export of a
 * program answers one. The value of a function that is inlined, and one
 * that no conversion fits, is itself.
 *
 * @type {(scope: _Scope, x: _LoweredTerm) => _LoweredTerm}
 */
export const returned = (scope, x) => {
    const { result } = scope.ir
    return scope.inlining.length > 0 || result === undefined || !isAny(result) ? x : boxedOrSelf(scope, x)
}

/**
 * Two arms of an `if` at the same type: a float or boolean that meets
 * `any` is boxed
 * ([definition.md's rule 6](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)).
 *
 * Each arm comes with its type in the scope, where the caller knows it, and
 * goes with the type of what it became, or `null` where that is not known.
 *
 * Where the arms are `results`, the records that the arms of an `if` of
 * several results make of them, in a program, and no one type holds both,
 * they meet field by field: each field whose two types no one type holds
 * is boxed in both.
 *
 * @type {(scope: _Scope, a: Term, b: Term, knownA?: Type, knownB?: Type, results?: boolean) => readonly [Term, Term, Type | null, Type | null]}
 */
export const alignedTyped = (scope, a, b, knownA, knownB, results = false) => {
    // Leave an arm that typeOf cannot place yet under `scope.ir` (a nested
    // `br` to a loop label inside a non-transfer arm, as in a chain of
    // `if`s that ends in continue), and an arm that no `any` holds, as they
    // are: the checker types every arm again and refuses arms that no one
    // type holds, so nothing is boxed wrongly or let through.
    const [tagA, ta] = typeAt(scope, a, knownA)
    const [tagB, tb] = typeAt(scope, b, knownB)
    if (tagA === 'error' || tagB === 'error') { return [a, b, null, null] }
    if (results && linking(scope) && ta[0] === 'product' && tb[0] === 'product' && joinTypes(scope.ir)([ta, tb]) === null) {
        const [fa, fb] = [ta[1], tb[1]]
        // The results are the fields of both, in their order.
        const apart = fa.map(([, t], j) => joinTypes(scope.ir)([t, fb[Number(j)][1]]) === null)
        const name = `#${scope.depth}`
        /** A record with the fields that the two do not share boxed, or `null` where one has no box. @type {(x: Term, fields: readonly (readonly [string, Type])[]) => Term | null} */
        const met = (x, fields) => {
            const made = fields.flatMap(([k, t], j) => {
                const read = field(get(name), k)
                const boxed = apart[Number(j)] ? asAny(t, read) : read
                return boxed === null ? [] : [/** @type {const} */ ([k, boxed])]
            })
            return made.length !== fields.length ? null : let_(name, x, make(made))
        }
        const [left, right] = [met(a, fa), met(b, fb)]
        return left === null || right === null ? [a, b, ta, tb] : [left, right, null, null]
    }
    // In a program, arms of two other types, a float and a boolean, meet as `any` too.
    const both = linking(scope) && !equal(ta, tb)
    // A record literal that meets `any` is the object that JavaScript makes there.
    const left = both || isAny(tb) ? asAny(ta, a) ?? (isAny(tb) ? madeObject(scope, a, ta) : null) : a
    const right = both || isAny(ta) ? asAny(tb, b) ?? (isAny(ta) ? madeObject(scope, b, tb) : null) : b
    if (left === null || right === null) { return [a, b, ta, tb] }
    return [left, right, left === a ? ta : boxedType(scope, ta), right === b ? tb : boxedType(scope, tb)]
}

/** {@link alignedTyped}'s arms. @type {(scope: _Scope, a: Term, b: Term) => readonly [Term, Term]} */
export const aligned = (scope, a, b) => {
    const [left, right] = alignedTyped(scope, a, b)
    return [left, right]
}

/**
 * The `if` of a condition and two arms that do not transfer, aligned, with
 * its type where the arms' types tell it.
 *
 * @type {(scope: _Scope, cond: Term, x: Term, y: Term, knownX?: Type, knownY?: Type, results?: boolean) => _LoweredTerm}
 */
export const conditional = (scope, cond, x, y, knownX, knownY, results = false) => {
    const [left, right, tl, tr] = alignedTyped(scope, x, y, knownX, knownY, results)
    return okTyped(if_(cond, left, right), tl === null || tr === null ? null : ifType(scope.ir)(cond, tl, tr))
}

/**
 * An `if` of the condition `c` whose arms are the terms that `a` and `b`
 * lower, aligned to one type unless one of them transfers. A condition that
 * lowers to `true` or `false`, such as `instanceof Array` of an array, gives
 * the arm that it takes alone: the other never runs, so it is not lowered,
 * which keeps what it would refuse, the `[...t]` that `const [a, b] = t`
 * spreads where `t` is no array, from refusing the `if`.
 *
 * Each arm is lowered in the scope that it is given.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, c: Value, a: (s: _Scope) => _LoweredTerm, b: (s: _Scope) => _LoweredTerm, results?: boolean) => _LoweredTerm}
 */
export const choiceOf = (lowerValue, scope, c, a, b, results = false) => {
    const test = lowerValue(scope, c)
    if (test[0] === 'error') { return test }
    const tested = knowing(scope, test)
    if (structurallySame(test[1], true_)) { return a(tested) }
    if (structurallySame(test[1], false_)) { return b(tested) }
    const ra = a(tested)
    if (ra[0] === 'error') { return ra }
    const second = knowing(tested, ra)
    const rb = b(second)
    if (rb[0] === 'error') { return rb }
    const { past } = knowing(second, rb)
    const x = ra[1]
    const y = rb[1]
    const cond = condition(scope, test[1], typeHint(test))
    if (isTransfer(x) || isTransfer(y)) {
        // An arm that transfers is not aligned, and the `if` is of the type that the arms' types tell.
        const tx = typeAt(scope, x, typeHint(ra))
        const ty = typeAt(scope, y, typeHint(rb))
        return withPast(okTyped(if_(cond, x, y), tx[0] === 'error' || ty[0] === 'error' ? null : ifType(scope.ir)(cond, tx[1], ty[1])), past)
    }
    return withPast(conditional(scope, cond, x, y, typeHint(ra), typeHint(rb), results), past)
}

// loops and inlined functions

/**
 * The type of a loop parameter whose first value is of `t`: a float widened
 * to `f64`, since a later round may give any float, and each field of a
 * record in turn. `null` where it holds an integer range, since no bound
 * holds what a later round may give it.
 *
 * @type {(t: Type) => Type | null}
 */
export const loose = t => {
    if (t[0] !== 'product') { return isFloat(t) ? f64 : t[0] === 'int' ? null : t }
    const fields = t[1].flatMap(([k, x]) => {
        const y = loose(x)
        return y === null ? [] : [/** @type {const} */ ([k, y])]
    })
    return fields.length === t[1].length ? product(fields) : null
}

/** A sealed type narrowed to some of its variants, widened to all of them; any other type as it is. @type {(t: Type) => Type} */
const unnarrowed = t => {
    if (t[0] !== 'sealed') { return t }
    const [kind, module, name, only] = t
    return only === null ? t : [kind, module, name, null]
}

/** The label of the block around a loop that a `break` before the end of its body leaves. @type {(label: string) => string} */
export const outOf = label => `${label}.out`

/** Whether a term has a `br` to `label`. @type {(label: string) => (t: Term) => boolean} */
const leavesTo = label => someTerm(t => t[0] === 'br' && t[1] === label)

/** What a value of the type `t` boxes as; one that never is has nothing to box. @type {(t: Type, x: Term) => Term | null} */
const exitBoxed = (t, x) => isNever(t) ? x : asAny(t, x)

/**
 * `l`, which each `br` to the open label `out` may leave, with what each of
 * those gives and what `l` does boxed as `asAny` boxes it, or `null` where
 * it boxes one of them in no way. `ts` are their types, in the order of
 * `exitTypes`.
 *
 * @type {(out: string, ts: readonly Type[], l: Term) => Term | null}
 */
const boxedExits = (out, ts, l) => {
    const exits = collect(t => t[0] === 'br' && t[1] === out ? [t] : [])(l)
    if ([...exits, l].some((x, k) => exitBoxed(ts[Number(k)], x) === null)) { return null }
    const typeBy = exits.reduce((/** @type {RefMap} */ m, x, k) => m(x, ts[Number(k)])[1], noRefs)
    const inner = walked((t, was) => t[0] === 'br' && t[1] === out
        ? br(out, assertNotNullish(exitBoxed(/** @type {Type} */ (typeBy(was)[0]), t[2])))
        : t)(l)
    return exitBoxed(ts[Number(exits.length)], inner)
}

/**
 * A term that a `br` to the open label `out` may leave, `what` naming
 * those (a loop's `break`s before the end of its body, or the `return`s of
 * an inlined function before the end of its body): in the block of that
 * label, of the narrowest type that holds what each such `br` gives and
 * what the term does; any other term as it is. In a program, where no one
 * type holds them, each is boxed, and the block is of `any`.
 *
 * @type {(scope: _Scope, out: string, what: string) => (l: Term) => _LoweredTerm}
 */
export const left = (scope, out, what) => l => {
    if (!leavesTo(out)(l)) { return ok(l) }
    const [tag, ts] = exitTypes(withLabels(scope.ir, [[out, ['open']]]))(l, out)
    if (tag === 'error') { return error(ts) }
    const t = joinTypes(scope.ir)(ts)
    if (t !== null) { return okTyped(block(out, t, l), t) }
    const boxed = linking(scope) ? boxedExits(out, ts, l) : null
    return boxed === null ? refuse(scope)(`${what} give ${ts.map(show).join(', ')}, which no one type holds`) : okTyped(block(out, any, boxed), any)
}

/**
 * {@link left} of a lowered term, which keeps the type that came with one
 * that no `br` leaves: the term reads no label that the scope lacks.
 *
 * @type {(scope: _Scope, out: string, what: string) => (r: _LoweredTerm) => _LoweredTerm}
 */
export const leftOf = (scope, out, what) => r => {
    const [tag, l] = r
    return tag === 'error' || !leavesTo(out)(l) ? r : withPast(left(scope, out, what)(l), pastOf(r))
}

/**
 * The bindings that a `continue` to `target`, anywhere in `x`, a part of
 * FAST, gives as they are to a parameter at one of `places`.
 *
 * @type {(target: Loop['target'], places: readonly number[]) => (x: unknown) => readonly BindingId[]}
 */
const givenTo = (target, places) => x => {
    if (typeof x !== 'object' || x === null) { return [] }
    const inner = (x instanceof Array ? x : Object.values(x)).flatMap(givenTo(target, places))
    // A `continue` is only ever a block's exit: an array that starts with 'continue' elsewhere is a value's parts.
    const exit = x instanceof Array || !('exit' in x) ? null : /** @type {Exit} */ (x.exit)
    if (exit === null || exit[0] !== 'continue' || exit[1].index !== target.index) { return inner }
    const [, , vs] = exit
    return [...inner, ...places.flatMap(j => { const v = vs[Number(j)]; return v instanceof Array && v[0] === 'ref' ? [v[1]] : [] })]
}

/** Whether two lists of one length have the same items. @type {(a: readonly unknown[], b: readonly unknown[]) => boolean} */
const sameItems = (a, b) => a.every((x, j) => x === b[Number(j)])

/** Parameters of a loop, those of `places` that are a float or a boolean boxed, as `asAny` boxes one. @type {(places: readonly boolean[]) => (ps: readonly _Started[]) => readonly _Started[]} */
const boxedAt = places => ps => ps.map((p, j) => {
    const [t, x] = p
    const y = !places[Number(j)] || isAny(t) ? null : asAny(t, x)
    return y === null ? p : [any, y]
})

/**
 * A loop: its parameters are locals named by their depth, of the types of
 * their first values, loosened. The body ends where the loop's `break` is
 * the loop's value. Where a parameter is of a sealed type narrowed as its
 * first value is, and a `continue` gives it a wider value, the loop is
 * lowered once more with each such parameter of its whole sealed type.
 * In a program, a parameter whose type no bound loosens, an integer or a
 * record of one, is a value of `any`, its first value boxed as `box` boxes
 * it, and each `continue` boxes what it gives as well; where the checker
 * refuses the loop, a float or boolean parameter that a `continue` gives a value of
 * `any` is lowered as one of `any` too, and only such a one.
 *
 * @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, l: Loop, box: (scope: _Scope, t: Type, x: Term) => Term | null) => _LoweredTerm}
 */
export const loopTerm = (lowerValue, lowerBlock, around, { target, parameters, initial, body }, box) => {
    const given = values(lowerValue, around, initial)
    if (given[0] === 'error') { return given }
    const scope = knowing(around, given)
    const types = okList(given[1].map(x => typeOf(scope.ir)(x)))
    if (types[0] === 'error') { return types }
    const loosened = okList(types[1].map((t, j) => {
        const w = loose(t)
        const y = w === null && linking(scope) ? box(scope, t, given[1][Number(j)]) : null
        return w !== null ? ok(/** @type {const} */ ([w, given[1][Number(j)]]))
            : y !== null ? ok(/** @type {const} */ ([any, y]))
            : refuse(scope)(`a loop parameter of ${show(t)} is not in this slice`)
    }))
    if (loosened[0] === 'error') { return loosened }
    const wide = loosened[1].map(([t]) => t)
    const firsts = loosened[1].map(([, x]) => x)
    const { ir, bindings, depth, loops } = scope
    const label = `L${loops.length}`
    const open = withLabels(ir, [[outOf(label), ['open']]])
    /** The loop of its parameters of the types `ts`, of the first values `xs`, after it was lowered as `before`. @type {(ts: readonly Type[], xs: readonly Term[], before?: _LoweredTerm) => _LoweredTerm} */
    const lowered = (ts, xs, before = ok(true_)) => {
        /** @type {readonly LoopParamOf<Term>[]} */
        const params = xs.map((x, j) => [`#${depth + j}`, ts[Number(j)], x])
        const names = params.map(([k]) => k)
        // A record literal bound to a local that a `continue` gives to a parameter of `any` is its object at once.
        const given = linking(scope) ? givenTo(target, ts.flatMap((t, j) => isAny(t) ? [j] : []))(body) : []
        /** @type {_Scope} */
        const inner = {
            ...knowing(scope, before),
            ir: withLabels(withLocals(ir, params.map(([k, t]) => /** @type {const} */ ([k, t]))),
                [[label, ['loop', params.map(([k, t]) => /** @type {const} */ ([k, t]))]], [outOf(label), ['open']]]),
            bindings: [...bindings, ...parameters.map((b, j) => /** @type {const} */ ([b, ['local', names[Number(j)]]]))],
            depth: depth + params.length,
            loops: [[target, label, names], ...loops],
            continued: b => given.includes(b) || scope.continued?.(b) === true,
        }
        const b = lowerBlock(lowerValue, inner, body, ['loop', target])
        if (b[0] === 'error') { return b }
        // The loop is of its body's type where that came with the body and the checker's rule for a loop holds.
        const of = typeHint(b)
        const starts = of === undefined ? undefined : okList(xs.map(x => typeOf(open)(x)))
        const t = of === undefined || starts === undefined || starts[0] === 'error' ? null
            : loopType(open)(label, params.map(([k, x], j) => /** @type {const} */ ([k, x, starts[1][Number(j)]])), of)
        return withPast(okTyped(loop(label, params, b[1]), t), pastOf(b))
    }
    // The checker tells whether each `continue` gives a value of its parameter's type, where a `break` before the
    // end of the body leaves to the loop's open label. A body that fails to lower narrowed, as where a term bound to
    // a local holds a `continue` of a wider value, is lowered widened as well.
    /**
     * The type of a lowered loop that the checker takes, and `null` of one that it refuses or that did not lower. The
     * loop is asked once: what is taken keeps its type, which is its type in the scope as well where no `br` leaves it.
     *
     * @type {(r: _LoweredTerm) => Type | null}
     */
    const taken = r => {
        const [tag, l] = r
        if (tag === 'error') { return null }
        const [checked, t] = typeAt({ ...scope, ir: open }, l, typeHint(r))
        return checked === 'ok' ? t : null
    }
    const leave = leftOf(scope, outOf(label), 'a loop whose breaks before the end of its body')
    /** A loop that leaves with the type that the checker gave it. @type {(r: _LoweredTerm, t: Type | null) => _LoweredTerm} */
    const leaveTyped = (r, t) => {
        const [tag, l] = r
        return leave(tag === 'ok' && t !== null ? withPast(okTyped(l, t), pastOf(r)) : r)
    }
    const first = lowered(wide, firsts)
    const widened = wide.map(unnarrowed)
    const same = widened.every((t, j) => t === wide[Number(j)])
    const firstType = same ? null : taken(first)
    const second = same || firstType !== null ? first : lowered(widened, firsts, first)
    // In a program, a float or boolean parameter that a `continue` gives a value of `any` is a value of `any` too,
    // its first value boxed, as a parameter that no bound loosens is, and no other: a refused `continue` names its own.
    /** @type {readonly _Started[]} */
    const started = widened.map((t, j) => [t, firsts[Number(j)]])
    const boxes = boxedAt(started.map(() => true))(started)
    if (!linking(scope) || sameItems(boxes, started)) { return leaveTyped(second, firstType) }
    const secondType = firstType ?? taken(second)
    if (secondType !== null) { return leaveTyped(second, secondType) }
    /** The loop of the parameters `ps`, after it was lowered as `before`. @type {(ps: readonly _Started[], before: _LoweredTerm) => _LoweredTerm} */
    const loweredOf = (ps, before) => lowered(ps.map(([t]) => t), ps.map(([, x]) => x), before)
    /**
     * The loop, `r` of the parameters `ps`, lowered again with those that its refusal names boxed too, until the
     * checker takes it or its refusal names none: each is given a value of `any` whatever the ones after it are, so none
     * is boxed that need not be. Each lowering but the last boxes one parameter or more, and reads the whole body.
     *
     * @type {(ps: readonly _Started[], r: _LoweredTerm) => readonly [_LoweredTerm, Type | null]}
     */
    const asWanted = (ps, r) => {
        const t = taken(r)
        const wanted = wantedOf(r)
        if (t !== null || wanted === undefined || wanted[0] !== target) { return [r, t] }
        const wider = boxedAt(wanted[1])(ps)
        return sameItems(wider, ps) ? [r, t] : asWanted(wider, loweredOf(wider, r))
    }
    const [enough, enoughType] = asWanted(started, second)
    if (enoughType !== null) { return leaveTyped(enough, enoughType) }
    // Another refusal names no parameter: each is boxed.
    const all = loweredOf(boxes, enough)
    return leaveTyped(all, taken(all))
}

/**
 * Statements in their order, each around those after it, and then `rest`,
 * which stands in the scope that they leave.
 *
 * @type {(lowerStatement: _LowerStatement, lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, statements: readonly Statement[], tail: _Tail, rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm}
 */
export const sequence = (lowerStatement, lowerValue, lowerBlock, scope, statements, tail, rest) => {
    if (statements.length === 0) { return rest(scope) }
    const [s, ...more] = statements
    return lowerStatement(lowerValue, lowerBlock, scope, s, tail, next => sequence(lowerStatement, lowerValue, lowerBlock, next, more, tail, rest))
}

/** Whether a term reads the local `name`. @type {(name: string) => (t: Term) => boolean} */
export const readsLocal = name => someTerm(t => t[0] === 'get' && t[1] === name)

/** What a capture of a function that the function defines stands for: what it reads where the call stands. @type {(scope: _Scope) => (v: Value) => Result<_Meaning, string>} */
export const local = scope => v => {
    const m = v instanceof Array && v[0] === 'ref' ? meaning(scope, v[1]) : null
    return m === null ? error('a capture that is no binding of the function is not in this slice') : ok(m)
}

// values

/** An operator of two operands. @type {(lowerValue: _LowerValue, scope: _Scope, f: (a: Term, b: Term) => Term, a: Value, b: Value) => _LoweredTerm} */
export const binary = (lowerValue, scope, f, a, b) => {
    const xs = values(lowerValue, scope, [a, b])
    return xs[0] === 'error' ? xs : ok(f(xs[1][0], xs[1][1]))
}

/**
 * The operator that `pick` picks for a term of type `t`, or why there is
 * none: with its type where it is the term itself, or where the caller
 * knows what any other answers, `answer`.
 *
 * @type {(scope: _Scope, tag: string, t: Type, x: Term, pick: (t: Type, x: Term) => Term | null, answer?: Type) => _LoweredTerm}
 */
export const pickedOf = (scope, tag, t, x, pick, answer) => {
    const picked = pick(t, x)
    return picked === null ? refuse(scope)(`${tag} of ${show(t)} is not in this slice`) : okTyped(picked, picked === x ? t : answer ?? null)
}

/**
 * An operator of one operand, picked by the operand's type: `pick` answers
 * the term, or `null` where no operator of the slice fits, of the type
 * `answer` where the caller knows it.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, tag: string, x: Value, pick: (t: Type, x: Term) => Term | null, answer?: Type) => _LoweredTerm}
 */
export const unary = (lowerValue, scope, tag, x, pick, answer) => {
    const r = lowerValue(scope, x)
    if (r[0] === 'error') { return r }
    const t = typeIn(scope, r)
    return t[0] === 'error' ? t : pickedOf(scope, tag, t[1], r[1], pick, answer)
}

/** `===` of two terms of types `ts`, or `!==` where `negated`, as `same` writes it. @type {(x: Term, y: Term, ts: readonly Type[], negated: boolean) => Term} */
export const sameTerm = (x, y, ts, negated) => !ts.every(t => equal(t, bool)) ? (negated ? ne : eq)(x, y)
    : negated ? if_(x, not(y), y)
    : if_(x, y, not(y))

/**
 * `===`, or `!==` where `negated`: `eq` of two numbers, and a `match` of two
 * booleans, which evaluates each operand once on every path.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, a: Value, b: Value, negated: boolean) => _LoweredTerm}
 */
export const same = (lowerValue, scope, a, b, negated) => {
    const xs = values(lowerValue, scope, [a, b])
    if (xs[0] === 'error') { return xs }
    const [x, y] = xs[1]
    const ts = okList([typeOf(scope.ir)(x), typeOf(scope.ir)(y)])
    if (ts[0] === 'error') { return ts }
    return ok(sameTerm(x, y, ts[1], negated))
}

/**
 * A read of an array at a number key, `a[0]` or `a[Number(k)]`, by L1's `get` rules
 * for that case: the receiver, then the key, each lowered where it stands as
 * the arguments of a call are; then the item where the key is an index of
 * one, an integer from `0` up to the array's length, `-0` reading `0`, and
 * `undefined` where it is anything else. The receiver holds an array alone
 * keeps that path. A sealed `any` of another kind is a call of the module's
 * `get` where the signature table names it; without `get`, that read is
 * refused. In a program, a value of `any` that may be an array is matched
 * once, and takes that path where it is one, so only the other kinds call
 * `get` (lever P5 of the perf demos).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, key: Value) => _LoweredTerm}
 */
export const indexed = (lowerValue, scope, receiver, key) => settled(lowerValue, scope, [receiver, key], (s, [a, k]) => {
    // The receiver is a term that does nothing, but a pure one may still not
    // type-check; the key is a float, since it is a number or `Number` of one.
    const typed = typeOf(s.ir)(a)
    if (typed[0] === 'error') { return typed }
    const t = typed[1]
    const held = t[0] === 'sealed' ? t[3] : null
    const undefined_ = constant('Any', 'undefined')
    const base = a[0] === 'get' ? a[1] : 'array'
    /** The item of the array `b` at `k`, or `undefined`. @type {(b: Term) => Term} */
    const item = b => exact(u(31), k, `${base}.index`, i => if_(lt(i, call('Containers', 'length', [b])), call('Containers', 'item', [b, i]), undefined_), undefined_)
    // An item of an array and `undefined` are values of `any`, and so is what L1's own `get` answers.
    if (isAny(t) && held !== null && held.length === 1 && held[0] === 'array') { return okTyped(item(a), any) }
    // An index key is a float (a literal or `Number(...)`); L1's `get` takes `any`.
    const g = getOf(s)
    const y = g === null ? null : isAny(t) ? a : linking(s) ? asAny(t, a) : null
    if (y === null || g === null) { return refuse(s)(`a read of ${show(t)} at a number is not in this slice: only an array's is`) }
    /** The arguments of L1's `get` of the key, boxed. @type {(z: Term) => readonly Term[]} */
    const read = z => [z, call('Any', 'from_f64', [k])]
    // In a program, a value of `any` that may be an array is read as one where it is, and by `get` else, where `get` is L1's own.
    if (!isAny(t) || g !== 'l1.get' || !(held ?? kinds).includes('array')) { return okCall(s, g, read(y)) }
    const [b, other] = [`${base}.array`, `${base}.other`]
    return okTyped(match(a, [[['array'], b, item(get(b))], [null, other, call('self', g, read(get(other)))]]), any)
})

/**
 * The call of a callee `f` of type `ft`, a term that does nothing, on an
 * array of arguments: Functions' `call` of a value that holds functions
 * alone, and in a program that links L1, L1's `call` of any other, a float
 * or a boolean boxed, which throws JavaScript's TypeError for one that is
 * no function; or why there is none.
 *
 * @type {(s: _Scope, f: Term, ft: Type) => Result<(args: Term) => Term, string>}
 */
export const calling = (s, f, ft) => {
    const no = refuse(s)
    const fHeld = ft[0] === 'sealed' ? ft[3] ?? kinds : []
    // Only a sealed value that holds functions alone is `Functions.call`'s: a float or a boolean callee holds none.
    const onlyFunctions = fHeld.length > 0 && fHeld.every(k => k === 'function')
    const linked = onlyFunctions ? null : l1Of(s, 'call')
    if (!fHeld.includes('function') && linked === null) { return no(`a call of ${show(ft)} is not in this slice: only a function's is`) }
    const callee = linked === null ? f : asAny(ft, f)
    if (callee === null) { return no(`a call of ${show(ft)} in a program is not in this slice: only one of any, a float or a boolean is`) }
    const fnName = `${localOf(f, 'call')}.function`
    const fn = onlyFunctions ? f : cast(func, f, fnName, get(fnName))
    return ok(args => linked === null ? call('Functions', 'call', [fn, args]) : call('self', linked, [callee, args]))
}

/**
 * Whether a module imports the row of `Arrays` that calls a function of fixed code with `k` arguments, `call_k` (M4): the
 * runtime's containers say by their rows how many arguments a fixed code takes, and the lowering names no such number.
 *
 * @type {(imports: readonly (readonly [string, Interface])[], k: number) => boolean}
 */
export const fixing = (imports, k) => {
    const row = `call_${k}`
    return imports.some(([m, i]) => m === 'Arrays' && i.functions.some(([name]) => name === row))
}

/**
 * The arity of the fixed code of a function `f` of `group` (M4): one whose code takes its arguments one by one, not as an
 * array; or `null` for one of a group, of a rest parameter or of more
 * parameters than an `Arrays` that the module imports calls with.
 *
 * @type {(imports: readonly (readonly [string, Interface])[], f: { readonly parameters: readonly unknown[], readonly rest: unknown }, group: unknown) => number | null}
 */
export const fixedOf = (imports, { parameters, rest }, group) => group === undefined && rest === null && fixing(imports, parameters.length) ? parameters.length : null

/** The parameters of a lifted code: `#self` and `#args`, or `#self` and one `#aj` for each of `p`, fixed. @type {(p: number | null) => readonly (readonly [string, Type])[]} */
export const codeParams = p => [['#self', func], ...p === null ? /** @type {const} */ ([['#args', only(any, 'array')]]) : generate(p, j => /** @type {const} */ ([`#a${j}`, any]))]

/** The row of `Arrays` that begins a function in place: `fixed_begin_p` for a fixed code of `p` parameters, else `function_begin`. @type {(p: number | null) => string} */
const begunOf = p => p === null ? 'function_begin' : `fixed_begin_${p}`

/**
 * A function value of code `c`, fixed of `p` parameters or not, and
 * `length`, of no text, built in place from its captures `xs`: a slot per
 * capture, with no frame array (M2B).
 *
 * @type {(p: number | null, c: Term, length: Term) => (xs: readonly Term[]) => Term}
 */
export const builtOf = (p, c, length) => xs => xs.reduce((g, x) => call('Arrays', 'function_push', [g, x]),
    call('Arrays', begunOf(p), [c, n(BigInt(xs.length)), length, constant('Any', 'undefined')]))

/** A function value of code `c`, the empty frame `frame` and `length`, of no text: `fixed_begin_p` of no captures for a fixed code of `p` parameters, else `make_function`. @type {(p: number | null, c: Term, frame: Term, length: Term) => Term} */
export const madeOf = (p, c, frame, length) => p === null
    ? call('Functions', 'make_function', [c, frame, length, constant('Any', 'undefined')])
    : call('Arrays', begunOf(p), [c, n(0n), length, constant('Any', 'undefined')])

/**
 * The call of a callee `f` of type `ft`, a term that does nothing, on the
 * arguments `xs`, which do nothing, with no array of them (M4): `call_k`
 * of a value that holds functions alone, and of one of `any`, a `match`
 * whose arm for a function is `call_k` and whose other arm is `slow`, the
 * call on an array of them; or `null` for more than three arguments, a
 * callee of no other type, or a module that imports no `Arrays` that
 * calls so.
 *
 * @type {(s: _Scope, f: Term, ft: Type, xs: readonly Term[], slow: () => Term) => Term | null}
 */
export const fixedCall = (s, f, ft, xs, slow) => {
    if (!fixing(s.ir.imports, xs.length) || ft[0] !== 'sealed') { return null }
    const held = ft[3] ?? kinds
    const k = `call_${xs.length}`
    if (held.length > 0 && held.every(x => x === 'function')) { return call('Arrays', k, [f, ...xs]) }
    if (!isAny(ft) || !held.includes('function') || l1Of(s, 'call') === null) { return null }
    const name = `${localOf(f, 'call')}.fixed`
    return match(f, [[['function'], name, call('Arrays', k, [get(name), ...xs])], [null, `${name}.other`, slow()]])
}

// operators of a program

/** Whether `===` of the IR takes operands of these types: numbers of one kind, or booleans. @type {(ts: readonly Type[]) => boolean} */
export const comparable = ts => numeric(ts) || boolean(ts)

/**
 * The depth after every local that the operand `x`, which `r` holds, binds:
 * the one that came with it, as `typeAt` takes a type, or what the term
 * itself says. A scope that is not `trusted` reads the term too, and throws
 * where the two differ.
 *
 * @type {(scope: _Scope, r: _LoweredTerm, x: Term) => number}
 */
export const depthAt = (scope, r, x) => {
    const known = depthHint(r)
    if (known !== undefined && scope.trusted === true) { return known }
    const depth = depthAfter(x)
    if (known !== undefined && known !== depth) { throw `the lowering gave a term the depth ${known}, and its locals end at ${depth}` }
    return depth
}

/** What an operator's `native` answered, with the type that the checker's rule gives an operator of the IR of the operands `xs` as they are. @type {(r: _LoweredTerm | null, xs: readonly Term[], ts: readonly Type[]) => _LoweredTerm | null} */
const operated = (r, xs, ts) => {
    if (r === null || r[0] === 'error' || r[1][0] !== 'op' || r[1][2].length !== xs.length || r[1][2].some((x, k) => x !== xs[Number(k)])) { return r }
    const t = opType(r[1][1], ts)
    return okTyped(r[1], t[0] === 'ok' ? t[1] : null)
}

/**
 * An operator in a program that links L1, of its operands lowered once, in
 * their order: where the operator of the IR takes them, `fits` says, what
 * `native` makes of them, and else, such as for values of `any` or a float
 * and a boolean, `wrap` of a call of L1's function `name` of them, each
 * float or boolean boxed as `any`. `null` where the module links no L1, or
 * where `native` answers `null`, for the lowering of the operator of the
 * IR from the operands. Where the IR has no operator for it, `fits` and
 * `native` are `null`, and the operation is always L1's.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, name: string, fits: ((ts: readonly Type[]) => boolean) | null, vs: readonly Value[], native: ((xs: readonly Term[], ts: readonly Type[]) => _LoweredTerm | null) | null, wrap?: (x: Term) => Term) => _LoweredTerm | null}
 */
export const viaL1 = (lowerValue, scope, name, fits, vs, native, wrap = x => x) => {
    const f = l1Of(scope, name)
    if (f === null) { return null }
    const [rs, { past }] = inTurn(lowerValue, scope, vs)
    const xs = okList(rs.map(withoutType))
    if (xs[0] === 'error') { return xs }
    const ts = okList(rs.map(r => typeIn(scope, r)))
    if (ts[0] === 'error') { return ts }
    const types = ts[1]
    if (fits !== null && fits(types)) {
        const y = operated(assertNotNullish(native)(xs[1], types), xs[1], types)
        return y === null ? null : withPast(y, past)
    }
    /** L1's call of the operands, each float or boolean boxed. @type {(ys: readonly Term[]) => Term} */
    const slow = ys => wrap(call('self', f, ys.map((y, k) => assertNotNullish(asAny(types[Number(k)], y)))))
    if (xs[1].some((x, k) => asAny(types[Number(k)], x) === null)) { return refuse(scope)(`${name} of ${types.map(show).join(' and ')} is not in this slice`) }
    // What L1's function answers is what its signature says, and `wrap` keeps it: only an answer of `bool` is wrapped, by `not`.
    const answer = assertNotNullish(signatureOf(scope, f)).result
    // An operator of numbers may stand in another's operand, which asks where the locals end: a call of L1 binds none of its own.
    const ends = numberOps.includes(name) || numbered(name, types) ? rs.map((r, k) => depthAt(scope, r, xs[1][Number(k)])) : null
    const path = ends !== null && native !== null && numbered(name, types) ? numberPath(pure, scope, xs[1], types, ends, native, slow, answer) : null
    if (path !== null) {
        const [r, depth] = path
        return withPast(okDeep(r, depth), past)
    }
    const called = withPast(okTyped(slow(xs[1]), answer), past)
    return ends === null ? called : okDeep(called, ends.reduce((a, b) => a < b ? b : a, 0))
}

/**
 * `===`, or `!==` where `negated`, of a value and a string literal, in a
 * program that links L1's native rows: a value of `any` is matched once,
 * and only a string is compared, by the native row `stringEqual`, which
 * answers at once for one box. Any other kind is not the literal. A value
 * of another type is L1's `strictEquals`, as `===` of it is. `null` where
 * neither operand is a string literal or the module imports no `Native`.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, a: Value, b: Value, negated: boolean) => _LoweredTerm | null}
 */
export const stringIs = (lowerValue, scope, a, b, negated) => {
    const k = typeof b === 'string' ? 1 : typeof a === 'string' ? 0 : -1
    const f = l1Of(scope, 'strictEquals')
    if (k < 0 || f === null || !scope.ir.imports.some(([m]) => m === 'Native')) { return null }
    return settled(lowerValue, scope, [a, b], (s, xs) => {
        const [x, c] = [assertNotNullish(xs[Number(1 - k)]), assertNotNullish(xs[Number(k)])]
        const typed = typeOf(s.ir)(x)
        if (typed[0] === 'error') { return typed }
        const t = typed[1]
        /** The answer, negated where `!==`. @type {(y: Term) => Term} */
        const answer = y => negated ? not(y) : y
        // The row answers a `bool`, and so does each arm of the match and what negates it.
        if (equal(t, string)) { return okTyped(answer(call('Native', 'stringEqual', [x, c])), bool) }
        if (t[0] === 'sealed' && isAny(t)) {
            // The arm's binder is read by the row alone, so one name serves every match of the function.
            return okTyped(answer((t[3] ?? kinds).includes('string') ? match(x, [[['string'], '#string', call('Native', 'stringEqual', [get('#string'), c])], [null, null, false_]]) : false_), bool)
        }
        const y = asAny(t, x)
        return y === null ? refuse(s)(`strictEquals of ${show(t)} and a string is not in this slice`) : okTyped(answer(call('self', f, [y, assertNotNullish(asAny(string, c))])), bool)
    })
}

/**
 * `===`, or `!==` where `negated`, of a value and the literal `null` or
 * `undefined`, in a program that links L1: a value of `any` is matched
 * once, and it is the literal where its kind is the literal's, since that
 * kind has one value. A value that holds no such kind is not the literal,
 * and one that holds no other is. A float, a boolean or a bigint literal
 * is never the literal, and a value of any other type is refused, as
 * `===` of it is. `null` where neither operand is such a literal or the
 * module links no L1.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, a: Value, b: Value, negated: boolean) => _LoweredTerm | null}
 */
export const nullishIs = (lowerValue, scope, a, b, negated) => {
    const k = b === null || b === undefined ? 1 : a === null || a === undefined ? 0 : -1
    if (k < 0 || l1Of(scope, 'strictEquals') === null) { return null }
    const kind = [a, b][Number(k)] === null ? 'null' : 'undefined'
    return settled(lowerValue, scope, [a, b], (s, xs) => {
        const x = assertNotNullish(xs[Number(1 - k)])
        const typed = typeOf(s.ir)(x)
        if (typed[0] === 'error') { return typed }
        const t = typed[1]
        /** The answer, negated where `!==`. @type {(y: Term) => Term} */
        const answer = y => negated ? not(y) : y
        if (t[0] === 'sealed' && isAny(t)) {
            const held = t[3] ?? kinds
            // Each arm is a `bool`, and so is what negates the match.
            return okTyped(answer(!held.includes(kind) ? false_ : held.length === 1 ? true_ : match(x, [[[kind], null, true_], [null, null, false_]])), bool)
        }
        return asAny(t, x) === null ? refuse(s)(`strictEquals of ${show(t)} and ${kind} is not in this slice`) : okTyped(answer(false_), bool)
    })
}

/** A record of pure fields as a Containers object, which a term may build at each of its uses. */
export const objectOfRecord = recordObject(true)

/**
 * The name that an entry `k: v` of an object literal gives its property: a
 * name, or the string of a number, as JavaScript makes it (`1e3: v` names
 * `'1000'`), or `null` for a spread or a key that is computed otherwise.
 *
 * @type {(e: Entry<Value>) => string | null}
 */
export const nameOf = e => e[0] !== ':' ? null : typeof e[1] === 'string' ? e[1] : typeof e[1] === 'number' ? `${e[1]}` : null

/**
 * Whether a value of `any` may box a term of type `t`: as `asAny` boxes it,
 * or, a record literal, as an object of its fields, each boxed so, at any
 * depth (`objectOfRecord`, once `settledDeep` has bound what they do).
 *
 * @type {(t: Type, x: Term) => boolean}
 */
export const boxes = (t, x) => asAny(t, x) !== null
    || (t[0] === 'product' && x[0] === 'make' && x[1].every(([, v], j) => boxes(t[1][Number(j)][1], v)))

/**
 * The term that defines `b`, in a program a record literal that a
 * closure's frame holds, or that a `continue` gives to a loop's parameter
 * of `any`, built as its object here, once, its fields in their order:
 * boxed at each read, it would be a new object each time.
 *
 * @type {(scope: _Scope, b: BindingId, r: _LoweredTerm) => _LoweredTerm}
 */
export const framedRecord = (scope, b, r) => {
    if (r[0] === 'error' || (scope.framed?.(b) !== true && scope.continued?.(b) !== true)) { return r }
    const o = madeObject(scope, r[1], typeHint(r))
    return o === null ? r : withPast(okTyped(o, typeHint(r)?.[0] === 'product' ? object : null), pastOf(r))
}

/** A record literal and each one among its fields, at any depth. @type {(x: Term) => readonly Term[]} */
export const recordsIn = x => x[0] === 'make' ? [x, ...x[1].flatMap(([, v]) => recordsIn(v))] : []

/** How many times a term may make `o`, itself counted; a loop's body twice, a `NaN` literal the same as itself. @type {(o: Term) => (t: Term) => number} */
export const holding = o => t => structurallySame(t, o) ? 1 : t[0] === 'loop' ? t[2].reduce((k, [, , x]) => k + holding(o)(x), 2 * holding(o)(t[3]))
    : terms(t).reduce((k, x) => k + holding(o)(x), 0)

/** Whether a block ends by yielding no value. @type {(b: Block) => boolean} */
export const yieldsNone = ({ exit }) => exit[0] === 'yield' && exit[1].length === 0

/**
 * Whether a block may end by a `break` or a `continue`, at its end or in an
 * arm of a statement of it: the IR has a `break` only at its loop body's
 * end, and a `continue` is a `next` that no term bound to a local may hold.
 * A loop's own exits stay in the loop.
 *
 * @type {(b: Block) => boolean}
 */
export const breaks = ({ statements, exit }) => exit[0] === 'break' || exit[0] === 'continue' || statements.some(s =>
    s[0] === 'block' ? breaks(s[2]) : s[0] === 'if' ? breaks(s[3]) || breaks(s[4]) : false)

/** Each of `results` bound to its term of `xs`, terms that do nothing, in order, then `then`. @type {(scope: _Scope, results: readonly BindingId[], xs: readonly Term[], then: (scope: _Scope) => _LoweredTerm) => _LoweredTerm} */
export const bindAll = (scope, results, xs, then) => results.length === 0 ? then(scope)
    : bind(scope, results[0], ok(xs[0]), next => bindAll(next, results.slice(1), xs.slice(1), then))

/** A `br` of a value to an open label, which takes one of any type: of `never` where the value has a type. @type {(scope: _Scope, label: string, value: _LoweredTerm & readonly ['ok', ...unknown[]]) => _LoweredTerm} */
const leaving = (scope, label, value) => withPast(okTyped(br(label, value[1]), typeIn(scope, value)[0] === 'ok' ? never : null), pastOf(value))

/**
 * The exit of a block where its end stands: a `yield` is the block's value,
 * a `return` and a `break` are where they end a function's or a loop's
 * body, and a `continue` is a `br` to its loop anywhere in the loop's body,
 * a value given to a parameter of `any` boxed as `box` boxes it.
 *
 * @type {(lowerValue: _LowerValue, box: (scope: _Scope, t: Type, x: Term) => Term | null, scope: _Scope, exit: Exit, tail: _Tail) => _LoweredTerm}
 */
export const exitTerm = (lowerValue, box, scope, exit, tail) => {
    const no = refuse(scope)
    if (tail[0] === 'rest') {
        // In an arm of a statement that goes on: a yield binds its results and goes on, and any other exit is the statement's.
        if (exit[0] !== 'yield') { return exitTerm(lowerValue, box, scope, exit, tail[3]) }
        const [, results, then] = tail
        const vs = exit[1]
        return vs.length !== results.length ? no(`a region that yields ${count(vs.length, 'value')} is not in this slice`)
            : results.length === 0 ? then(scope)
            // Each value is lowered where the yield stands, in order, then each result bound to its own.
            : results.length === 1 ? bind(scope, results[0], framedRecord(scope, results[0], lowerValue(scope, vs[0])), then)
            : settled(lowerValue, scope, vs, (s, xs) => bindAll(s, results, xs, then))
    }
    switch (exit[0]) {
        case 'yield': {
            const [, vs] = exit
            return tail[0] === 'loop' ? no("a loop's body that ends in neither continue nor break is not in this slice")
                : vs.length === 1 ? lowerValue(scope, vs[0])
                : no(`a region that yields ${count(vs.length, 'value')} is not in this slice`)
        }
        case 'return': {
            if (tail[0] === 'loop') { return no('a return inside a loop is not in this slice') }
            const r = lowerValue(scope, exit[2])
            if (r[0] === 'error') { return r }
            if (tail[0] === 'return') { return returned(scope, r) }
            const { returnTo } = scope
            return returnTo !== undefined ? leaving(scope, returnTo, r)
                : withPast(mapOk(return_)(withoutType(returned(scope, r))), pastOf(r))
        }
        case 'continue': {
            const [, target, vs] = exit
            // A continue stands in the body of its loop, in the same function.
            const [, label, params] = assertNotNullish(scope.loops.find(([t]) => t === target))
            const [rs, { past }] = inTurn(lowerValue, scope, vs)
            const xs = okList(rs.map(withoutType))
            if (xs[0] === 'error') { return xs }
            // Each value is asked for its type once, which is the one that came with it where one did. A parameter
            // of `any` that a program boxed takes each value boxed as its first was, and the box is of the box's type.
            const given = okList(params.map((k, j) => {
                const x = xs[1][Number(j)]
                const t = typeAt(scope, x, typeHint(rs[Number(j)]))
                const p = scope.ir.locals.find(([name]) => name === k)?.[1]
                if (p === undefined || !isAny(p) || t[0] === 'error' || isAny(t[1])) { return ok(/** @type {const} */ ([x, t[0] === 'error' ? null : t[1]])) }
                const y = box(scope, t[1], x)
                return y === null ? no(`a loop parameter of any is given ${show(t[1])}`) : ok(/** @type {const} */ ([y, boxedType(scope, t[1])]))
            }))
            if (given[0] === 'error') { return given }
            // The `br` is of `never` where each value is of its parameter's type, as the checker reads it. A value of
            // another type is refused here in the checker's words, before the rest of the loop is lowered: a loop
            // whose parameter is narrower than what a `continue` gives is lowered again with a wider one.
            const to = scope.ir.labels?.find(([k]) => k === label)?.[1]
            const fit = fits(scope.ir)
            const types = given[1].map(([, t]) => t)
            const fields = to === undefined || to[0] !== 'loop' ? [] : to[1]
            const wrong = fields.map(([k, p], j) => {
                const t = types[Number(j)]
                return t === undefined || t === null || fit(t, p) ? null : `${k} of loop ${label} is ${show(p)}, not ${show(t)}`
            })
            const first = wrong.find(w => w !== null)
            if (typeof first === 'string') { return ['error', no(first)[1], { wanted: [target, wrong.map(w => w !== null)], past }] }
            return withPast(okTyped(next(label, params.map((k, j) => /** @type {const} */ ([k, given[1][Number(j)][0]]))), to !== undefined && types.every(t => t !== null) ? never : null), past)
        }
        case 'break': {
            const [, target, vs] = exit
            // A loop of one result breaks with its value, and of any other count with a record of them, which the
            // statement of the loop then reads field by field.
            const value = vs.length === 1 ? lowerValue(scope, vs[0])
                : mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => make(xs.map((x, j) => /** @type {const} */ ([`${j}`, x])))))(withoutType(values(lowerValue, scope, vs)))
            if (tail[0] === 'loop' && tail[1] === target) { return value }
            // Before the end of its loop's body, a break leaves the block around the loop.
            const l = scope.loops.find(([t]) => t === target)
            if (l === undefined) { return no("a break before the end of its loop's body is not in this slice") }
            return value[0] === 'error' ? value : leaving(scope, outOf(l[1]), value)
        }
        case 'throw': {
            if (!scope.ir.imports.some(([k]) => k === 'Functions')) { return no('a throw is a call of Functions, which a module lowered without the runtime does not import') }
            if (scope.building.length > 0) { return no(`a throw inside a callback of buildArray or buildObject is not in this slice: it would leave the builder of ${scope.building[0]}, which is linear, behind`) }
            const x = boxedOrSelf(scope, lowerValue(scope, exit[1]))
            const t = typeHint(x)
            return mapTyped(throw_, t !== undefined && isAny(t) ? never : null)(x)
        }
        default: { return no('a loop that never breaks is not in this slice') }
    }
}

/**
 * The entries of an object literal with each spread replaced by entries
 * whose fields are known where it is lowered, such as
 * `{ ...{ a: [], b: false }, a: [x] }` or `{ ...r, a: [x] }` of a binding
 * `r` that holds a record: an object literal's own entries, or a read of
 * each field of the record, in the record's order. JavaScript copies them
 * so, and the literal is then a record or an object as one with no spread
 * is. A key keeps its first place and its last value; a value that a
 * later one replaces is left out only where its term does nothing. `null`
 * where a spread is of another value, an entry's key is not a plain name,
 * or a replaced value does something.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => readonly Entry<Value>[] | null}
 */
export const spreadRecords = (lowerValue, scope, entries) => {
    /** @type {(e: Entry<Value>) => readonly Entry<Value>[] | null} */
    const spread = e => {
        if (e[0] !== '...') { return [e] }
        const v = e[1]
        if (v instanceof Array && v[0] === 'object') { return spreadRecords(lowerValue, scope, v[1]) }
        if (!(v instanceof Array) || v[0] !== 'ref') { return null }
        const t = okThen(/** @type {(x: Term) => Result<Type, string>} */ (x => typeOf(scope.ir)(x)))(withoutType(lowerValue(scope, v)))
        return t[0] === 'error' || t[1][0] !== 'product' ? null : t[1][1].map(([k]) => /** @type {Entry<Value>} */ ([':', k, ['.', v, k]]))
    }
    const expanded = entries.map(spread)
    if (expanded.some(x => x === null)) { return null }
    const all = expanded.flatMap(x => /** @type {readonly Entry<Value>[]} */ (x))
    /** The key of a named entry, or `null`. @type {(e: Entry<Value>) => string | null} */
    const keyOf = nameOf
    const keys = all.map(keyOf)
    if (keys.some(k => k === null)) { return null }
    /**
     * Whether `v` can neither throw nor do anything that a program sees, so that it may be left out: a literal, a
     * binding, an array or object literal of such values, or a read that lowers to a term that does nothing.
     *
     * @type {(v: Value) => boolean}
     */
    const idle = v => !(v instanceof Array) || v[0] === 'ref'
        || (v[0] === 'array' ? v[1].every(x => !(x instanceof Array && x[0] === '...') && idle(/** @type {Value} */ (x)))
            : v[0] === 'object' ? v[1].every(e => nameOf(e) !== null && idle(/** @type {Value} */ (e[2])))
                : v[0] === '.' && okThen(/** @type {(x: Term) => Result<boolean, string>} */ (x => ok(isPure(x))))(withoutType(lowerValue(scope, v)))[1] === true)
    if (!all.every((e, k) => keys.lastIndexOf(keyOf(e)) === k || idle(/** @type {Value} */ (e[2])))) { return null }
    // Each key at its first place, of its last value: the values that do something must keep their order, or a
    // program sees which of two that throw throws first.
    const kept = keys.flatMap((k, j) => keys.indexOf(k) === j ? [keys.lastIndexOf(k)] : [])
    const busy = kept.filter(i => !idle(/** @type {Value} */ (all[Number(i)][2])))
    if (busy.some((i, j) => j > 0 && i < busy[Number(j - 1)])) { return null }
    return kept.map(i => all[Number(i)])
}

/**
 * A term of type `t` boxed as a value of `any`: as `asAny` boxes it, and in
 * a program a record of pure fields as the object that the literal is.
 *
 * @type {(scope: _Scope, t: Type, x: Term) => Term | null}
 */
export const anyOf = (scope, t, x) => asAny(t, x) ?? (t[0] === 'product' && linking(scope) ? objectOfRecord(scope, x) : null)


/**
 * L1's `name` of a value of `any`, or of a float or a boolean boxed as one,
 * as a program spreads it: `toIterable`, the array of what `...v` gives in
 * an array or the arguments of a call, and `objectSpread`, the object of
 * what it copies into an object, cast to one.
 *
 * `known` is the type of the value, where the caller knows it.
 *
 * @type {(name: 'toIterable' | 'objectSpread') => (s: _Scope, x: Term, known?: Type) => _LoweredTerm}
 */
export const spreadBy = name => (s, x, known) => {
    const f = l1Of(s, name)
    if (f === null) { return refuse(s)(`a spread uses L1's ${name}, which the program does not link`) }
    const t = typeAt(s, x, known)
    if (t[0] === 'error') { return t }
    // A record spread into an object is the object that its literal is.
    const y = name === 'objectSpread' ? anyOf(s, t[1], x) : asAny(t[1], x)
    if (y === null) { return refuse(s)(`a spread of ${show(t[1])} is not in this slice`) }
    return name === 'toIterable' ? okCall(s, f, [y]) : okTyped(cast(object, call('self', f, [y]), 'object', o => o), object)
}

/**
 * Each item of a part that stands alone boxed as a value of `any`, as an
 * item of an array or an argument of a call is, or why one is not.
 *
 * @type {(s: _Scope, parts: readonly _Part[], what: string) => Result<readonly _Part[], string>}
 */
export const boxedParts = (s, parts, what) => okList(parts.map(([many, x], k) => {
    if (many) { return ok(/** @type {_Part} */ ([many, x])) }
    const t = typeOf(s.ir)(x)
    if (t[0] === 'error') { return t }
    const y = anyOf(s, t[1], x)
    return y === null ? refuse(s)(`${what} is a value of any, and part ${k} is ${show(t[1])}`) : ok(/** @type {_Part} */ ([false, y]))
}))


/**
 * The key of a computed entry `[k]: v`, as a program reads it: L1's
 * `toPropertyKey` of the value of `k`, a string, before `v` is read, as
 * JavaScript reads them.
 *
 * @type {(s: _Scope, x: Term) => _LoweredTerm}
 */
const propertyKey = (s, x) => {
    const f = l1Of(s, 'toPropertyKey')
    if (f === null) { return refuse(s)("a computed key uses L1's toPropertyKey, which the program does not link") }
    return lowerThen(/** @type {(t: Type) => _LoweredTerm} */ (t => {
        const y = asAny(t, x)
        return y === null ? refuse(s)(`a computed key of ${show(t)} is not in this slice`) : okTyped(cast(string, call('self', f, [y]), 'string', k => k), string)
    }))(typeOf(s.ir)(x))
}

/**
 * An object of entries as a program builds one, where one or more of them
 * is spread or has a computed key: each part read and bound in their
 * order, L1's `objectSpread` of each spread and L1's `toPropertyKey` of
 * each computed key before its value, then Containers' builder of each
 * name or key and its value, and of each key and value of each spread
 * object, in their order, labelled `S` and the depth. A repeated key keeps
 * its first place and its last value, as `seal` does.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => _LoweredTerm}
 */
export const spreadObject = (lowerValue, scope, entries) => {
    /** Each value after the parts `done` and the names or keys of those, `''` for a spread. @type {(s: _Scope, done: readonly _Part[], names: readonly (string | Term)[]) => _LoweredTerm} */
    const from = (s, done, names) => {
        if (done.length === entries.length) {
            const boxed = boxedParts(s, done, 'a value of an object')
            return boxed[0] === 'error' ? boxed : withPast(okTyped(objectBuilt(objectBuilderOf(s.ir.imports), `S${s.depth}`, boxed[1], names), object), s.past)
        }
        const e = entries[Number(done.length)]
        /** The value `v` read and bound, then the parts after it. @type {(t: _Scope, v: Value, many: boolean, name: string | Term) => _LoweredTerm} */
        const then = (t, v, many, name) => {
            const x = lowerValue(t, v)
            const y = x[0] === 'error' || !many ? x : spreadBy('objectSpread')(t, x[1], typeHint(x))
            return y[0] === 'error' ? y : pure(knowing(t, x), y[1], (u, z) => from(u, [...done, [many, z]], [...names, name]), typeHint(y))
        }
        if (e[0] === '...') { return then(s, e[1], true, '') }
        const named = nameOf(e)
        if (named !== null) { return then(s, e[2], false, named) }
        const k = lowerThen(/** @type {(x: Term) => _LoweredTerm} */ (x => propertyKey(s, x)))(lowerValue(s, e[1]))
        return k[0] === 'error' ? k : pure(s, k[1], (t, key) => then(t, e[2], false, key), typeHint(k))
    }
    return from(scope, [], [])
}

/** What is left of `left` once each array among the parts of `x` takes one, below 0 once the parts pass it. @type {(left: number, x: unknown) => number} */
const nodesLeft = (left, x) => {
    if (left < 0 || !(x instanceof Array)) { return left }
    let l = left - 1
    for (const y of x) { l = nodesLeft(l, y) }
    return l
}

/**
 * Whether a term has more than `limit` nodes, each array among its parts
 * one: the count stops once it passes the limit.
 *
 * @type {(limit: number, t: Term) => boolean}
 */
export const exceeds = (limit, t) => nodesLeft(limit, t) < 0

/**
 * The arguments of a call, in a program, of a function of the module that
 * takes more: each missing one `undefined`, as JavaScript gives it.
 *
 * @type {(s: Signature, xs: readonly Term[]) => readonly Term[]}
 */
const padded = (s, xs) => [...xs, ...s.params.slice(xs.length).map(() => constant('Any', 'undefined'))]

/**
 * The arguments of a call, in a program, of a function of the module, each
 * of the type that `ts` has for it: each float or boolean that a parameter
 * of `any` takes boxed as one, as a call of an untyped export gives it.
 *
 * @type {(scope: _Scope, s: Signature, xs: readonly Term[], ts: readonly Result<Type, string>[]) => readonly Term[]}
 */
const boxedFor = (scope, s, xs, ts) => xs.map((x, k) => {
    const p = s.params[Number(k)]
    const t = ts[Number(k)]
    return p === undefined || !isAny(p[1]) || t[0] === 'error' ? x : anyOf(scope, t[1], x) ?? x
})

/**
 * What a term reads where it reads a member of a group of the module, of
 * `p` parameters where its code is fixed, by its code `code` and its one
 * value, the constant `shared`: the function of that code, which a call
 * calls, or, where the code is not fixed, the constant.
 *
 * @type {(p: number | null, code: string, shared: string) => _Meaning}
 */
export const memberOf = (p, code, shared) => p === null ? ['term', constant('self', shared)] : ['code', code, shared]

/**
 * What a read of a constant stands for: its term, which borrows it, or why
 * the lowering refused it; and where the constant is only the one value of
 * a function of the module, what `shared` says that value's constant
 * stands for, so a call of the constant calls the function's code. The
 * normalization defines a constant before anything that reads it.
 *
 * @type {(made: Result<readonly [string, ConstantOf<Term>], string> | undefined, shared: (name: string) => _Meaning | null) => Result<_Meaning, string>}
 */
export const ofConstant = (made, shared) => {
    if (made === undefined) { return error('a constant that is read before its definition is not in this slice') }
    if (made[0] === 'error') { return made }
    const [name, { value: v }] = made[1]
    return ok((v[0] === 'constant' && v[1] === 'self' ? shared(v[2]) : null) ?? ['term', constant('self', name)])
}

/** Whether a term of the type that the checker answered is a value of `any`, as it stands or boxed as one. @type {(scope: _Scope, x: Term, t: Result<Type, string>) => boolean} */
const isValue = (scope, x, t) => t[0] === 'ok' && anyOf(scope, t[1], x) !== null

/**
 * A call of a function of a program, its arguments boxed as
 * {@link boxedFor} boxes them: of the type that the function's signature
 * says, where each argument is of its parameter's. `known` has the type of
 * each argument that the caller asked for already.
 *
 * @type {(scope: _Scope, name: string, xs: readonly Term[], known?: readonly (Result<Type, string> | undefined)[]) => _LoweredTerm}
 */
export const boxedCall = (scope, name, xs, known = []) => {
    const s = assertNotNullish(signatureOf(scope, name))
    const ts = xs.map((x, k) => known[Number(k)] ?? typeOf(scope.ir)(x))
    const fit = fits(scope.ir)
    // An argument that `anyOf` boxes is a value of `any`, and any other is as it was.
    const typed = xs.length === s.params.length && s.params.every(([, p], k) => {
        const t = ts[Number(k)]
        return t[0] === 'ok' && (equal(p, any) ? isValue(scope, xs[Number(k)], t) : fit(t[1], p))
    })
    const c = call('self', name, boxedFor(scope, s, xs, ts))
    return typed ? okTyped(c, s.result) : ok(c)
}

/**
 * The call of a function of the module on the arguments `xs`: of its IR
 * function, and of a function of fixed code, of the code on its one value
 * and `xs`, with no `call_k` between (direct calls, A). For a fixed code
 * that takes fewer arguments, for an argument that is no value of `any` as
 * it stands, such as `65535n - 1n`, which the call of the value binds first,
 * or in a module that is no program, the call is `slow`'s, of the value.
 *
 * `rs` are the arguments as they were lowered, each with its type where it
 * is known.
 *
 * @type {(scope: _Scope, m: readonly ['function', string, string | null] | readonly ['code', string, string], xs: readonly Term[], rs: readonly _LoweredTerm[], slow: () => _LoweredTerm) => _LoweredTerm}
 */
export const calledOf = (scope, m, xs, rs, slow) => {
    /** The call of the function of signature `f` on the terms `ys`, each missing one `undefined`, of the types `ts`. @type {(f: Signature, ys: readonly Term[], ts: readonly Result<Type, string>[]) => _LoweredTerm} */
    const called = (f, ys, ts) => boxedCall(scope, m[1], padded(f, ys), ts)
    const s = linking(scope) ? signatureOf(scope, m[1]) : undefined
    if (m[0] === 'function') { return s === undefined ? ok(call('self', m[1], xs)) : called(s, xs, rs.map(r => typeIn(scope, r))) }
    if (s === undefined || xs.length >= s.params.length) { return slow() }
    // Each argument is asked for its type once: whether it is a value, and how it is boxed.
    const ts = rs.map(r => typeIn(scope, r))
    const value = constant('self', m[2])
    return !xs.every((x, j) => isValue(scope, x, ts[Number(j)])) ? slow() : called(s, [value, ...xs], [typeOf(scope.ir)(value), ...ts])
}

/**
 * Whether a value of type `t` is one of `any` as it stands: `any` itself or
 * a record of such fields, which a function of `any` builds as its object
 * and whose reads are `any` all the same. A number or a boolean that
 * `asAny` would box is not: the call's caller would read it as `any` where
 * the inlined body gave it its own type.
 *
 * @type {(t: Type) => boolean}
 */
const anyable = t => isAny(t) || (t[0] === 'product' && t[1].every(([, f]) => anyable(f)))

/**
 * A call, in a program, of the IR function that a function of the module
 * is where its body inlined, `body`, passes the program's bound: each
 * argument a value of `any`, a missing one `undefined`, its answer cast to
 * the kinds that the body answers where it answers some only. None where an
 * argument is no value of `any` once boxed, the call gives more than the
 * parameters, or the body answers no value of `any` as it stands: the body
 * stays inlined there, so a number or a boolean that it answers keeps its
 * type.
 *
 * @type {(scope: _Scope, name: string, xs: readonly Term[], body: _LoweredTerm) => Term | null}
 */
export const outlinedCall = (scope, name, xs, body) => {
    const answer = typeIn(scope, body)
    if (answer[0] === 'error' || !anyable(answer[1])) { return null }
    const s = assertNotNullish(signatureOf(scope, name))
    const all = padded(s, xs)
    const ys = boxedFor(scope, s, all, all.map(typeOf(scope.ir)))
    const typed = okList(ys.map(y => typeOf(scope.ir)(y)))
    if (ys.length !== s.params.length || typed[0] !== 'ok' || !typed[1].every(isAny)) { return null }
    const c = call('self', name, ys)
    // `any` of some kinds only (a string, an array) is cast back to them: the IR function answers `any`, the same value.
    const t = answer[1]
    return t[0] === 'sealed' && t[3] !== null ? cast(t, c, `${name}.kind`, x => x) : c
}

/**
 * The slot of import `i` that a value reads from the arguments of the
 * module, `['.', ['ref', args], i]`, where `args` is the module's one free
 * binding or a definition of it, or `null` where it reads none.
 *
 * @type {(args: (b: BindingId) => boolean, v: Value) => number | null}
 */
const slotIn = (args, v) => {
    if (!(v instanceof Array) || v[0] !== '.' || v.length !== 3 || typeof v[2] !== 'number') { return null }
    const from = v[1]
    return from instanceof Array && from[0] === 'ref' && args(from[1]) ? v[2] : null
}

/**
 * Import `i`'s export `name`, as FAST reads it from the arguments of the
 * module: `['.', slot, name]`, where `slotOf` reads `i` from the slot. What
 * `source` makes of an export of a module of the runtime, the L0 view, L1's
 * native rows or L1's error table; any other import is refused. `null`
 * where `v` reads no import.
 *
 * @type {(source: (specifier: string, name: string) => _Sourced | null, imports: readonly AstImport[], slotOf: (v: Value) => number | null, v: Value) => _Sourced | null}
 */
const imported = (source, imports, slotOf, v) => {
    if (!(v instanceof Array) || v[0] !== '.' || v.length !== 3 || typeof v[2] !== 'string') { return null }
    const i = slotOf(v[1])
    if (i === null) { return null }
    const m = imports[Number(i)]
    const origin = m === undefined || m.json ? null : source(m.specifier, v[2])
    return m === undefined ? ['refused', `no import ${i}`]
        : origin === null ? ['refused', `an import of ${m.specifier} is not in this slice`]
        : origin
}

/**
 * A statement of a module, and before it the statements of the blocks that
 * the normalization puts around the value that it defines, which define
 * bindings of the module too.
 *
 * @type {(s: Statement) => readonly Statement[]}
 */
export const flat = s => {
    if (s[0] !== 'define') { return [s] }
    const [, b, v, kind] = s
    const [around, w] = unwrapped(v)
    return [...around.flatMap(flat), ['define', b, w, kind]]
}

/**
 * An import as a binding of the module holds it: one of L1's tables is a
 * constant of its value, which the module's start function makes once.
 *
 * @type {(i: _Sourced | null) => _Global | null}
 */
const tabled = i => i !== null && i[0] === 'table' ? ['constant', i[1]] : i

/**
 * An import as a term reads it where no binding holds it, as the value of
 * a module constant does: one of L1's tables is refused there, since only
 * a binding makes its constant.
 *
 * @type {(i: _Sourced | null) => _Import | null}
 */
const direct = i => i !== null && i[0] === 'table' ? ['refused', "a read of one of L1's tables in the value of a module constant is not in this slice: a function reads it"] : i

/**
 * Whether evaluating a value of a module constant may throw: `false` only
 * for a primitive, a reading, a function, an operation without operands,
 * and an array or an object of such, without a spread or a computed key.
 *
 * @type {(v: Value) => boolean}
 */
export const mayThrow = v => {
    if (!(v instanceof Array) || v.length === 1) { return false }
    switch (v[0]) {
        case 'ref': case 'function': { return false }
        case 'array': { return v[1].some(x => isSpread(x) || mayThrow(x)) }
        case 'object': { return v[1].some(e => e[0] === '...' || e[1] instanceof Array || mayThrow(e[2])) }
        default: { return true }
    }
}

/**
 * What each binding that the module's statements define stands for, those
 * of the blocks around a definition's value among them, in their order,
 * and the import that a value reads. A binding free in the module,
 * `free`, holds the module's imports, and so does a definition that only
 * names it or a slot of it; a definition that reads an import from one of
 * them is that import, one that `special` answers (a static that is an
 * operator of the IR, or one that L1 binds) is that, and any other is a
 * constant. A parameter of a function is no such binding, though no
 * statement of the module defines it: `p[1].y` reads no import.
 *
 * @type {(source: (specifier: string, name: string) => _Sourced | null, imports: readonly AstImport[], statements: readonly Statement[], free: readonly BindingId[], special: (v: Value) => _Global | null) => readonly [readonly (readonly [BindingId, _Global])[], (v: Value) => _Import | null]}
 */
export const globals = (source, imports, wrapped, free, special) => {
    const statements = wrapped.flatMap(flat)
    /** @type {(s: Statement) => readonly BindingId[]} */
    const results = s => s[0] === 'define' ? [s[1]] : s[0] === 'loop' ? s[1].results : s[1]
    const aliases = statements.flatMap(s => s[0] === 'define' && s[2] instanceof Array && s[2][0] === 'ref' && free.includes(s[2][1]) ? [s[1]] : [])
    /** @type {(b: BindingId) => boolean} */
    const args = b => aliases.includes(b) || free.includes(b)
    const slots = statements.flatMap(s => {
        const i = s[0] === 'define' ? slotIn(args, s[2]) : null
        return i === null ? [] : [/** @type {const} */ ([s[1], i])]
    })
    /** The slot that a value reads: itself, or a binding that a definition of one defines. @type {(v: Value) => number | null} */
    const slotOf = v => {
        const slot = v instanceof Array && v[0] === 'ref' ? slots.find(([b]) => b === v[1]) : undefined
        return slot === undefined ? slotIn(args, v) : slot[1]
    }
    /** @type {(v: Value) => _Sourced | null} */
    const sourced = v => imported(source, imports, slotOf, v)
    const bindings = statements.flatMap(s => {
        const op = s[0] === 'define' ? special(s[2]) : null
        /** @type {_Global} */
        const g = s[0] !== 'define' ? ['refused', `a module statement of the kind ${s[0]} is not in this slice`]
            : s[3] === 'lazy' ? ['refused', leftLazy]
            : s[2] instanceof Array && s[2][0] === 'function' ? ['function', s[2][1]]
            : aliases.includes(s[1]) || slots.some(([b]) => b === s[1]) ? ['args']
            : op ?? tabled(sourced(s[2])) ?? ['constant', s[2]]
        return results(s).map(b => /** @type {const} */ ([b, g]))
    })
    return [bindings, v => direct(sourced(v))]
}
