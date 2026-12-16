/**
 * D1 in shadow mode: a value-flow analysis of normalized FAST that decides,
 * for each object literal (an allocation site), whether a program may keep
 * it an IR product, which has no identity, or must make it an object of
 * `any` once, where the literal stands. It changes no lowering: it only
 * reports, next to what the lowering does
 * ([the design](../../../../doc/sasha-gil/ir/d1-shadow.md)).
 *
 * The analysis is an inclusion-based points-to analysis, field-sensitive
 * over the sites' fields and context-insensitive (k = 0): a function that
 * the lowering inlines has one set of parameter and result nodes for all
 * its calls. A function that it does not inline (an export, a function
 * that calls itself, a member of a group, a function used as a value) is
 * a boundary of `any`: what it is given and what it gives are sinks and
 * unknown values. Every unknown value is `⊤`, which never justifies a
 * product.
 *
 * @module
 *
 * @import { BindingId, Block, Entry, Function as FastFunction, Item, Key, Loop, Step, Value } from '../../../js/ast/types.ts'
 * @import { OrderedMap } from '../../../types/ordered_map/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Fact, Kind, Reason, Report, SiteReport, Solved } from './types.ts'
 */

import { at, entries as mapEntries, setReplace } from '../../../types/ordered_map/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { union as sortedUnion } from '../../../types/sorted_set/module.f.js'
import { cmp } from '../../../types/string/module.f.js'

/** The value that stands for everything the analysis does not know: no site ever justifies a product through it. */
export const top = '⊤'

/** The node of every value that is not a site: a primitive, an unknown call's result, a parameter given by the host. */
export const otherNode = '#other'

/** The key of a function of FAST, stable over runs: its target, and its member in a group. @type {(f: FastFunction) => string} */
export const functionKey = f => `f${f.target.index}${f.target.member === undefined ? '' : `.${f.target.member}`}`

/** The node of a field slot of a site. @type {(site: string, key: string) => string} */
export const slotOf = (site, key) => `${site}.${key}`

/** The node of a binding. @type {(b: BindingId) => string} */
const bindingNode = b => `b${b}`

/** The result node of a function that the lowering inlines. @type {(f: string) => string} */
const resultNode = f => `${f}.result`

/** The kind of a field's value that a site's literal shows, or `unknown`. @type {(v: Value) => Kind} */
const kindOf = v => typeof v === 'number' ? 'number'
    : typeof v === 'string' ? 'string'
    : typeof v === 'boolean' ? 'boolean'
    : typeof v === 'bigint' ? 'bigint'
    : v === null ? 'null'
    : v === undefined ? 'undefined'
    : v instanceof Array && v[0] === 'object' ? 'site'
    : 'unknown'

/** Every `[k, v]` of a value of FAST that is an object or an array, own properties in order. @type {(x: unknown) => readonly unknown[]} */
const childrenOf = x => x instanceof Array ? x : typeof x === 'object' && x !== null ? Object.values(x) : []

/**
 * Whether `x` is a node of FAST of `tag`, not a list of items that starts
 * with a string equal to it: the pre-passes walk FAST generically.
 *
 * @type {(x: unknown, tag: 'function' | 'ref' | 'define' | '()') => boolean}
 */
const isNode = (x, tag) => {
    if (!(x instanceof Array) || x[0] !== tag) { return false }
    switch (tag) {
        case 'function': { return x.length === 2 && typeof x[1] === 'object' && x[1] !== null && 'target' in x[1] }
        case 'ref': { return x.length === 2 && typeof x[1] === 'number' }
        case 'define': { return x.length === 4 && typeof x[1] === 'number' }
        default: { return x.length === 3 && x[2] instanceof Array }
    }
}

/** Whether `x` is a capture whose value reads a binding: an alias of it. @type {(x: unknown) => boolean} */
const isCapture = x => typeof x === 'object' && x !== null && !(x instanceof Array) && 'binding' in x && 'value' in x && isNode(x.value, 'ref')

/**
 * The bindings of the module that a function value defines, each with its
 * function, and the captures that read one, each an alias of it: the
 * names under which a call reaches a function of FAST.
 *
 * @type {(root: unknown) => readonly (readonly [BindingId, FastFunction])[]}
 */
const definedFunctions = root => {
    /** @type {(x: any) => readonly (readonly [BindingId, FastFunction])[]} */
    const walk = x => {
        if (isNode(x, 'define') && isNode(x[2], 'function')) {
            return [/** @type {const} */ ([/** @type {BindingId} */ (x[1]), /** @type {FastFunction} */ (x[2][1])]), ...walk(x[2][1])]
        }
        return childrenOf(x).flatMap(walk)
    }
    return walk(root)
}

