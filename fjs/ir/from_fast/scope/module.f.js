/**
 * The scope of [the lowering](../module.f.js) and the helpers that read
 * it: a refusal named for the function being lowered, the names L1 is
 * linked under in a program, what a binding of FAST stands for, and the
 * binding of a term that does something to a local, in order, which the
 * arguments of a call and the parts of a literal are lowered by.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { BindingId, Item, Value } from '../../../js/ast/types.ts'
 * @import { Sign } from '../../../types/function/compare/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { Param, Signature, Term, Type } from '../../types.ts'
 * @import { Scope as IrScope } from '../../types.ts'
 * @import { _LoweredOf, _LoweredTerm, _Wanted } from '../types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Call, Given, Past } from './types.ts'
 */

/**
 * What these helpers read of the lowering's scope: the IR's scope and the
 * depth that names the next local `#k`. The lowering's own scope holds more,
 * which each helper keeps as it is.
 *
 * A scope that is `trusted` takes the type that came with a lowered term as
 * it is; any other asks the checker too and throws on a difference
 * ({@link typeAt}).
 *
 * `past` is what the lowering of the function has found, before the scope,
 * of the calls that pass the program's bound on inlining ({@link withPast}).
 *
 * @typedef {{ readonly ir: IrScope, readonly depth: number, readonly trusted?: boolean | undefined, readonly past?: Past | undefined }} Depth
 */

/** A part of a literal or of a call's arguments: whether it is a spread, and its term. @typedef {readonly [many: boolean, x: Term]} Part */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { findValue } from '../../../types/btree/find/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { findMap, reverse } from '../../../types/list/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { structurallySame } from '../../../types/object/structurally_same/module.f.js'
import { at, empty, setReplace } from '../../../types/ordered_map/module.f.js'
import { fromValues, values as setValues } from '../../../types/set/module.f.js'
import { lengthPrefixed } from '../../../types/sorted_set/module.f.js'
import { cmp } from '../../../types/string/module.f.js'
import { error, ok, okList } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { letType, withLocals } from '../../check/scope/module.f.js'
import { any, kinds } from '../../l0/module.f.js'
import { show } from '../../print/module.f.js'
import { call, cast, equal, false_, get, let_, make, only, true_ } from '../../module.f.js'

/** @type {(scope: Depth) => (message: string) => Result<never, string>} */
export const refuse = scope => {
    const name = assertNotNullish(entry(scope.ir, 'name'))
    return message => error(`${name}: ${message}`)
}

/**
 * The functions of the scope by their names, where the scope holds the
 * checker's view of them: a lowering asks for one at each term, over the
 * thousands of functions of a program.
 *
 * @type {(scope: Depth) => OrderedMap<Signature> | undefined}
 */
const functionsMap = ({ ir: { functions, prepared } }) => prepared !== undefined && prepared.of[0] === functions ? prepared.view.functions : undefined

/** The signature of the scope's function `name`, or `undefined` where it has none. @type {(scope: Depth, name: string) => Signature | undefined} */
export const signatureOf = (scope, name) => {
    const map = functionsMap(scope)
    return map === undefined ? scope.ir.functions.find(([k]) => k === name)?.[1] : at(name)(map) ?? undefined
}

/** Whether the scope has a function `name`. @type {(scope: Depth, name: string) => boolean} */
export const hasFunction = (scope, name) => signatureOf(scope, name) !== undefined

/**
 * The name of L1's function `name` in a program that links L1
 * ([`link`](../link/module.f.js#link)), `l1.add` say, or `null` in a module that links none,
 * which lowers the operators of the IR alone.
 *
 * @type {(scope: Depth, name: string) => string | null}
 */
export const l1Of = (scope, name) => {
    const linked = `l1.${name}`
    return hasFunction(scope, linked) ? linked : null
}

const l1Prefix = /** @type {const} */ ('l1.')

const afterL1Prefix = cmp(l1Prefix)

/** A name of L1 in a program as the name looked for, and any other where it stands to `l1.`: the names of L1 are next to each other in the order of names. @type {(entry: readonly [string, unknown]) => Sign} */
const l1Name = ([k]) => k.startsWith(l1Prefix) ? 0 : afterL1Prefix(k)

/** Whether the module being lowered is a program that links L1 ([`link`](../link/module.f.js#link)). @type {(scope: Depth) => boolean} */
export const linking = scope => {
    const map = functionsMap(scope)
    return map === undefined ? scope.ir.functions.some(([k]) => k.startsWith(l1Prefix)) : findValue(l1Name)(map) !== null
}

