/**
 * D1: a value-flow analysis of normalized FAST that decides, for each
 * object literal (an allocation site), whether a program may keep it an IR
 * product, which has no identity, or must make it an object of `any` once,
 * where the literal stands. The lowering then builds each literal that D1
 * decides is an object as its object, and only adds such objects to what
 * its own rules make.
 *
 * The analysis is an inclusion-based points-to analysis, field-sensitive
 * over the literals' fields and sensitive to the last `depth` calls that
 * the lowering inlines (a call string): a function that the lowering
 * inlines is analysed once for each context in which it is called, its
 * literals sites of that context, as the lowering lowers it once for each
 * call. With a depth of 0 every inlined function has one context. The
 * bindings that a capture defines are of no context: what a function
 * captures is read where it is defined, which a call string of its callers
 * does not name. A function that the lowering does not inline (an export, a
 * function that calls itself, a member of a group, a function used as a
 * value) is a boundary of `any`: what it is given and what it gives are
 * sinks and unknown values. A call that reaches a function which the
 * lowering inlines elsewhere through another name of it, or from the frame
 * of a function that a constant makes, is one of a value there
 * (`valuedOf`): its arguments are sinks. An unknown value (`top`) never
 * justifies a product.
 *
 * A body is read once, into a small graph of its own whose nodes are
 * numbers (a `Body`), and an instance of a function in a context is a
 * frame: a base number, and the body it shares with every other instance. A
 * value that can hold no literal of the module (a constant, an operator's
 * result, a call of what is not inlined) has no node at all. The solver
 * walks the frames; an edge between two frames (an argument, a result, a
 * field of a literal made elsewhere, a capture) is made when the solver
 * needs it.
 *
 * @module
 *
 * @import { BindingId, Block, Entry, Function as FastFunction, Item, Key, Loop, Statement, Step, Value } from '../../../../js/ast/types.ts'
 * @import { ById } from '../../../../js/ast/by_id/types.ts'
 * @import { IndexMap } from '../../../../types/index_map/types.ts'
 * @import { OrderedMap } from '../../../../types/ordered_map/types.ts'
 * @import { Body, BodyNode, Chain, Fact, Found, Frame, FrameNode, Kind, Known, Literal, Local, Names, Of, Pending, Read, Reader, Reading, Represented, Site, Solved, State, World } from './types.ts'
 */

import { idEntry, idSet } from '../../../../js/ast/by_id/module.f.js'
import { at, empty, set } from '../../../../types/index_map/module.f.js'
import { toArray } from '../../../../types/list/alt/module.f.js'
import { reverse } from '../../../../types/list/module.f.js'
import { cmp } from '../../../../types/number/module.f.js'
import { lookup, replace } from '../../../../types/ordered_map/module.f.js'
import { empty as emptyRefMap } from '../../../../types/ref_map/module.f.js'
import { union as sortedUnion } from '../../../../types/sorted_set/module.f.js'
import { flat, unwrapped } from '../../flow/module.f.js'

/** What a map of bindings has for `b`, or `null`. @type {<T>(map: ById<T>, b: BindingId) => T | null} */
const idAt = (map, b) => {
    const e = idEntry(map, b)
    return e === null ? null : e[1]
}

/** A chain, the last added first, as an array in the order of adding. @type {<T>(chain: Chain<T>) => readonly T[]} */
const array = chain => toArray(reverse(chain))

/** The key of a function of FAST: its target, and its member in a group. @type {(f: FastFunction) => string} */
const keyOf = f => f.target.member === undefined ? `${f.target.index}` : `${f.target.index}.${f.target.member}`

// ── the names of a module ─────────────────────────────────────────────────────

/**
 * @param {unknown} x
 * @returns {x is readonly ['ref', BindingId]}
 */
const isRef = x => x instanceof Array && x[0] === 'ref' && x.length === 2 && typeof x[1] === 'number'

/**
 * @param {unknown} x
 * @returns {x is readonly ['function', FastFunction]}
 */
const isFunction = x => x instanceof Array && x[0] === 'function' && x.length === 2 && typeof x[1] === 'object' && x[1] !== null && 'target' in x[1]

/** @type {(x: unknown) => boolean} */
const isObject = x => typeof x === 'object' && x !== null

/**
 * What a module says of its names, before `found`, in one walk: each read
 * of a binding as a value, each function (a `value` where it is one where
 * it stands), each binding that a function or another binding defines, and
 * each capture. `place`: 0 a value where it stands, 1 a callee, 2 what a
 * definition names.
 *
 * @type {(found: Chain<Found>, x: any, place: 0 | 1 | 2) => Chain<Found>}
 */
const walk = (found, x, place) => {
    if (!isObject(x)) { return found }
    if (x instanceof Array) {
        switch (x[0]) {
            case 'ref': {
                if (isRef(x)) { return place === 1 ? found : { first: ['read', x[1]], tail: found } }
                break
            }
            case 'function': {
                if (isFunction(x)) { return walk({ first: [place === 0 ? 'value' : 'function', x[1]], tail: found }, x[1], 0) }
                break
            }
            case 'define': {
                if (x.length === 4 && typeof x[1] === 'number') {
                    const v = x[2]
                    return isRef(v) ? { first: ['alias', x[1], v[1]], tail: found }
                        : walk(isFunction(v) ? { first: ['named', x[1], v[1]], tail: found } : found, v, 2)
                }
                break
            }
            case '()': {
                if (x.length === 3 && x[2] instanceof Array) { return walk(walk(found, x[1], 1), x[2], 0) }
                break
            }
            default: { break }
        }
        let all = found
        for (const y of x) { all = walk(all, y, 0) }
        return all
    }
    if ('binding' in x && 'value' in x) {
        /** @type {Chain<Found>} */
        const own = { first: ['capture', x.binding, x.value], tail: found }
        return isRef(x.value) ? { first: ['alias', x.binding, x.value[1]], tail: own } : walk(own, x.value, 0)
    }
    let all = found
    for (const y of Object.values(x)) { all = walk(all, y, 0) }
    return all
}

