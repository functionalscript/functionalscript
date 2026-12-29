// LOCAL PROTOTYPE, not for a PR: which values precomputation may share
// between calls without a program being able to tell (JavaScript's object
// identity kept). Plain JavaScript on purpose; a real version would be an
// `.f.js` module with proofs.
//
// FJS_IDENTITY = off (today's behaviour) | strict (never share a new
// object) | escape (share where the object cannot leave the invocation)
//
// The rule behind `escape`: a value a closed node answers is made anew by
// every call in JavaScript. Sharing one between calls can be seen only if
// the value, or a part of it that the evaluation made, leaves the
// invocation: returned, thrown, or held by something returned. What stays
// inside an invocation is compared only with values of that invocation,
// and there one shared object behaves as one new object does.

import { identityAnalysis } from '../../analysis/module.f.js'

export const mode = process.env.FJS_IDENTITY ?? 'off'

export const stats = {
    functions: 0, rounds: 0, primitive: 0, old: 0, shared: 0, pinned: 0, copied: 0, copiedNodes: 0,
    sharedKinds: {}, pinnedKinds: {}, copiedKinds: {}, ms: 0, summaries: 0,
}

/** Values that exist apart from any one evaluation: captures and what they hold. */
const OLD = new WeakSet()

const isRef = v => typeof v === 'function' || (typeof v === 'object' && v !== null)

const fresh0 = ['entry', 'hasEntry', 'structEq', 'slice', 'charCodeAt']

/** A static function is one function by its name: it has no identity of an evaluation. */
const isStatic = v => {
    if (typeof v !== 'function') { return false }
    const d = v()
    return d.length === 1 && !fresh0.includes(d[0])
}

/** What stands for a value's identity: a member of a group is its group. */
const idOf = v => {
    if (typeof v === 'function') {
        const d = v()
        return d[0] === 'fn' ? d[1] : v
    }
    return v
}

const childrenOf = v => {
    if (typeof v === 'function') {
        const d = v()
        switch (d[0]) {
            case '=>': return d[2]
            case 'fn': return d[1][1]
            case 'refMap': return d.length === 2 ? [] : [d[2], d[3], d[4]]
            default: return []
        }
    }
    return Array.isArray(v) ? v : Object.values(v)
}

export const markOld = root => {
    let stack = [root]
    while (stack.length > 0) {
        const v = stack.pop()
        if (!isRef(v)) { continue }
        const id = idOf(v)
        if (OLD.has(id)) { continue }
        OLD.add(id)
        for (const c of childrenOf(v)) { stack.push(c) }
    }
}

const isFresh = v => isRef(v) && !isStatic(v) && !OLD.has(idOf(v))

const kindOf = v => typeof v === 'function' ? `function:${v()[0]}` : Array.isArray(v) ? 'array' : 'object'

// ---------------------------------------------------------------- abstract values

const NONE = new Set()
/** be: the new values a node may be; has: what may come out of it by reads, calls or throws. */
const EMPTY = { be: NONE, has: NONE }

const union = (...sets) => {
    let out = NONE
    for (const s of sets) {
        if (s.size === 0) { continue }
        if (out === NONE) { out = new Set(s) } else { for (const x of s) { out.add(x) } }
    }
    return out
}

const isToken = x => typeof x === 'object' && x !== null && x.token !== undefined && TOKENS.has(x)
const TOKENS = new WeakSet()
const token = (owner, index) => { const t = { token: index, owner, depth: 0, kids: {} }; TOKENS.add(t); return t }
/** What a read of an unknown argument answers, and what its use as a primitive may throw. */
const derive = (t, kind) => {
    if (t.kind === 'coerce' || (kind === 'read' && t.depth >= 3)) { return t }
    let d = t.kids[kind]
    if (d === undefined) {
        d = { token: t.token, owner: t.owner, depth: t.depth + 1, kids: {}, parent: t, kind }
        TOKENS.add(d)
        t.kids[kind] = d
    }
    return d
}
const isCallable = o => typeof o === 'function' || (Array.isArray(o) && o[0] === 'group')
const unionAbs = (...list) => ({ be: union(...list.map(x => x.be)), has: union(...list.map(x => x.has)) })

