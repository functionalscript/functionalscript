/**
 * How a program links L1 ([slice 11](../../todo/slices.md)): the linked
 * names of L1's functions and constants, `l1.add`, the terms of L1 that
 * read them so, what a term calls or reads of its own module, `link`, which
 * merges a program with the bodies of L1 that it reaches, `linkAny`, which
 * merges Any's IR module the same way so scalar ops become the program's
 * own functions ([checkpoint 4e](../../../../doc/sasha-gil/ir/runtime-in-ir.md)),
 * and where it holds arrays of the IR heap, the builder's `Arrays` and
 * Containers' reads of an array too ([containers.md](../../../../doc/sasha-gil/ir/containers.md)),
 * `rootConstants`, which roots each constant that may hold a block of the
 * IR heap before Any is linked (H4e),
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
import { memory, units } from '../../l0/module.f.js'
import {
    and, as, call, collect, definedBy, eq, fn, freshName, get, hint, if_, isOwn, le, let_, misuse, n, or, u, unseal,
} from '../../module.f.js'
import { BLOCK, IR_STRING, KIND, REF_TAG, isStaticStringTerm } from '../../runtime/box/module.f.js'
import { IR_ARRAY, IR_OBJECT } from '../../runtime/containers/module.f.js'
import { IR_FUNCTION } from '../../runtime/functions/module.f.js'
import { isIrBigintTerm } from '../../runtime/bigint/module.f.js'
import { isShortBigintTerm } from '../../runtime/box/module.f.js'
import { most } from '../../runtime/string/heap.f.js'

/**
 * Which of a term's names a linker renames: a call `module.name`, a function
 * value `code name` of the module's own (`self`), or a constant `module.name`.
 *
 * @typedef {'call' | 'code' | 'constant'} NameUse
 */

/**
 * A term with `post` applied to each of its terms, the inner ones first.
 *
 * @type {(post: (t: Term) => Term) => (t: Term) => Term}
 */
const walked = post => {
    /** @type {(t: Term) => Term} */
    const go = t => {
        switch (t[0]) {
            case 'let': { return post(['let', t[1], go(t[2]), go(t[3])]) }
            case 'op': { return post(t[3] === undefined ? ['op', t[1], t[2].map(go)] : ['op', t[1], t[2].map(go), t[3]]) }
            case 'call': { return post(['call', t[1], t[2], t[3].map(go)]) }
            case 'call_ref': { return post(['call_ref', go(t[1]), t[2].map(go)]) }
            case 'make': { return post(['make', t[1].map(([k, x]) => /** @type {const} */ ([k, go(x)]))]) }
            case 'field': { return post(['field', go(t[1]), t[2]]) }
            case 'variant': { return post(['variant', t[1], t[2], go(t[3])]) }
            case 'match': { return post(['match', go(t[1]), t[2].map(([vs, b, x]) => /** @type {const} */ ([vs, b, go(x)]))]) }
            case 'block': { return post(['block', t[1], t[2], go(t[3])]) }
            case 'loop': { return post(['loop', t[1], t[2].map(([k, type, x]) => /** @type {const} */ ([k, type, go(x)])), go(t[3])]) }
            case 'br': { return post(['br', t[1], go(t[2])]) }
            default: { return post(t) }
        }
    }
    return go
}

/**
 * A term with each name that `linked` answers for rewritten to that name of
 * `self`, and every other name kept, through {@link walked}.
 *
 * @type {(linked: (module: string, name: string, use: NameUse) => string | null) => (t: Term) => Term}
 */
const renamed = linked => {
    /** @type {(module: string, name: string, use: NameUse) => readonly [string, string]} */
    const named = (module, name, use) => {
        const to = linked(module, name, use)
        return to === null ? [module, name] : ['self', to]
    }
    return walked(t => t[0] === 'call' ? ['call', ...named(t[1], t[2], 'call'), t[3]]
        : t[0] === 'code' ? ['code', named('self', t[1], 'code')[1]]
        : t[0] === 'constant' ? ['constant', ...named(t[1], t[2], 'constant')]
        : t)
}