/** The functions in a part of FAST, but those that another function of it defines. @type {(x: unknown) => readonly FastFunction[]} */
const outermost = x => isFunction(x) ? [x[1]] : !isObject(x) ? [] : (x instanceof Array ? x : Object.values(/** @type {object} */ (x))).flatMap(outermost)

/** The bindings that a `define` of a part of FAST makes other names of a binding. @type {(x: unknown) => readonly BindingId[]} */
const renames = x => !isObject(x) ? []
    : x instanceof Array && x[0] === 'define' && x.length === 4 && isRef(x[2]) ? [x[1]]
    : (x instanceof Array ? x : Object.values(/** @type {object} */ (x))).flatMap(renames)

/**
 * The bindings through which the lowering calls a function of the module as
 * a value, each argument one of `any`, though it inlines the function where
 * a call names it itself: another name of it, as a linked module's import
 * is, and a capture of a function that a constant of the module makes, a
 * method in a table say, which is an item of that function's frame.
 *
 * @type {(module: Block) => readonly BindingId[]}
 */
const valuedOf = module => {
    const { statements, exit } = module
    const exported = (exit[0] === 'yield' ? exit[1] : [])
        .flatMap(v => v instanceof Array && v[0] === 'object' ? v[1].map(e => e[0] === '...' ? e[1] : e[2]) : [v])
        .map(unwrapped)
    // The module's statements, those of the blocks around a value among them, as the lowering reads them.
    const own = [...statements, ...exported.flatMap(([around]) => around)].flatMap(flat)
    const constants = [...own.map(x => x[0] === 'define' ? x[2] : x), ...exported.map(([, v]) => v)].filter(v => !isFunction(v))
    const framed = constants.flatMap(outermost).flatMap(f => f.captures.map(({ binding }) => binding))
    return [...renames([own, exported]), ...framed]
}

/**
 * The names of a module: the function that each binding names, through
 * its aliases (`root`); each capture's number and value, by its binding;
 * the functions that the lowering does not inline because they are values
 * (`escaping`); whether a binding reaches its function through one of
 * {@link valuedOf} (`valued`); the bindings that the module itself defines; and every
 * function, by its key.
 *
 * @type {(module: Block, exported: readonly BindingId[]) => Names}
 */
export const namesOf = (module, exported) => {
    const found = array(walk(null, module, 0))
    const aliases = found.reduce((m, x) => x[0] === 'alias' ? idSet(m, x[1], x[2]) : m, /** @type {ById<BindingId>} */ (null))
    const named = found.reduce((m, x) => x[0] === 'named' ? idSet(m, x[1], x[2]) : m, /** @type {ById<FastFunction>} */ (null))
    const captures = found.flatMap(x => x[0] === 'capture' ? [x] : [])
    /** @type {ById<Known>} */
    const functionsKnown = found.reduce((m, x) => x[0] === 'named' ? idSet(m, x[1], ['named', x[2]]) : m, /** @type {ById<Known>} */ (null))
    // What a binding is where a function or a capture defines it: a capture's number is its place among them.
    const known = captures.reduce((m, x, k) => idSet(m, x[1], ['capture', k, x[2]]), functionsKnown)
    const functions = found.reduce((m, x) => x[0] === 'value' || x[0] === 'function' ? replace(keyOf(x[1]), x[1], m) : m, /** @type {OrderedMap<FastFunction>} */ (null))
    /** The binding that `b` names, through its aliases: captures of a group alias in a cycle, so 64 at most. @type {(b: BindingId) => BindingId} */
    const root = b => {
        let x = b
        let k = 0
        while (k < 64) {
            const next = idAt(aliases, x)
            if (next === null) { return x }
            x = next
            k = k + 1
        }
        return x
    }
    const values = valuedOf(module).reduce((m, b) => idSet(m, b, true), /** @type {ById<boolean>} */ (null))
    /** Through as many aliases as `root` takes. @type {(b: BindingId, k?: number) => boolean} */
    const valued = (b, k = 0) => {
        if (idAt(values, b) !== null) { return true }
        const next = idAt(aliases, b)
        return next !== null && k < 63 && valued(next, k + 1)
    }
    const anonymous = found.reduce((m, x) => x[0] === 'value' ? replace(keyOf(x[1]), true, m) : m, /** @type {OrderedMap<boolean>} */ (null))
    /** `m` with the function that the binding `b` defines, if it defines one. @type {(m: OrderedMap<boolean>, b: BindingId) => OrderedMap<boolean>} */
    const escaped = (m, b) => {
        const f = idAt(named, b)
        return f === null ? m : replace(keyOf(f), true, m)
    }
    // A function whose binding is exported, or read as a value through its aliases, is a value.
    const escaping = exported.reduce(escaped, found.reduce((m, x) => x[0] === 'read' ? escaped(m, root(x[1])) : m, anonymous))
    const defined = module.statements.reduce((m, x) => x[0] === 'define' ? idSet(m, x[1], true) : m, /** @type {ById<boolean>} */ (null))
    return { root, valued, named, known, escaping, defined, functions, captures: captures.length }
}

// ── the body of a function ────────────────────────────────────────────────────

/** A value that is no literal of the module, and unknown: `⊤` alone. @type {number} */
const plain = -1

/** A value that holds nothing: a function that the lowering inlines, a block that yields nothing. @type {number} */
const none = -2

/** The kind of a field's value that a literal shows, or `unknown`. @type {(v: Value) => Kind} */
const kindOf = v => typeof v === 'number' ? 'number'
    : typeof v === 'string' ? 'string'
    : typeof v === 'boolean' ? 'boolean'
    : typeof v === 'bigint' ? 'bigint'
    : v === null ? 'null'
    : v === undefined ? 'undefined'
    : v instanceof Array && v[0] === 'object' ? 'site'
    : 'unknown'

/** A node that no fact tells of. @type {BodyNode} */
const noNode = { to: null, loads: null, args: null, gives: null, sunk: null }

/** `nodes` with `change` of the node `n`. @type {(nodes: IndexMap<BodyNode>, n: number, change: (x: BodyNode) => BodyNode) => IndexMap<BodyNode>} */
const changed = (nodes, n, change) => set(n, change(at(n, nodes) ?? noNode), nodes)