const tables = new WeakMap()
const tableOf = d => {
    let t = tables.get(d)
    if (t === undefined) {
        const [kind, table] = identityAnalysis(['=>', d[1], d[2].map(() => null), d[3], ...(d.length > 4 ? [d[4]] : [])])
        t = kind === 'error' || table.nodes.length < 2 ? null : table
        tables.set(d, t)
    }
    return t
}

const oldSummaries = new WeakMap()

const context = () => ({ leak: new Map(), sum: new Map() })

/** Everything new that may come out of a concrete value. */
const leakOfValue = (cx, v) => {
    if (!isFresh(v)) { return NONE }
    const id = idOf(v)
    let s = cx.leak.get(id)
    if (s !== undefined) { return s }
    s = new Set([id])
    cx.leak.set(id, s)
    if (typeof v === 'function' && v()[0] === '=>') {
        const sm = summary(cx, v)
        for (const x of sm.ret) { if (!isToken(x)) { s.add(x) } }
        for (const x of sm.thr) { if (!isToken(x)) { s.add(x) } }
    } else {
        for (const c of childrenOf(v)) { for (const x of leakOfValue(cx, c)) { s.add(x) } }
    }
    return s
}

const leak = (cx, a) => {
    if (a.be.size === 0) { return a.has }
    let out = new Set(a.has)
    for (const o of a.be) {
        if (isToken(o)) { out.add(o) } else { for (const x of leakOfValue(cx, o)) { out.add(x) } }
    }
    return out
}

const slotOf = v => ({ abs: isFresh(v) ? { be: new Set([v]), has: NONE } : EMPTY, conc: v })

/** What a call of a concrete closure may return and throw, its arguments as tokens. */
const summary = (cx, f) => {
    const memo = OLD.has(f) ? oldSummaries : cx.sum
    let s = memo.get(f)
    if (s !== undefined) { return s }
    stats.summaries += 1
    const d = f()
    s = { ret: new Set(), thr: new Set(), tokens: [], rest: null }
    s.rest = token(s, -1)
    memo.set(f, s)
    const t = tableOf(d)
    const captures = d[2]
    if (t === null) {
        // a primitive body returns nothing new; a refused one is not read
        return s
    }
    const env = {
        slot: k => slotOf(captures[k]),
        arg: i => ({ be: new Set([s.tokens[i] ??= token(s, i)]), has: NONE }),
        rest: () => ({ be: new Set([s.rest]), has: NONE }),
        self: { info: s, value: f },
        preset: null,
    }
    for (;;) {
        const before = s.ret.size + s.thr.size
        const r = interp(cx, t, t.nodes.length - 1, env)
        for (const x of r.ret) { s.ret.add(x) }
        for (const x of r.thr) { s.thr.add(x) }
        if (s.ret.size + s.thr.size === before) { break }
    }
    return s
}

const isSpread = x => Array.isArray(x) && x[0] === '...'

const primitiveStatics = ['Object.is', 'Object.keys', 'Number.isInteger', 'Number.isSafeInteger', 'Number.isNaN', 'Number.isFinite',
    'Math.log2', 'Math.trunc', 'Math.floor', 'Math.abs', 'Math.sqrt', 'Math.ceil', 'Math.imul', 'Math.max', 'Math.min', 'Math.fround',
    'Math.clz32', 'Math.round', 'encodeURIComponent', 'String.fromCharCode', 'hasEntry', 'structEq', 'charCodeAt']
const containerStatics = ['Object.values', 'Object.entries', 'Object.fromEntries', 'entry', 'slice', 'refMap']