/** The functions and constants of the module's own that a term calls or reads, by their names. @type {(t: Term) => readonly string[]} */
export const uses = collect(t => t[0] === 'call' && t[1] === 'self' ? [t[2]] : t[0] === 'code' ? [t[1]] : t[0] === 'constant' && t[1] === 'self' ? [t[2]] : [])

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
 * - `rename`, where given, names the runtime's function that a redirected
 *   name becomes, where it is not the same name: `Functions.length`
 *   becomes Any's `function_length`, since Any's `length` is Containers'.
 *
 * @typedef {{
 *   readonly prefix: (name: string) => string,
 *   readonly redirect: (module: string, name: string, use: NameUse) => boolean,
 *   readonly roots: readonly string[],
 *   readonly rename?: (module: string, name: string) => string,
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
const merged = ({ prefix, redirect, roots, rename = (_, name) => name }) => (runtime, program) => {
    const runtimeConstants = runtime.constants ?? []
    const names = [...runtime.functions.map(([k]) => k), ...runtimeConstants.map(([k]) => k)]
    // The runtime's bodies: a call, value or read of its own `self` name.
    const own = renamed((module, name) => module === 'self' && names.includes(name) ? prefix(name) : null)
    // The program's bodies: the imports that the runtime takes over.
    const taken = renamed((module, name, use) => redirect(module, name, use) ? prefix(rename(module, name)) : null)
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
 * interfaces, beside the program's `Arrays` where it builds arrays of the
 * IR heap, and a program that imports others than L1 does, or that has
 * its own function or constant of a reached linked name, is refused.
 *
 * @type {(l1: Module) => (program: Module) => Result<Module, string>}
 */
export const link = l1 => program => {
    // `Arrays` is a program's own, with `containers: true`, the default; L1 builds NaNVM's arrays.
    const names = program.imports.flatMap(([k]) => k === 'Arrays' ? [] : [k]).join(' ')
    if (l1.imports.map(([k]) => k).join(' ') !== names) { return error(`L1 imports ${l1.imports.map(([k]) => k).join(' ')}, and the program ${names}`) }
    const m = merged({ prefix: linkedName, redirect: () => false, roots: [] })(l1, program)
    return m[0] === 'error' ? m : ok({ imports: program.imports, ...m[1], exports: program.exports })
}

/**
 * L0's Containers' functions that take an array or an object, which Any's
 * module that holds containers of the IR heap answers for one of either
 * heap.
 *
 * @type {readonly string[]}
 */
const containerReads = ['length', 'item', 'push_all', 'find', 'key', 'join']

/**
 * Functions' functions that Any takes over where it holds function values: all of them, `throw` too, whose
 * thrown value waits in the Heap until the host takes it (no-Rust 7b3, host-boundary-inventory.md D6).
 *
 * @type {readonly string[]}
 */
const functionReads = ['make_function', 'call', 'frame', 'text', 'length', 'throw']

/** The name of a function or a constant of Any in a program that links it: `any.kind`, `any.undefined`. @type {(name: string) => string} */
export const linkedAnyName = name => `any.${name}`

/**
 * Host-only Any exports for admitting a plain object at entry
 * ([containers.md, OQ1](../../../../doc/sasha-gil/ir/containers.md#open-questions)):
 * the loader calls them; twin proofs and {@link linkCrossing} leave them alone,
 * so `any.ir_object` keeps an IR object rather than crossing it back to NaNVM.
 *
 * @type {readonly string[]}
 */
export const linkedAnyHostNames = [linkedAnyName('ir_object'), linkedAnyName('forget'), linkedAnyName('length'), linkedAnyName('host_item'), linkedAnyName('host_value'), ...['host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_crossed', 'host_string', 'host_dup', 'array_begin', 'array_push', 'array_seal', 'object_begin', 'object_push', 'object_seal', 'function_length'].map(linkedAnyName)]

/**
 * Any's linked functions that a host calls as entries of the program
 * (no-Rust 7c2b), which, unlike {@link linkedAnyHostNames}, `linkBrackets`
 * brackets: `host_call`, of a function of the IR heap.
 *
 * @type {readonly string[]}
 */
export const linkedAnyEntryNames = [linkedAnyName('host_call')]

/**
 * A program that links Any's IR module
 * ([checkpoint 4e](../../../../doc/sasha-gil/ir/runtime-in-ir.md)): drops the `Any`
 * import, keeps `Ref` (and the rest of L0), defines `any`, rewrites every
 * `Any.*` call and constant to a linked name `any.kind` (as L1 uses
 * `l1.add`), and where Any holds arrays of the IR heap, drops the `Arrays`
 * import and rewrites each `Arrays.*` call, and each call of Containers'
 * `length`, `item` and `push_all`, which then take an array of either
 * heap, the same way, and merges the bodies of Any that the program reaches —
 * always including the hooks that `defines` names and whatever they call.
 * Linked names leave the program's own exports free, so a program may
 * still export `kind`. Where Any holds arrays, `any.ir_object` and
 * `any.forget` are added to the export list for host admission of a plain
 * object at entry. A program that already defines a type, that imports no
 * `Any`, that imports `Arrays` where Any holds no arrays, or whose own
 * name collides with a reached linked name, is refused; so is one whose
 * own function or constant is named as Any's linked ones are, where Any
 * holds arrays, since `linkCrossing` takes each such name for Any's own.
 *
 * @type {(any: Module) => (program: Module) => Result<Module, string>}
 */
export const linkAny = any => program => {
    const own = definedBy(program)
    if (own !== null) { return error(`the program already defines ${own}`) }
    if (any.defines === undefined) { return error('Any has no defines') }
    if (program.imports.find(([k]) => k === 'Any') === undefined) { return error('the program imports no Any') }
    // A program that builds arrays of the IR heap calls them through `Arrays`, which only an Any that holds them has.
    const holdsArrays = any.exports.includes('array_begin')
    if (!holdsArrays && program.imports.find(([k]) => k === 'Arrays') !== undefined) { return error('the program imports Arrays, and Any holds no arrays') }
    // `linkCrossing` leaves Any's own functions as they are where Any holds arrays, and knows them by their prefix.
    const prefixed = holdsArrays ? [...program.functions, ...(program.constants ?? [])].find(([k]) => k.startsWith(linkedAnyName(''))) : undefined
    if (prefixed !== undefined) { return error(`${prefixed[0]} is named as Any's linked functions are, which a program may not be where Any holds arrays`) }
    const withoutAny = program.imports.filter(([k]) => k !== 'Any' && k !== 'Arrays')
    const refImport = any.imports.find(([k]) => k === 'Ref')
    if (refImport === undefined) { return error('Any imports no Ref') }
    // Imports that Any needs and the program does not yet have: Ref, and Heap
    // where Any's hooks count references into the IR heap (H3a / H3d).
    // L1's native rows only where the program imports them: Any's bigint rows, which call them, are reached only from
    // the program's calls of them.
    const needed = any.imports.filter(([k]) => withoutAny.find(([j]) => j === k) === undefined && k !== 'Native')
    /** @type {Module['imports']} */
    const imports = [...needed, ...withoutAny]
    /** The hooks that a module which defines `any` must hold. */
    const hooks = any.defines.types.flatMap(([, d]) => [d.kind, d.dup, d.drop].flatMap(x => x === undefined ? [] : [x]))
    // Where Any holds function values, Functions' functions are Any's too, and take a function of either heap.
    const holdsFunctions = any.exports.includes('make_function')
    // Where Any holds arrays, Containers' functions that take an array of either heap are Any's too.
    /** @type {(module: string, name: string) => boolean} */
    const redirect = (module, name) => module === 'Any'
        || holdsArrays && (module === 'Arrays' || module === 'Containers' && containerReads.includes(name))
        || holdsFunctions && module === 'Functions' && functionReads.includes(name)
        // a row of L1's natives that Any answers, its bigint rows, takes a short bigint
        || module === 'Native' && any.exports.includes(name)
        // BigInt's `length` takes a bigint of the IR where Any answers it
        || module === 'BigInt' && name === 'length' && any.exports.includes('bigint_length')
    /** The redirected functions that Any names otherwise, as its own `length` is Containers'. */
    const lengths = /** @type {const} */ ([['Functions.length', 'function_length'], ['BigInt.length', 'bigint_length']])
    /**
     * Functions' `length` is Any's `function_length`, and BigInt's its `bigint_length`, since Any's `length` is
     * Containers'; any other name is Any's own.
     *
     * @type {(module: string, name: string) => string}
     */
    const rename = (module, name) => lengths.find(([k]) => k === `${module}.${name}`)?.[1] ?? name
    // `nanvm_copy`, `nanvm_object` and `nanvm_bigint` stay where Any holds arrays: `linkCrossing`, which runs later, writes its calls.
    // `ir_object` stays so the host can admit a host object at entry (containers.md OQ1).
    // `make_function` stays where Any holds function values, so that `linkCrossing` knows it, and `make_crossable` and
    // `nanvm_function`, which its rewrite and its wrappers call.
    /** @type {readonly string[]} */
    const roots = [...hooks, ...holdsArrays ? ['nanvm_copy', 'nanvm_object', 'nanvm_bigint', 'ir_object', 'length', 'host_item', 'host_value', 'host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_crossed', 'host_string', 'host_dup', 'array_begin', 'array_push', 'array_seal', 'object_begin', 'object_push', 'object_seal'] : [], ...holdsFunctions ? ['make_function', 'make_crossable', 'nanvm_function', 'host_call', 'function_length'] : []]
    const m = merged({ prefix: linkedAnyName, redirect, rename, roots })(any, program)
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
    // Host admission of a plain object needs WASM exports, as linkHeap exports the brackets:
    // `ir_object` to copy at entry, and `forget` to drop a borrowed IR object the host still owns.
    const hostObjects = holdsArrays
        ? [...linkedAnyHostNames, ...linkedAnyEntryNames].filter(name => m[1].functions.find(([k]) => k === name) !== undefined
            && !program.exports.includes(name))
        : []
    return ok({ imports, defines, ...m[1], exports: [...program.exports, ...hostObjects] })
}

/**
 * Whether a constant's type may hold a block of the IR heap, a long string
 * or a long bigint, where `arrays` says the program builds its arrays there, an array or an
 * object, and where `functions` says it makes its functions there, a
 * function: a value of `any` whose variants include one of those, or are
 * all of them.
 *
 * @type {(arrays: boolean, functions: boolean) => (t: Type) => boolean}
 */
const mayHoldBlock = (arrays, functions) => t => t[0] === 'sealed' && t[1] === 'Any' && t[2] === 'any'
    && (t[3] === null || t[3].includes('string') || t[3].includes('bigint') || arrays && (t[3].includes('array') || t[3].includes('object'))
        || functions && t[3].includes('function'))

/**
 * A program whose constants that may hold a block of the IR heap, a long
 * string or bigint, an array or an object where the program imports `Arrays`, or
 * a function where `functions` says the program makes its functions in the
 * IR heap (`functions`, `false` unless given; the lowering passes whether
 * it makes them there, by default unless `functions: false`), each take a
 * root of the Heap's table as `init` makes them (H4e,
 * [h4.md, choice 3](../../../../doc/sasha-gil/ir/h4.md#3-root-table)):
 * the value of each such constant, other than a read of one of Any's own
 * constants, is bound, handed to `Any.root_constant`,
 * which roots it where it names a block of the IR heap, and answered. The recount
 * after a caught throw frees each block that no root holds, and a global
 * is not one, so a constant that `concat` makes at `init` would otherwise
 * be freed under it. Runs before {@link linkAny}, which merges
 * `root_constant` from a withHeap Any; a program that imports no `Any` is
 * refused.
 *
 * @type {(program: Module, functions?: boolean) => Result<Module, string>}
 */
export const rootConstants = (program, functions = false) => {
    if (program.imports.find(([k]) => k === 'Any') === undefined) { return error('the program imports no Any') }
    // A program that imports `Arrays` builds its arrays in the IR heap.
    const mayHold = mayHoldBlock(program.imports.some(([k]) => k === 'Arrays'), functions)
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    // A read of one of Any's own constants (`undefined`, `null`, `true`, `false`) holds no block, whatever its type.
    const constants = (program.constants ?? []).map(([k, c]) => mayHold(c.type) && !(c.value[0] === 'constant' && c.value[1] === 'Any')
        ? /** @type {const} */ ([k, {
            type: c.type,
            value: let_(`root.${k}`, c.value, v => let_(`rooted.${k}`, call('Any', 'root_constant', [v]), () => v)),
        }])
        : /** @type {const} */ ([k, c]))
    return ok({ ...program, constants })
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
 * Any only so its bodies may `unseal` under check. Imports the String
 * module needs that the program lacks (Memory, Units, and any helper its
 * bodies call) are taken from the String module, as {@link linkHeap} does
 * for arena imports — never a different canonical interface. A heap
 * String (`stringWithHeap`) must come after `linkAny` of a withHeap Any:
 * the one caller always passes those matched modules, and that construction
 * supplies the Heap import and the hooks that classify IR-string boxes.
 * A program that imports no `String`, that does not define Any, or whose
 * own name collides with a reached linked name, is refused.
 *
 * When the String module exports a marked `unit` whose result is `CodeUnit`,
 * the linked `string.unit` opens it with an explicit `as(u(16), …)` so the
 * L0 call edge keeps a plain `u(16)` — no implicit brand erasure
 * ([addressless.md](../../../../doc/sasha-gil/ir/addressless.md) A3).
 *
 * @type {(stringModule: Module) => (program: Module) => Result<Module, string>}
 */
export const linkString = stringModule => program => {
    if (definedBy(program) !== 'Any') { return error('the program does not define Any') }
    if (program.imports.find(([k]) => k === 'String') === undefined) {
        return error('the program imports no String')
    }
    // Heap String bodies call Heap.alloc; after linkAny(withHeap) the
    // program already imports Heap. Refuse a missing import — do not
    // inspect Any's hook bodies (matched modules arrive by construction).
    if (stringModule.imports.find(([k]) => k === 'Heap') !== undefined
        && program.imports.find(([k]) => k === 'Heap') === undefined) {
        return error('the program imports no Heap')
    }
    const redirected = stringOps.filter(name => stringModule.exports.includes(name))
    const m = merged({
        prefix: linkedStringName,
        redirect: (module, name, use) => module === 'String' && use === 'call' && redirected.includes(name),
        roots: [],
    })(stringModule, program)
    if (m[0] === 'error') { return m }
    // String-module imports the program lacks (Memory, Units, Metrics, …):
    // keep the program's entry when present, otherwise take the module's.
    const fromString = stringModule.imports.filter(([k]) =>
        program.imports.find(([j]) => j === k) === undefined)
    /** @type {Module['imports']} */
    const imports = [...fromString, ...program.imports]
    const unitName = linkedStringName('unit')
    // Open CodeUnit → u(16) only on the linked unit the program reached.
    const functions = m[1].functions.map(([name, f]) => name !== unitName ? /** @type {const} */ ([name, f])
        : /** @type {const} */ ([name, { ...f, result: u(16), body: as(u(16), f.body) }]))
    return ok({
        imports,
        defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
        ...m[1],
        functions,
        exports: program.exports,
    })
}

/** The name of a Heap function or constant in a program that links it: `heap.alloc`. @type {(name: string) => string} */
export const linkedHeapName = name => `heap.${name}`

const heapHostNames = /** @type {const} */ (['enter', 'leave', 'note_throw', 'recover', 'depth', 'recover_to', 'root', 'hold', 'park', 'unroot', 'has_thrown', 'take_thrown'])

/** Heap exports supplied by the linker for host coordination. */
export const linkedHeapHostNames = heapHostNames.map(linkedHeapName)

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
 * not satisfy a `Heap.alloc` call), or whose arena lacks a function that
 * every link keeps (the host names and `check`), is refused.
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
    /** @type {(t: Term) => readonly (readonly ['call' | 'constant', string])[]} */
    const heapUse = t => (t[0] === 'call' || t[0] === 'constant') && t[1] === 'Heap' ? [[t[0], t[2]]] : []
    const heapUses = collect(heapUse)
    const raw = [
        ...program.functions.flatMap(([, f]) => heapUses(f.body)),
        ...(program.constants ?? []).flatMap(([, c]) => heapUses(c.value)),
    ]
    /** @type {readonly (readonly ['call' | 'constant', string])[]} */
    const needed = raw.filter((item, i) =>
        raw.findIndex(([u, n]) => u === item[0] && n === item[1]) === i)
    const missing = needed.find(([use, name]) =>
        !(use === 'constant' ? arenaConsts.includes(name) : arenaFns.includes(name)))
    if (missing !== undefined) {
        const [use, name] = missing
        return error(use === 'constant'
            ? `the Heap arena has no constant ${name}`
            : `the Heap arena has no ${name}`)
    }
    // The host brackets and every crossing's copy rely on these, whether or not the program names them: an arena
    // without one would link with no error, and its crossings would copy unchecked.
    const absent = [...heapHostNames, 'check'].find(name => !arenaFns.includes(name))
    if (absent !== undefined) { return error(`the Heap arena has no ${absent}`) }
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
        // Host brackets call these beside NaNVM enter/leave/recover; keep
        // them even when the program body never names Heap.root/enter, and
        // `check`, which a crossing's copy of an IR string reads through.
        roots: [...heapHostNames, 'check'],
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
    // Host `irHeap` brackets need WASM exports, not only merged bodies: keep
    // enter/leave/recover (and the bit-level root ops) on the instance.
    const hostHeap = linkedHeapHostNames
        .filter(name => functions.find(([k]) => k === name) !== undefined
            && !program.exports.includes(name))
    return ok({
        imports,
        defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
        ...m[1],
        functions,
        exports: [...program.exports, ...hostHeap],
    })
}

/**
 * The name of a crossing wrapper in a program that links it,
 * `cross.Containers.push`: the interface is in it, so two interfaces'
 * functions of one name have a wrapper each.
 *
 * @type {(iface: string, op: string) => string}
 */
export const linkedCrossingName = (iface, op) => `cross.${iface}.${op}`

/**
 * Whether `module.name` makes a NaNVM function, where function values are
 * NaNVM's: L0's `Functions.make_function`, or its crossing wrapper, which
 * `linkCrossing` calls in its place.
 *
 * @type {(module: string, name: string) => boolean}
 */
const isNanvmMake = (module, name) => module === 'Functions' && name === 'make_function'
    || module === 'self' && name === linkedCrossingName('Functions', 'make_function')

/**
 * The codes that a term hands the host as the entry of a function: the
 * entry of Any's `make_crossable`, the code of Any's `make_function`, and
 * the code of L0's `Functions.make_function` or of its crossing wrapper
 * where function values are NaNVM's.
 *
 * @type {(t: Term) => readonly string[]}
 */
const hostCodes = collect(t => {
    if (t[0] !== 'call') { return [] }
    const [, module, name, args] = t
    const entry = module === 'self' && name === linkedAnyName('make_crossable') ? args[1]
        : module === 'self' && name === linkedAnyName('make_function') || isNanvmMake(module, name) ? args[0]
        : undefined
    return entry?.[0] === 'code' ? [entry[1]] : []
})

/** The name of the bracketed entry of a code that the host calls. @type {(c: string) => string} */
export const bracketCodeName = c => `bracket.code.${c}`

/** The name that an export's body moves to, under its bracketed entry. @type {(k: string) => string} */
export const bracketBodyName = k => `bracket.body.${k}`

/**
 * A function of `params` and `result` that enters the Heap, calls
 * `target` on its parameters, leaves, and answers what `target` answered.
 *
 * @type {(params: readonly Param[], result: Type, target: string) => Fn}
 */
const bracketed = (params, result, target) =>
    fn(params, result, () => let_('bracket.entered', call('self', linkedHeapName('enter'), []), () =>
        let_('bracket.result', call('self', target, params.map(([param]) => get(param))), r =>
            let_('bracket.left', call('self', linkedHeapName('leave'), []), () => r))))

/**
 * A program whose entries bracket themselves with the Heap's `enter` and
 * `leave` (no-Rust L3, host-boundary-inventory.md D10 c), after
 * `linkCrossing`: each export but the host-only ones of Any and the Heap
 * keeps its name as an entry that brackets a call of its body, which moves
 * to `bracket.body.*`, and every call and code of it in the program names
 * the body, so a call inside the program enters nothing. Each code that
 * the program hands the host as a function's entry is
 * `bracket.code.*`, which brackets a call of the code, and where Any's
 * `make_function` took one code for both, `make_crossable` takes the code
 * for the program's own calls and the bracketed entry for the host's. A
 * host then calls only `recover` (`recover_to`) after a trap. A program
 * that links no Heap is as it was; one whose names would collide with a
 * bracket's is refused.
 *
 * A pending recount runs in the outermost `leave`, while the entry's result
 * is only in a local: every result that can hold a reference crosses to
 * the host's form in `linkCrossing`, so no block of the IR heap is in it.
 *
 * @type {(program: Module) => Result<Module, string>}
 */
export const linkBrackets = program => {
    const has = (/** @type {string} */ name) => program.functions.some(([k]) => k === name)
    if (!has(linkedHeapName('enter')) || !has(linkedHeapName('leave'))) { return ok(program) }
    const hostOnly = [...linkedAnyHostNames, ...linkedHeapHostNames]
    const entries = program.exports.filter(k => !hostOnly.includes(k) && has(k))
    const constantsOf = program.constants ?? []
    const toBody = renamed((module, name, use) =>
        module === 'self' && (use === 'call' || use === 'code') && entries.includes(name) ? bracketBodyName(name) : null)
    const functions = program.functions.map(([k, f]) => /** @type {const} */ ([k, { ...f, body: toBody(f.body) }]))
    const constants = constantsOf.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: toBody(c.value) }]))
    const handed = [...functions.flatMap(([, f]) => hostCodes(f.body)), ...constants.flatMap(([, c]) => hostCodes(c.value))]
    const codes = handed.filter((c, i) => handed.indexOf(c) === i)
    const names = [...entries.map(bracketBodyName), ...codes.map(bracketCodeName)]
    const collide = [...program.functions, ...constantsOf].find(([k]) => names.includes(k))
    if (collide !== undefined) { return error(`${collide[0]} is already a function or constant of the program`) }
    /** @type {(t: Term) => Term} */
    const toEntry = walked(t => {
        if (t[0] !== 'call') { return t }
        const [, module, name, args] = t
        if (module === 'self' && name === linkedAnyName('make_crossable') && args[1]?.[0] === 'code') {
            return call('self', name, [args[0], ['code', bracketCodeName(args[1][1])], ...args.slice(2)])
        }
        if (module === 'self' && name === linkedAnyName('make_function') && args[0]?.[0] === 'code') {
            return call('self', linkedAnyName('make_crossable'), [args[0], ['code', bracketCodeName(args[0][1])], ...args.slice(1)])
        }
        if (isNanvmMake(module, name) && args[0]?.[0] === 'code') {
            return call(module, name, [['code', bracketCodeName(args[0][1])], ...args.slice(1)])
        }
        return t
    })
    /** @type {(t: Term) => readonly number[]} */
    const madeOne = collect(t => t[0] === 'call' && t[1] === 'self' && t[2] === linkedAnyName('make_function') && t[3][0]?.[0] === 'code' ? [0] : [])
    if (!has(linkedAnyName('make_crossable')) && functions.some(([, f]) => madeOne(f.body).length > 0)) {
        return error(`${linkedAnyName('make_function')} is linked, but no ${linkedAnyName('make_crossable')}`)
    }
    const absent = codes.find(c => !has(c))
    if (absent !== undefined) { return error(`${absent}: a code that the host calls is no function of the program`) }
    const moved = functions.flatMap(([k, f]) => {
        const body = { ...f, body: toEntry(f.body) }
        return entries.includes(k)
            ? [/** @type {const} */ ([bracketBodyName(k), body]), /** @type {const} */ ([k, bracketed(f.params, f.result, bracketBodyName(k))])]
            : [/** @type {const} */ ([k, body])]
    })
    const codeEntries = codes.map(c => {
        const f = /** @type {NonNullable<ReturnType<typeof program.functions.find>>} */ (program.functions.find(([k]) => k === c))
        return /** @type {const} */ ([bracketCodeName(c), bracketed(f[1].params, f[1].result, c)])
    })
    return ok({
        ...program,
        constants: constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: toEntry(c.value) }])),
        functions: [...moved, ...codeEntries],
    })
}


