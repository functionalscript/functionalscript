/**
 * D1: a value-flow analysis of normalized FAST that decides, for each
 * object literal (an allocation site), whether a program may keep it an IR
 * product, which has no identity, or must make it an object of `any` once,
 * where the literal stands. A lowering runs it only when its runtime asks
 * for it (`d1`, off by default): the lowering then builds each literal that
 * D1 decides is an object as its object, and only adds such objects to what
 * its own rules make.
 *
 * The analysis is an inclusion-based points-to analysis, field-sensitive
 * over the sites' fields and sensitive to the last `k` calls that the
 * lowering inlines (a call string): a function that the lowering inlines
 * is analysed once for each context in which it is called, its literals
 * sites of that context, as the lowering lowers it once for each call. A
 * context is the paths of those calls, joined by `|`; the root context is
 * `''`. With `k = 0` every inlined function has one context. The bindings
 * that a capture defines are of no context: what a function captures is
 * read where it is defined, which a call string of its callers does not
 * name. A function that it does not inline (an export, a function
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
 * @import { Fact, Kind, Reason, Report, Represented, SiteFact, SiteReport, Solved } from './types.ts'
 * @import { RefMap } from '../../../types/ref_map/types.ts'
 */

import { at, entries as mapEntries, setReplace } from '../../../types/ordered_map/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { reverse } from '../../../types/list/module.f.js'
import { union as sortedUnion } from '../../../types/sorted_set/module.f.js'
import { cmp } from '../../../types/string/module.f.js'
import { empty as emptyRefMap } from '../../../types/ref_map/module.f.js'

/** The value that stands for everything the analysis does not know: no site ever justifies a product through it. @type {string} */
export const top = '⊤'

/** The node of every value that is not a site: a primitive, an unknown call's result, a parameter given by the host. @type {string} */
export const otherNode = '#other'

/** The key of a function of FAST, stable over runs: its target, and its member in a group. @type {(f: FastFunction) => string} */
export const functionKey = f => `f${f.target.index}${f.target.member === undefined ? '' : `.${f.target.member}`}`

/** The node of a field slot of a site. @type {(site: string, key: string) => string} */
export const slotOf = (site, key) => `${site}.${key}`

/** A node of a context: `name` itself in the root context. @type {(name: string, ctx: string) => string} */
export const inContext = (name, ctx) => ctx === '' ? name : `${name}@${ctx}`

/** The context of a call at `path` from `ctx`: its last `k` calls. @type {(k: number, ctx: string, path: string) => string} */
export const calledFrom = (k, ctx, path) => k === 0 ? '' : [...(ctx === '' ? [] : ctx.split('|')), path].slice(-k).join('|')

/** The path of FAST that a path of a context names. @type {(path: string) => string} */
export const literalOf = path => {
    const i = path.indexOf('§')
    return i < 0 ? path : path.slice(i + 1)
}

/** The start of the paths of a context. @type {(ctx: string) => string} */
const prefixOf = ctx => ctx === '' ? '' : `${ctx}§`

/** The result node of a function that the lowering inlines, in a context. @type {(f: string, ctx: string) => string} */
const resultNode = (f, ctx) => inContext(`${f}.result`, ctx)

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
        /** @type {readonly (readonly [BindingId, BindingId])[]} */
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

/** Every function of FAST, at any depth. @type {(root: unknown) => readonly FastFunction[]} */
const allFunctions = root => {
    /** @type {(x: unknown) => readonly FastFunction[]} */
    const walk = x => isNode(x, 'function') ? [/** @type {FastFunction} */ (/** @type {readonly unknown[]} */ (x)[1]), ...walk(/** @type {readonly unknown[]} */ (x)[1])] : childrenOf(x).flatMap(walk)
    return walk(root)
}

