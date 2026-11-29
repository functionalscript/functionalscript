/**
 * How a program links L1 ([slice 11](../../todo/slices.md)): the linked
 * names of L1's functions and constants, `l1.add`, the terms of L1 that
 * read them so, what a term calls or reads of its own module, `link`, which
 * merges a program with the bodies of L1 that it reaches, `linkAny`, which
 * merges Any's IR module the same way so scalar ops become the program's
 * own functions ([checkpoint 4e](../../../../doc/sasha-gil/ir/runtime-in-ir.md)),
 * `linkString`, which merges String's IR path after Any
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S3;
 * [long-strings.md](../../../../doc/sasha-gil/ir/long-strings.md) H3d),
 * `linkHeap`, which merges a Heap arena after String
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md) H3d),
 * `linkCrossing`, which wraps each place a value crosses into NaNVM so a
 * long IR string becomes a NaNVM string
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md)),
 * and `errorTable`, which reads L1's error table from its text, for
 * [the lowering](../module.f.js).
 *
 * @module
 *
 * @import { Block } from '../../../js/ast/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { ConstantOf, Fn, Module, Param, Term, Type } from '../../types.ts'
 */

import { error, ok } from '../../../types/result/module.f.js'
import { any, array, builder, func, memory, object, string, units } from '../../l0/module.f.js'
import {
    and, call, code, definedBy, eq, f64, fn, get, hint, i, if_, le, let_, misuse, n, never, only, or, own, terms, u, unseal,
} from '../../module.f.js'
import { BLOCK, IR_STRING, KIND, REF_TAG } from '../../runtime/box/module.f.js'
import { most } from '../../runtime/string/heap.f.js'

/**
 * Which of a term's names a linker renames: a call `module.name`, a function
 * value `code name` of the module's own (`self`), or a constant `module.name`.
 *
 * @typedef {'call' | 'code' | 'constant'} NameUse
 */

/**
 * A term with each name that `linked` answers for rewritten to that name of
 * `self`, and every other name kept. The one walker that every linker uses.
 *
 * @type {(linked: (module: string, name: string, use: NameUse) => string | null) => (t: Term) => Term}
 */
const renamed = linked => {
    /** @type {(module: string, name: string, use: NameUse) => readonly [string, string]} */
    const named = (module, name, use) => {
        const to = linked(module, name, use)
        return to === null ? [module, name] : ['self', to]
    }
    /** @type {(t: Term) => Term} */
    const go = t => {
        switch (t[0]) {
            case 'let': { return ['let', t[1], go(t[2]), go(t[3])] }
            case 'op': { return t[3] === undefined ? ['op', t[1], t[2].map(go)] : ['op', t[1], t[2].map(go), t[3]] }
            case 'call': { return ['call', ...named(t[1], t[2], 'call'), t[3].map(go)] }
            case 'code': { return ['code', named('self', t[1], 'code')[1]] }
            case 'call_ref': { return ['call_ref', go(t[1]), t[2].map(go)] }
            case 'make': { return ['make', t[1].map(([k, x]) => /** @type {const} */ ([k, go(x)]))] }
            case 'field': { return ['field', go(t[1]), t[2]] }
            case 'variant': { return ['variant', t[1], t[2], go(t[3])] }
            case 'match': { return ['match', go(t[1]), t[2].map(([vs, b, x]) => /** @type {const} */ ([vs, b, go(x)]))] }
            case 'block': { return ['block', t[1], t[2], go(t[3])] }
            case 'loop': { return ['loop', t[1], t[2].map(([k, type, x]) => /** @type {const} */ ([k, type, go(x)])), go(t[3])] }
            case 'br': { return ['br', t[1], go(t[2])] }
            case 'constant': { return ['constant', ...named(t[1], t[2], 'constant')] }
            default: { return t }
        }
    }
    return go
}

/** The functions and constants of the module's own that a term calls or reads, by their names. @type {(t: Term) => readonly string[]} */
export const uses = t => [
    ...(t[0] === 'call' && t[1] === 'self' ? [t[2]] : t[0] === 'code' ? [t[1]] : t[0] === 'constant' && t[1] === 'self' ? [t[2]] : []),
    ...terms(t).flatMap(uses),
]

/**
 * How one runtime module links into a program.
 *
 * - `prefix` gives the linked name of each of the runtime's functions and
 *   constants, `l1.add`, `any.kind`, `string.length`.
 * - `redirect` says which names of the program's bodies the runtime takes
 *   over: an import that the program calls or reads, `Any.kind`, which
 *   becomes `self.any.kind`. The runtime's own bodies keep their imports,
 *   as String's long miss keeps `String.length`.
 * - `roots` are names of the runtime that are linked whether the program
 *   reaches them or not: the hooks that a defined type names.
 *
 * @typedef {{
 *   readonly prefix: (name: string) => string,
 *   readonly redirect: (module: string, name: string, use: NameUse) => boolean,
 *   readonly roots: readonly string[],
 * }} Linker
 */