/**
 * The aliases of bindings: a capture's binding reads the binding its value
 * reads, and a `define` of a `ref` reads the binding it names.
 *
 * @type {(root: unknown) => readonly (readonly [BindingId, BindingId])[]}
 */
const aliasesIn = root => {
    /** @type {(x: any) => readonly (readonly [BindingId, BindingId])[]} */
    const walk = x => {
        const own = isNode(x, 'define') && isNode(x[2], 'ref') ? [/** @type {const} */ ([/** @type {BindingId} */ (x[1]), /** @type {BindingId} */ (x[2][1])])]
            : isCapture(x) ? [/** @type {const} */ ([x.binding, /** @type {BindingId} */ (x.value[1])])]
                : []
        return [...own, ...childrenOf(x).flatMap(walk)]
    }
    return walk(root)
}

/**
 * Every read of a binding that is not the callee of a call: a function
 * whose binding is read so is used as a value, and the lowering makes it a
 * function of `any`. A capture's value and a `define` of a `ref` are
 * aliases, not reads.
 *
 * @type {(root: unknown) => readonly BindingId[]}
 */
const valueReads = root => {
    /** @type {(x: unknown, callee: boolean) => readonly BindingId[]} */
    const walk = (x, callee) => {
        if (x instanceof Array) {
            if (isNode(x, 'ref')) { return callee ? [] : [/** @type {BindingId} */ (x[1])] }
            if (isNode(x, '()')) { return [...walk(x[1], true), ...walk(x[2], false)] }
            if (isNode(x, 'define') && isNode(x[2], 'ref')) { return [] }
            return x.flatMap(y => walk(y, false))
        }
        if (typeof x === 'object' && x !== null) {
            if (isCapture(x)) { return [] }
            return Object.values(x).flatMap(y => walk(y, false))
        }
        return []
    }
    return walk(root, false)
}

/**
 * Each function of FAST that is a value where it stands, not a `define`:
 * an argument, an item, a field, a result.
 *
 * @type {(root: unknown) => readonly FastFunction[]}
 */
const anonymousValues = root => {
    /** @type {(x: unknown, defined: boolean, callee: boolean) => readonly FastFunction[]} */
    const walk = (x, defined, callee) => {
        if (x instanceof Array) {
            if (isNode(x, 'function')) {
                const f = /** @type {FastFunction} */ (x[1])
                return [...(defined || callee ? [] : [f]), ...walk(f, false, false)]
            }
            if (isNode(x, 'define')) { return walk(x[2], true, false) }
            if (isNode(x, '()')) { return [...walk(x[1], false, true), ...walk(x[2], false, false)] }
            return x.flatMap(y => walk(y, false, false))
        }
        return typeof x === 'object' && x !== null ? Object.values(x).flatMap(y => walk(y, false, false)) : []
    }
    return walk(root, false, false)
}

/**
 * The facts of a module of normalized FAST: the sites, the copies of
 * values from node to node, the reads of fields, and the sinks, where a
 * value must be one of `any`. `exported` are the bindings that the module
 * exports.
 *
 * @type {(module: Block, exported: readonly BindingId[]) => readonly Fact[]}
 */