/**
 * The body that the facts of `st` are: for each node, where what it holds
 * goes in the body (`to`), the fields read of it (`loads`), the calls that
 * it is an argument of (`args`), the captures that it is given to
 * (`gives`), and why it must be of `any` (`sunk`); the literals; the calls
 * of what the lowering inlines; what it takes from captures and from the
 * module; and the functions whose bodies it asks for.
 *
 * @type {(st: Reading, boundary: boolean) => Body}
 */
const bodyOf = (st, boundary) => {
    const facts = array(st.facts)
    const targets = facts.reduce((m, f) => f[0] === 'target' ? replace(f[1], f[2], m) : m, /** @type {OrderedMap<Local>} */ (null))
    const returns = facts.flatMap(f => f[0] === 'return' && f[1] !== none ? [f[1]] : [])
    const [first] = returns
    // What it returns: one node of all, a new one where they differ.
    const result = first === undefined ? none : returns.every(n => n === first) ? first : st.n
    const joined = result === st.n
    /** @type {readonly (readonly [Local, Local])[]} */
    const copies = [
        ...facts.flatMap(f => {
            if (f[0] === 'copy') { return [/** @type {const} */ ([f[1], f[2]])] }
            if (f[0] !== 'jump') { return [] }
            const t = lookup(f[1], targets)
            return t === null ? [] : [/** @type {const} */ ([f[2], t])]
        }),
        ...(joined ? returns.map(n => /** @type {const} */ ([n, result])) : []),
    ]
    /** @type {IndexMap<BodyNode>} */
    let nodes = empty
    for (const [a, b] of copies) {
        if (a >= 0) { nodes = changed(nodes, a, x => ({ ...x, to: { first: b, tail: x.to } })) }
    }
    for (const f of facts) {
        switch (f[0]) {
            case 'load': { nodes = changed(nodes, f[1], x => ({ ...x, loads: { first: [f[2], f[3]], tail: x.loads } })); break }
            case 'sink': { nodes = changed(nodes, f[1], x => x.sunk !== null ? x : { ...x, sunk: f[2] }); break }
            case 'give': { nodes = f[1] < 0 ? nodes : changed(nodes, f[1], x => ({ ...x, gives: { first: f[2], tail: x.gives } })); break }
            case 'call': {
                let i = 0
                for (const a of f[3]) {
                    const arg = /** @type {const} */ ([f[1], i])
                    nodes = a < 0 ? nodes : changed(nodes, a, x => ({ ...x, args: { first: arg, tail: x.args } }))
                    i = i + 1
                }
                break
            }
            default: { break }
        }
    }
    return {
        count: joined ? st.n + 1 : st.n,
        nodes: boundary && result >= 0 ? changed(nodes, result, x => x.sunk !== null ? x : { ...x, sunk: 'result-boundary' }) : nodes,
        result,
        sites: facts.filter(f => f[0] === 'site'),
        calls: facts.filter(f => f[0] === 'call'),
        takes: facts.flatMap(f => f[0] === 'take' ? [[f[1], f[2]]] : []),
        outers: facts.flatMap(f => f[0] === 'outer' ? [[f[1], f[2]]] : []),
        demands: facts.flatMap(f => f[0] === 'demand' ? [f[1]] : []),
        tops: copies.flatMap(([a, b]) => a === plain ? [b] : []),
        givenTops: facts.flatMap(f => f[0] === 'give' && f[1] === plain ? [f[2]] : []),
        env: st.env,
    }
}

/**
 * The reader of the bodies of a module: of the module's own statements
 * where `outer` is `null`, else of a function, which reads what the
 * module binds from `outer`, the module's own nodes.
 *
 * Its state is the next node's number, the node of each binding that the
 * body binds or has read, the facts, the last first, and the number of
 * calls.
 *
 * @type {(names: Names, outer: ById<Local> | null) => Reader}
 */