/**
 * The functions and constants of a program that links a runtime: the
 * program's own, with its bodies redirected, and those of the runtime that
 * they reach, themselves or through others of the runtime, or that `roots`
 * names, each by its linked name, the runtime's constants first, since a
 * constant of the program may read one. A name of the program's own that is
 * one of the reached linked names is refused.
 *
 * @type {(linker: Linker) => (runtime: Module, program: Module) => Result<Pick<Module, 'constants' | 'functions'>, string>}
 */
const merged = ({ prefix, redirect, roots }) => (runtime, program) => {
    const runtimeConstants = runtime.constants ?? []
    const names = [...runtime.functions.map(([k]) => k), ...runtimeConstants.map(([k]) => k)]
    // The runtime's bodies: a call, value or read of its own `self` name.
    const own = renamed((module, name) => module === 'self' && names.includes(name) ? prefix(name) : null)
    // The program's bodies: the imports that the runtime takes over.
    const taken = renamed((module, name, use) => redirect(module, name, use) ? prefix(name) : null)
    /** @type {readonly (readonly [string, Fn])[]} */
    const linkedFunctions = runtime.functions.map(([k, f]) => [prefix(k), { ...f, body: own(f.body) }])
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    const linkedConstants = runtimeConstants.map(([k, c]) => [prefix(k), { type: c.type, value: own(c.value) }])
    /** @type {readonly (readonly [string, Fn])[]} */
    const functions = program.functions.map(([k, f]) => [k, { ...f, body: taken(f.body) }])
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    const constants = (program.constants ?? []).map(([k, c]) => [k, { type: c.type, value: taken(c.value) }])
    /** @type {(name: string) => readonly string[]} */
    const usesOf = name => {
        const f = linkedFunctions.find(([k]) => k === name)
        const c = linkedConstants.find(([k]) => k === name)
        return f !== undefined ? uses(f[1].body) : c !== undefined ? uses(c[1].value) : []
    }
    let todo = [
        ...roots.map(prefix),
        ...functions.flatMap(([, f]) => uses(f.body)),
        ...constants.flatMap(([, c]) => uses(c.value)),
    ]
    /** @type {readonly string[]} */
    let reached = []
    let k = 0
    while (k < todo.length) {
        const x = todo[Number(k)]
        k = k + 1
        if (!reached.includes(x)) {
            reached = [...reached, x]
            todo = [...todo, ...usesOf(x)]
        }
    }
    const all = reached
    /** @type {(name: string) => boolean} */
    const kept = name => all.includes(name)
    /** @type {(name: string) => boolean} */
    const linked = name => kept(name) && (linkedFunctions.find(([x]) => x === name) !== undefined || linkedConstants.find(([x]) => x === name) !== undefined)
    const collide = [...functions, ...constants].find(([x]) => linked(x))
    return collide !== undefined ? error(`${collide[0]} is already a function or constant of the program`) : ok({
        constants: [...linkedConstants.filter(([x]) => kept(x)), ...constants],
        functions: [...functions, ...linkedFunctions.filter(([x]) => kept(x))],
    })
}

/** The name of a function or a constant of L1 in a program that links it: `l1.add`, `l1.#c0`. @type {(name: string) => string} */
export const linkedName = name => `l1.${name}`

/**
 * A program that links L1, as one module
 * ([slice 11](../../todo/slices.md)): the program's functions and constants,
 * and those of L1 that they call or read, themselves or through others of
 * L1, each by its linked name, `l1.add`, L1's constants first, since a
 * constant of the program may call L1. The program already names L1's by
 * their linked names, so nothing of its own is redirected. The program
 * exports what it exports, and L1 nothing. Both import the runtime's
 * interfaces, and a program that imports others than L1 does, or that has
 * its own function or constant of a reached linked name, is refused.
 *
 * @type {(l1: Module) => (program: Module) => Result<Module, string>}
 */
export const link = l1 => program => {
    const names = program.imports.map(([k]) => k).join(' ')
    if (l1.imports.map(([k]) => k).join(' ') !== names) { return error(`L1 imports ${l1.imports.map(([k]) => k).join(' ')}, and the program ${names}`) }
    const m = merged({ prefix: linkedName, redirect: () => false, roots: [] })(l1, program)
    return m[0] === 'error' ? m : ok({ imports: program.imports, ...m[1], exports: program.exports })
}