export const factsOf = (module, exported) => {
    const defined = definedFunctions(module)
    /** @type {(xs: readonly (readonly [string, unknown])[]) => OrderedMap<unknown>} */
    const mapOf = xs => xs.reduce((m, [k, v]) => setReplace(k)(v)(m), /** @type {OrderedMap<unknown>} */ (null))
    const aliases = /** @type {OrderedMap<BindingId>} */ (mapOf(aliasesIn(module).map(([a, b]) => /** @type {const} */ ([`${a}`, b]))))
    /** The binding that `b` names, through its aliases. @type {(b: BindingId) => BindingId} */
    const root = b => {
        let x = b
        let k = 0
        while (k < 64) {
            const next = at(`${x}`)(aliases)
            if (next === null) { return x }
            x = next
            k = k + 1
        }
        return x
    }
    const reads = mapOf(valueReads(module).map(b => /** @type {const} */ ([`${root(b)}`, true])))
    const anonymous = mapOf(anonymousValues(module).map(f => /** @type {const} */ ([functionKey(f), true])))
    const exportedSet = mapOf(exported.map(b => /** @type {const} */ ([`${b}`, true])))
    const functions = /** @type {OrderedMap<FastFunction>} */ (mapOf(defined.map(([b, f]) => /** @type {const} */ ([`${b}`, f]))))
    /** Whether a function's binding is exported or read as a value. @type {OrderedMap<unknown>} */
    const escaping = mapOf(defined.flatMap(([b, f]) => at(`${b}`)(exportedSet) !== null || at(`${b}`)(reads) !== null ? [/** @type {const} */ ([functionKey(f), true])] : []))
    /** The bindings that the module defines: the lowering reads each as a constant, never from a frame. */
    const moduleBindings = mapOf(module.statements.flatMap(x => x[0] === 'define' ? [/** @type {const} */ ([`${x[1]}`, true])] : []))
    /** The function of FAST that a binding names, through its aliases. @type {(b: BindingId) => FastFunction | null} */
    const functionNamed = b => at(`${root(b)}`)(functions)
    /** Whether the lowering inlines each call of `f`: it calls no one of its own, is in no group, is no export and no value. @type {(f: FastFunction) => boolean} */
    const inlined = f => f.self === null && f.group === undefined && at(functionKey(f))(anonymous) === null && at(functionKey(f))(escaping) === null

    /** A copy of `from` into `to`. @type {(from: string, to: string) => Fact} */
    const copy = (from, to) => ['copy', from, to]
    /** A sink at `node`. @type {(node: string, code: Reason, label: string) => Fact} */
    const sink = (node, code, label) => ['sink', node, code, label]

    /**
     * The facts of a value at `path`, and the node that holds it. `fn` is
     * the key of the function that the value is in.
     *
     * @type {(v: Value, path: string, fn: string) => readonly [string, readonly Fact[]]}
     */
    const value = (v, path, fn) => {
        if (!(v instanceof Array)) { return [otherNode, []] }
        switch (v[0]) {
            case 'ref': { return [bindingNode(v[1]), []] }
            case 'object': {
                const entries = /** @type {readonly Entry<Value>[]} */ (v[1])
                const named = entries.flatMap(e => e[0] === ':' && typeof e[1] === 'string' ? [/** @type {const} */ ([e[1], e[2]])] : [])
                const site = path
                const parts = entries.map((e, k) => {
                    if (e[0] === '...') {
                        const [n, fs] = value(e[1], `${path}.${k}`, fn)
                        return [...fs, sink(n, 'spread', `${site}: a spread into its literal`)]
                    }
                    const [kn, kfs] = typeof e[1] === 'string' ? [null, []] : value(e[1], `${path}.${k}k`, fn)
                    const [n, fs] = value(e[2], `${path}.${k}`, fn)
                    return typeof e[1] === 'string'
                        ? [...fs, copy(n, slotOf(site, e[1]))]
                        : [...kfs, ...fs, sink(n, 'computed-key', `${site}: a value under a computed key`), ...(kn === null ? [] : [sink(kn, 'operand', `${site}: a computed key`)])]
                })
                const exact = named.length === entries.length
                return [site, [
                    ['site', site, fn, named.map(([k]) => k), named.map(([, x]) => kindOf(x)), exact, entries],
                    ...parts.flat(),
                ]]
            }
            case 'array': { return items(/** @type {readonly Item<Value>[]} */ (v[1]), path, fn, 'array-item', `${path}: an item of an array`, true) }
            case '.': case '?.': {
                const [b, bfs] = value(v[1], `${path}.r`, fn)
                const [k, kfs] = key(/** @type {Key<Value>} */ (v[2]), `${path}.k`, fn)
                // A product has no field that a key known only when the program runs selects: its base is an object.
                const read = /** @type {readonly Fact[]} */ ([['load', b, k, path], ...(k === null ? [sink(b, 'computed-read', `${path}: a read of a computed key`)] : [])])
                if (v.length === 3) { return [path, [...bfs, ...kfs, ...read]] }
                const [n, sfs] = step(/** @type {Step<Value>} */ (v[3]), path, `${path}.s`, fn)
                return [n, [...bfs, ...kfs, ...read, ...sfs]]
            }
            case '()': { return callOf(v[1], /** @type {readonly Item<Value>[]} */ (v[2]), path, fn) }
            case '?.()': {
                const [c, cfs] = value(v[1], `${path}.c`, fn)
                const [, afs] = items(/** @type {readonly Item<Value>[]} */ (v[2]), `${path}.a`, fn, 'call-arg-unknown', `${path}: an argument of a guarded call`, false)
                const own = [...cfs, sink(c, 'operand', `${path}: a callee`), ...afs, copy(otherNode, path)]
                if (v.length === 3) { return [path, own] }
                const [n, sfs] = step(/** @type {Step<Value>} */ (v[3]), path, `${path}.s`, fn)
                return [n, [...own, ...sfs]]
            }
            case '?:': {
                const [c, cfs] = value(v[1], `${path}.t`, fn)
                const [a, afs] = value(v[2], `${path}.a`, fn)
                const [b, bfs] = value(v[3], `${path}.b`, fn)
                return [path, [...cfs, sink(c, 'operand', `${path}: a condition`), ...afs, ...bfs, copy(a, path), copy(b, path)]]
            }
            case '&&': case '||': case '??': {
                const [a, afs] = value(v[1], `${path}.a`, fn)
                const [b, bfs] = value(v[2], `${path}.b`, fn)
                return [path, [...afs, ...bfs, copy(a, path), copy(b, path)]]
            }
            case '===': case '!==': {
                const [a, afs] = value(v[1], `${path}.a`, fn)
                const [b, bfs] = value(v[2], `${path}.b`, fn)
                return [otherNode, [...afs, ...bfs, sink(a, 'identity-compare', `${path}: ${v[0]}`), sink(b, 'identity-compare', `${path}: ${v[0]}`)]]
            }
            case ',': {
                const vs = /** @type {readonly Value[]} */ (v[1])
                const parts = vs.map((x, k) => value(x, `${path}.${k}`, fn))
                const last = parts[Number(parts.length - 1)]
                return [last === undefined ? otherNode : last[0], parts.flatMap(([, fs]) => fs)]
            }
            case 'function': {
                const f = /** @type {FastFunction} */ (v[1])
                return [otherNode, functionFacts(f)]
            }
            case 'block': {
                const out = `${path}.y`
                return [out, block(/** @type {Block} */ (v[1]), `${path}.d`, fn, [out])]
            }
            case 'if': {
                const [c, cfs] = value(v[1], `${path}.t`, fn)
                return [path, [...cfs, sink(c, 'operand', `${path}: a condition`), ...block(/** @type {Block} */ (v[2]), `${path}.a`, fn, [path]), ...block(/** @type {Block} */ (v[3]), `${path}.b`, fn, [path])]]
            }
            default: {
                // Every other operator reads its operands as values of `any` and gives no site: unary and binary
                // operators, `in`, `instanceof`, `tryFold`, `memberPresent`, and the leaves.
                const operands = v.slice(1).flatMap((x, k) => x instanceof Array || typeof x === 'object' ? [/** @type {const} */ ([x, k])] : [])
                const parts = operands.map(([x, k]) => value(/** @type {Value} */ (x), `${path}.${k}`, fn))
                return [otherNode, parts.flatMap(([n, fs]) => [...fs, sink(n, 'operand', `${path}: an operand of ${v[0]}`)])]
            }
        }
    }

    /** The node of a key of a member read: a name, or `null` where it is computed. @type {(k: Key<Value>, path: string, fn: string) => readonly [string | null, readonly Fact[]]} */
    const key = (k, path, fn) => {
        if (typeof k === 'string') { return [k, []] }
        if (typeof k === 'number') { return [`${k}`, []] }
        const [n, fs] = value(k[1], path, fn)
        return [null, [...fs, sink(n, 'operand', `${path}: a computed key`)]]
    }

    /**
     * The items of an array or of the arguments of a call that is a
     * boundary: each a sink of `code`, a spread too.
     *
     * @type {(vs: readonly Item<Value>[], path: string, fn: string, code: Reason, label: string, made: boolean) => readonly [string, readonly Fact[]]}
     */
    const items = (vs, path, fn, code, label, made) => {
        const parts = vs.map((x, k) => {
            const spread = x instanceof Array && x[0] === '...'
            const [n, fs] = value(spread ? /** @type {Value} */ (x[1]) : /** @type {Value} */ (x), `${path}.${k}`, fn)
            return [...fs, sink(n, spread ? 'spread' : code, label)]
        })
        return [made ? otherNode : path, parts.flat()]
    }

    /** A step of a continued member read, of what `base` holds. @type {(s: Step<Value>, base: string, path: string, fn: string) => readonly [string, readonly Fact[]]} */
    const step = (s, base, path, fn) => {
        if (s[0] === '|.') {
            const [k, kfs] = key(s[1], `${path}.k`, fn)
            const read = /** @type {readonly Fact[]} */ ([['load', base, k, path], ...(k === null ? [sink(base, 'computed-read', `${path}: a read of a computed key`)] : [])])
            if (s.length === 2) { return [path, [...kfs, ...read]] }
            const [n, sfs] = step(s[2], path, `${path}.s`, fn)
            return [n, [...kfs, ...read, ...sfs]]
        }
        // A call of a member: an unknown callee.
        const [, afs] = items(s[1], `${path}.a`, fn, 'call-arg-unknown', `${path}: an argument of a call of a member`, false)
        const own = [...afs, sink(base, 'operand', `${path}: a callee`), copy(otherNode, path)]
        if (s.length === 2) { return [path, own] }
        const [n, sfs] = step(/** @type {Step<Value>} */ (s[2]), path, `${path}.s`, fn)
        return [n, [...own, ...sfs]]
    }

    /** A call: of a function the lowering inlines, its parameters and its result; else a boundary of `any`. @type {(callee: Value, args: readonly Item<Value>[], path: string, fn: string) => readonly [string, readonly Fact[]]} */
    const callOf = (callee, args, path, fn) => {
        const f = callee instanceof Array && callee[0] === 'ref' ? functionNamed(callee[1])
            : callee instanceof Array && callee[0] === 'function' ? /** @type {FastFunction} */ (callee[1])
            : null
        const literal = callee instanceof Array && callee[0] === 'function'
        if (f !== null && (inlined(f) || literal) && f.self === null && f.group === undefined) {
            const spread = args.some(x => x instanceof Array && x[0] === '...')
            if (!spread) {
                const k = functionKey(f)
                const plain = /** @type {readonly Value[]} */ (args)
                const given = plain.map((x, i) => value(x, `${path}.${i}`, fn))
                const p = f.parameters.length
                const params = f.parameters.map((b, i) => {
                    const a = given[Number(i)]
                    return copy(a === undefined ? otherNode : a[0], bindingNode(b))
                })
                const rest = f.rest === null ? [] : given.slice(p).map(([n]) => sink(n, 'array-item', `${path}: an item of a rest parameter of ${k}`))
                const restNode = f.rest === null ? [] : [copy(otherNode, bindingNode(f.rest))]
                const own = literal ? functionFacts(f) : []
                return [resultNode(k), [...given.flatMap(([, fs]) => fs), ...params, ...rest, ...restNode, ...own]]
            }
        }
        const leaf = callee instanceof Array && callee.length === 1 ? callee[0] : null
        const code = leaf === 'refMap' ? 'identity-map'
            : leaf === 'Object.is' ? 'identity-compare'
            : leaf !== null ? 'static-arg'
            : f !== null ? 'call-arg-boundary'
            : 'call-arg-unknown'
        const [c, cfs] = leaf !== null || f !== null ? [otherNode, []] : value(callee, `${path}.c`, fn)
        const [, afs] = items(args, `${path}.a`, fn, code, `${path}: an argument of ${leaf ?? (f !== null ? functionKey(f) : 'a value')}`, false)
        return [path, [...cfs, ...(leaf !== null || f !== null ? [] : [sink(c, 'operand', `${path}: a callee`)]), ...afs, copy(otherNode, path)]]
    }

    /**
     * The facts of a block, whose `yield` gives its values to `outs` and whose
     * other exits give theirs to their targets.
     *
     * @type {(b: Block, path: string, fn: string, outs: readonly string[]) => readonly Fact[]}
     */
    const block = (b, path, fn, outs) => {
        const statements = b.statements.flatMap((s, k) => statement(s, `${path}.${k}`, fn))
        const e = b.exit
        const at = `${path}.x`
        switch (e[0]) {
            case 'yield': {
                const parts = e[1].map((x, k) => value(x, `${at}.${k}`, fn))
                return [...statements, ...parts.flatMap(([n, fs], k) => [...fs, ...(outs[Number(k)] === undefined ? [] : [copy(n, /** @type {string} */ (outs[Number(k)]))])])]
            }
            case 'return': {
                const [n, fs] = value(e[2], at, fn)
                const target = `f${e[1].index}${e[1].member === undefined ? '' : `.${e[1].member}`}`
                return [...statements, ...fs, copy(n, resultNode(target))]
            }
            case 'continue': case 'break': {
                const parts = e[2].map((x, k) => value(x, `${at}.${k}`, fn))
                const prefix = `L${e[1].index}.${e[0] === 'continue' ? 'p' : 'r'}`
                return [...statements, ...parts.flatMap(([n, fs], k) => [...fs, copy(n, `${prefix}${k}`)])]
            }
            case 'throw': {
                const [n, fs] = value(e[1], at, fn)
                return [...statements, ...fs, sink(n, 'throw', `${at}: a throw`)]
            }
            default: { return [...statements, ...loop(e[1], at, fn)] }
        }
    }

    /** The facts of a loop: its parameters from their first values and each `continue`, its results from each `break`. @type {(l: Loop, path: string, fn: string) => readonly Fact[]} */
    const loop = (l, path, fn) => {
        const i = l.target.index
        const initial = l.initial.map((x, k) => value(x, `${path}.i${k}`, fn))
        return [
            ...initial.flatMap(([n, fs], k) => [...fs, copy(n, `L${i}.p${k}`)]),
            ...l.parameters.map((b, k) => copy(`L${i}.p${k}`, bindingNode(b))),
            ...l.results.map((b, k) => copy(`L${i}.r${k}`, bindingNode(b))),
            ...(l.fold === undefined ? [] : [copy(otherNode, bindingNode(l.fold.item)), copy(otherNode, bindingNode(l.fold.active))]),
            ...block(l.body, `${path}.body`, fn, []),
        ]
    }

    /** @type {(s: import('../../../js/ast/types.ts').Statement, path: string, fn: string) => readonly Fact[]} */
    const statement = (s, path, fn) => {
        switch (s[0]) {
            case 'define': {
                if (s[2] instanceof Array && s[2][0] === 'function') { return functionFacts(/** @type {FastFunction} */ (s[2][1])) }
                const [n, fs] = value(s[2], path, fn)
                return [...fs, copy(n, bindingNode(s[1]))]
            }
            case 'block': { return block(s[2], `${path}.d`, fn, s[1].map(bindingNode)) }
            case 'if': {
                const [c, cfs] = value(s[2], `${path}.t`, fn)
                const outs = s[1].map(bindingNode)
                return [...cfs, sink(c, 'operand', `${path}: a condition`), ...block(s[3], `${path}.a`, fn, outs), ...block(s[4], `${path}.b`, fn, outs)]
            }
            default: { return loop(s[1], path, fn) }
        }
    }

    /**
     * The facts of a function of FAST: its body, its captures, and, where
     * the lowering does not inline it, the boundary of `any` around it.
     *
     * @type {(f: FastFunction) => readonly Fact[]}
     */
    const functionFacts = f => {
        const k = functionKey(f)
        const boundary = !inlined(f)
        const captures = f.captures.flatMap((c, i) => {
            const [n, fs] = value(c.value, `${k}.c${i}`, k)
            const constant = c.value instanceof Array && c.value[0] === 'ref' && at(`${c.value[1]}`)(moduleBindings) !== null
            return [...fs, copy(n, bindingNode(c.binding)), ...(boundary && !constant ? [sink(n, 'frame', `${k}: a capture of a function that is a value`)] : [])]
        })
        const own = boundary ? [
            ...f.parameters.map(b => copy(otherNode, bindingNode(b))),
            ...(f.rest === null ? [] : [copy(otherNode, bindingNode(f.rest))]),
            ...(f.self === null ? [] : [copy(otherNode, bindingNode(f.self))]),
            sink(resultNode(k), 'result-boundary', `${k}: the result of a function that the lowering does not inline`),
        ] : []
        return [...captures, ...own, ...block(f.body, `${k}`, k, [resultNode(k)])]
    }

    // The module's exit is its exports: each a value that the host reads, of `any`.
    const e = module.exit
    const exports = e[0] === 'yield' && e[1].length === 1 && e[1][0] instanceof Array && e[1][0][0] === 'object' ? /** @type {readonly Entry<Value>[]} */ (e[1][0][1]) : null
    if (exports === null) { return block(module, 'm', 'm', []) }
    const statements = module.statements.flatMap((s, k) => statement(s, `m.${k}`, 'm'))
    const out = exports.flatMap((x, k) => {
        const [n, fs] = value(x[0] === '...' ? x[1] : x[2], `m.x.${k}`, 'm')
        return [...fs, sink(n, 'module-export', `m.x.${k}: an export`)]
    })
    return [...statements, ...out]
}