const reader = (names, outer) => {
    const { root, valued, named, known, escaping, defined } = names
    /** @type {(f: FastFunction) => boolean} */
    const inlined = f => f.self === null && f.group === undefined && lookup(keyOf(f), escaping) === null
    /** @type {(st: Reading, f: Fact) => Reading} */
    const note = (st, f) => ({ n: st.n, env: st.env, facts: { first: f, tail: st.facts }, calls: st.calls })
    /** @type {(st: Reading, b: BindingId, n: Local) => Reading} */
    const bound = (st, b, n) => ({ n: st.n, env: idSet(st.env, b, n), facts: st.facts, calls: st.calls })
    /** @type {(st: Reading) => Read} */
    const fresh = st => [st.n, { n: st.n + 1, env: st.env, facts: st.facts, calls: st.calls }]
    /** @type {(st: Reading, n: Local, code: string) => Reading} */
    const sink = (st, n, code) => n < 0 ? st : note(st, ['sink', n, code])
    /** The node of what either of two holds. @type {(st: Reading, a: Local, b: Local) => Read} */
    const either = (st, a, b) => {
        if (a === b || b === none) { return [a, st] }
        if (a === none) { return [b, st] }
        const [n, s] = fresh(st)
        return [n, note(note(s, ['copy', a, n]), ['copy', b, n])]
    }
    /**
     * Where a binding that the body does not bind is read from: a node of
     * the module, a capture, by its number, nowhere (`null`: a function
     * that the lowering inlines), or `undefined` where nothing but the
     * body that binds it knows it. A capture that reads a function, a
     * binding of the module or another capture is read through; captures
     * of a group read each other in a cycle, so 64 at most.
     *
     * @type {(b: BindingId, k: number) => readonly ['outer' | 'take', number] | null | undefined}
     */
    const source = (b, k) => {
        const is = idAt(known, b)
        if (is === null) {
            const o = outer === null ? null : idAt(outer, b)
            return o === null ? undefined : ['outer', o]
        }
        if (is[0] === 'named') { return null }
        const [, number, v] = is
        const through = isRef(v) && k < 64 ? source(v[1], k + 1) : undefined
        return through === undefined ? ['take', number] : through
    }
    /** @type {(st: Reading, b: BindingId) => Read} */
    const read = (st, b) => {
        const here = idAt(st.env, b)
        if (here !== null) { return [here, st] }
        const from = source(b, 0)
        if (from === null || from === undefined) { return [none, st] }
        const [where, number] = from
        if (number < 0) { return [number, st] }
        const [n, s] = fresh(st)
        return [n, note(bound(s, b, n), [where, number, n])]
    }
    /** An entry of a literal, after those of `o`. @type {(o: Literal, e: Entry<Value>) => Literal} */
    const entry = (o, e) => {
        if (e[0] === '...') {
            const [n, s] = value(o.st, e[1])
            return { ...o, st: sink(s, n, 'spread'), exact: false }
        }
        if (typeof e[1] !== 'string') {
            const [k, s1] = value(o.st, e[1])
            const [n, s2] = value(s1, e[2])
            return { ...o, st: sink(sink(s2, n, 'computed-key'), k, 'operand'), exact: false }
        }
        const [n, s1] = value(o.st, e[2])
        const before = lookup(e[1], o.slots)
        // A name that the literal has twice has one field, of both values.
        const [slot, s2] = before === null ? [n, s1] : either(s1, before, n)
        return { st: s2, fields: { first: e[1], tail: o.fields }, kinds: { first: kindOf(e[2]), tail: o.kinds }, slots: replace(e[1], slot, o.slots), exact: o.exact }
    }
    /** The node of a value, and the state after it. @type {(st: Reading, v: Value) => Read} */
    const value = (st, v) => {
        if (!(v instanceof Array)) { return [plain, st] }
        switch (v[0]) {
            case 'ref': { return read(st, v[1]) }
            case 'object': {
                const o = v[1].reduce(entry, { st, fields: null, kinds: null, slots: null, exact: true })
                const [n, s] = fresh(o.st)
                const keys = array(o.fields)
                return [n, note(s, ['site', n, keys, array(o.kinds), keys.map(k => /** @type {Local} */ (lookup(k, o.slots))), o.exact, v[1]])]
            }
            case 'array': { return [plain, items(st, v[1], 'array-item')] }
            case '.': case '?.': {
                const [b, s1] = value(st, v[1])
                const [n, s2] = load(s1, b, v[2])
                return v.length === 3 ? [n, s2] : step(s2, v[3], n)
            }
            case '()': { return call(st, v[1], v[2]) }
            case '?.()': {
                const [c, s1] = value(st, v[1])
                const s2 = items(sink(s1, c, 'operand'), v[2], 'call-arg-unknown')
                return v.length === 3 ? [plain, s2] : step(s2, v[3], plain)
            }
            case '?:': {
                const [c, s1] = value(st, v[1])
                const [a, s2] = value(sink(s1, c, 'operand'), v[2])
                const [b, s3] = value(s2, v[3])
                return either(s3, a, b)
            }
            case '&&': case '||': case '??': {
                const [a, s1] = value(st, v[1])
                const [b, s2] = value(s1, v[2])
                return either(s2, a, b)
            }
            case '===': case '!==': {
                const [a, s1] = value(st, v[1])
                const [b, s2] = value(s1, v[2])
                return [plain, sink(sink(s2, a, 'identity-compare'), b, 'identity-compare')]
            }
            case ',': {
                let s = st
                let last = plain
                for (const x of v[1]) {
                    const [n, s1] = value(s, x)
                    last = n
                    s = s1
                }
                return [last, s]
            }
            case 'function': { return [plain, definition(st, v[1])] }
            case 'block': {
                const [[y = none], s] = block(st, v[1])
                return [y, s]
            }
            case 'if': {
                const [c, s1] = value(st, v[1])
                const [[a = none], s2] = block(sink(s1, c, 'operand'), v[2])
                const [[b = none], s3] = block(s2, v[3])
                return either(s3, a, b)
            }
            default: {
                // Every other operator reads its operands as values of `any` and gives no literal.
                let s = st
                for (const x of v.slice(1)) {
                    if (typeof x === 'object') {
                        const [n, s1] = value(s, /** @type {Value} */ (x))
                        s = sink(s1, n, 'operand')
                    }
                }
                return [plain, s]
            }
        }
    }
    /** A read of the field `k` of what `b` holds. @type {(st: Reading, b: Local, k: Key<Value>) => Read} */
    const load = (st, b, k) => {
        if (typeof k === 'string' || typeof k === 'number') {
            if (b < 0) { return [b, st] }
            const [n, s] = fresh(st)
            return [n, note(s, ['load', b, `${k}`, n])]
        }
        const [kn, s1] = value(st, k[1])
        const s2 = sink(sink(s1, kn, 'operand'), b, 'computed-read')
        if (b < 0) { return [b, s2] }
        const [n, s] = fresh(s2)
        return [n, note(s, ['load', b, null, n])]
    }
    /** A step of a continued member read, of what `base` holds. @type {(st: Reading, s: Step<Value>, base: Local) => Read} */
    const step = (st, s, base) => {
        if (s[0] === '|.') {
            const [n, s1] = load(st, base, s[1])
            return s.length === 2 ? [n, s1] : step(s1, s[2], n)
        }
        const s1 = sink(items(st, s[1], 'call-arg-unknown'), base, 'operand')
        return s.length === 2 ? [plain, s1] : step(s1, s[2], plain)
    }
    /** The items of an array, or the arguments of a call that is a boundary: each a sink. @type {(st: Reading, vs: readonly Item<Value>[], code: string) => Reading} */
    const items = (st, vs, code) => {
        let s = st
        for (const x of vs) {
            const spread = x instanceof Array && x[0] === '...'
            const [n, s1] = value(s, /** @type {Value} */ (spread ? x[1] : x))
            s = sink(s1, n, spread ? 'spread' : code)
        }
        return s
    }
    /** @type {(st: Reading, callee: Value, args: readonly Item<Value>[]) => Read} */
    const call = (st, callee, args) => {
        const literal = callee instanceof Array && callee[0] === 'function'
        const f = literal ? callee[1] : callee instanceof Array && callee[0] === 'ref' ? idAt(named, root(callee[1])) : null
        if (f !== null && (literal || inlined(f)) && f.self === null && f.group === undefined && !args.some(x => x instanceof Array && x[0] === '...')) {
            const asValue = !literal && callee instanceof Array && callee[0] === 'ref' && valued(callee[1])
            let s = st
            /** @type {Chain<Local>} */
            let given = null
            for (const x of args) {
                const [n, s1] = value(s, /** @type {Value} */ (x))
                s = asValue ? sink(s1, n, 'call-arg-boundary') : s1
                given = { first: n, tail: given }
            }
            const all = array(given)
            // An argument that a rest parameter takes is an item of an array.
            const s1 = f.rest === null ? s : all.slice(f.parameters.length).reduce((t, n) => sink(t, n, 'array-item'), s)
            // A function literal called where it stands captures what it reads here.
            const s2 = literal ? captures(s1, f, false) : s1
            const [n, s3] = fresh(s2)
            return [n, { ...note(s3, ['call', s3.calls, keyOf(f), f.parameters.map((_, i) => all[Number(i)] ?? plain), n]), calls: s3.calls + 1 }]
        }
        const [c, s1] = f !== null ? [none, st] : value(st, callee)
        return [plain, items(sink(s1, c, 'operand'), args, f !== null ? 'call-arg-boundary' : 'call-arg-unknown')]
    }
    /** What a block yields, nothing where it leaves otherwise, and the state after it. @type {(st: Reading, b: Block) => readonly [readonly Local[], Reading]} */
    const block = (st, b) => {
        let s = st
        for (const x of b.statements) { s = statement(s, x) }
        const e = b.exit
        switch (e[0]) {
            case 'yield': {
                let ns = null
                for (const x of e[1]) {
                    const [n, s1] = value(s, x)
                    s = s1
                    ns = { first: n, tail: ns }
                }
                return [array(ns), s]
            }
            case 'return': {
                const [n, s1] = value(s, e[2])
                return [[], note(s1, ['return', n])]
            }
            case 'continue': case 'break': {
                let k = 0
                for (const x of e[2]) {
                    const [n, s1] = value(s, x)
                    s = note(s1, ['jump', `${e[0] === 'continue' ? 'p' : 'r'}${e[1].index}.${k}`, n])
                    k = k + 1
                }
                return [[], s]
            }
            case 'throw': {
                const [n, s1] = value(s, e[1])
                return [[], sink(s1, n, 'throw')]
            }
            default: { return [[], loop(s, e[1])] }
        }
    }
    /** A loop: its parameters from their first values and each `continue`, its results from each `break`. @type {(st: Reading, l: Loop) => Reading} */
    const loop = (st, l) => {
        let s = st
        let first = null
        for (const x of l.initial) {
            const [n, s1] = value(s, x)
            s = s1
            first = { first: n, tail: first }
        }
        const initial = array(first)
        let k = 0
        for (const b of l.parameters) {
            const [n, s1] = fresh(s)
            const i = initial[Number(k)]
            s = note(bound(i === undefined ? s1 : note(s1, ['copy', i, n]), b, n), ['target', `p${l.target.index}.${k}`, n])
            k = k + 1
        }
        k = 0
        for (const b of l.results) {
            const [n, s1] = fresh(s)
            s = note(bound(s1, b, n), ['target', `r${l.target.index}.${k}`, n])
            k = k + 1
        }
        const folded = l.fold === undefined ? s : bound(bound(s, l.fold.item, plain), l.fold.active, plain)
        const [, after] = block(folded, l.body)
        return after
    }
    /** @type {(st: Reading, s: Statement) => Reading} */
    const statement = (st, s) => {
        switch (s[0]) {
            case 'define': {
                const v = s[2]
                if (v instanceof Array && v[0] === 'function') { return definition(st, v[1]) }
                const [n, s1] = value(st, v)
                return bound(s1, s[1], n)
            }
            case 'block': {
                const [ys, s1] = block(st, s[2])
                return s[1].reduce((t, b, k) => bound(t, b, ys[Number(k)] ?? none), s1)
            }
            case 'if': {
                const [c, s1] = value(st, s[2])
                const [a, s2] = block(sink(s1, c, 'operand'), s[3])
                const [b, s3] = block(s2, s[4])
                return s[1].reduce((t, x, k) => {
                    const [n, t1] = either(t, a[Number(k)] ?? none, b[Number(k)] ?? none)
                    return bound(t1, x, n)
                }, s3)
            }
            default: { return loop(st, s[1]) }
        }
    }
    /**
     * The captures of a function where it is defined: each given to its
     * capture, unless who reads it finds it without that, and, where the
     * function is a value (`boundary`), a slot of its frame, of `any`,
     * unless it is a binding that the module defines.
     *
     * @type {(st: Reading, f: FastFunction, boundary: boolean) => Reading}
     */
    const captures = (st, f, boundary) => {
        let s = st
        for (const { binding, value: v } of f.captures) {
            const constant = isRef(v) && idAt(defined, v[1]) !== null
            const given = !isRef(v) || (!constant && idAt(known, v[1]) === null)
            const framed = boundary && !constant
            if (given || framed) {
                const [n, s1] = value(s, v)
                const s2 = given ? note(s1, ['give', n, /** @type {readonly ['capture', number, Value]} */ (idAt(known, binding))[1]]) : s1
                s = framed ? sink(s2, n, 'frame') : s2
            }
        }
        return s
    }
    /** A function where it is defined: its captures, and, where the lowering does not inline it, a demand for its body. @type {(st: Reading, f: FastFunction) => Reading} */
    const definition = (st, f) => {
        const boundary = !inlined(f)
        const s = captures(st, f, boundary)
        return boundary ? note(s, ['demand', keyOf(f)]) : s
    }
    return { inlined, value, block, statement, sink, bound }
}