const noCoerce = ['===', '!==', '!', 'typeof', 'Boolean', 'instanceof', 'in', 'memberPresent']

/**
 * One function's body, abstractly: what it may return and throw.
 * env.slot(k) / env.arg(i) / env.rest() answer {abs, conc}; env.preset maps
 * a node to its {abs, conc} where the caller knows it.
 */
const interp = (cx, t, f, env) => {
    const { nodes, scope } = t
    const A = []
    const C = []
    const info = []
    let esc = NONE
    const escape = s => { if (s.size > 0) { esc = union(esc, s) } }
    const a = x => Array.isArray(x) ? (A[x[1]] ?? EMPTY) : EMPTY
    const c = x => Array.isArray(x) ? C[x[1]] : x
    const lk = x => leak(cx, a(x))

    /** A value used as a primitive: its own conversion functions may run, and throw. */
    const coerceSet = l => {
        if (l.size === 0) { return }
        for (const o of l) { if (!isToken(o) && isCallable(o)) { escape(l); return } }
        for (const o of l) { if (isToken(o)) { escape(new Set([derive(o, 'coerce')])) } }
    }
    const coerce = x => coerceSet(lk(x))

    const read = (abs, key) => {
        if (abs.be.size === 0) { return abs }
        let be = NONE
        let has = abs.has
        for (const o of abs.be) {
            if (isToken(o)) { be = union(be, new Set([derive(o, 'read')])); continue }
            if (typeof o === 'function') { continue }
            const kids = key === undefined ? childrenOf(o) : Object.hasOwn(o, key) ? [o[key]] : []
            for (const k of kids) { if (isFresh(k)) { be = union(be, new Set([k])) } }
        }
        return { be, has }
    }
    const literalKey = k => Array.isArray(k) ? (typeof C[k[1]] === 'string' || typeof C[k[1]] === 'number' ? String(C[k[1]]) : undefined) : String(k)

    const argsLeak = items => union(...items.map(it => lk(isSpread(it) ? it[1] : it)))

    /** Exact knowledge of what a callee operand is, where there is any. */
    const targets = x => {
        if (!Array.isArray(x)) { return null }
        const j = x[1]
        if (info[j] !== undefined) { return [info[j]] }
        const cv = C[j]
        if (typeof cv === 'function') { return cv()[0] === '=>' ? [summary(cx, cv)] : null }
        // what a node *may* be is no exact knowledge: it may also be something old and unknown
        return null
    }

    /** A summary's set with its tokens replaced by what the call passes. */
    const subst = (set, sm, map, all) => {
        const resolve = x => x.parent === undefined ? (x.token === -1 || map === null ? all : (map[x.token] ?? EMPTY))
            : read(resolve(x.parent), undefined)
        let out = NONE
        for (const x of set) {
            if (isToken(x) && x.owner === sm) {
                if (x.kind === 'coerce') {
                    const l = leak(cx, resolve(x.parent))
                    let whole = false
                    for (const o of l) { if (!isToken(o) && isCallable(o)) { whole = true } }
                    if (whole) { out = union(out, l) } else { for (const o of l) { if (isToken(o)) { out = union(out, new Set([derive(o, 'coerce')])) } } }
                } else {
                    out = union(out, leak(cx, resolve(x)))
                }
            } else {
                out = union(out, new Set([x]))
            }
        }
        return out
    }

    /** A call of exactly known functions, its arguments by place. */
    const exact = (list, map, all) => {
        let ret = NONE
        for (const sm of list) {
            ret = union(ret, subst(sm.ret, sm, map, all))
            escape(subst(sm.thr, sm, map, all))
        }
        return ret
    }

    /** A call of whatever `abs` may be. */
    const inexact = (abs, all) => {
        let out = union(abs.has, all)
        for (const o of abs.be) {
            if (isToken(o)) { out = union(out, new Set([o])) }
            else if (typeof o === 'function') { out = union(out, leakOfValue(cx, o)) }
        }
        escape(out)
        return out
    }

    const call = (calleeOp, items) => {
        const all = argsLeak(items)
        if (Array.isArray(calleeOp)) {
            const tag = nodes[calleeOp[1]][0]
            if (primitiveStatics.includes(tag)) { for (const it of items) { coerce(isSpread(it) ? it[1] : it) } return EMPTY }
            if (containerStatics.includes(tag)) { return { be: NONE, has: all } }
            const cv = C[calleeOp[1]]
            // an old function given nothing new can answer nothing new
            if (all.size === 0 && typeof cv === 'function' && !isFresh(cv)) { return EMPTY }
        }
        const list = targets(calleeOp)
        if (list !== null) {
            const spread = items.some(isSpread)
            return { be: NONE, has: exact(list, spread ? null : items.map(it => a(it)), unionAbs(...items.map(it => a(isSpread(it) ? it[1] : it)))) }
        }
        return { be: NONE, has: inexact(a(calleeOp), all) }
    }

    /** A callback given by place, called with `map`. */
    const callback = (op, map) => {
        const allAbs = unionAbs(...Object.values(map))
        const all = leak(cx, allAbs)
        const list = targets(op)
        if (list !== null) {
            let ret = NONE
            let thr = NONE
            for (const sm of list) {
                ret = union(ret, subst(sm.ret, sm, map, allAbs))
                thr = union(thr, subst(sm.thr, sm, map, allAbs))
            }
            return { ret, thr }
        }
        const abs = a(op)
        if (abs.be.size === 0 && abs.has.size === 0 && all.size === 0) { return { ret: NONE, thr: NONE } }
        const out = union(leak(cx, abs), all)
        return { ret: out, thr: out }
    }

    /** A built-in method of an array `recv`. */
    const arrayMethod = (recv, name, items) => {
        const elements = read(recv, undefined)
        const EL = leak(cx, elements)
        const RL = leak(cx, recv)
        const first = items[0]
        const plain = items.length > 0 && !items.some(isSpread)
        const conservative = () => { const out = union(RL, argsLeak(items)); escape(out); return { be: NONE, has: out } }
        switch (name) {
            case 'at': { for (const it of items) { coerce(isSpread(it) ? it[1] : it) } return elements }
            case 'includes': case 'indexOf': case 'lastIndexOf': { for (const it of items.slice(1)) { coerce(isSpread(it) ? it[1] : it) } return EMPTY }
            case 'join': case 'toString': {
                coerceSet(EL)
                for (const it of items) { coerce(isSpread(it) ? it[1] : it) }
                return EMPTY
            }
            case 'slice': case 'toReversed': case 'flat': case 'concat': case 'with': case 'toSpliced':
                return { be: NONE, has: union(EL, argsLeak(items)) }
            case 'toSorted': {
                if (items.length === 0) { return { be: NONE, has: EL } }
                if (!plain) { return conservative() }
                escape(callback(first, { 0: elements, 1: elements }).thr)
                return { be: NONE, has: EL }
            }
            case 'find': case 'findLast': case 'filter': case 'some': case 'every': case 'findIndex': case 'findLastIndex': {
                if (!plain) { return conservative() }
                escape(callback(first, { 0: elements, 2: recv }).thr)
                return name === 'find' || name === 'findLast' ? elements : name === 'filter' ? { be: NONE, has: EL } : EMPTY
            }
            case 'map': case 'flatMap': {
                if (!plain) { return conservative() }
                const r = callback(first, { 0: elements, 2: recv })
                escape(r.thr)
                return { be: NONE, has: r.ret }
            }
            case 'reduce': case 'reduceRight': {
                if (!plain) { return conservative() }
                let acc = items.length > 1 ? a(items[1]) : elements
                for (;;) {
                    const r = callback(first, { 0: acc, 1: elements, 3: recv })
                    escape(r.thr)
                    const next = union(acc.has, r.ret)
                    if (next.size === acc.has.size) { break }
                    acc = { be: acc.be, has: next }
                }
                return acc
            }
            default: return conservative()
        }
    }

    /** `recv.name(items)`: a built-in of the receiver's type or a function it owns. */
    const method = (recvOp, recv, conc, name, items) => {
        const all = argsLeak(items)
        if (recv.be.size === 0 && recv.has.size === 0 && all.size === 0) { return EMPTY }
        const conservative = () => { const out = union(leak(cx, recv), all); escape(out); return { be: NONE, has: out } }
        if (name === undefined || conc === undefined || conc === null) { return conservative() }
        // the receiver is exactly known
        if (typeof conc !== 'object') {
            // a primitive's or a function's built-in: a callback given to it may throw what it holds
            escape(all)
            return EMPTY
        }
        if (Array.isArray(conc)) { return arrayMethod(recv, name, items) }
        if (!Object.hasOwn(conc, name)) { return conservative() }
        const own = conc[name]
        if (typeof own === 'function' && own()[0] === '=>') {
            if (all.size === 0 && !isFresh(own)) { return EMPTY }
            const spread = items.some(isSpread)
            return { be: NONE, has: exact([summary(cx, own)], spread ? null : items.map(it => a(it)), unionAbs(...items.map(it => a(isSpread(it) ? it[1] : it)))) }
        }
        return { be: NONE, has: inexact(isFresh(own) ? { be: new Set([own]), has: NONE } : EMPTY, all) }
    }

    /** The steps after a value: `pending` is the receiver and name a call step would call. */
    const chain = (abs, conc, step, pending) => {
        while (step !== undefined) {
            const [tag, arg, next] = step
            if (tag === '|.') {
                const key = literalKey(arg)
                if (Array.isArray(arg)) { coerce(arg) }
                pending = { recv: abs, conc, name: key }
                conc = conc !== null && typeof conc === 'object' && key !== undefined && Object.hasOwn(conc, key) ? conc[key] : undefined
                abs = read(abs, key)
            } else {
                if (pending !== null) {
                    abs = method(null, pending.recv, pending.conc, pending.name, arg)
                } else {
                    const all = argsLeak(arg)
                    abs = { be: NONE, has: inexact(abs, all) }
                }
                conc = undefined
                pending = null
            }
            step = next
        }
        return [abs, conc]
    }

    const scopeOf = (j, slotOps, selfValue) => {
        // a function the body makes: its own arguments as tokens
        const sm = { ret: new Set(), thr: new Set(), tokens: [], rest: null }
        sm.rest = token(sm, -1)
        const inner = {
            slot: k => ({ abs: a(slotOps[k]), conc: c(slotOps[k]) }),
            arg: i => ({ be: new Set([sm.tokens[i] ??= token(sm, i)]), has: NONE }),
            rest: () => ({ be: new Set([sm.rest]), has: NONE }),
            self: { info: sm, value: undefined },
            preset: null,
        }
        for (;;) {
            const before = sm.ret.size + sm.thr.size
            const r = interp(cx, t, j, inner)
            for (const x of r.ret) { sm.ret.add(x) }
            for (const x of r.thr) { sm.thr.add(x) }
            if (sm.ret.size + sm.thr.size === before) { break }
        }
        return sm
    }

    for (let i = 0; i < nodes.length; i += 1) {
        if (scope[i] !== f) { continue }
        const known = env.preset?.get(i)
        if (known !== undefined) { A[i] = known.abs; C[i] = known.conc; continue }
        const node = nodes[i]
        switch (node[0]) {
            case 'arg': { A[i] = env.arg(node[1]); break }
            case 'rest': { A[i] = env.rest(); break }
            case 'frame': { const s = env.slot(node[1]); A[i] = s.abs; C[i] = s.conc; break }
            case 'self': {
                if (node.length === 1 && env.self.info !== null) {
                    info[i] = env.self.info
                    const v = env.self.value
                    C[i] = v
                    A[i] = v !== undefined ? slotOf(v).abs
                        : { be: NONE, has: new Set([...env.self.info.ret, ...env.self.info.thr].filter(x => !(isToken(x) && x.owner === env.self.info))) }
                } else { A[i] = EMPTY }
                break
            }
            case '[]': { A[i] = { be: NONE, has: argsLeak(node[1]) }; break }
            case '{}': {
                let has = NONE
                for (const p of node[1]) {
                    if (p[0] === '...') { has = union(has, lk(p[1])) } else { coerce(p[1]); has = union(has, lk(p[2])) }
                }
                A[i] = { be: NONE, has }
                break
            }
            case '=>': {
                const sm = scopeOf(i, node[2])
                info[i] = sm
                A[i] = { be: NONE, has: new Set([...sm.ret, ...sm.thr].filter(x => !(isToken(x) && x.owner === sm))) }
                break
            }
            case 'group': { A[i] = { be: NONE, has: argsLeak(node[1]) }; break }
            case 'fn': { A[i] = a(node[1]); break }
            case '()': { A[i] = call(node[1], node[2]); break }
            case '?.()': {
                const r = call(node[1], node[2]);
                [A[i]] = chain(r, undefined, node[3], null)
                break
            }
            case '.': case '?.': {
                const key = literalKey(node[2])
                if (Array.isArray(node[2])) { coerce(node[2]) }
                const recv = a(node[1])
                const conc = c(node[1])
                const step = node[3]
                const value = conc !== null && typeof conc === 'object' && key !== undefined && Object.hasOwn(conc, key) ? conc[key] : undefined
                const [abs, cv] = chain(read(recv, key), value, step, { recv, conc, name: key })
                A[i] = abs
                C[i] = cv
                break
            }
            case ',': { const last = node[1].at(-1); A[i] = a(last); C[i] = c(last); break }
            case 'throw': { escape(lk(node[1])); A[i] = EMPTY; break }
            case '?:': { A[i] = { be: union(a(node[2]).be, a(node[3]).be), has: union(a(node[2]).has, a(node[3]).has) }; break }
            case '&&': case '||': case '??': { A[i] = { be: union(a(node[1]).be, a(node[2]).be), has: union(a(node[1]).has, a(node[2]).has) }; break }
            case 'tryFold': {
                const out = union(lk(node[1]), lk(node[2]), lk(node[3]), lk(node[4]))
                escape(out)
                A[i] = { be: NONE, has: out }
                break
            }
            default: {
                if (node.length > 1 && !noCoerce.includes(node[0])) {
                    for (const x of node.slice(1)) { if (Array.isArray(x) && x[0] === '#') { coerce(x) } }
                }
                A[i] = EMPTY
            }
        }
    }
    const body = nodes[f][3]
    return { ret: lk(body), thr: esc }
}