/** Whether `t` is Any's `any`, of every kind or of `kind` among others. @type {(t: Type, kind: string) => boolean} */
const admits = (t, kind) => t[0] === 'sealed' && t[1] === 'Any' && t[2] === 'any' && (t[3] === null || t[3].includes(kind))

/**
 * Whether a type can hold a value that crosses, in a signature today's
 * checker admits: `any`, or an `any` whose kinds include `string`, or
 * `array`, `object` or `bigint` where the IR heap holds containers
 * (`arrays`), whose Any makes short bigints too, and `function` where it
 * holds function values (`functions`). Products are out.
 *
 * @type {(arrays: boolean, functions?: boolean) => (t: Type) => boolean}
 */
const crossesOf = (arrays, functions = false) => t => admits(t, 'string') || arrays && (admits(t, 'array') || admits(t, 'object') || admits(t, 'bigint'))
    || functions && admits(t, 'function')

/** The mask-and-compare that a wrapper uses: reference tag with kind nibble 9. @type {(b: Term) => Term} */
const isIrStringBox = b => eq(and(b, n((REF_TAG | KIND) & 0x7FFF_FFFF_FFFF_FFFFn)), n(IR_STRING))

/** The same of an array of the IR heap: kind nibble 11. @type {(b: Term) => Term} */
const isIrArrayBox = b => eq(and(b, n(REF_TAG | KIND)), n(IR_ARRAY))