/** The state of a body that has read nothing, with `n` nodes. @type {(n: number) => Reading} */
const start = n => ({ n, env: null, facts: null, calls: 0 })

/** The body of a module's own statements, whose exports are of `any`. @type {(names: Names, module: Block) => Body} */
export const moduleBody = (names, module) => {
    const { value, block, statement, sink } = reader(names, null)
    const e = module.exit
    const exports = e[0] === 'yield' && e[1].length === 1 && e[1][0] instanceof Array && e[1][0][0] === 'object' ? e[1][0][1] : null
    if (exports === null) {
        const [, read] = block(start(0), module)
        return bodyOf(read, false)
    }
    const s = module.statements.reduce(statement, start(0))
    return bodyOf(exports.reduce((t, x) => {
        const [n, t1] = value(t, x[0] === '...' ? x[1] : x[2])
        return sink(t1, n, 'module-export')
    }, s), false)
}

/**
 * The body of each function of a module, over the module's own: the first
 * nodes of a function that the lowering inlines are its parameters, and
 * the parameters of one that it does not are unknown.
 *
 * @type {(names: Names, outer: ById<Local>) => (f: FastFunction) => Body}
 */
export const functionBody = (names, outer) => {
    const { inlined, block, bound } = reader(names, outer)
    return f => {
        const boundary = !inlined(f)
        const given = f.parameters.reduce((s, b, k) => bound(s, b, boundary ? plain : k), start(boundary ? 0 : f.parameters.length))
        const rest = f.rest === null ? given : bound(given, f.rest, plain)
        const self = f.self === null ? rest : bound(rest, f.self, plain)
        const [[n], s] = block(self, f.body)
        return bodyOf(n === undefined ? s : { ...s, facts: { first: ['return', n], tail: s.facts } }, boundary)
    }
}