/** The bindings that captures define. @type {(root: unknown) => readonly BindingId[]} */
const captureBindings = root => {
    /** @type {(x: any) => readonly BindingId[]} */
    const walk = x => [...(typeof x === 'object' && x !== null && !(x instanceof Array) && 'binding' in x && 'value' in x ? [x.binding] : []), ...childrenOf(x).flatMap(walk)]
    return walk(root)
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
 * exports; `depth` is the length of the call strings (`0`: one context).
 *
 * @type {(module: Block, exported: readonly BindingId[], depth?: number) => readonly Fact[]}
 */
export const factsOf = (module, exported, depth = 0) => {
    const defined = definedFunctions(module)
    /** @type {(xs: readonly (readonly [string, unknown])[]) => OrderedMap<unknown>} */
    const mapOf = xs => xs.reduce((m, [k, v]) => setReplace(k)(v)(m), /** @type {OrderedMap<unknown>} */ (null))
    const aliases = /** @type {OrderedMap<BindingId>} */ (mapOf(aliasesIn(module).map(([a, b]) => /** @type {const} */ ([`${a}`, b]))))
    /** The binding that `b` names, through its aliases: captures of a group of functions alias in a cycle, so 64 at most. @type {(b: BindingId) => BindingId} */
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
    const shared = mapOf(captureBindings(module).map(b => /** @type {const} */ ([`${b}`, true])))
    /** The node of a binding in a context: a capture's binding is of none. @type {(b: BindingId, ctx: string) => string} */
    const bindingNode = (b, ctx) => at(`${b}`)(shared) !== null ? `b${b}` : inContext(`b${b}`, ctx)
    const byKey = /** @type {OrderedMap<FastFunction>} */ (mapOf(allFunctions(module).map(f => /** @type {const} */ ([functionKey(f), f]))))
    /** A demand for the facts of a function's body in a context. @type {(f: FastFunction, ctx: string) => Fact} */
    const demand = (f, ctx) => ['demand', functionKey(f), ctx]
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
     * @type {(v: Value, path: string, fn: string, ctx: string) => readonly [string, readonly Fact[]]}
     */
    const value = (v, path, fn, ctx) => {
        if (!(v instanceof Array)) { return [otherNode, []] }
        switch (v[0]) {
            case 'ref': { return [bindingNode(v[1], ctx), []] }
            case 'object': {
                const entries = /** @type {readonly Entry<Value>[]} */ (v[1])
                const named = entries.flatMap(e => e[0] === ':' && typeof e[1] === 'string' ? [/** @type {const} */ ([e[1], e[2]])] : [])
                const site = path
                const parts = entries.map((e, k) => {
                    if (e[0] === '...') {
                        const [n, fs] = value(e[1], `${path}.${k}`, fn, ctx)
                        return [...fs, sink(n, 'spread', `${site}: a spread into its literal`)]
                    }
                    const [kn, kfs] = typeof e[1] === 'string' ? [null, []] : value(e[1], `${path}.${k}k`, fn, ctx)
                    const [n, fs] = value(e[2], `${path}.${k}`, fn, ctx)
                    return typeof e[1] === 'string'
                        ? [...fs, copy(n, slotOf(site, e[1]))]
                        : [...kfs, ...fs, sink(n, 'computed-key', `${site}: a value under a computed key`), sink(/** @type {string} */ (kn), 'operand', `${site}: a computed key`)]
                })
                const exact = named.length === entries.length
                return [site, [
                    ['site', site, fn, named.map(([k]) => k), named.map(([, x]) => kindOf(x)), exact, entries, literalOf(path), ctx],
                    ...parts.flat(),
                ]]
            }
            case 'array': { return items(/** @type {readonly Item<Value>[]} */ (v[1]), path, fn, ctx, 'array-item', `${path}: an item of an array`, true) }
            case '.': case '?.': {
                const [b, bfs] = value(v[1], `${path}.r`, fn, ctx)
                const [k, kfs] = key(/** @type {Key<Value>} */ (v[2]), `${path}.k`, fn, ctx)
                // A product has no field that a key known only when the program runs selects: its base is an object.
                const read = /** @type {readonly Fact[]} */ ([['load', b, k, path], ...(k === null ? [sink(b, 'computed-read', `${path}: a read of a computed key`)] : [])])
                if (v.length === 3) { return [path, [...bfs, ...kfs, ...read]] }
                const [n, sfs] = step(/** @type {Step<Value>} */ (v[3]), path, `${path}.s`, fn, ctx)
                return [n, [...bfs, ...kfs, ...read, ...sfs]]
            }
            case '()': { return callOf(v[1], /** @type {readonly Item<Value>[]} */ (v[2]), path, fn, ctx) }
            case '?.()': {
                const [c, cfs] = value(v[1], `${path}.c`, fn, ctx)
                const [, afs] = items(/** @type {readonly Item<Value>[]} */ (v[2]), `${path}.a`, fn, ctx, 'call-arg-unknown', `${path}: an argument of a guarded call`, false)
                /** @type {readonly Fact[]} */
                const own = [...cfs, sink(c, 'operand', `${path}: a callee`), ...afs, copy(otherNode, path)]
                if (v.length === 3) { return [path, own] }
                const [n, sfs] = step(/** @type {Step<Value>} */ (v[3]), path, `${path}.s`, fn, ctx)
                return [n, [...own, ...sfs]]
            }
            case '?:': {
                const [c, cfs] = value(v[1], `${path}.t`, fn, ctx)
                const [a, afs] = value(v[2], `${path}.a`, fn, ctx)
                const [b, bfs] = value(v[3], `${path}.b`, fn, ctx)
                return [path, [...cfs, sink(c, 'operand', `${path}: a condition`), ...afs, ...bfs, copy(a, path), copy(b, path)]]
            }
            case '&&': case '||': case '??': {
                const [a, afs] = value(v[1], `${path}.a`, fn, ctx)
                const [b, bfs] = value(v[2], `${path}.b`, fn, ctx)
                return [path, [...afs, ...bfs, copy(a, path), copy(b, path)]]
            }
            case '===': case '!==': {
                const [a, afs] = value(v[1], `${path}.a`, fn, ctx)
                const [b, bfs] = value(v[2], `${path}.b`, fn, ctx)
                return [otherNode, [...afs, ...bfs, sink(a, 'identity-compare', `${path}: ${v[0]}`), sink(b, 'identity-compare', `${path}: ${v[0]}`)]]
            }
            case ',': {
                const vs = /** @type {readonly Value[]} */ (v[1])
                const parts = vs.map((x, k) => value(x, `${path}.${k}`, fn, ctx))
                const last = parts[Number(parts.length - 1)]
                return [last === undefined ? otherNode : last[0], parts.flatMap(([, fs]) => fs)]
            }
            case 'function': {
                const f = /** @type {FastFunction} */ (v[1])
                return [otherNode, definition(f, ctx)]
            }
            case 'block': {
                const out = `${path}.y`
                return [out, block(/** @type {Block} */ (v[1]), `${path}.d`, fn, ctx, [out])]
            }
            case 'if': {
                const [c, cfs] = value(v[1], `${path}.t`, fn, ctx)
                return [path, [...cfs, sink(c, 'operand', `${path}: a condition`), ...block(/** @type {Block} */ (v[2]), `${path}.a`, fn, ctx, [path]), ...block(/** @type {Block} */ (v[3]), `${path}.b`, fn, ctx, [path])]]
            }
            default: {
                // Every other operator reads its operands as values of `any` and gives no site: unary and binary
                // operators, `in`, `instanceof`, `tryFold`, `memberPresent`, and the leaves.
                const operands = v.slice(1).flatMap((x, k) => x instanceof Array || typeof x === 'object' ? [/** @type {const} */ ([x, k])] : [])
                const parts = operands.map(([x, k]) => value(/** @type {Value} */ (x), `${path}.${k}`, fn, ctx))
                return [otherNode, parts.flatMap(([n, fs]) => [...fs, sink(n, 'operand', `${path}: an operand of ${v[0]}`)])]
            }
        }
    }

    /** The node of a key of a member read: a name, or `null` where it is computed. @type {(k: Key<Value>, path: string, fn: string, ctx: string) => readonly [string | null, readonly Fact[]]} */
    const key = (k, path, fn, ctx) => {
        if (typeof k === 'string') { return [k, []] }
        if (typeof k === 'number') { return [`${k}`, []] }
        const [n, fs] = value(k[1], path, fn, ctx)
        return [null, [...fs, sink(n, 'operand', `${path}: a computed key`)]]
    }

    /**
     * The items of an array or of the arguments of a call that is a
     * boundary: each a sink of `code`, a spread too.
     *
     * @type {(vs: readonly Item<Value>[], path: string, fn: string, ctx: string, code: Reason, label: string, made: boolean) => readonly [string, readonly Fact[]]}
     */
    const items = (vs, path, fn, ctx, code, label, made) => {
        const parts = vs.map((x, k) => {
            const spread = x instanceof Array && x[0] === '...'
            const [n, fs] = value(spread ? /** @type {Value} */ (x[1]) : /** @type {Value} */ (x), `${path}.${k}`, fn, ctx)
            return [...fs, sink(n, spread ? 'spread' : code, label)]
        })
        return [made ? otherNode : path, parts.flat()]
    }

    /** A step of a continued member read, of what `base` holds. @type {(s: Step<Value>, base: string, path: string, fn: string, ctx: string) => readonly [string, readonly Fact[]]} */
    const step = (s, base, path, fn, ctx) => {
        if (s[0] === '|.') {
            const [k, kfs] = key(s[1], `${path}.k`, fn, ctx)
            const read = /** @type {readonly Fact[]} */ ([['load', base, k, path], ...(k === null ? [sink(base, 'computed-read', `${path}: a read of a computed key`)] : [])])
            if (s.length === 2) { return [path, [...kfs, ...read]] }
            const [n, sfs] = step(s[2], path, `${path}.s`, fn, ctx)
            return [n, [...kfs, ...read, ...sfs]]
        }
        // A call of a member: an unknown callee.
        const [, afs] = items(s[1], `${path}.a`, fn, ctx, 'call-arg-unknown', `${path}: an argument of a call of a member`, false)
        /** @type {readonly Fact[]} */
        const own = [...afs, sink(base, 'operand', `${path}: a callee`), copy(otherNode, path)]
        if (s.length === 2) { return [path, own] }
        const [n, sfs] = step(/** @type {Step<Value>} */ (s[2]), path, `${path}.s`, fn, ctx)
        return [n, [...own, ...sfs]]
    }

    /** A call: of a function the lowering inlines, its parameters and its result; else a boundary of `any`. @type {(callee: Value, args: readonly Item<Value>[], path: string, fn: string, ctx: string) => readonly [string, readonly Fact[]]} */
    const callOf = (callee, args, path, fn, ctx) => {
        const f = callee instanceof Array && callee[0] === 'ref' ? functionNamed(callee[1])
            : callee instanceof Array && callee[0] === 'function' ? /** @type {FastFunction} */ (callee[1])
            : null
        const literal = callee instanceof Array && callee[0] === 'function'
        const spread = args.some(x => x instanceof Array && x[0] === '...')
        // The boundary is one return, so the writer can spell the facts of a callee that is not inlined.
        if (f !== null && (inlined(f) || literal) && f.self === null && f.group === undefined && !spread) {
            const key = functionKey(f)
            const inner = calledFrom(depth, ctx, literalOf(path))
            const plain = /** @type {readonly Value[]} */ (args)
            const given = plain.map((x, i) => value(x, `${path}.${i}`, fn, ctx))
            const p = f.parameters.length
            const params = f.parameters.map((b, i) => {
                const a = given[Number(i)]
                return copy(a === undefined ? otherNode : a[0], bindingNode(b, inner))
            })
            const rest = f.rest === null ? [] : given.slice(p).map(([n]) => sink(n, 'array-item', `${path}: an item of a rest parameter of ${key}`))
            const restNode = f.rest === null ? [] : [copy(otherNode, bindingNode(f.rest, inner))]
            // A function literal called where it stands captures what it reads here; its body is of the call's context.
            /** @type {readonly Fact[]} */
            const own = literal ? capturesOf(f, ctx, false) : []
            return [resultNode(key, inner), [...given.flatMap(([, fs]) => fs), ...params, ...rest, ...restNode, ...own, demand(f, inner)]]
        }
        // A static, such as `Object.is`, is a binding of the module that FAST defines and calls by its `ref`: an
        // unknown callee, whose arguments are sinks.
        const code = f !== null ? 'call-arg-boundary' : 'call-arg-unknown'
        const calleeFacts = f !== null ? /** @type {const} */ ([otherNode, /** @type {const} */ ([])]) : value(callee, `${path}.c`, fn, ctx)
        const c = calleeFacts[0]
        const cfs = calleeFacts[1]
        const [, afs] = items(args, `${path}.a`, fn, ctx, code, `${path}: an argument of ${f !== null ? functionKey(f) : 'a value'}`, false)
        return [path, [...cfs, ...(f !== null ? [] : [sink(c, 'operand', `${path}: a callee`)]), ...afs, copy(otherNode, path)]]
    }

    /**
     * The facts of a block, whose `yield` gives its values to `outs` and whose
     * other exits give theirs to their targets.
     *
     * @type {(b: Block, path: string, fn: string, ctx: string, outs: readonly string[]) => readonly Fact[]}
     */
    const block = (b, path, fn, ctx, outs) => {
        const statements = b.statements.flatMap((s, k) => statement(s, `${path}.${k}`, fn, ctx))
        const e = b.exit
        const at = `${path}.x`
        switch (e[0]) {
            case 'yield': {
                const parts = e[1].map((x, k) => value(x, `${at}.${k}`, fn, ctx))
                return [...statements, ...parts.flatMap(([n, fs], k) => [...fs, ...(outs[Number(k)] === undefined ? [] : [copy(n, /** @type {string} */ (outs[Number(k)]))])])]
            }
            case 'return': {
                const [n, fs] = value(e[2], at, fn, ctx)
                const target = `f${e[1].index}${e[1].member === undefined ? '' : `.${e[1].member}`}`
                return [...statements, ...fs, copy(n, resultNode(target, ctx))]
            }
            case 'continue': case 'break': {
                const parts = e[2].map((x, k) => value(x, `${at}.${k}`, fn, ctx))
                const prefix = `L${e[1].index}.${e[0] === 'continue' ? 'p' : 'r'}`
                return [...statements, ...parts.flatMap(([n, fs], k) => [...fs, copy(n, inContext(`${prefix}${k}`, ctx))])]
            }
            case 'throw': {
                const [n, fs] = value(e[1], at, fn, ctx)
                return [...statements, ...fs, sink(n, 'throw', `${at}: a throw`)]
            }
            default: { return [...statements, ...loop(e[1], at, fn, ctx)] }
        }
    }

    /** The facts of a loop: its parameters from their first values and each `continue`, its results from each `break`. @type {(l: Loop, path: string, fn: string, ctx: string) => readonly Fact[]} */
    const loop = (l, path, fn, ctx) => {
        const i = l.target.index
        const initial = l.initial.map((x, k) => value(x, `${path}.i${k}`, fn, ctx))
        return [
            ...initial.flatMap(([n, fs], k) => [...fs, copy(n, inContext(`L${i}.p${k}`, ctx))]),
            ...l.parameters.map((b, k) => copy(inContext(`L${i}.p${k}`, ctx), bindingNode(b, ctx))),
            ...l.results.map((b, k) => copy(inContext(`L${i}.r${k}`, ctx), bindingNode(b, ctx))),
            ...(l.fold === undefined ? [] : [copy(otherNode, bindingNode(l.fold.item, ctx)), copy(otherNode, bindingNode(l.fold.active, ctx))]),
            ...block(l.body, `${path}.body`, fn, ctx, []),
        ]
    }

    /** @type {(s: import('../../../js/ast/types.ts').Statement, path: string, fn: string, ctx: string) => readonly Fact[]} */
    const statement = (s, path, fn, ctx) => {
        switch (s[0]) {
            case 'define': {
                if (s[2] instanceof Array && s[2][0] === 'function') { return definition(/** @type {FastFunction} */ (s[2][1]), ctx) }
                const [n, fs] = value(s[2], path, fn, ctx)
                return [...fs, copy(n, bindingNode(s[1], ctx))]
            }
            case 'block': { return block(s[2], `${path}.d`, fn, ctx, s[1].map(b => bindingNode(b, ctx))) }
            case 'if': {
                const [c, cfs] = value(s[2], `${path}.t`, fn, ctx)
                const outs = s[1].map(b => bindingNode(b, ctx))
                return [...cfs, sink(c, 'operand', `${path}: a condition`), ...block(s[3], `${path}.a`, fn, ctx, outs), ...block(s[4], `${path}.b`, fn, ctx, outs)]
            }
            default: { return loop(s[1], path, fn, ctx) }
        }
    }

    /**
     * The captures of a function, each read in `ctx`, where it is defined,
     * into its binding, which is of no context: a capture of a function that
     * is a value (`boundary`) is a slot of its frame, of `any`, unless it
     * reads a binding of the module, which the lowering reads as a constant.
     *
     * @type {(f: FastFunction, ctx: string, boundary: boolean) => readonly Fact[]}
     */
    const capturesOf = (f, ctx, boundary) => {
        const k = functionKey(f)
        return f.captures.flatMap((c, i) => {
            const [n, fs] = value(c.value, `${prefixOf(ctx)}${k}.c${i}`, k, ctx)
            const constant = c.value instanceof Array && c.value[0] === 'ref' && at(`${c.value[1]}`)(moduleBindings) !== null
            return [...fs, copy(n, bindingNode(c.binding, ctx)), ...(boundary && !constant ? [sink(n, 'frame', `${k}: a capture of a function that is a value`)] : [])]
        })
    }

    /**
     * A function where it is defined, in `ctx`: its captures, and, where the
     * lowering does not inline it, a demand for its body, of the root
     * context. The body of one that it inlines is demanded by each call.
     *
     * @type {(f: FastFunction, ctx: string) => readonly Fact[]}
     */
    const definition = (f, ctx) => {
        const boundary = !inlined(f)
        return [...capturesOf(f, ctx, boundary), ...(boundary ? [demand(f, '')] : [])]
    }

    /**
     * The facts of the body of a function of FAST in a context and, where
     * the lowering does not inline it, the boundary of `any` around it.
     *
     * @type {(f: FastFunction, ctx: string) => readonly Fact[]}
     */
    const bodyOf = (f, ctx) => {
        const k = functionKey(f)
        /** @type {readonly Fact[]} */
        const own = !inlined(f) ? [
            ...f.parameters.map(b => copy(otherNode, bindingNode(b, ctx))),
            ...(f.rest === null ? [] : [copy(otherNode, bindingNode(f.rest, ctx))]),
            ...(f.self === null ? [] : [copy(otherNode, bindingNode(f.self, ctx))]),
            sink(resultNode(k, ctx), 'result-boundary', `${k}: the result of a function that the lowering does not inline`),
        ] : []
        return [...own, ...block(f.body, `${prefixOf(ctx)}${k}`, k, ctx, [resultNode(k, ctx)])]
    }

    // The module's exit is its exports: each a value that the host reads, of `any`.
    const e = module.exit
    const exports = e[0] === 'yield' && e[1].length === 1 && e[1][0] instanceof Array && e[1][0][0] === 'object' ? /** @type {readonly Entry<Value>[]} */ (e[1][0][1]) : null
    const top = exports === null ? block(module, 'm', 'm', '', []) : [
        ...module.statements.flatMap((s, k) => statement(s, `m.${k}`, 'm', '')),
        ...exports.flatMap((x, k) => {
            const [n, fs] = value(x[0] === '...' ? x[1] : x[2], `m.x.${k}`, 'm', '')
            return [...fs, sink(n, 'module-export', `m.x.${k}: an export`)]
        }),
    ]
    // Each body that a fact demands, once for each function and context, until no new one is demanded.
    /** @typedef {{ readonly done: OrderedMap<boolean>, readonly parts: List<readonly Fact[]> }} Demanded */
    /** @type {(st: Demanded, x: Fact) => Demanded} */
    const expand = (st, x) => {
        if (x[0] !== 'demand') { return st }
        const id = inContext(x[1], x[2])
        return at(id)(st.done) !== null ? st : { done: setReplace(id)(true)(st.done), parts: { first: bodyOf(/** @type {FastFunction} */ (at(x[1])(byKey)), x[2]), tail: st.parts } }
    }
    /** @type {Demanded} */
    let st = { done: null, parts: null }
    /** @type {readonly (readonly Fact[])[]} */
    let found = [top]
    /** @type {readonly Fact[]} */
    let work = top
    while (work.length > 0) {
        st = work.reduce(expand, { ...st, parts: null })
        const level = toArray(reverse(st.parts))
        found = [...found, ...level]
        work = level.flat()
    }
    const all = found.flat()
    return all.filter(x => x[0] !== 'demand')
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
 *   readonly next: List<string>,
 *   readonly queued: OrderedMap<boolean>,
 * }} State
 */