/** The name of a function or a constant of Any in a program that links it: `any.kind`, `any.undefined`. @type {(name: string) => string} */
export const linkedAnyName = name => `any.${name}`

/**
 * A program that links Any's IR module
 * ([checkpoint 4e](../../../../doc/sasha-gil/ir/runtime-in-ir.md)): drops the `Any`
 * import, keeps `Ref` (and the rest of L0), defines `any`, rewrites every
 * `Any.*` call and constant to a linked name `any.kind` (as L1 uses
 * `l1.add`), and merges the bodies of Any that the program reaches —
 * always including the hooks that `defines` names and whatever they call.
 * Linked names leave the program's own exports free, so a program may
 * still export `kind`. Any exports nothing into the program's export
 * list. A program that already defines a type, that imports no `Any`, or
 * whose own name collides with a reached linked name, is refused.
 *
 * @type {(any: Module) => (program: Module) => Result<Module, string>}
 */
export const linkAny = any => program => {
    const own = definedBy(program)
    if (own !== null) { return error(`the program already defines ${own}`) }
    if (any.defines === undefined) { return error('Any has no defines') }
    if (program.imports.find(([k]) => k === 'Any') === undefined) { return error('the program imports no Any') }
    const withoutAny = program.imports.filter(([k]) => k !== 'Any')
    const refImport = any.imports.find(([k]) => k === 'Ref')
    if (refImport === undefined) { return error('Any imports no Ref') }
    // Imports that Any needs and the program does not yet have: Ref, and Heap
    // where Any's hooks count references into the IR heap (H3a / H3d).
    const needed = any.imports.filter(([k]) => withoutAny.find(([j]) => j === k) === undefined)
    /** @type {Module['imports']} */
    const imports = [...needed, ...withoutAny]
    /** The hooks that a module which defines `any` must hold. */
    const hooks = any.defines.types.flatMap(([, d]) => [d.kind, d.dup, d.drop].flatMap(x => x === undefined ? [] : [x]))
    const m = merged({ prefix: linkedAnyName, redirect: module => module === 'Any', roots: hooks })(any, program)
    if (m[0] === 'error') { return m }
    /** @type {NonNullable<Module['defines']>} */
    const defines = {
        name: /** @type {string} */ (definedBy(any)),
        types: any.defines.types.map(([type, d]) => /** @type {const} */ ([type, {
            ...d,
            ...(d.kind === undefined ? {} : { kind: linkedAnyName(d.kind) }),
            ...(d.dup === undefined ? {} : { dup: linkedAnyName(d.dup) }),
            ...(d.drop === undefined ? {} : { drop: linkedAnyName(d.drop) }),
        }])),
    }
    return ok({ imports, defines, ...m[1], exports: program.exports })
}

/** The name of a String short-path function in a program that links it: `string.length`. @type {(name: string) => string} */
export const linkedStringName = name => `string.${name}`

/**
 * String ops that an IR String module may take over. Allocators stay L0
 * imports; a short-only module exports length/unit, and the heap module
 * also exports concat/substring ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md) H3d).
 *
 * @type {readonly string[]}
 */
const stringOps = ['length', 'unit', 'concat', 'substring']

/**
 * A program that links a String IR module
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S3;
 * [long-strings.md](../../../../doc/sasha-gil/ir/long-strings.md) H3d):
 * keeps the `String` import for the long miss and for allocators, rewrites
 * every call of an op that the String module exports to a linked name
 * `string.length`, and merges the bodies of String that the program
 * reaches. String's own bodies keep their `String.*` imports, which are the
 * long miss (or, for the heap module, NaNVM's path). The program must
 * already define Any (after `linkAny`); String's standalone module defines
 * Any only so its bodies may `unseal` under check. Memory and Units stay
 * as the program already had them, or are taken from the String module
 * where it needs them and the program has none (as {@link linkHeap} does
 * for Memory) — never a different canonical interface. A heap String also
 * needs a counted, heap-aware Any (after `linkAny` of a withHeap Any): its
 * bodies' `Heap.alloc` have an import and each of Any's hooks classifies
 * IR-string boxes (dup and drop must exist and call Heap; kind must exist
 * and call Heap or map nibble 9 to string kind 4). A bare `Heap` import,
 * an uncounted Any, or a partially heap-aware Any is refused. A program
 * that imports no `String`, that does not define Any, or whose own name
 * collides with a reached linked name, is refused.
 *
 * @type {(stringModule: Module) => (program: Module) => Result<Module, string>}
 */