/** The body of the frame of the captures: its nodes are the captures, and no fact tells of them. @type {Body} */
const noBody = { count: 0, nodes: empty, result: none, sites: [], calls: [], takes: [], outers: [], demands: [], tops: [], givenTops: [], env: null }

// ── the solver ────────────────────────────────────────────────────────────────

/** The number of `⊤`, after every literal's. @type {number} */
const top = 0x3fff_ffff

/** @type {readonly number[]} */
const justTop = [top]

/** @type {readonly never[]} */
const nothing = []

/** @type {(a: readonly number[], b: readonly number[]) => readonly number[]} */
const union = (a, b) => a.length === 0 ? b : sortedUnion(cmp)(a)(b)

/** The values of `xs` that `old` does not hold: both are sorted. @type {<T extends number | string>(old: readonly T[], xs: readonly T[]) => readonly T[]} */
const newIn = (old, xs) => {
    if (old.length === 0) { return xs }
    let found = null
    let i = 0
    for (const x of xs) {
        while (i < old.length && old[Number(i)] < x) { i = i + 1 }
        if (i >= old.length || old[Number(i)] !== x) { found = { first: x, tail: found } }
    }
    return found === null ? nothing : array(found)
}

/** `xs` added to what the node `local` of `frame` holds, and the node queued where it grew. @type {(st: State, frame: Frame, local: number, xs: readonly number[]) => State} */
const add = (st, frame, local, xs) => {
    const n = frame.base + local
    const node = at(n, st.nodes)
    if (node === null) {
        return { nodes: set(n, { frame, local, to: null, holds: xs, fresh: xs }, st.nodes), next: { first: n, tail: st.next }, all: { first: n, tail: st.all } }
    }
    const more = newIn(node.holds, xs)
    return more.length === 0 ? st : {
        nodes: set(n, { frame, local, to: node.to, holds: union(node.holds, more), fresh: union(node.fresh, more) }, st.nodes),
        next: node.fresh.length === 0 ? { first: n, tail: st.next } : st.next,
        all: st.all,
    }
}

/** What a node of one frame holds goes to a node of another, from now on. @type {(st: State, frame: Frame, local: number, toFrame: Frame, toLocal: number) => State} */
const edge = (st, frame, local, toFrame, toLocal) => {
    const n = frame.base + local
    const node = at(n, st.nodes)
    const to = { frame: toFrame, local: toLocal, tail: node === null ? null : node.to }
    return node === null
        ? { nodes: set(n, { frame, local, to, holds: nothing, fresh: nothing }, st.nodes), next: st.next, all: { first: n, tail: st.all } }
        : add({ nodes: set(n, { frame, local, to, holds: node.holds, fresh: node.fresh }, st.nodes), next: st.next, all: st.all }, toFrame, toLocal, node.holds)
}

/** The context of a call at `path` from `ctx`: its last `depth` calls. @type {(depth: number, ctx: string, path: string) => string} */
const calledFrom = (depth, ctx, path) => depth === 0 ? '' : depth === 1 ? path
    : [...(ctx === '' ? [] : ctx.split('|')), path].slice(-depth).join('|')

/** The frame of a function in a context: a new one where the world has none, whose body is read where no frame has it yet. @type {(w: World, bodyOf: (f: FastFunction) => Body, names: Names, key: string, ctx: string) => readonly [Frame, World]} */
const instance = (w, bodyOf, names, key, ctx) => {
    const id = `${key}@${ctx}`
    const known = lookup(id, w.instances)
    if (known !== null) { return [known, w] }
    const read = lookup(key, w.bodies)
    const body = read ?? bodyOf(/** @type {FastFunction} */ (lookup(key, names.functions)))
    const frame = { no: w.count, base: w.base, body, ctx, key }
    return [frame, {
        count: w.count + 1,
        base: w.base + body.count,
        instances: replace(id, frame, w.instances),
        bodies: read === null ? replace(key, body, w.bodies) : w.bodies,
        pending: { first: frame, tail: w.pending },
    }]
}

/** A call of `frame` and the frame that it calls: a missing or unknown argument, and the result. @type {(st: State, frame: Frame, child: Frame, given: readonly Local[], n: number) => State} */
const linked = (st, frame, child, given, n) => {
    const s = given.reduce((t, a, p) => a === plain ? add(t, child, p, justTop) : t, st)
    const r = child.body.result
    return r === plain ? add(s, frame, n, justTop) : r >= 0 ? edge(s, child, r, frame, n) : s
}

/** One load of the field `key` (`null`: computed) of the values `here` into the node `dst` of `frame`. @type {(st: State, sites: readonly Site[], frame: Frame, here: readonly number[], key: string | null, dst: number) => State} */
const loaded = (st, sites, frame, here, key, dst) => {
    let t = st
    for (const x of here) {
        if (x === top) { t = add(t, frame, dst, justTop) } else {
            const [of, keys, , slots] = sites[Number(x)]
            const i = key === null ? -1 : keys.indexOf(key)
            const unknown = i < 0 ? add(t, frame, dst, justTop) : t
            t = (key === null ? slots : i < 0 ? nothing : [slots[Number(i)]]).reduce(
                (u, s) => s === plain ? add(u, frame, dst, justTop) : s >= 0 ? edge(u, of, s, frame, dst) : u, unknown)
        }
    }
    return t
}