/** The points-to set of a node. @type {(pts: OrderedMap<readonly string[]>, n: string) => readonly string[]} */
const ptsOf = (pts, n) => at(n)(pts) ?? []

/**
 * The strings of `xs` that `old` does not hold, in their order: both are
 * sorted, so one pass over the two finds them.
 *
 * @type {(old: readonly string[], xs: readonly string[]) => readonly string[]}
 */
const newIn = (old, xs) => {
    if (old.length === 0) { return xs }
    /** @type {List<string>} */
    let found = null
    let i = 0
    for (const x of xs) {
        while (i < old.length && cmp(old[Number(i)])(x) < 0) { i = i + 1 }
        if (i >= old.length || old[Number(i)] !== x) { found = { first: x, tail: found } }
    }
    return toArray(reverse(found))
}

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
    // A site has a first source at a node once it is in the node's set, so only the new ones take one.
    const from = newIn(old, xs).reduce((m, x) => setReplace(`${x}@${n}`)(src)(m), st.from)
    const queued = at(n)(st.queued) !== null
    return {
        ...st,
        pts: setReplace(n)(grown)(st.pts),
        from,
        next: queued ? st.next : { first: n, tail: st.next },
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
        next: toArray(mapEntries(pts)).reduce((l, [k]) => /** @type {List<string>} */ ({ first: k, tail: l }), /** @type {List<string>} */ (null)),
        queued: null,
    }
    let steps = 0
    let rounds = 0
    while (st.next !== null && steps <= budget) {
        rounds = rounds + 1
        const work = toArray(reverse(st.next))
        st = { ...st, next: null, queued: null }
        for (const n of work) {
            steps = steps + 1
            for (const [k, dst] of at(n)(loads) ?? []) { st = loadOf(st, slots, n, k, dst) }
            const here = ptsOf(st.pts, n)
            for (const dst of ptsOf(st.edges, n)) { st = add(st, dst, here, n) }
        }
    }
    const nodes = toArray(mapEntries(named)).length
    return { pts: st.pts, from: st.from, slots, steps, rounds, nodes, edges: st.edgeCount, exhausted: st.next !== null }
}