/** The same of an object of the IR heap: kind nibble 12. @type {(b: Term) => Term} */
const isIrObjectBox = b => eq(and(b, n(REF_TAG | KIND)), n(IR_OBJECT))

/** The same of a function of the IR heap: kind nibble 13. @type {(b: Term) => Term} */
const isIrFunctionBox = b => eq(and(b, n(REF_TAG | KIND)), n(IR_FUNCTION))

/**
 * How a wrapper crosses: `checked`, whether a linked Heap's `check` reads a
 * block, `arrays`, whether the IR heap holds arrays, whose NaNVM copy
 * Any's `nanvm_copy` answers, `functions`, whether it holds function
 * values, whose NaNVM copy its `nanvm_function` answers, and
 * `neverCrossShort`, whether a short bigint stays IR-only (exported
 * results only; import arguments and `cross.code.*` results still cross).
 *
 * @typedef {{ readonly checked: boolean, readonly arrays: boolean, readonly functions?: boolean, readonly neverCrossShort?: boolean }} How
 */

/**
 * A local name not among `taken`. Check binds every local of a function in
 * one flat set, so a wrapper must not reuse a parameter or an earlier local.
 *
 * @type {(base: string, taken: readonly string[]) => string}
 */
const freshOf = (base, taken) => freshName(x => !taken.includes(x), k => k === 0 ? base : `${base}${k - 1}`, 0)[0]