export const linkString = stringModule => program => {
    if (definedBy(program) !== 'Any') { return error('the program does not define Any') }
    if (program.imports.find(([k]) => k === 'String') === undefined) {
        return error('the program imports no String')
    }
    // Heap String bodies call Heap.alloc and seal IR boxes; plain Any cannot
    // classify them. linkAny(withHeap) installs a Heap import and a counted
    // Any whose hooks are each heap-aware — refuse a missing import, missing
    // dup/drop/kind, or a module where only some hooks know the IR heap
    // (dup/drop must call Heap; kind must call Heap or map the input's
    // kind nibble 9 to string kind 4 — not a dummy `eq(0, 9)`).
    if (stringModule.imports.find(([k]) => k === 'Heap') !== undefined) {
        if (program.imports.find(([k]) => k === 'Heap') === undefined) {
            return error('the program imports no Heap')
        }
        /** @type {(t: Term) => boolean} */
        const usesHeap = t =>
            ((t[0] === 'call' || t[0] === 'constant') && t[1] === 'Heap')
            || terms(t).some(usesHeap)
        /** `and(shr(…, 48), 0xf)` — the kind nibble of a box's bits. */
        /** @type {(t: Term) => boolean} */
        const isNibbleExtract = t => {
            if (t[0] !== 'op' || t[1] !== 'and' || t[2].length !== 2) { return false }
            const [a, b] = t[2]
            /** @type {(x: Term, y: Term) => boolean} */
            const shr48andF = (x, y) => x[0] === 'op' && x[1] === 'shr'
                && x[2].some(z => z[0] === 'lit' && z[2] === 48n)
                && y[0] === 'lit' && y[2] === 0xfn
            return shr48andF(a, b) || shr48andF(b, a)
        }
        // Locals bound to a kind nibble in this body.
        /** @type {(t: Term) => readonly string[]} */
        const nibbleLocalsOf = t => [
            ...(t[0] === 'let' && isNibbleExtract(t[2]) ? [t[1]] : []),
            ...terms(t).flatMap(nibbleLocalsOf),
        ]
        // withHeap's kind: match(eq(t, 9), true → 4, …) where t is the
        // input's kind nibble — not a dummy `eq(0, 9)`.
        /** @type {(t: Term, nibbles: readonly string[]) => boolean} */
        const mapsNibble9ToString = (t, nibbles) => {
            if (t[0] === 'match') {
                const scrut = t[1]
                if (scrut[0] === 'op' && scrut[1] === 'eq' && scrut[2].length === 2) {
                    const [a, b] = scrut[2]
                    /** @type {(x: Term) => boolean} */
                    const lit9 = x => x[0] === 'lit' && x[2] === 9n
                    /** @type {(x: Term) => boolean} */
                    const nibbleGet = x => x[0] === 'get' && nibbles.includes(x[1])
                    const isEqNibble9 = (lit9(a) && nibbleGet(b)) || (lit9(b) && nibbleGet(a))
                    const trueArm = t[2].find(([vs]) => vs !== null && vs.includes('true'))
                    const then4 = trueArm !== undefined
                        && trueArm[2][0] === 'lit' && trueArm[2][2] === 4n
                    if (isEqNibble9 && then4) { return true }
                }
            }
            return terms(t).some(x => mapsNibble9ToString(x, nibbles))
        }
        const hooks = (program.defines?.types ?? []).flatMap(([, d]) =>
            /** @type {const} */ ([['dup', d.dup], ['drop', d.drop], ['kind', d.kind]]))
        for (const [role, name] of hooks) {
            if (name === undefined) { return error(`Any has no ${role}`) }
            const f = program.functions.find(([k]) => k === name)
            if (f === undefined) { return error(`Any has no ${role}`) }
            const body = f[1].body
            const okHook = role === 'kind'
                ? usesHeap(body) || mapsNibble9ToString(body, nibbleLocalsOf(body))
                : usesHeap(body)
            if (!okHook) {
                return error(role === 'kind'
                    ? 'Any kind does not recognize IR-heap strings'
                    : `Any.${role} does not use Heap`)
            }
        }
    }
    const redirected = stringOps.filter(name => stringModule.exports.includes(name))
    const m = merged({
        prefix: linkedStringName,
        redirect: (module, name, use) => module === 'String' && use === 'call' && redirected.includes(name),
        roots: [],
    })(stringModule, program)
    if (m[0] === 'error') { return m }
    const withoutMemUnits = program.imports.filter(([k]) => k !== 'Memory' && k !== 'Units')
    // Keep Memory/Units the program already had (even when the String module
    // needs none); otherwise take the String module's own entries.
    /** @type {(name: string) => Module['imports']} */
    const keepOrTake = name => {
        const prior = program.imports.find(([k]) => k === name)
        if (prior !== undefined) { return [prior] }
        const fromString = stringModule.imports.find(([k]) => k === name)
        return fromString === undefined ? [] : [fromString]
    }
    /** @type {Module['imports']} */
    const imports = [...keepOrTake('Memory'), ...keepOrTake('Units'), ...withoutMemUnits]
    return ok({
        imports,
        defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
        ...m[1],
        exports: program.exports,
    })
}