/** @typedef {readonly [string, Reason, string, string]} Found A site that must be an object, why, where, and what that is. */

/** How deep `compatible` follows the fields that hold sites: a deeper nest is incompatible. @type {number} */
const nestLimit = 4


/** What field `k` of two sites may hold, together. @type {(pts: OrderedMap<readonly string[]>, a: Fact, b: Fact, k: string) => readonly string[]} */
const innerOf = (pts, a, b, k) => union(ptsOf(pts, slotOf(a[1], k)), ptsOf(pts, slotOf(b[1], k)))

/**
 * Whether two sites' literals may share one product type, of three
 * answers: `'no'`; `'yes'`: the same names, in order, each of the same
 * known kind, or of a kind one does not show where neither holds a
 * literal, and a field that holds a literal holds, in each, only sites
 * that may share one in turn, and nothing unknown; `'deep'`: no field
 * says no, but one holds literals nested deeper than `nestLimit`, which
 * the analysis does not follow, so they may not share one either.
 *
 * `relaxed`: a field of a kind that a literal does not show (an operator's
 * result, a binding's) may share one where neither side's field holds a
 * literal of the module; else it never does.
 *
 * @type {(sites: OrderedMap<Fact>, pts: OrderedMap<readonly string[]>, relaxed: boolean) => (a: Fact, b: Fact) => 'no' | 'yes' | 'deep'}
 */