/**
 * The NaNVM string of the units of the IR string whose bits are `bits`, which
 * the caller owns, read at the address that the linked Heap's `check`
 * answers where `checked`, so a stale box traps in a heap that tags, and at
 * its address bits where no Heap is linked. Does not drop the IR
 * reference. Locals are fresh vs `taken`.
 *
 * @type {(bits: Term, taken: readonly string[], checked: boolean) => Term}
 */
const copyIr = (bits, taken, checked) => {
    const p = freshOf('p', taken)
    const len = freshOf('len', [...taken, p])
    return let_(p, checked ? if_(isStaticStringTerm(bits), and(bits, n(BLOCK)), call('self', linkedHeapName('check'), [bits])) : and(bits, n(BLOCK)), pRef =>
        let_(len, call('Memory', 'load32', [pRef]), lenRef =>
            // load32 is u(32); make_string takes u(31). A length past most is forged.
            if_(le(lenRef, n(most)),
                call('Units', 'make_string', [or(pRef, n(4n)), lenRef]),
                misuse('not a value'))))
}

/**
 * `copied` of the NaNVM copy of the value of type `t` whose bits are
 * `bits`, which the caller owns, where they are a reference into the IR
 * heap that `t` admits: a long string's ({@link copyIr}), or where the IR
 * heap holds containers an array's, which Any's `nanvm_copy` answers, or
 * an object's, which its `nanvm_object` answers, or an IR bigint's, which
 * its `nanvm_bigint` answers, and `other` where they are any other value.
 * A short bigint stays IR-only only where `how.neverCrossShort` (exported
 * results); import arguments and `cross.code.*` results still cross, so
 * NaNVM's `unbox` never sees the IR-only tag on a value it must consume
 * ([bigint-in-ir.md](../../todo/bigint-in-ir.md)). Each copy is of the
 * kind that it copies, so `t` admits it. A short bigint inside a
 * container still crosses through Any's `nanvm_item`, which is not this
 * wrapper.
 *
 * @type {(bits: Term, taken: readonly string[], how: How, t: Type, copied: (c: Term) => Term, other: Term) => Term}
 */