/** A sorted union of two sorted lists of strings. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
const union = (a, b) => b.length === 0 ? a : sortedUnion(cmp)(a)(b)

/**
 * Each node's out-edges or loads, in the facts' order, grouped once:
 * appending one by one to an array is quadratic for a node that many facts
 * name, such as `#other`. Each group is a list, built from the last back,
 * so that it reads in order.
 *
 * @type {<T>(xs: readonly (readonly [string, T])[]) => OrderedMap<readonly T[]>}
 */
const grouped = xs => {
    /** @typedef {typeof xs extends readonly (readonly [string, infer T])[] ? T : never} T */
    /** @type {OrderedMap<List<T>>} */
    let lists = null
    let i = xs.length
    while (i > 0) {
        i = i - 1
        const [k, x] = xs[Number(i)]
        lists = setReplace(k)(/** @type {List<T>} */ ({ first: x, tail: at(k)(lists) }))(lists)
    }
    return toArray(mapEntries(lists)).reduce((m, [k, c]) => setReplace(k)(toArray(c))(m), /** @type {OrderedMap<readonly T[]>} */ (null))
}

/**
 * The solver's state between steps: the points-to sets, the first source
 * of each site at each node, the edges that loads add, and the next
 * round's work, each node once.
 *
 * @typedef {{
 *   readonly pts: OrderedMap<readonly string[]>,
 *   readonly from: OrderedMap<string>,
 *   readonly edges: OrderedMap<readonly string[]>,
 *   readonly edgeCount: number,
 *   readonly next: readonly string[],
 *   readonly queued: OrderedMap<boolean>,
 * }} State
 */