const sharingIn = (sites, pts, relaxed) => {
    /** @type {(a: Fact | null, b: Fact | null, depth: number) => 'no' | 'yes' | 'deep'} */
    const go = (a, b, depth) => {
        if (a === null || b === null || a[0] !== 'site' || b[0] !== 'site' || !a[5] || !b[5] || a[3].length !== b[3].length) { return 'no' }
        /** @type {readonly ('no' | 'yes' | 'deep')[]} */
        const fields = a[3].map((k, i) => {
            const ka = a[4][Number(i)]
            const kb = b[4][Number(i)]
            if (k !== b[3][Number(i)]) { return 'no' }
            if (ka !== 'site' && kb !== 'site' && (ka === 'unknown' || kb === 'unknown')) {
                return relaxed && innerOf(pts, a, b, k).every(s => at(s)(sites) === null) ? 'yes' : 'no'
            }
            if (ka !== kb) { return 'no' }
            if (ka !== 'site') { return 'yes' }
            if (depth >= nestLimit) { return 'deep' }
            const inner = innerOf(pts, a, b, k)
            // A field of the kind `site` holds a literal, so its slot holds sites alone: none where the solver ran out,
            // which shares nothing.
            const first = at(`${inner[0]}`)(sites)
            const each = [first, ...inner.map(s => at(s)(sites))].map(x => go(first, x, depth + 1))
            return each.includes('no') ? 'no' : each.includes('deep') ? 'deep' : 'yes'
        })
        return fields.includes('no') ? 'no' : fields.includes('deep') ? 'deep' : 'yes'
    }
    return (a, b) => go(a, b, 0)
}