const crossed = (bits, taken, how, t, copied, other) => {
    const strings = admits(t, 'string') ? if_(isIrStringBox(bits), copied(copyIr(bits, taken, how.checked)), other) : other
    const arrays = how.arrays && admits(t, 'array') ? if_(isIrArrayBox(bits), copied(call('self', linkedAnyName('nanvm_copy'), [bits])), strings) : strings
    const objects = how.arrays && admits(t, 'object') ? if_(isIrObjectBox(bits), copied(call('self', linkedAnyName('nanvm_object'), [bits])), arrays) : arrays
    // Export results: never-cross short (keep IR box). Import args /
    // cross.code.*: still cross short via `nanvm_bigint`, as NaNVM needs.
    const bigints = how.arrays && admits(t, 'bigint')
        ? (how.neverCrossShort
            ? if_(isIrBigintTerm(bits), copied(call('self', linkedAnyName('nanvm_bigint'), [bits])), objects)
            : if_(isShortBigintTerm(bits), copied(call('self', linkedAnyName('nanvm_bigint'), [bits])),
                if_(isIrBigintTerm(bits), copied(call('self', linkedAnyName('nanvm_bigint'), [bits])), objects)))
        : objects
    // A function of the IR heap crosses as its NaNVM copy (functions.md, choice 3), which Any's `nanvm_function` answers.
    return how.functions === true && admits(t, 'function') ? if_(isIrFunctionBox(bits), copied(call('self', linkedAnyName('nanvm_function'), [bits])), bigints) : bigints
}

/**
 * An owned value of type `t` after a crossing: a long IR string becomes a
 * NaNVM string (`make_string`'s `string`), an array of the IR heap its
 * NaNVM copy, which it keeps, and an IR bigint a NaNVM bigint, where `t`
 * admits each; a short bigint passes through only where
 * `how.neverCrossShort`. The IR value is left unused so the lifetime pass
 * drops it through Any, at the end of its scope, after the copy. Every
 * other value passes through. Locals are fresh vs `taken`.
 *
 * @type {(v: Term, t: Type, taken: readonly string[], how: How) => Term}
 */
const takeOwned = (v, t, taken, how) => {
    const bits = freshOf('bits', taken)
    return let_(bits, unseal(v), bitsRef => crossed(bitsRef, [...taken, bits], how, t, c => c, v))
}

/**
 * A call of `mod.op` with `args`, where each index in `owned` is taken
 * over through {@link takeOwned}, and each index in `borrowed` is copied
 * for the call when it is an IR string or an IR array (the NaNVM copy is
 * left for the lifetime pass to drop after the call). `taken` is the
 * function's parameter names (and any locals already bound around the call).
 *
 * @type {(mod: string, op: string, params: readonly Param[], args: readonly Term[], owned: readonly number[], borrowed: readonly number[], taken: readonly string[], how: How) => Term}
 */
const wrappedCall = (mod, op, params, args, owned, borrowed, taken0, how) => {
    /** @type {(xs: readonly Term[], k: number, taken: readonly string[]) => Term} */
    const goBorrowed = (xs, k, taken) => {
        if (k >= borrowed.length) { return call(mod, op, xs) }
        const i = borrowed[Number(k)]
        const v = xs[Number(i)]
        const bb = freshOf(`bb${i}`, taken)
        const afterBb = [...taken, bb]
        const c = freshOf(`c${i}`, afterBb)
        return let_(bb, unseal(v), b => crossed(b, [...afterBb, c], how, params[Number(i)][1],
            copy => let_(c, copy, cRef => goBorrowed(xs.map((a, j) => j === i ? cRef : a), k + 1, [...afterBb, c])),
            goBorrowed(xs, k + 1, afterBb)))
    }
    /** @type {(xs: readonly Term[], k: number, taken: readonly string[]) => Term} */
    const goOwned = (xs, k, taken) => {
        if (k >= owned.length) { return goBorrowed(xs, 0, taken) }
        const i = owned[Number(k)]
        const o = freshOf(`o${i}`, taken)
        return let_(o, takeOwned(xs[Number(i)], params[Number(i)][1], [...taken, o], how), x =>
            goOwned(xs.map((a, j) => j === i ? x : a), k + 1, [...taken, o]))
    }
    return goOwned(args, 0, taken0)
}