/** The name of a Heap function or constant in a program that links it: `heap.alloc`. @type {(name: string) => string} */
export const linkedHeapName = name => `heap.${name}`

/**
 * A program that links a Heap arena
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md) H3d): drops the
 * `Heap` import, keeps the program's other imports and adds any the arena
 * needs that the program lacks (Memory, and any helper the arena calls),
 * rewrites every `Heap.*` call and constant to a linked name `heap.alloc`,
 * and merges the bodies of the arena that the program reaches. The program
 * must already define Any and import Heap (after `linkAny` of a withHeap
 * Any). A program that imports no `Heap`, that does not define Any, whose
 * own name collides with a reached linked name, or whose reached `Heap`
 * calls/reads the arena does not define as the same kind of member
 * (checked Any needs a `type_of` function; a constant named `alloc` does
 * not satisfy a `Heap.alloc` call), is refused.
 *
 * @type {(heapModule: Module) => (program: Module) => Result<Module, string>}
 */
export const linkHeap = heapModule => program => {
    if (definedBy(program) !== 'Any') { return error('the program does not define Any') }
    if (program.imports.find(([k]) => k === 'Heap') === undefined) {
        return error('the program imports no Heap')
    }
    const arenaFns = heapModule.functions.map(([k]) => k)
    const arenaConsts = (heapModule.constants ?? []).map(([k]) => k)
    // Heap members the program still calls or reads (Any's hooks after
    // linkAny, String bodies, the program's own). Refuse an arena that
    // lacks the matching kind of member — a function call needs a
    // function, a constant read needs a constant.
    /** @type {readonly (readonly ['call' | 'constant', string])[]} */
    let needed = []
    const note = renamed((module, name, use) => {
        if (module === 'Heap') {
            const kind = use === 'constant' ? /** @type {const} */ ('constant') : /** @type {const} */ ('call')
            if (!needed.some(([u, n]) => u === kind && n === name)) {
                needed = [...needed, [kind, name]]
            }
        }
        return null
    })
    for (const [, f] of program.functions) { note(f.body) }
    for (const [, c] of program.constants ?? []) { note(c.value) }
    const missing = needed.find(([use, name]) =>
        !(use === 'constant' ? arenaConsts.includes(name) : arenaFns.includes(name)))
    if (missing !== undefined) {
        const [use, name] = missing
        return error(use === 'constant'
            ? `the Heap arena has no constant ${name}`
            : `the Heap arena has no ${name}`)
    }
    const withoutHeap = program.imports.filter(([k]) => k !== 'Heap')
    // Arena imports the program lacks (Memory, Metrics, …): keep the
    // program's entry when present, otherwise take the arena's.
    const fromArena = heapModule.imports.filter(([k]) =>
        withoutHeap.find(([j]) => j === k) === undefined)
    /** @type {Module['imports']} */
    const imports = [...fromArena, ...withoutHeap]
    const m = merged({
        prefix: linkedHeapName,
        redirect: module => module === 'Heap',
        roots: [],
    })(heapModule, program)
    if (m[0] === 'error') { return m }
    // The Heap interface's alloc counts new; the arena bodies do not carry that
    // mark (standalone proofs call alloc for raw addresses). Once the arena's
    // alloc is linked, a seal of a counted string may take its bits, so the
    // flag moves with it. A program function already named `heap.alloc` that
    // stayed because Heap.alloc was never reached must not get the mark.
    const alloc = linkedHeapName('alloc')
    const allocReached = needed.some(([use, name]) => use === 'call' && name === 'alloc')
    /** @type {Module['functions']} */
    const functions = !allocReached ? m[1].functions
        : m[1].functions.map(([k, f]) => k === alloc
            ? /** @type {const} */ ([k, { ...f, counts: /** @type {const} */ ('new') }])
            : /** @type {const} */ ([k, f]))
    return ok({
        imports,
        defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
        ...m[1],
        functions,
        exports: program.exports,
    })
}

/** The name of a crossing wrapper in a program that links it: `cross.push`. @type {(name: string) => string} */
export const linkedCrossingName = name => `cross.${name}`

/** A string or `undefined`, which `make_function` takes as its text. */
const text = only(any, 'string', 'undefined')

/**
 * Whether a type can hold a string in a signature today's checker admits:
 * `any`, or an `any` whose kinds include `string`. Products are out.
 *
 * @type {(t: Type) => boolean}
 */
const holdsString = t => t[0] === 'sealed' && t[1] === 'Any' && t[2] === 'any'
    && (t[3] === null || t[3].includes('string'))