/** The points-to set of a node. @type {(pts: OrderedMap<readonly string[]>, n: string) => readonly string[]} */
const ptsOf = (pts, n) => at(n)(pts) ?? []

/**
 * `xs` added to `n`'s set, `n` queued for the next round where it grew,
 * and `src` the first source of each site new there.
 *
 * @type {(st: State, n: string, xs: readonly string[], src: string) => State}
 */
const add = (st, n, xs, src) => {
    const old = ptsOf(st.pts, n)
    const grown = union(old, xs)
    if (grown.length === old.length) { return st }
    const from = xs.reduce((m, x) => old.includes(x) || at(`${x}@${n}`)(m) !== null ? m : setReplace(`${x}@${n}`)(src)(m), st.from)
    const queued = at(n)(st.queued) !== null
    return {
        ...st,
        pts: setReplace(n)(grown)(st.pts),
        from,
        next: queued ? st.next : [...st.next, n],
        queued: queued ? st.queued : setReplace(n)(true)(st.queued),
    }
}

/** An edge from a slot to `dst`, once. @type {(st: State, slot: string, dst: string) => State} */
const edgeOf = (st, slot, dst) => {
    const out = ptsOf(st.edges, slot)
    return out.includes(dst) ? st : { ...st, edges: setReplace(slot)(/** @type {readonly string[]} */ ([...out, dst]))(st.edges), edgeCount: st.edgeCount + 1 }
}