/**
 * A flat result that can cross after the body runs: a long IR string becomes
 * a NaNVM string, an IR array its NaNVM copy, and an IR bigint a NaNVM
 * bigint; a short bigint stays IR-only where `how.neverCrossShort`. Locals
 * are fresh vs the function's parameters.
 *
 * @type {(params: readonly Param[], result: Type, target: string, args: readonly Term[], how: How) => Term}
 */
const wrapResult = (params, result, target, args, how) => {
    const taken = params.map(([param]) => param)
    const r = freshOf('r', taken)
    return let_(r, call('self', target, args), rRef => takeOwned(rRef, result, [...taken, r], how))
}

/**
 * Whether a type holds a value that `crosses` says crosses, a string or
 * an array, inside a product or a sum, where no wrapper
 * reaches it: a result of such a type is refused, not passed through. The
 * checker, which runs after the crossing, refuses any product or sum but
 * `bool` and `never` today, so this only refuses earlier and by name; it
 * stays for when a slice lets products and sums through.
 *
 * @type {(crosses: (t: Type) => boolean) => (t: Type) => boolean}
 */
const nestsOf = crosses => {
    /** @type {(t: Type) => boolean} */
    const nests = t => (t[0] === 'product' || t[0] === 'sum') && t[1].some(([, x]) => crosses(x) || nests(x))
    return nests
}

/**
 * An import call that the crossing wraps: the interface and the function,
 * its parameters and result (the wrapper's signature), and the indices of
 * the parameters that can hold a string, owned and borrowed. The import's
 * own name is `op`; `name` is a prohibited property read.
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

/**
 * The import calls that the crossing wraps, read from the interfaces that a
 * program imports: each function with a parameter that can hold a string,
 * or an array where the IR heap holds `arrays`, which is taken over where
 * the parameter is owned and copied for the call where it is borrowed.
 * Any's, String's and Arrays' own functions are not among them: the
 * program defines Any, which defines Arrays' functions too, and
 * `linkString` sends an IR string to String's IR path, and only a NaNVM
 * string to the import.
 *
 * @type {(imports: Module['imports'], arrays?: boolean, functions?: boolean) => readonly CrossImport[]}
 */
export const crossImports = (imports, arrays = false, functions = false) => imports.flatMap(([iface, i]) => iface === 'Any' || iface === 'String' || iface === 'Arrays' ? [] : i.functions.flatMap(([op, { params, result }]) => {
    /** @type {(owning: boolean) => readonly number[]} */
    const where = owning => params.flatMap((p, k) => crossesOf(arrays, functions)(p[1]) && isOwn(p) === owning ? [k] : [])
    const owned = where(true)
    const borrowed = where(false)
    return owned.length + borrowed.length === 0 ? [] : [{ iface, op, params, result, owned, borrowed }]
}))

/**
 * The names that a term names as a `code` of the module's own.
 *
 * @type {(t: Term) => readonly string[]}
 */
const codesOf = collect(t => t[0] === 'code' ? [t[1]] : [])

/**
 * The code of the module's own that `t` makes a function of and the
 * call's arguments, where it is a call of Any's `make_function` on one, or
 * `null`.
 *
 * @type {(t: Term) => readonly [string, readonly Term[]] | null}
 */
const madeOf = t => {
    if (t[0] !== 'call' || t[1] !== 'self' || t[2] !== linkedAnyName('make_function')) { return null }
    const [c] = t[3]
    return c?.[0] === 'code' ? [c[1], t[3]] : null
}

/** The codes that a term makes a function of through Any's `make_function`. @type {(t: Term) => readonly string[]} */
const madeCodes = collect(t => {
    const made = madeOf(t)
    return made === null ? [] : [made[0]]
})

/**
 * A term in which each call of Any's `make_function` on a code of `wrapped`
 * is Any's `make_crossable` of the code and of its wrapper, `cross.code.*`,
 * which NaNVM calls.
 *
 * @type {(wrapped: readonly string[]) => (t: Term) => Term}
 */
const crossable = wrapped => walked(t => {
    const made = madeOf(t)
    if (made === null || !wrapped.includes(made[0])) { return t }
    const [c, [code, ...rest]] = made
    return call('self', linkedAnyName('make_crossable'), [code, ['code', `cross.code.${c}`], ...rest])
})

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
 * wrapper over its moved body. Where Any holds arrays, which its linked
 * `nanvm_copy` says, a value that can hold an array crosses too, as the
 * NaNVM copy that the array keeps, and Any's own functions, which cross
 * what they hand NaNVM themselves, keep their calls. Host-only Any exports
 * ({@link linkedAnyHostNames}) stay unwrapped: `any.ir_object` must answer
 * an IR object to the loader. A program whose own name collides with a
 * wrapper's is refused, as `linkAny` refuses one, and so is one that
 * defines `heap.check` without the rest of a linked Heap. Memory and Units
 * are imported where a wrapper needs them.
 *
 * @type {(program: Module) => Result<Module, string>}
 */