/** The mask-and-compare that a wrapper uses: reference tag with kind nibble 9. @type {(b: Term) => Term} */
const isIrStringBox = b => eq(and(b, n(REF_TAG | KIND)), n(IR_STRING))

/**
 * A local name not among `taken`. Check binds every local of a function in
 * one flat set, so a wrapper must not reuse a parameter or an earlier local.
 *
 * @type {(base: string, taken: readonly string[]) => string}
 */
const freshOf = (base, taken) => {
    if (!taken.includes(base)) { return base }
    let i = 0
    let candidate = `${base}0`
    while (taken.includes(candidate)) {
        i = i + 1
        candidate = `${base}${i}`
    }
    return candidate
}

/**
 * The NaNVM string of the units of the IR string whose bits are `bits`, which
 * the caller owns. Does not drop the IR reference. Locals are fresh vs `taken`.
 *
 * @type {(bits: Term, taken: readonly string[]) => Term}
 */
const copyIr = (bits, taken) => {
    const p = freshOf('p', taken)
    const len = freshOf('len', [...taken, p])
    return let_(p, and(bits, n(BLOCK)), pRef =>
        let_(len, call('Memory', 'load32', [pRef]), lenRef =>
            // load32 is u(32); make_string takes u(31). A length past most is forged.
            if_(le(lenRef, n(most)),
                call('Units', 'make_string', [or(pRef, n(4n)), lenRef]),
                misuse('not a value'))))
}

/**
 * An owned value after a crossing: a long IR string becomes a NaNVM string
 * (`make_string`'s `string`, which every string-holding sealed type admits);
 * the IR value is left unused so the lifetime pass drops it through Any.
 * Every other value passes through. Locals are fresh vs `taken`.
 *
 * @type {(v: Term, taken: readonly string[]) => Term}
 */
const takeOwned = (v, taken) => {
    const bits = freshOf('bits', taken)
    return let_(bits, unseal(v), bitsRef =>
        if_(isIrStringBox(bitsRef), copyIr(bitsRef, [...taken, bits]), v))
}

/**
 * A call of `mod.op` with `args`, where each index in `owned` is taken
 * over through {@link takeOwned}, and each index in `borrowed` is copied
 * for the call when it is an IR string (the NaNVM copy is left for the
 * lifetime pass to drop after the call). `taken` is the function's
 * parameter names (and any locals already bound around the call).
 *
 * @type {(mod: string, op: string, args: readonly Term[], owned: readonly number[], borrowed: readonly number[], taken: readonly string[]) => Term}
 */
const wrappedCall = (mod, op, args, owned, borrowed, taken0) => {
    /** @type {(xs: readonly Term[], k: number, taken: readonly string[]) => Term} */
    const goBorrowed = (xs, k, taken) => {
        if (k >= borrowed.length) { return call(mod, op, xs) }
        const i = borrowed[Number(k)]
        const v = xs[Number(i)]
        const bb = freshOf(`bb${i}`, taken)
        const afterBb = [...taken, bb]
        const c = freshOf(`c${i}`, afterBb)
        return let_(bb, unseal(v), b =>
            if_(isIrStringBox(b),
                let_(c, copyIr(b, [...afterBb, c]), cRef =>
                    goBorrowed(xs.map((a, j) => j === i ? cRef : a), k + 1, [...afterBb, c])),
                goBorrowed(xs, k + 1, afterBb)))
    }
    /** @type {(xs: readonly Term[], k: number, taken: readonly string[]) => Term} */
    const goOwned = (xs, k, taken) => {
        if (k >= owned.length) { return goBorrowed(xs, 0, taken) }
        const i = owned[Number(k)]
        const o = freshOf(`o${i}`, taken)
        return let_(o, takeOwned(xs[Number(i)], [...taken, o]), x =>
            goOwned(xs.map((a, j) => j === i ? x : a), k + 1, [...taken, o]))
    }
    return goOwned(args, 0, taken0)
}

/**
 * A flat string-bearing result after the body runs: a long IR string becomes
 * a NaNVM string. Locals are fresh vs the function's parameters.
 *
 * @type {(params: readonly Param[], target: string, args: readonly Term[]) => Term}
 */
const wrapResult = (params, target, args) => {
    const taken = params.map(([param]) => param)
    const r = freshOf('r', taken)
    return let_(r, call('self', target, args), rRef => takeOwned(rRef, [...taken, r]))
}

/**
 * Which import calls the crossing wraps: owned and borrowed parameter
 * indices, and the result type of the import (for the wrapper's signature).
 * The import's own name is `op` — `name` is a prohibited property read.
 *
 * @typedef {{
 *   readonly iface: string,
 *   readonly op: string,
 *   readonly params: readonly Param[],
 *   readonly result: Type,
 *   readonly owned: readonly number[],
 *   readonly borrowed: readonly number[],
 * }} CrossImport
 */