/**
 * The name of L1's `get`, which a member or index of sealed `any` calls:
 * `l1.get` in a program that links L1, or `get` where the module being
 * lowered, L1 itself, exports it, or `null`.
 *
 * @type {(scope: Depth) => string | null}
 */
export const getOf = scope => l1Of(scope, 'get') ?? (hasFunction(scope, 'get') ? 'get' : null)

/**
 * The scope where `b` stands for `m`.
 *
 * @template {{ readonly bindings: readonly (readonly [BindingId, unknown])[] }} S
 * @param {S} scope
 * @param {BindingId} b
 * @param {S['bindings'][number][1]} m
 * @returns {S}
 */
export const standsFor = (scope, b, m) => ({ ...scope, bindings: [...scope.bindings, [b, m]] })

/**
 * A binding of no FAST binding, to stand for a term in `scope`: a half
 * below zero, less how many bindings the scope has. A FAST binding is a
 * whole number, whatever its producer and whether above zero or below, so
 * a stand-in is the number of none of them, in the scope or declared later
 * in its reach; and it is the number of no other stand-in the scope holds,
 * one made inside another's reach included.
 *
 * @type {(scope: { readonly bindings: readonly unknown[] }) => BindingId}
 */
export const standIn = scope => -0.5 - scope.bindings.length

/** A term that does nothing but give its value: a local, a literal, a constant, `false` or `true`, a product of such terms, or a field of one. @type {(t: Term) => boolean} */
export const isPure = t => t[0] === 'get' || t[0] === 'lit' || t[0] === 'constant' || equal(t, false_) || equal(t, true_)
    || (t[0] === 'make' && t[1].every(([, x]) => isPure(x)))
    || (t[0] === 'field' && isPure(t[1]))

/**
 * A lowered term with its type in the scope that it was lowered in, where
 * the lowering knows the type: a result of three parts, whose third part
 * {@link typeHint} reads and {@link withoutType} drops. The
 * checker answers the type of a term by reading all of it, so a lowering
 * that asked for the type of each term around its parts would read a term
 * once for each term around it. A type of `null` is not known: `ok(x)`.
 *
 * The type is the checker's own answer for the term in that scope, so it
 * is given only by what asked the checker or what the checker's rule for
 * the term tells from its parts (`letType`, `ifType`), and it is read only
 * in a scope of the same locals and labels, or of more that the term does
 * not read.
 *
 * @type {(x: Term, t: Type | null) => _LoweredTerm}
 */
export const okTyped = (x, t) => t === null ? ok(x) : ['ok', x, { type: t }]

/**
 * A lowered term made of another by `f`, of the type `t`, which the caller
 * knows as {@link okTyped} says: `mapOk` would lose it.
 *
 * @type {<T>(f: (x: T) => Term, t: Type | null) => (r: _LoweredOf<T>) => _LoweredTerm}
 */
export const mapTyped = (f, t) => r => r[0] === 'error' ? r : okTyped(f(r[1]), t)

/**
 * A call of the scope's function `name`, of the type that its signature
 * says it answers: for arguments that the caller knows to be as many as
 * its parameters and each of its parameter's type, which is all that the
 * checker asks of a call.
 *
 * @type {(scope: Depth, name: string, xs: readonly Term[]) => _LoweredTerm}
 */
export const okCall = (scope, name, xs) => okTyped(call('self', name, xs), signatureOf(scope, name)?.result ?? null)

/** The type that {@link okTyped} gave with a lowered term, or `undefined`. @type {(r: _LoweredTerm) => Type | undefined} */
export const typeHint = r => r[0] === 'ok' ? r[2]?.type : undefined

/** What {@link withPast} gave with what was lowered, or `undefined`. @type {(r: _LoweredOf<unknown>) => Past | undefined} */
export const pastOf = r => r[2]?.past

/**
 * A lowered term, with the type that came with it, and the depth after every
 * local that it binds, which {@link depthHint} reads. A term around it that
 * needs that depth would read all of it else, and one that is an operand of
 * an operand of an operator, once for each.
 *
 * @type {(r: _LoweredTerm, depth: number) => _LoweredTerm}
 */
export const okDeep = (r, depth) => r[0] === 'error' ? r : ['ok', r[1], { type: typeHint(r), depth, past: pastOf(r) }]