export const linkCrossing = program => {
    if (definedBy(program) !== 'Any') { return error('the program does not define Any') }
    // a copy reads an IR string through the linked Heap's `check` where a Heap is linked: `linkHeap` always keeps
    // `check` and the host names, so `heap.check` with no host names is the program's own, refused
    const has = (/** @type {string} */ name) => program.functions.some(([k]) => k === name)
    const checked = has(linkedHeapName('check'))
    if (checked && !linkedHeapHostNames.every(has)) {
        return error(`${linkedHeapName('check')} is a function of the program, but no Heap is linked`)
    }
    // an IR array crosses where Any's module that holds arrays is linked
    const arrays = has(linkedAnyName('nanvm_copy'))
    // a function of the IR heap stays one where Any's module that holds function values is linked
    const functions = has(linkedAnyName('make_function'))
    /** @type {How} */
    const how = { checked, arrays, functions }
    const crosses = crossesOf(arrays, functions)
    /** @type {(t: Term) => readonly string[]} */
    const callKeys = collect(t => t[0] === 'call' ? [`${t[1]}.${t[2]}`] : [])
    const constantsOf = program.constants ?? []
    // Any's own functions cross what they hand NaNVM themselves, where Any holds arrays, and call NaNVM's Containers
    // with values of NaNVM's alone: no wrapper stands in them.
    /** @type {(k: string) => boolean} */
    const anyOwn = k => arrays && k.startsWith(linkedAnyName(''))
    const bodies = [
        ...program.functions.flatMap(([k, f]) => anyOwn(k) ? [] : [f.body]),
        ...constantsOf.map(([, c]) => c.value),
    ]
    const usedCalls = unique(bodies.flatMap(callKeys))
    const usedCodes = unique(bodies.flatMap(codesOf))
    const neededImports = crossImports(program.imports, arrays, functions).filter(x => usedCalls.includes(`${x.iface}.${x.op}`))
    /** @type {readonly (readonly [string, string])[]} */
    const importNames = neededImports.map(x => /** @type {const} */ ([`${x.iface}.${x.op}`, linkedCrossingName(x.iface, x.op)]))
    /**
     * Export names whose result can hold a string, other than host-only Any exports. Where Any holds arrays, an
     * export's result stays the IR's, which the host reads through Any's host readers (no-Rust 7c1), so none.
     */
    const exportWrap = arrays ? [] : program.exports.filter(exportName => {
        if (linkedAnyHostNames.includes(exportName)) { return false }
        const f = program.functions.find(([k]) => k === exportName)
        return f !== undefined && crosses(f[1].result)
    })
    /** @type {readonly (readonly [string, string])[]} */
    const bodyNames = exportWrap.map(exportName => /** @type {const} */ ([exportName, `cross.body.${exportName}`]))
    /**
     * Code names whose result can hold a string, including exports that also wrap. Where every function value is
     * the IR heap's, these are the codes that Any's `make_function` makes a function of: NaNVM calls the wrapped
     * one, and Any's `call` the code itself.
     */
    const codeWrap = (functions ? unique(bodies.flatMap(madeCodes)) : usedCodes).filter(codeName => {
        const f = program.functions.find(([k]) => k === codeName)
        return f !== undefined && crosses(f[1].result)
    })
    /** @type {readonly (readonly [string, string])[]} */
    const codeNames = codeWrap.map(codeName => /** @type {const} */ ([codeName, `cross.code.${codeName}`]))
    // A result whose string sits in a product or a sum has no wrapper: refuse it rather than let an IR string cross.
    const nested = [...program.exports, ...usedCodes].find(k => {
        const f = program.functions.find(([j]) => j === k)
        return f !== undefined && nestsOf(crosses)(f[1].result)
    })
    if (nested !== undefined) {
        return error(`${nested}: a result that holds a string in a product or a sum does not cross into NaNVM`)
    }
    const wrapperNames = [
        ...neededImports.map(x => linkedCrossingName(x.iface, x.op)),
        ...exportWrap.map(exportName => `cross.body.${exportName}`),
        ...codeWrap.map(codeName => `cross.code.${codeName}`),
    ]
    const collide = [...program.functions, ...constantsOf].find(([k]) => wrapperNames.includes(k))
    if (collide !== undefined) {
        return error(`${collide[0]} is already a function or constant of the program`)
    }
    // An interface named `body` or `code` could name a wrapper as an export's or a code's: refuse two of one name.
    const twice = wrapperNames.find((k, i) => wrapperNames.indexOf(k) !== i)
    if (twice !== undefined) {
        return error(`${twice} names two crossing wrappers`)
    }
    if (wrapperNames.length === 0) {
        return ok(program)
    }
    const renames = renamed((module, named, use) => {
        if (use === 'call') {
            if (module !== 'self') { return at(importNames, `${module}.${named}`) }
            return at(bodyNames, named)
        }
        // where function values are the IR heap's, a code is the IR caller's entry: an export's moved body, not
        // its wrapper, so that only the entry that NaNVM calls crosses the result
        return use === 'code' ? at(functions ? bodyNames : codeNames, named) : null
    })
    /** @type {(t: Term) => Term} */
    const rewrite = functions ? t => renames(crossable(codeWrap)(t)) : renames
    /** @type {readonly (readonly [string, Fn])[]} */
    const importWrappers = neededImports.map(x => {
        const args = x.params.map(([param]) => get(param))
        const taken = x.params.map(([param]) => param)
        const body = wrappedCall(x.iface, x.op, x.params, args, x.owned, x.borrowed, taken, how)
        return /** @type {const} */ ([linkedCrossingName(x.iface, x.op), hint({ inline: 'always' }, fn(x.params, x.result, body))])
    })
    /** Code-index wrappers: materialized, so checkPlain accepts the redirected `code`. Short bigints still cross (NaNVM's invoke reads them). */
    const codeWrappers = codeWrap.map(codeName => {
        const f = /** @type {NonNullable<ReturnType<typeof program.functions.find>>} */ (program.functions.find(([k]) => k === codeName))
        const target = at(bodyNames, codeName) ?? codeName
        const args = f[1].params.map(([param]) => get(param))
        const body = wrapResult(f[1].params, f[1].result, target, args, how)
        return /** @type {const} */ ([`cross.code.${codeName}`, fn(f[1].params, f[1].result, body)])
    })
    // Keep each function's place: a wrapped export becomes cross.body.f then f.
    // Export results never-cross short bigints (empty `bigSum` budget); import args keep crossing.
    /** @type {How} */
    const exportHow = { ...how, neverCrossShort: true }
    const rewritten = program.functions.flatMap(([k, f]) => {
        const bodyName = at(bodyNames, k)
        if (bodyName === null) {
            return [/** @type {const} */ ([k, anyOwn(k) ? f : { ...f, body: rewrite(f.body) }])]
        }
        const { inline: _ignored, ...rest } = f
        const args = f.params.map(([param]) => get(param))
        const wrap = wrapResult(f.params, f.result, bodyName, args, exportHow)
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