/** The imports that take a string or any that may be one. @type {readonly CrossImport[]} */
const crossImports = [
    {
        iface: 'Containers', op: 'push',
        params: [own('b', builder), own('v', any)], result: builder,
        owned: [1], borrowed: [],
    },
    {
        iface: 'Containers', op: 'push_property',
        params: [own('b', builder), own('k', string), own('v', any)], result: builder,
        owned: [1, 2], borrowed: [],
    },
    {
        iface: 'Functions', op: 'throw',
        params: [own('v', any)], result: never,
        owned: [0], borrowed: [],
    },
    {
        iface: 'Functions', op: 'make_function',
        params: [
            ['c', code([['borrow', func], ['borrow', array]], any)],
            own('frame', array),
            ['length', u(31)],
            own('text', text),
        ],
        result: func,
        owned: [3], borrowed: [],
    },
    {
        iface: 'Containers', op: 'find',
        params: [['o', object], ['k', string]], result: i(32),
        owned: [], borrowed: [1],
    },
    {
        iface: 'Containers', op: 'join',
        params: [['parts', array], ['separator', string]], result: string,
        owned: [], borrowed: [1],
    },
    {
        iface: 'Native', op: 'stringToNumber',
        params: [['s', string]], result: f64,
        owned: [], borrowed: [0],
    },
    {
        iface: 'Native', op: 'stringToBigInt',
        params: [['s', string]], result: only(any, 'bigint'),
        owned: [], borrowed: [0],
    },
    {
        iface: 'Native', op: 'bigintLess',
        params: [['a', any], ['b', any]], result: f64,
        owned: [], borrowed: [0, 1],
    },
]

/**
 * The names that a term names as a `code` of the module's own.
 *
 * @type {(t: Term) => readonly string[]}
 */
const codesOf = t => [
    ...(t[0] === 'code' ? [t[1]] : []),
    ...terms(t).flatMap(codesOf),
]

/** Distinct strings, in first-seen order. @type {(xs: readonly string[]) => readonly string[]} */
const unique = xs => xs.filter((x, i) => xs.indexOf(x) === i)

/** The value of `k` in a list of pairs, or null. @type {(entries: readonly (readonly [string, string])[], k: string) => string | null} */
const at = (entries, k) => {
    const hit = entries.find(([j]) => j === k)
    return hit === undefined ? null : hit[1]
}

/**
 * A program that wraps each place a value crosses into NaNVM
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md)): each listed
 * import call becomes a call of an always-inlined `cross.*` wrapper; each
 * `code` whose result can hold a string points at a materialized result
 * wrapper; each exported function whose result can hold a string is such a
 * wrapper over its moved body. A program whose own name collides with a
 * wrapper's is refused, as `linkAny` refuses one. Memory and Units are
 * imported where a wrapper needs them.
 *
 * @type {(program: Module) => Result<Module, string>}
 */