/** The depth that {@link okDeep} gave with a lowered term, or `undefined`. @type {(r: _LoweredTerm) => number | undefined} */
export const depthHint = r => r[0] === 'ok' ? r[2]?.depth : undefined

/**
 * The parameters to widen that a refused `continue` names, or `undefined`:
 * their loop is lowered again with those wider, and with no other tried.
 *
 * @type {(r: _LoweredTerm) => _Wanted | undefined}
 */
export const wantedOf = r => r[0] === 'error' ? r[2]?.wanted : undefined

/** What was lowered without what came with it, for what makes another term of it. @type {<T>(r: _LoweredOf<T>) => Result<T, string>} */
export const withoutType = ([tag, x]) => tag === 'ok' ? ok(x) : error(x)

/**
 * What `f` lowers around the value of a result, or why there is none, with
 * the parameters that a refused `continue` names: the term that `f` gives
 * keeps its type, and that of the first is dropped.
 *
 * @type {<T>(f: (x: T) => _LoweredTerm) => (r: _LoweredOf<T>) => _LoweredTerm}
 */
export const lowerThen = f => r => r[0] === 'error' ? r : f(r[1])

/**
 * What was lowered, with what the lowering has found by its end of the calls
 * that pass the program's bound on inlining, which {@link knowing} gives to
 * the scope of what is lowered next. The body of such a call is lowered only
 * to be measured and left out, and it holds calls of its own: with nothing
 * kept, functions that each call the one before twice are lowered twice as
 * often with each more.
 *
 * It says how fast a term is lowered and never which term: a result that
 * lost it costs the lowering of a body again. A refusal has it too, for a
 * loop that is lowered again with wider parameters.
 *
 * @type {<T>(r: _LoweredOf<T>, past: Past | undefined) => _LoweredOf<T>}
 */
export const withPast = (r, past) => past === undefined ? r
    : r[0] === 'ok' ? ['ok', r[1], { ...(r[2] ?? {}), past }]
    : ['error', r[1], { ...(r[2] ?? {}), past }]

/** The scope of what is lowered after `r`: with what came with `r`. @type {<S extends Depth>(scope: S, r: _LoweredOf<unknown>) => S} */
export const knowing = (scope, r) => {
    const past = pastOf(r)
    return past === undefined || past === scope.past ? scope : { ...scope, past }
}

/** Whether a call of the function `name` is known to pass the bound, of whatever arguments. @type {(scope: Depth, name: string) => boolean} */
export const passes = (scope, name) => at(name)(scope.past ?? empty) !== null

/** A literal or a constant as text, and `-` for any other argument. @type {(x: Given[1]) => string} */
const givenText = x => x === null ? '-' : x[0] === 'lit' ? `=${x[2]}` : `${x[1]}.${x[2]}`

/** The text that the calls of a function on the arguments `xs` are found by. @type {(xs: readonly Given[]) => string} */
const givenKey = xs => xs.map(([t, x]) => lengthPrefixed(show(t)) + lengthPrefixed(givenText(x))).join('')

/** The type that the body of the function `name`, inlined on the arguments `xs`, answers, where it is known to pass the bound. @type {(scope: Depth, name: string, xs: readonly Given[]) => Type | null} */
export const passed = (scope, name, xs) => {
    const calls = at(name)(scope.past ?? empty)
    return calls === null ? null
        : findMap(/** @type {(call: Call) => Type | null} */ (([ys, t]) => structurallySame(xs, ys) ? t : null))(at(givenKey(xs))(calls))
}

/** What the scope has of the calls that pass the bound, and that `name` of the arguments `xs` does and answers `answer`. @type {(scope: Depth, name: string, xs: readonly Given[], answer: Type) => Past} */
export const passing = (scope, name, xs, answer) => {
    const past = scope.past ?? empty
    const calls = at(name)(past) ?? empty
    const key = givenKey(xs)
    return setReplace(name)(setReplace(key)(/** @type {List<Call>} */ ({ first: [xs, answer], tail: at(key)(calls) }))(calls))(past)
}

/** What was lowered in the scope, with what came with it, or else what the scope has, of {@link withPast}. @type {(scope: Depth, r: _LoweredTerm) => _LoweredTerm} */
const kept = (scope, r) => pastOf(r) === undefined ? withPast(r, scope.past) : r