// ---------------------------------------------------------------- copies

const copyLimit = Number(process.env.FJS_IDENTITY_COPY_LIMIT ?? 4096)

/** Whether a new value is arrays and objects of primitives, old values and such data. */
const copyable = (v, budget) => {
    if (!isFresh(v)) { return true }
    if (typeof v === 'function') { return false }
    budget.left -= 1
    if (budget.left < 0) { return false }
    return (Array.isArray(v) ? v : Object.values(v)).every(c => copyable(c, budget))
}

/** The expression that makes a copyable value anew; an old value is read through `lift`. */
export const newCopies = () => new Map()

export const copyExp = (v, lift, memo) => {
    if (v === undefined) { return ['undefined'] }
    if (!isRef(v)) { return v }
    let e = memo.get(v)
    if (e !== undefined) { return e }
    stats.copiedNodes += 1
    e = !isFresh(v) ? lift(v)
        : Array.isArray(v) ? ['[]', v.map(c => copyExp(c, lift, memo))]
        : ['{}', Object.entries(v).map(([k, c]) => [':', k, copyExp(c, lift, memo)])]
    memo.set(v, e)
    return e
}

// ---------------------------------------------------------------- the policy

const intersects = (x, y) => { for (const o of x) { if (y.has(o)) { return true } } return false }