/**
 * One load of `k` (`null`: a computed key) from what `n` holds into `dst`:
 * from each site's slot, `⊤` where the key is computed or missing.
 *
 * @type {(st: State, slots: OrderedMap<readonly string[]>, n: string, k: string | null, dst: string) => State}
 */
const loadOf = (st, slots, n, k, dst) => {
    let t = st
    for (const s of ptsOf(st.pts, n)) {
        const keys = at(s)(slots) ?? []
        const known = k !== null && keys.includes(k)
        if (s === top || !known) { t = add(t, dst, [top], n) }
        if (s !== top) {
            for (const r of k === null ? keys : known ? [k] : []) {
                const slot = slotOf(s, r)
                t = add(edgeOf(t, slot, dst), dst, ptsOf(t.pts, slot), slot)
            }
        }
    }
    return t
}

/**
 * The points-to sets of a module's facts, to a fixpoint, by a worklist
 * in rounds, each round's nodes in the order they grew: each node, the
 * sites that may reach it, `⊤` among them where something unknown may, and
 * for each site the node it first came from. A run past `budget` steps
 * stops, and says so.
 *
 * @type {(facts: readonly Fact[], budget: number) => Solved}
 */
export const solve = (facts, budget) => {
    /** @type {OrderedMap<readonly string[]>} */
    let pts = setReplace(otherNode)([top])(null)
    /** @type {OrderedMap<readonly string[]>} */
    let slots = null
    /** @type {OrderedMap<boolean>} */
    let named = setReplace(otherNode)(true)(null)
    for (const f of facts) {
        for (const n of f[0] === 'site' ? [f[1]] : f[0] === 'copy' ? [f[1], f[2]] : f[0] === 'load' ? [f[1], f[3]] : [f[1]]) {
            named = setReplace(n)(true)(named)
        }
        if (f[0] === 'site') {
            pts = setReplace(f[1])(union(ptsOf(pts, f[1]), [f[1]]))(pts)
            slots = setReplace(f[1])(f[3])(slots)
        }
    }
    const loads = grouped(facts.flatMap(f => f[0] === 'load' ? [/** @type {const} */ ([f[1], /** @type {const} */ ([f[2], f[3]])])] : []))
    /** @type {State} */
    let st = {
        pts,
        from: null,
        edges: grouped(facts.flatMap(f => f[0] === 'copy' ? [/** @type {const} */ ([f[1], f[2]])] : [])),
        edgeCount: facts.filter(f => f[0] === 'copy').length,
        next: toArray(mapEntries(pts)).map(([k]) => k),
        queued: null,
    }
    let steps = 0
    let rounds = 0
    while (st.next.length > 0 && steps <= budget) {
        rounds = rounds + 1
        const work = st.next
        st = { ...st, next: [], queued: null }
        for (const n of work) {
            steps = steps + 1
            for (const [k, dst] of at(n)(loads) ?? []) { st = loadOf(st, slots, n, k, dst) }
            const here = ptsOf(st.pts, n)
            for (const dst of ptsOf(st.edges, n)) { st = add(st, dst, here, n) }
        }
    }
    const nodes = toArray(mapEntries(named)).length
    return { pts: st.pts, from: st.from, slots, steps, rounds, nodes, edges: st.edgeCount, exhausted: st.next.length > 0 }
}