/**
 * The type of the term `x` in the scope: the checker's answer where none
 * came with the term. A type that came with it, `known`, is the answer in a
 * `trusted` scope, as a build reads it; any other scope asks the checker
 * too, and throws where the type is not the checker's own: a defect of the
 * lowering, which no caller answers. So the lowering's rules for types are
 * held to the checker's wherever a proof lowers a module.
 *
 * @type {(scope: Depth, x: Term, known: Type | undefined) => Result<Type, string>}
 */
export const typeAt = (scope, x, known) => {
    if (known !== undefined && scope.trusted === true) { return ok(known) }
    const answer = typeOf(scope.ir)(x)
    const [tag, t] = answer
    if (known !== undefined && !(tag === 'ok' && equal(t, known))) {
        throw `${assertNotNullish(entry(scope.ir, 'name'))}: the lowering gave a term the type ${show(known)}, and the checker ${tag === 'ok' ? `gives ${show(t)}` : `refuses it: ${t}`}`
    }
    return answer
}

/** The term where it is a literal or a constant, which is the same in each scope, or `null`. @type {(x: Term) => Given[1]} */
const closed = x => x[0] === 'lit' || x[0] === 'constant' ? x : null

/**
 * What the arguments of a call, `rs`, all lowered in its scope, tell of the
 * body inlined on them: each a local of its own, one that the call reads or
 * one that the call binds, or a literal or a constant. `null` for any other,
 * which the body holds more of.
 *
 * @type {(scope: Depth, rs: readonly _LoweredTerm[]) => readonly Given[] | null}
 */
export const givenOf = (scope, rs) => {
    const [xs, types] = [okList(rs.map(withoutType)), okList(rs.map(r => r[0] === 'error' ? error(r[1]) : typeAt(scope, r[1], typeHint(r))))]
    if (xs[0] === 'error' || types[0] === 'error') { return null }
    const terms = xs[1]
    const locals = terms.flatMap(x => x[0] === 'get' ? [x[1]] : [])
    return setValues(fromValues(locals)).length !== locals.length || terms.some(x => isPure(x) && x[0] !== 'get' && closed(x) === null) ? null
        : terms.map((x, k) => [types[1][Number(k)], closed(x)])
}

/** The body of a call inlined, within the `let`s of the `count` arguments that the call binds, from the depth `depth`; `null` where the body is the last of them alone. @type {(t: Term, depth: number, count: number) => Term | null} */
export const bodyIn = (t, depth, count) => count === 0 ? t : t[0] === 'let' && t[1] === `#${depth}` ? bodyIn(t[3], depth + 1, count - 1) : null

/** The type that the checker answered, or `undefined` where it refused. @type {(t: Result<Type, string>) => Type | undefined} */
const okType = ([tag, t]) => tag === 'ok' ? t : undefined

/**
 * A term in a `let` of a local named by its depth, around the rest of its
 * block, which reads the local by that name. A `let` whose body is only its
 * local is its value.
 *
 * @template {Depth} S
 * @param {S} scope
 * @param {Term} x
 * @param {(scope: S, name: string) => _LoweredTerm} rest
 * @param {Type} [known] the type of `x` in the scope, where the caller knows it
 * @returns {_LoweredTerm}
 */
export const bindTerm = (scope, x, rest, known) => {
    const { ir, depth } = scope
    const [tag, t] = typeAt(scope, x, known)
    if (tag === 'error') { return error(t) }
    const name = `#${depth}`
    const within = withLocals(ir, [[name, t]])
    const body = rest({ ...scope, ir: within, depth: depth + 1 }, name)
    if (body[0] === 'error') { return body }
    const [, b] = body
    if (b[0] === 'get' && b[1] === name) { return kept(scope, withPast(okTyped(x, t), pastOf(body))) }
    // A body that is no `let` is the last of the `let`s around it: its type is asked for once, here, and each `let`
    // around it has it. A `let` with no type is one whose last body the checker refused, which is not asked again.
    const carried = typeHint(body)
    const inner = carried !== undefined || b[0] !== 'let' ? okType(typeAt({ ...scope, ir: within }, b, carried)) : undefined
    return kept(scope, withPast(okTyped(let_(name, x, b), inner === undefined ? null : letType(ir)(name, t, inner)), pastOf(body)))
}

/**
 * `let name = x in body`, where `body` was lowered in the scope with the
 * local `name` of the type `declared`: with its type where the body's came
 * with it and `x` is of `declared`, as the checker reads the local.
 *
 * @type {(scope: Depth, name: string, x: Term, declared: Type, body: _LoweredTerm) => _LoweredTerm}
 */