const count = (table, key) => { table[key] = (table[key] ?? 0) + 1 }

/**
 * The closed nodes of `done` that must stay computed at each call.
 * Called until it answers none; `last` says the answer will be used.
 */
export const policy = ({ table, self, slots, unknown, reached, results, done, top }) => {
    if (mode === 'off') { return { pin: [], copy: [] } }
    const started = performance.now()
    try {
        if (top) { for (const s of slots) { markOld(s) } }
        const valueOf = i => results[reached.indexOf(i)][1]
        const candidates = done.filter(i => isFresh(valueOf(i)))
        let bad = []
        if (mode === 'strict') {
            bad = candidates
        } else if (candidates.length > 0) { // escape, copy
            const cx = context()
            const preset = new Map()
            reached.forEach((i, at) => {
                const [kind, value] = results[at]
                if (kind !== 'ok' || !done.includes(i)) { return }
                preset.set(i, candidates.includes(i) ? { abs: { be: new Set([value]), has: NONE }, conc: value } : { abs: EMPTY, conc: value })
            })
            const env = {
                slot: k => unknown.includes(k) ? { abs: EMPTY, conc: undefined } : slotOf(slots[k]),
                arg: () => EMPTY,
                rest: () => EMPTY,
                self: { info: null, value: undefined },
                preset,
            }
            const r = interp(cx, table, self, env)
            const escaped = union(r.ret, r.thr)
            const leaks = new Map(candidates.map(i => [i, leakOfValue(cx, valueOf(i))]))
            bad = candidates.filter(i => intersects(leaks.get(i), escaped))
            // what shares a new object with a value computed at each call would be two objects there
            for (;;) {
                const more = candidates.filter(i => !bad.includes(i) && bad.some(j => intersects(leaks.get(i), leaks.get(j))))
                if (more.length === 0) { break }
                bad = [...bad, ...more]
            }
        }
        // a new value that is data alone may be made anew at each call from its content
        let copy = []
        if (mode === 'copy' && bad.length > 0) {
            const cx = context()
            const leaks = new Map(bad.map(i => [i, leakOfValue(cx, valueOf(i))]))
            copy = bad.filter(i => copyable(valueOf(i), { left: copyLimit }))
            // one that shares an object with another kept value would need that object made once for both
            copy = copy.filter(i => !bad.some(j => j !== i && intersects(leaks.get(i), leaks.get(j))))
            bad = bad.filter(i => !copy.includes(i))
        }
        stats.rounds += 1
        if (bad.length === 0) {
            stats.copied += copy.length
            for (const i of copy) { count(stats.copiedKinds, `${table.nodes[i][0]} ${kindOf(valueOf(i))}`) }
            stats.functions += 1
            for (const i of done) {
                if (copy.includes(i)) { continue }
                const v = valueOf(i)
                if (!isRef(v)) { stats.primitive += 1 } else if (!isFresh(v)) { stats.old += 1 } else { stats.shared += 1; count(stats.sharedKinds, `${table.nodes[i][0]} ${kindOf(v)}`) }
            }
        } else {
            stats.pinned += bad.length
            for (const i of bad) { count(stats.pinnedKinds, `${table.nodes[i][0]} ${kindOf(valueOf(i))}${i === self - 1 ? ' root' : ''}`) }
        }
        return { pin: bad, copy }
    } finally {
        stats.ms += performance.now() - started
    }
}

if (process.env.FJS_IDENTITY_STATS) {
    process.on('exit', () => { console.error(`[identity ${mode}] ${JSON.stringify(stats)}`) })
}