/** @typedef {readonly [string, Reason, string, string]} Found A site that must be an object, why, where, and what that is. */

/** Whether two sites' literals may share one product type: the same names, in order, each of the same known kind. @type {(a: Fact, b: Fact) => boolean} */
const compatible = (a, b) => {
    if (a[0] !== 'site' || b[0] !== 'site' || !a[5] || !b[5] || a[3].length !== b[3].length) { return false }
    return a[3].every((k, i) => {
        const ka = a[4][Number(i)]
        const kb = b[4][Number(i)]
        return k === b[3][Number(i)] && ka === kb && ka !== 'unknown' && ka !== 'site'
    })
}

/**
 * The representation of each site: a product, or an object made once
 * where its literal stands, with the first reason, to a fixpoint over
 * sinks, nested fields and joins. A run that exhausted its budget makes
 * every site an object.
 *
 * @type {(facts: readonly Fact[], solved: Solved) => Report}
 */
export const decide = (facts, solved) => {
    const { pts, slots, exhausted } = solved
    /** @type {OrderedMap<Fact>} */
    const sites = facts.reduce((m, f) => f[0] === 'site' ? setReplace(f[1])(/** @type {Fact} */ (f))(m) : m, /** @type {OrderedMap<Fact>} */ (null))
    const siteIds = toArray(mapEntries(sites)).map(([k]) => k)
    /** @type {OrderedMap<readonly [Reason, string, string]>} */
    let made = null
    /** @type {readonly Found[]} */
    const budgeted = exhausted ? siteIds.map(s => /** @type {const} */ ([s, 'budget', '', 'the analysis ran past its budget'])) : []
    /** @type {readonly Found[]} */
    const sunk = facts.flatMap(f => f[0] === 'sink' ? ptsOf(pts, f[1]).map(s => /** @type {const} */ ([s, f[1] === s ? `${f[2]}:direct` : f[2], f[1], f[3]])) : [])
    const all = toArray(mapEntries(pts))
    // Joins: a node that may hold a site and something unknown, or sites of two shapes, needs `any`.
    /** @type {readonly Found[]} */
    const joins = all.flatMap(/** @type {(e: readonly [string, readonly string[]]) => readonly Found[]} */ (([n, xs]) => {
        const ss = xs.filter(x => x !== top)
        if (ss.length > 0 && xs.includes(top)) { return ss.map(s => /** @type {const} */ ([s, 'join-mixed', n, `${n}: a site and a value that is not one`])) }
        const one = ss.length > 1 ? /** @type {Fact} */ (at(/** @type {string} */ (ss[0]))(sites)) : null
        return one === null || ss.every(s => compatible(one, /** @type {Fact} */ (at(s)(sites)))) ? []
            : ss.map(s => /** @type {const} */ ([s, 'join-incompatible', n, `${n}: sites of shapes that no one product holds`]))
    }))
    const first = [...budgeted, ...sunk, ...joins]
    let rounds = 0
    /** @type {readonly Found[]} */
    let found = first
    while (found.length > 0) {
        rounds = rounds + 1
        made = found.reduce(/** @type {(m: OrderedMap<readonly [Reason, string, string]>, x: Found) => OrderedMap<readonly [Reason, string, string]>} */ ((m, [s, code, node, label]) => s === top || at(s)(m) !== null ? m : setReplace(s)(/** @type {const} */ ([code, node, label]))(m)), made)
        const now = made
        // Nested: what a materialized site holds in a field is boxed with it.
        const nested = siteIds.flatMap(s => at(s)(now) === null ? [] : (at(s)(slots) ?? []).flatMap(k => ptsOf(pts, slotOf(s, k)).map(x => /** @type {const} */ ([x, 'nested', slotOf(s, k), `a field of ${s}, an object`]))))
        // Joins with an object: every site that a node may hold has the one representation.
        const joined = all.flatMap(([n, xs]) => {
            const ss = xs.filter(x => x !== top)
            return ss.length > 1 && ss.some(s => at(s)(now) !== null) ? ss.map(s => /** @type {const} */ ([s, 'join-with-object', n, `${n}: a site that may be an object`])) : []
        })
        found = [...nested, ...joined].filter(([s]) => s !== top && at(s)(now) === null)
    }
    const done = made
    /** @type {readonly SiteReport[]} */
    const reports = siteIds.map(s => {
        const f = /** @type {Fact} */ (at(s)(sites))
        const m = at(s)(done)
        return { site: s, fn: f[0] === 'site' ? f[2] : '', context: 'k0', keys: f[0] === 'site' ? f[3] : [], proposed: m === null ? 'product' : 'object', reason: m === null ? null : m[0], node: m === null ? null : m[1], label: m === null ? null : m[2] }
    })
    return { sites: reports, decideRounds: rounds }
}

/**
 * The path by which a site first reached a node: each node from the
 * site's own, by the first source the solver recorded.
 *
 * @type {(solved: Solved, site: string, node: string) => readonly string[]}
 */
export const pathTo = (solved, site, node) => {
    /** @type {readonly string[]} */
    let path = [node]
    let n = node
    let k = 0
    while (n !== site && k < 256) {
        const src = at(`${site}@${n}`)(solved.from)
        if (src === null) { return path }
        path = [src, ...path]
        n = src
        k = k + 1
    }
    return path
}