export const letIn = (scope, name, x, declared, body) => {
    if (body[0] === 'error') { return body }
    const [, b] = body
    const inner = typeHint(body)
    const term = let_(name, x, b)
    if (inner === undefined) { return withPast(ok(term), pastOf(body)) }
    const [checked, t] = typeOf(scope.ir)(x)
    return withPast(okTyped(term, checked === 'ok' && equal(t, declared) ? letType(scope.ir)(name, t, inner) : null), pastOf(body))
}

/**
 * Each value lowered where the scope is, in their order, and the scope with
 * what they found ({@link withPast}).
 *
 * @template {Depth} S
 * @param {(scope: S, v: Value, j: number) => _LoweredTerm} lowerValue takes the place of the value among `vs` too
 * @param {S} scope
 * @param {readonly Value[]} vs
 * @returns {readonly [readonly _LoweredTerm[], S]}
 */
export const inTurn = (lowerValue, scope, vs) => {
    /** @type {readonly [List<_LoweredTerm>, S]} */
    const none = [null, scope]
    // the last one first
    const [rs, after] = vs.reduce(([done, s], v, j) => {
        const r = lowerValue(s, v, j)
        return [{ first: r, tail: done }, knowing(s, r)]
    }, none)
    return [toArray(reverse(rs)), after]
}

/**
 * Each value lowered where the scope is.
 *
 * @template {Depth} S
 * @param {(scope: S, v: Value, j: number) => _LoweredTerm} lowerValue takes the place of the value among `vs` too
 * @param {S} scope
 * @param {readonly Value[]} vs
 * @returns {_LoweredOf<readonly Term[]>}
 */
export const values = (lowerValue, scope, vs) => {
    const [rs, { past }] = inTurn(lowerValue, scope, vs)
    return withPast(okList(rs.map(withoutType)), past)
}

/**
 * A term that does nothing as itself, and anything else bound to a local,
 * in whose scope `rest` reads it.
 *
 * @template {Depth} S
 * @param {S} scope
 * @param {Term} x
 * @param {(scope: S, y: Term) => _LoweredTerm} rest
 * @param {Type} [known] the type of `x` in the scope, where the caller knows it
 * @returns {_LoweredTerm}
 */
export const pure = (scope, x, rest, known) => isPure(x) ? rest(scope, x) : bindTerm(scope, x, (s, name) => rest(s, get(name)), known)

/**
 * The arguments of a call that reads each of them once it has read them
 * all: each lowered where it stands, in its order, a term that does nothing
 * as itself and anything else bound to a local, in whose scope those after
 * it are lowered. `rest` reads them all, as terms that do nothing. `settle`
 * binds what a lowered value does, `pure` unless given.
 *
 * @template {Depth} S
 * @param {(scope: S, v: Value, j: number) => _LoweredTerm} lowerValue takes the place of the value among `vs` too
 * @param {S} scope
 * @param {readonly Value[]} vs
 * @param {(scope: S, xs: readonly Term[]) => _LoweredTerm} rest
 * @param {(scope: S, x: Term, rest: (scope: S, y: Term) => _LoweredTerm, known?: Type) => _LoweredTerm} [settle]
 * @returns {_LoweredTerm}
 */
export const settled = (lowerValue, scope, vs, rest, settle = pure) => {
    /** @type {(s: S, done: readonly Term[]) => _LoweredTerm} */
    const from = (s, done) => {
        if (done.length === vs.length) { return kept(s, rest(s, done)) }
        const x = lowerValue(s, vs[Number(done.length)], done.length)
        return x[0] === 'error' ? x : settle(knowing(s, x), x[1], (t, y) => from(t, [...done, y]), typeHint(x))
    }
    return from(scope, [])
}

/**
 * A term as `pure` settles it, except a record literal: each of its fields,
 * at any depth, is settled so in their order, and the literal of what they
 * settle to stays a literal, of terms that do nothing, which a value of
 * `any` may box (`objectOfRecord`).
 *
 * @template {Depth} S
 * @param {S} scope
 * @param {Term} x
 * @param {(scope: S, y: Term) => _LoweredTerm} rest
 * @param {Type} [known] the type of `x` in the scope, where the caller knows it
 * @returns {_LoweredTerm}
 */