export const linkCrossing = program => {
    if (definedBy(program) !== 'Any') { return error('the program does not define Any') }
    /** @type {(t: Term) => readonly string[]} */
    const callKeys = t => [
        ...(t[0] === 'call' ? [`${t[1]}.${t[2]}`] : []),
        ...terms(t).flatMap(callKeys),
    ]
    const constantsOf = program.constants ?? []
    const bodies = [
        ...program.functions.map(([, f]) => f.body),
        ...constantsOf.map(([, c]) => c.value),
    ]
    const usedCalls = unique(bodies.flatMap(callKeys))
    const usedCodes = unique(bodies.flatMap(codesOf))
    const neededImports = crossImports.filter(x => usedCalls.includes(`${x.iface}.${x.op}`))
    /** @type {readonly (readonly [string, string])[]} */
    const importNames = neededImports.map(x => /** @type {const} */ ([`${x.iface}.${x.op}`, linkedCrossingName(x.op)]))
    /** Export names whose result can hold a string. */
    const exportWrap = program.exports.filter(exportName => {
        const f = program.functions.find(([k]) => k === exportName)
        return f !== undefined && holdsString(f[1].result)
    })
    /** @type {readonly (readonly [string, string])[]} */
    const bodyNames = exportWrap.map(exportName => /** @type {const} */ ([exportName, `cross.body.${exportName}`]))
    /** Code names whose result can hold a string, including exports that also wrap. */
    const codeWrap = usedCodes.filter(codeName => {
        const f = program.functions.find(([k]) => k === codeName)
        return f !== undefined && holdsString(f[1].result)
    })
    /** @type {readonly (readonly [string, string])[]} */
    const codeNames = codeWrap.map(codeName => /** @type {const} */ ([codeName, `cross.code.${codeName}`]))
    const wrapperNames = [
        ...neededImports.map(x => linkedCrossingName(x.op)),
        ...exportWrap.map(exportName => `cross.body.${exportName}`),
        ...codeWrap.map(codeName => `cross.code.${codeName}`),
    ]
    const collide = [...program.functions, ...constantsOf].find(([k]) => wrapperNames.includes(k))
    if (collide !== undefined) {
        return error(`${collide[0]} is already a function or constant of the program`)
    }
    if (wrapperNames.length === 0) {
        return ok(program)
    }
    const rewrite = renamed((module, named, use) => {
        if (use === 'call') {
            if (module !== 'self') { return at(importNames, `${module}.${named}`) }
            return at(bodyNames, named)
        }
        return use === 'code' ? at(codeNames, named) : null
    })
    /** @type {readonly (readonly [string, Fn])[]} */
    const importWrappers = neededImports.map(x => {
        const args = x.params.map(([param]) => get(param))
        const taken = x.params.map(([param]) => param)
        const body = wrappedCall(x.iface, x.op, args, x.owned, x.borrowed, taken)
        return /** @type {const} */ ([linkedCrossingName(x.op), hint({ inline: 'always' }, fn(x.params, x.result, body))])
    })
    /** Code-index wrappers: materialized, so checkPlain accepts the redirected `code`. */
    const codeWrappers = codeWrap.map(codeName => {
        const f = /** @type {NonNullable<ReturnType<typeof program.functions.find>>} */ (program.functions.find(([k]) => k === codeName))
        const target = at(bodyNames, codeName) ?? codeName
        const args = f[1].params.map(([param]) => get(param))
        const body = wrapResult(f[1].params, target, args)
        return /** @type {const} */ ([`cross.code.${codeName}`, fn(f[1].params, f[1].result, body)])
    })
    // Keep each function's place: a wrapped export becomes cross.body.f then f.
    const rewritten = program.functions.flatMap(([k, f]) => {
        const bodyName = at(bodyNames, k)
        if (bodyName === null) {
            return [/** @type {const} */ ([k, { ...f, body: rewrite(f.body) }])]
        }
        const { inline: _ignored, ...rest } = f
        const args = f.params.map(([param]) => get(param))
        const wrap = wrapResult(f.params, bodyName, args)
        return [
            /** @type {const} */ ([bodyName, { ...rest, body: rewrite(f.body) }]),
            /** @type {const} */ ([k, hint({ inline: 'always' }, fn(f.params, f.result, wrap))]),
        ]
    })
    const constants = constantsOf.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: rewrite(c.value) }]))
    const priorMemory = program.imports.find(([k]) => k === 'Memory')
    const priorUnits = program.imports.find(([k]) => k === 'Units')
    /** @type {Module['imports']} */
    const imports = [
        priorMemory ?? memory,
        priorUnits ?? units,
        ...program.imports.filter(([k]) => k !== 'Memory' && k !== 'Units'),
    ]
    return ok({
        imports,
        defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
        constants,
        functions: [...rewritten, ...importWrappers, ...codeWrappers],
        exports: program.exports,
    })
}

/**
 * L1's error table, from the normalized FAST of its module's text
 * ([`l1/error`](../../../wasm/runtime/l1/error/module.f.js)): the export
 * `error`, an object literal of the text of each error, by its name, in
 * their order. The module exports nothing else, and no name twice. The runtime gives it to [`lower`](../module.f.js#lower), which writes a
 * read of one, `error.k`, as the string literal of its text.
 *
 * @type {(fast: Block) => Result<readonly (readonly [string, string])[], string>}
 */
export const errorTable = ({ exit }) => {
    const exports = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : null
    if (!(exports instanceof Array) || exports[0] !== 'object') { return error('a module that yields no object of exports has no error table') }
    if (exports[1].length !== 1) { return error('an error module exports error and nothing else') }
    const [only] = exports[1]
    const table = only[0] === ':' && only[1] === 'error' ? only[2] : null
    if (!(table instanceof Array) || table[0] !== 'object') { return error('the module exports no object literal error') }
    const entries = table[1].flatMap(x => x[0] === ':' && typeof x[1] === 'string' && typeof x[2] === 'string' ? [/** @type {const} */ ([x[1], x[2]])] : [])
    return entries.length !== table[1].length ? error('an error that is not a string of a name is not in this slice')
        // JavaScript reads the last of two entries of one name, and a lowering that read the first would throw another text.
        : entries.find(([k], i) => entries.findIndex(([j]) => j === k) !== i) !== undefined ? error('the error table names an error twice')
        : ok(entries)
}