/**
 * Whether two sites' literals may share one product type: {@link sharingIn}
 * says yes.
 *
 * @type {(sites: OrderedMap<Fact>, pts: OrderedMap<readonly string[]>, relaxed: boolean) => (a: Fact, b: Fact) => boolean}
 */
const compatibleIn = (sites, pts, relaxed) => {
    const sharing = sharingIn(sites, pts, relaxed)
    return (a, b) => sharing(a, b) === 'yes'
}

/**
 * The sets of sites that must share one representation: those that a node
 * may hold, and, where they are compatible, what each of their fields that
 * holds literals may hold, as one product type's field is of one type.
 *
 * @type {(sites: OrderedMap<Fact>, pts: OrderedMap<readonly string[]>, nodes: readonly (readonly [string, readonly string[]])[], relaxed: boolean) => readonly (readonly [string, readonly string[]])[]}
 */
const groupsOf = (sites, pts, nodes, relaxed) => {
    const compatible = compatibleIn(sites, pts, relaxed)
    /** @type {(where: string, ss: readonly string[], depth: number) => readonly (readonly [string, readonly string[]])[]} */
    const from = (where, ss, depth) => {
        if (ss.length < 2) { return [] }
        const facts = ss.map(s => /** @type {Fact} */ (at(s)(sites)))
        const one = /** @type {Fact} */ (facts[0])
        if (one[0] !== 'site' || depth >= nestLimit || !facts.every(f => compatible(one, f))) { return [/** @type {const} */ ([where, ss])] }
        const inner = one[3].flatMap((k, i) => one[4][Number(i)] !== 'site' ? [] : from(`${where}.${k}`, facts.reduce((u, f) => union(u, ptsOf(pts, slotOf(f[1], k))), /** @type {readonly string[]} */ ([])).filter(x => x !== top), depth + 1))
        return [/** @type {const} */ ([where, ss]), ...inner]
    }
    return nodes.flatMap(([n, xs]) => from(n, xs.filter(x => x !== top), 0))
}