export const settledDeep = (scope, x, rest, known) => {
    if (x[0] !== 'make') { return pure(scope, x, rest, known) }
    const fields = x[1]
    /** @type {(s: S, done: readonly Term[]) => _LoweredTerm} */
    const from = (s, done) => done.length === fields.length
        ? rest(s, make(fields.map(([k], j) => /** @type {const} */ ([k, done[Number(j)]]))))
        : settledDeep(s, fields[Number(done.length)][1], (t, y) => from(t, [...done, y]))
    return from(scope, [])
}

/** @type {(item: Item<Value>) => item is readonly ['...', Value]} */
export const isSpread = item => item instanceof Array && item[0] === '...'

/**
 * The parts of a literal or of the arguments of a call that holds a
 * spread, each lowered where it stands, in its order, as `settled` lowers
 * values: a spread is `spread` of the value it spreads, which L1 makes the
 * array or the object to copy, and so throws where JavaScript does, before
 * anything after it is read. `rest` reads them all, as terms that do
 * nothing.
 *
 * @template {Depth} S
 * @param {(scope: S, v: Value) => _LoweredTerm} lowerValue
 * @param {S} scope
 * @param {readonly Item<Value>[]} items
 * @param {(s: S, x: Term, known: Type | undefined) => _LoweredTerm} spread of a term, and the type that came with it
 * @param {(scope: S, parts: readonly Part[]) => _LoweredTerm} rest
 * @returns {_LoweredTerm}
 */
export const settledParts = (lowerValue, scope, items, spread, rest) => {
    /** @type {(s: S, done: readonly Part[]) => _LoweredTerm} */
    const from = (s, done) => {
        if (done.length === items.length) { return kept(s, rest(s, done)) }
        const item = items[Number(done.length)]
        const many = isSpread(item)
        const x = lowerValue(s, isSpread(item) ? item[1] : item)
        const y = x[0] === 'error' || !many ? x : spread(s, x[1], typeHint(x))
        return y[0] === 'error' ? y : pure(knowing(s, x), y[1], (t, z) => from(t, [...done, [many, z]]), typeHint(y))
    }
    return from(scope, [])
}

/** The casts of the L0 view, each with the kind that it narrows to. @type {readonly (readonly [string, string])[]} */
export const casts = [['asBoolean', 'boolean'], ['asNumber', 'number'], ['asString', 'string'], ['asArray', 'array'], ['asObject', 'object'], ['asFunction', 'function']]

/**
 * A call of a function of an interface whose parameters take some kinds of
 * `any`: each argument that is a local holding those kinds and others too
 * is cast to those, named for the local and the kind, `a.bigint`, or for
 * the function where it keeps several, `a.same`. JavaScript reads every
 * argument before the function checks any, so an argument that does
 * something is bound to a local first, in their order, and a local that
 * two arguments read is cast once. The checker refuses an argument that
 * holds none of the kinds.
 *
 * @template {Depth} S
 * @param {(scope: S, v: Value) => _LoweredTerm} lowerValue
 * @param {S} scope
 * @param {string} module
 * @param {string} name
 * @param {readonly Param[]} params
 * @param {readonly Value[]} vs
 * @returns {_LoweredTerm}
 */
export const castCall = (lowerValue, scope, module, name, params, vs) => settled(lowerValue, scope, vs, ({ ir }, args) => {
    const needs = args.flatMap((x, k) => {
        const p = params[Number(k)][1]
        const t = x[0] === 'get' ? ir.locals.find(([v]) => v === x[1])?.[1] : undefined
        if (p[0] !== 'sealed' || p[3] === null || t === undefined || t[0] !== 'sealed' || x[0] !== 'get') { return [] }
        const held = t[3] ?? kinds
        const takes = p[3]
        const ks = held.filter(h => takes.includes(h))
        return ks.length === 0 || ks.length === held.length ? [] : [/** @type {const} */ ([x[1], ks])]
    })
    const casts = needs.filter(([v], k) => needs.findIndex(([w]) => w === v) === k)
    /** @type {(v: string, ks: readonly string[]) => string} */
    const binder = (v, ks) => `${v}.${ks.length === 1 ? ks[0] : name}`
    const body = call(module, name, args.map(x => {
        const c = x[0] === 'get' ? casts.find(([v]) => v === x[1]) : undefined
        return c === undefined ? x : get(binder(...c))
    }))
    return ok(casts.reduceRight((b, [v, ks]) => cast(only(any, ...ks), get(v), binder(v, ks), b), body))
})