/** The bindings that a module exports by name. @type {(module: Block) => readonly BindingId[]} */
const exportsOf = ({ exit }) => {
    const v = exit[0] === 'yield' ? exit[1][0] : undefined
    const entries = v instanceof Array && v[0] === 'object' ? v[1] : []
    return entries.flatMap(x => x[0] === ':' && x[2] instanceof Array && x[2][0] === 'ref' ? [x[2][1]] : [])
}

/**
 * What each node of each frame holds, to a fixpoint: the frames that the
 * module's body reaches, by its calls of what the lowering inlines, each
 * in its context, and by its demands; then a worklist in rounds. A run
 * past `budget` steps stops, and says so.
 *
 * @type {(module: Block, depth: number, budget: number) => Solved}
 */
export const solve = (module, depth, budget) => {
    const names = namesOf(module, exportsOf(module))
    const own = moduleBody(names, module)
    const bodyOf = functionBody(names, own.env)
    // The captures are the first nodes, each by its number, of a frame with no body.
    /** @type {Frame} */
    const shared = { no: 0, base: 0, body: noBody, ctx: '', key: '' }
    /** @type {Frame} */
    const first = { no: 1, base: names.captures, body: own, ctx: '', key: 'm' }
    /** @type {World} */
    let w = { count: 2, base: names.captures + own.count, instances: null, bodies: null, pending: { first, tail: null } }
    /** @type {State} */
    let st = { nodes: empty, next: null, all: null }
    /** @type {Chain<Site>} */
    let found = null
    let count = 0
    /** The frames that each frame calls, by its number, in the order of its calls. @type {IndexMap<readonly Frame[]>} */
    let calls = empty
    while (w.pending !== null) {
        const frame = w.pending.first
        const { body } = frame
        w = { ...w, pending: w.pending.tail }
        /** @type {Chain<Frame>} */
        let children = null
        for (const [, i, key, given, n] of body.calls) {
            const [child, w1] = instance(w, bodyOf, names, key, calledFrom(depth, frame.ctx, `${frame.key}:${i}`))
            w = w1
            children = { first: child, tail: children }
            st = linked(st, frame, child, given, n)
        }
        calls = set(frame.no, array(children), calls)
        for (const key of body.demands) {
            const [, w1] = instance(w, bodyOf, names, key, '')
            w = w1
        }
        for (const [, n, keys, kinds, slots, exact, entries] of body.sites) {
            found = { first: [frame, keys, kinds, slots, exact, entries], tail: found }
            st = add(st, frame, n, [count])
            count = count + 1
        }
        for (const n of body.tops) { st = add(st, frame, n, justTop) }
        for (const k of body.givenTops) { st = add(st, shared, k, justTop) }
        for (const [k, n] of body.takes) { st = edge(st, shared, k, frame, n) }
        for (const [o, n] of body.outers) { st = edge(st, first, o, frame, n) }
    }
    const sites = array(found)
    let steps = 0
    while (st.next !== null && steps <= budget) {
        const work = array(st.next)
        st = { nodes: st.nodes, next: null, all: st.all }
        steps = steps + work.length
        for (const n of work) {
            const node = /** @type {FrameNode} */ (at(n, st.nodes))
            const { frame, local, fresh: here } = node
            st = { nodes: set(n, { frame, local, to: node.to, holds: node.holds, fresh: nothing }, st.nodes), next: st.next, all: st.all }
            const own = at(local, frame.body.nodes)
            if (own !== null) {
                let loads = own.loads
                while (loads !== null) {
                    const [key, dst] = loads.first
                    st = loaded(st, sites, frame, here, key, dst)
                    loads = loads.tail
                }
                let to = own.to
                while (to !== null) {
                    st = add(st, frame, to.first, here)
                    to = to.tail
                }
                let args = own.args
                while (args !== null) {
                    const [call, parameter] = args.first
                    st = add(st, /** @type {readonly Frame[]} */ (at(frame.no, calls))[Number(call)], parameter, here)
                    args = args.tail
                }
                let gives = own.gives
                while (gives !== null) {
                    st = add(st, shared, gives.first, here)
                    gives = gives.tail
                }
            }
            let to = node.to
            while (to !== null) {
                st = add(st, to.frame, to.local, here)
                to = to.tail
            }
        }
    }
    return { sites, nodes: st.nodes, all: st.all, steps, exhausted: st.next !== null }
}

// ── the decisions ─────────────────────────────────────────────────────────────

/** How deep the fields that hold literals are followed: a deeper nest is incompatible. @type {number} */
const nestLimit = 4

/**
 * The literals, by their numbers, that must be objects of `any`: those
 * that reach a sink, or a node that holds something unknown too or
 * literals that no one product type holds; then, to a fixpoint, what a
 * field of an object holds, and every literal that shares a node, or a
 * field of compatible literals, with an object. `relaxed` as D1 has it.
 *
 * @type {(solved: Solved, held: readonly (readonly number[])[], sunk: Chain<readonly number[]>, relaxed: boolean) => IndexMap<boolean>}
 */