/**
 * The representation of each site: a product, or an object made once
 * where its literal stands, with the first reason, to a fixpoint over
 * sinks, nested fields and joins. A run that exhausted its budget makes
 * every site an object. `relaxed` as {@link sharingIn} has it.
 *
 * @type {(facts: readonly Fact[], solved: Solved, relaxed?: boolean) => Report}
 */
export const decide = (facts, solved, relaxed = false) => {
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
    const compatible = compatibleIn(sites, pts, relaxed)
    const sharing = sharingIn(sites, pts, relaxed)
    const groups = groupsOf(sites, pts, all, relaxed)
    // Joins: a node that may hold a site and something unknown, or sites of two shapes, needs `any`.
    /** @type {readonly Found[]} */
    const joins = all.flatMap(/** @type {(e: readonly [string, readonly string[]]) => readonly Found[]} */ (([n, xs]) => {
        const ss = xs.filter(x => x !== top)
        if (ss.length > 0 && xs.includes(top)) { return ss.map(s => /** @type {const} */ ([s, 'join-mixed', n, `${n}: a site and a value that is not one`])) }
        const one = ss.length > 1 ? /** @type {Fact} */ (at(/** @type {string} */ (ss[0]))(sites)) : null
        if (one === null || ss.every(s => compatible(one, /** @type {Fact} */ (at(s)(sites))))) { return [] }
        // Incompatible only past the nest limit: an object as well, and counted as a truncation.
        const truncated = ss.every(s => sharing(one, /** @type {Fact} */ (at(s)(sites))) !== 'no')
        return ss.map(s => truncated
            ? /** @type {const} */ ([s, 'depth-truncated', n, `${n}: sites nested deeper than the analysis follows`])
            : /** @type {const} */ ([s, 'join-incompatible', n, `${n}: sites of shapes that no one product holds`]))
    }))
    /** @type {readonly Found[]} */
    const first = [...budgeted, ...sunk, ...joins]
    let rounds = 0
    /** @type {readonly Found[]} */
    let found = first
    while (found.length > 0) {
        rounds = rounds + 1
        made = found.reduce(/** @type {(m: OrderedMap<readonly [Reason, string, string]>, x: Found) => OrderedMap<readonly [Reason, string, string]>} */ ((m, [s, code, node, label]) => s === top || at(s)(m) !== null ? m : setReplace(s)(/** @type {const} */ ([code, node, label]))(m)), made)
        const now = made
        // Nested: what a materialized site holds in a field is boxed with it.
        const nested = siteIds.flatMap(s => at(s)(now) === null ? [] : /** @type {readonly string[]} */ (at(s)(slots)).flatMap(k => ptsOf(pts, slotOf(s, k)).map(x => /** @type {const} */ ([x, 'nested', slotOf(s, k), `a field of ${s}, an object`]))))
        // Joins with an object: every site that a node may hold has the one representation.
        const joined = groups.flatMap(([n, ss]) => ss.some(s => at(s)(now) !== null) ? ss.map(s => /** @type {const} */ ([s, 'join-with-object', n, `${n}: a site that may be an object`])) : [])
        found = [...nested, ...joined].filter(([s]) => s !== top && at(s)(now) === null)
    }
    const done = made
    /** @type {readonly SiteReport[]} */
    const reports = siteIds.map(s => {
        // `sites` holds only the facts of sites.
        const [, , fn, keys, , , , literal, context] = /** @type {SiteFact} */ (at(s)(sites))
        const m = at(s)(done)
        return { site: s, fn, context, literal, keys, proposed: m === null ? 'product' : 'object', reason: m === null ? null : m[0], node: m === null ? null : m[1], label: m === null ? null : m[2] }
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

/** The default length of the call strings: one inlined call (k = 1). @type {number} */
export const defaultDepth = 1

/** The default number of steps that the solver may take before every literal of the module is made an object. @type {number} */
export const defaultBudget = 50_000_000

/**
 * The bindings that a module exports by name: the values of its exit's
 * object that are bindings.
 *
 * @type {(module: Block) => readonly BindingId[]}
 */
const exportsOf = ({ exit }) => {
    const v = exit[0] === 'yield' ? exit[1][0] : undefined
    const entries = v instanceof Array && v[0] === 'object' ? v[1] : []
    return entries.flatMap(x => x[0] === ':' && x[2] instanceof Array && x[2][0] === 'ref' ? [x[2][1]] : [])
}

/**
 * D1's representation of each object literal of a module, as the lowering
 * realizes it: `of(entries)` answers `'object'` where the literal must be
 * an object of `any`, made where it stands, and `'product'` where it may
 * stay a product. A literal is an object where any of its contexts says so;
 * two literals that are one entries array of FAST, which nothing promises
 * against, are an object where either is; a literal that the analysis did
 * not see, such as one the lowering makes, is an object. Where the solver
 * runs past its budget, every literal is an object: no product decision of
 * an unfinished propagation is kept. `stats` counts what the analysis
 * decided, for a log, not what the lowering realized.
 *
 * @type {(module: Block, depth?: number, budget?: number) => Represented}
 */
export const represent = (module, depth = defaultDepth, budget = defaultBudget) => {
    const facts = factsOf(module, exportsOf(module), depth)
    const solved = solve(facts, budget)
    const literals = facts.flatMap(f => f[0] === 'site' ? [f[7]] : []).reduce((m, l) => setReplace(l)(true)(m), /** @type {OrderedMap<boolean>} */ (null))
    const count = toArray(mapEntries(literals)).length
    /** Each literal's representation of one way to decide, by its entries, and how many are objects. @type {(report: Report) => readonly [Represented['of'], number]} */
    const ofReport = report => {
        /** @type {OrderedMap<boolean>} */
        const objects = report.sites.reduce((m, r) => r.proposed === 'object' ? setReplace(r.literal)(true)(m) : m, /** @type {OrderedMap<boolean>} */ (null))
        /** @type {RefMap} */
        const byEntries = facts.reduce((m, f) => {
            if (f[0] !== 'site') { return m }
            const object = solved.exhausted || at(f[7])(objects) === true || m(f[6])[0] === 'object'
            return m(f[6], object ? 'object' : 'product')[1]
        }, emptyRefMap)
        return [entries => byEntries(entries)[0] === 'product' ? 'product' : 'object', solved.exhausted ? count : toArray(mapEntries(objects)).length]
    }
    const report = decide(facts, solved)
    const [of, objects] = ofReport(report)
    const [relaxed, relaxedObjects] = ofReport(decide(facts, solved, true))
    return {
        of,
        relaxed,
        stats: {
            sites: report.sites.length,
            literals: count,
            objects,
            products: count - objects,
            relaxedObjects,
            truncated: report.sites.filter(r => r.reason === 'depth-truncated').length,
            exhausted: solved.exhausted,
            steps: solved.steps,
        },
    }
}