const objects = ({ sites, nodes }, held, sunk, relaxed) => {
    const count = sites.length
    /** What the field `i` of a literal holds. @type {(site: number, i: number) => readonly number[]} */
    const fieldOf = (site, i) => {
        const [frame, , , slots] = sites[Number(site)]
        const s = slots[Number(i)]
        return s === plain ? justTop : s < 0 ? nothing : at(frame.base + s, nodes)?.holds ?? nothing
    }
    /** Whether two literals may share one product type: 0 no, 1 yes, 2 only past the nest limit. @type {(a: number, b: number, depth: number) => 0 | 1 | 2} */
    const sharing = (a, b, depth) => {
        if (b >= count) { return 0 }
        const [, namesA, kindsA, , exactA] = sites[Number(a)]
        const [, namesB, kindsB, , exactB] = sites[Number(b)]
        if (!exactA || !exactB || namesA.length !== namesB.length) { return 0 }
        let deep = false
        let i = 0
        for (const k of namesA) {
            const ka = kindsA[Number(i)]
            const kb = kindsB[Number(i)]
            if (k !== namesB[Number(i)]) { return 0 }
            // A field of a kind that a literal does not show shares a type only where neither holds a literal.
            const unknown = ka !== 'site' && kb !== 'site' && (ka === 'unknown' || kb === 'unknown')
            if (unknown ? !relaxed : ka !== kb) { return 0 }
            const inner = unknown || (ka === 'site' && depth < nestLimit) ? union(fieldOf(a, i), fieldOf(b, i)) : nothing
            if (unknown) {
                if (!inner.every(s => s >= count)) { return 0 }
            } else {
                const [one] = inner
                for (const x of inner) {
                    const r = sharing(one, x, depth + 1)
                    if (r === 0) { return 0 }
                    deep = deep || r === 2
                }
                deep = deep || (ka === 'site' && depth >= nestLimit)
            }
            i = i + 1
        }
        return deep ? 2 : 1
    }
    /** @type {(ss: readonly number[]) => boolean} */
    const compatible = ss => ss.every(s => sharing(ss[0], s, 0) === 1)
    // The groups: the literals of a node, and of each field of compatible ones that holds literals.
    /** @type {IndexMap<readonly number[]>} */
    let groups = empty
    let groupCount = 0
    /** The groups that each literal is of. @type {IndexMap<Chain<number>>} */
    let groupsWith = empty
    let found = sunk
    /** @type {Pending} */
    let pending = null
    for (const ss of held) {
        if (ss.length > 1) { pending = { ss, depth: 0, tail: pending } }
    }
    while (pending !== null) {
        const { ss, depth, tail } = pending
        pending = tail
        for (const s of ss) { groupsWith = set(s, { first: groupCount, tail: at(s, groupsWith) }, groupsWith) }
        groups = set(groupCount, ss, groups)
        groupCount = groupCount + 1
        const shared = compatible(ss)
        if (depth === 0 && !shared) { found = { first: ss, tail: found } }
        const inners = depth >= nestLimit || !shared ? nothing : sites[Number(ss[0])][2].flatMap((k, i) => {
            const inner = k !== 'site' ? nothing : ss.reduce((u, s) => union(u, fieldOf(s, i).filter(x => x < count)), /** @type {readonly number[]} */ (nothing))
            return inner.length > 1 ? [inner] : []
        })
        for (const inner of inners) { pending = { ss: inner, depth: depth + 1, tail: pending } }
    }
    /** @type {IndexMap<boolean>} */
    let made = empty
    /** @type {IndexMap<boolean>} */
    let joined = empty
    while (found !== null) {
        const now = found.first
        found = found.tail
        for (const s of now) {
            if (at(s, made) === null) {
                made = set(s, true, made)
                let i = 0
                for (const _ of sites[Number(s)][1]) {
                    found = { first: fieldOf(s, i).filter(x => x < count), tail: found }
                    i = i + 1
                }
                let of = at(s, groupsWith)
                while (of !== null) {
                    if (at(of.first, joined) === null) {
                        joined = set(of.first, true, joined)
                        found = { first: /** @type {readonly number[]} */ (at(of.first, groups)), tail: found }
                    }
                    of = of.tail
                }
            }
        }
    }
    return made
}

/** The default length of the call strings: one inlined call (k = 1). @type {number} */
export const defaultDepth = 1

/** The default number of steps that the solver may take before every literal of the module is made an object. @type {number} */
export const defaultBudget = 50_000_000

/**
 * D1's representation of each object literal of a module, `of` and
 * `relaxed` by a literal's entries, and what was counted.
 *
 * @type {(module: Block, depth?: number, budget?: number) => Represented}
 */
export const represent = (module, depth = defaultDepth, budget = defaultBudget) => {
    const solved = solve(module, depth, budget)
    const { sites, nodes, exhausted } = solved
    const count = sites.length
    // The literals of each node that holds any, and those of them that reach a sink or are held with something unknown.
    /** @type {Chain<readonly number[]>} */
    let held = null
    /** @type {Chain<readonly number[]>} */
    let sunk = null
    let all = solved.all
    while (all !== null) {
        const { frame, local, holds } = /** @type {FrameNode} */ (at(all.first, nodes))
        all = all.tail
        if (holds.length > 0 && holds[0] < count) {
            const mixed = holds[Number(holds.length - 1)] === top
            const ss = mixed ? holds.slice(0, -1) : holds
            held = { first: ss, tail: held }
            const own = at(local, frame.body.nodes)
            if (mixed || (own !== null && own.sunk !== null)) { sunk = { first: ss, tail: sunk } }
        }
    }
    const literals = array(held)
    const seeds = sunk
    /** Each literal's representation of one way to decide, by its entries, and how many are objects. @type {(relaxed: boolean) => readonly [Of, number, number]} */
    const decided = relaxed => {
        const made = exhausted ? null : objects(solved, literals, seeds, relaxed)
        let byEntries = emptyRefMap
        let s = 0
        for (const [, , , , , entries] of sites) {
            const object = made === null || at(s, made) !== null || byEntries(entries)[0] === 'object'
            byEntries = byEntries(entries, object ? 'object' : 'product')[1]
            s = s + 1
        }
        let seen = emptyRefMap
        let distinct = 0
        let made1 = 0
        for (const [, , , , , entries] of sites) {
            const [before, next] = seen(entries, true)
            seen = next
            distinct = before === undefined ? distinct + 1 : distinct
            made1 = before === undefined && byEntries(entries)[0] === 'object' ? made1 + 1 : made1
        }
        const answers = byEntries
        return [entries => answers(entries)[0] === 'product' ? 'product' : 'object', distinct, made1]
    }
    const [of, literalCount, objectCount] = decided(false)
    const [relaxed, , relaxedObjects] = decided(true)
    return {
        of,
        relaxed,
        stats: { sites: count, literals: literalCount, objects: objectCount, products: literalCount - objectCount, relaxedObjects, exhausted, steps: solved.steps },
    }
}
