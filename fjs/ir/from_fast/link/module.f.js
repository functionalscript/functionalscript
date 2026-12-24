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
 * `linkBrackets`, which brackets each entry that a host calls with the
 * Heap's `enter` and `leave` (no-Rust L3),
 * `nameHost`, which gives a linked program the host's import names,
 * and `errorTable`, which reads L1's error table from its text, for
 * [the lowering](../module.f.js).
 *
 * @module
 *
 * @import { Split } from '../../split/types.ts'
 * @import { Block } from '../../../js/ast/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { ConstantOf, Fn, Module, Param, SealedDef, Term, Type } from '../../types.ts'
 * @import { NameFact } from '../../facts/types.ts'
 * @import { StringSet } from '../../../types/string_set/types.ts'
 * @import { _Pending } from './private.ts'
 */

import { done, settleSplit, splitMap, splitOk } from '../../split/module.f.js'
import { namesOf } from '../../facts/module.f.js'
import { array, hostRename } from '../../l0/module.f.js'
import { wholes } from '../../runtime/containers/module.f.js'
import { generate } from '../../../types/array/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { stateScan } from '../../../types/list/module.f.js'
import { sameShapes } from '../../check/known/module.f.js'
import { at, fromEntries } from '../../../types/ordered_map/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { contains, empty as emptySet, fromValues, set, values as setValues } from '../../../types/string_set/module.f.js'
import {
    as, call, collect, constant, definedBy, fn, get, lends, let_, sameBlock, u, walked,
} from '../../module.f.js'

/**
 * Which of a term's names a linker renames: a call `module.name`, a function
 * value `code name` of the module's own (`self`), or a constant `module.name`.
 *
 * @typedef {'call' | 'code' | 'constant'} NameUse
 */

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

/** The function or the constant of the module's own that a fact names. @type {(f: NameFact) => readonly string[]} */
export const ownName = f => f[0] === 'code' ? [f[1]] : f[1] === 'self' ? [f[2]] : []

/** The functions and constants of the module's own that a term calls or reads, by their names. @type {(t: Term) => readonly string[]} */
export const uses = t => namesOf(t).flatMap(ownName)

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
 * @type {(linker: Linker) => (runtime: Module, program: Module) => Split<Result<Pick<Module, 'constants' | 'functions'>, string>>}
 */
const merged = ({ prefix, redirect, roots, rename = (_, name) => name }) => (runtime, program) => {
    const runtimeConstants = runtime.constants ?? []
    // The runtime's names as a set: each term of its bodies asks whether a name is one of them.
    const names = fromValues([...runtime.functions.map(([k]) => k), ...runtimeConstants.map(([k]) => k)])
    // The runtime's bodies: a call, value or read of its own `self` name.
    const own = renamed((module, name) => module === 'self' && contains(name)(names) ? prefix(name) : null)
    // The program's bodies: the imports that the runtime takes over.
    const taken = renamed((module, name, use) => redirect(module, name, use) ? prefix(rename(module, name)) : null)
    /** @type {readonly (readonly [string, Fn])[]} */
    const linkedFunctions = runtime.functions.map(([k, f]) => [prefix(k), { ...f, body: own(f.body) }])
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    const linkedConstants = runtimeConstants.map(([k, c]) => [prefix(k), { type: c.type, value: own(c.value) }])
    /** The program that links what its functions reach, of each of them redirected, with the names that it uses. @type {(redirected: readonly (readonly [readonly [string, Fn], readonly string[]])[]) => Split<Result<Pick<Module, 'constants' | 'functions'>, string>>} */
    const linkedWith = redirected => {
        const functions = redirected.map(([f]) => f)
        /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
        const constants = (program.constants ?? []).map(([k, c]) => [k, { type: c.type, value: taken(c.value) }])
        // What the runtime links under each name, a function's body or a constant's value, by the name. The body stands
        // last, so it is the one found where a function and a constant have one name.
        const bodies = fromEntries([
            ...linkedConstants.map(([k, c]) => /** @type {const} */ ([k, c.value])),
            ...linkedFunctions.map(([k, f]) => /** @type {const} */ ([k, f.body])),
        ])
        /** @type {(name: string) => readonly string[]} */
        const usesOf = name => {
            const x = at(name)(bodies)
            return x === null ? [] : uses(x)
        }
        // The names that the program reaches, as a set, from a stack of the lists of names still to read: a program
        // names the runtime at each of its calls, so neither a list of all of them nor of those reached is searched.
        /** @type {_Pending} */
        const pending = {
            names: [
                ...roots.map(prefix),
                ...redirected.flatMap(([, names]) => names),
                ...constants.flatMap(([, c]) => uses(c.value)),
            ],
            k: 0,
            next: null,
        }
        /** The names reached and the stack after the name on top of it is read. @type {(reached: StringSet, top: _Pending) => readonly [StringSet, _Pending | null]} */
        const read = (reached, { names: list, k, next }) => {
            if (k === list.length) { return [reached, next] }
            const x = list[Number(k)]
            /** @type {_Pending} */
            const here = { names: list, k: k + 1, next }
            return contains(x)(reached) ? [reached, here] : [set(x)(reached), { names: usesOf(x), k: 0, next: here }]
        }
        /** @type {StringSet} */
        let reached = emptySet
        /** @type {_Pending | null} */
        let top = pending
        while (top !== null) {
            /** @type {readonly [StringSet, _Pending | null]} */
            const [more, next] = read(reached, top)
            reached = more
            top = next
        }
        const all = reached
        /** @type {(name: string) => boolean} */
        const kept = name => contains(name)(all)
        /** @type {(name: string) => boolean} */
        const linked = name => kept(name) && at(name)(bodies) !== null
        const collide = [...functions, ...constants].find(([x]) => linked(x))
        return done(collide !== undefined ? error(`${collide[0]} is already a function or constant of the program`) : ok({
            constants: [...linkedConstants.filter(([x]) => kept(x)), ...constants],
            functions: [...functions, ...linkedFunctions.filter(([x]) => kept(x))],
        }))
    }
    /** A function of the program redirected, with the names that it uses, each once. @type {(entry: readonly [string, Fn]) => readonly [readonly [string, Fn], readonly string[]]} */
    const redirectedOf = ([k, f]) => {
        const body = taken(f.body)
        return [[k, { ...f, body }], toArray(setValues(fromValues(uses(body))))]
    }
    return splitMap(redirectedOf, program.functions, linkedWith)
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
 * interfaces, and the program `Arrays` where it builds arrays of the IR
 * heap, as L1 does (no-Rust
 * 7d3; always since S2); a program that imports others than L1 does, or that has its own
 * function or constant of a reached linked name, is refused.
 *
 * @type {(l1: Module) => (program: Module) => Split<Result<Module, string>>}
 */
export const linkSplit = l1 => program => {
    // `Arrays` is a program's and L1's (no-Rust 7d3; always since S2); an L1 lowered without it, built by hand,
    // builds NaNVM's arrays. L1 with `Arrays` and a program without is refused.
    const all = program.imports.map(([k]) => k).join(' ')
    const names = program.imports.flatMap(([k]) => k === 'Arrays' ? [] : [k]).join(' ')
    const l1Names = l1.imports.map(([k]) => k).join(' ')
    if (l1Names !== all && l1Names !== names) { return done(error(`L1 imports ${l1Names}, and the program ${all}`)) }
    return splitOk(
        m => done(ok({ imports: program.imports, ...m, exports: program.exports })),
        merged({ prefix: linkedName, redirect: () => false, roots: [] })(l1, program))
}

/** {@link linkSplit}, one part after another. @type {(l1: Module) => (program: Module) => Result<Module, string>} */
export const link = l1 => program => settleSplit(linkSplit(l1)(program))

/**
 * L0's Containers' functions that take an array or an object, which Any's
 * module that holds containers of the IR heap answers for one of either
 * heap.
 *
 * @type {readonly string[]}
 */
const containerReads = ['length', 'item', 'find', 'key', 'join']

/**
 * Functions' functions that Any takes over where it holds function values: all of them, `throw` too, whose
 * thrown value waits in the Heap until the host takes it (no-Rust 7b3, host-boundary-inventory.md D6).
 *
 * @type {readonly string[]}
 */
const functionReads = ['make_function', 'make_member', 'call', 'frame', 'text', 'length', 'throw']

/** The name of a function or a constant of Any in a program that links it: `any.kind`, `any.undefined`. @type {(name: string) => string} */
export const linkedAnyName = name => `any.${name}`

/**
 * Host-only Any exports for admitting a plain object at entry
 * ([containers.md, OQ1](../../../../doc/sasha-gil/ir/containers.md#open-questions)):
 * the loader calls them, and {@link linkBrackets} leaves them alone, so
 * `any.ir_object` keeps an IR object.
 *
 * @type {readonly string[]}
 */
export const linkedAnyHostNames = [linkedAnyName('ir_object'), linkedAnyName('forget'), linkedAnyName('length'), ...['host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_string', 'host_dup', 'array_begin', 'array_push', 'array_seal', 'object_begin', 'object_push', 'object_seal', 'function_length', 'host_frame_length', 'host_frame_item', 'big_alloc', 'big_finish', 'host_big_count', 'host_big_sign', 'host_big_limbs'].map(linkedAnyName)]

/**
 * Any's linked functions that a host calls as entries of the program
 * (no-Rust 7c2b), which, unlike {@link linkedAnyHostNames}, `linkBrackets`
 * brackets: `host_call`, of a function of the IR heap.
 *
 * @type {readonly string[]}
 */
export const linkedAnyEntryNames = [linkedAnyName('host_call')]

/**
 * Whether two encodings of a type's literals are one: the same tags and shift, and the same layout of a static
 * block, its header, the bytes of its length and those of a unit.
 *
 * @typedef {NonNullable<NonNullable<SealedDef['literal']>['encoding']>} Encoding
 * @type {(a: Encoding, b: Encoding | undefined) => boolean}
 */
export const sameEncoding = (a, b) => {
    if (b === undefined) { return false }
    const { block: p } = a
    const { block: q } = b
    return a.staticTag === b.staticTag && a.unitShift === b.unitShift
        && a.shortTags.length === b.shortTags.length && a.shortTags.every((tag, k) => tag === b.shortTags[Number(k)])
        && sameBlock(p, q)
}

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
 * holds arrays, since the host and the brackets take each such name for
 * Any's own.
 *
 * @type {(any: Module) => (program: Module) => Split<Result<Module, string>>}
 */
export const linkAnySplit = any => program => {
    const own = definedBy(program)
    if (own !== null) { return done(error(`the program already defines ${own}`)) }
    if (any.defines === undefined) { return done(error('Any has no defines')) }
    const anyImport = program.imports.find(([k]) => k === 'Any')
    if (anyImport === undefined) { return done(error('the program imports no Any')) }
    // The linked module's literals are laid out as Any's own definition says. A program whose view of Any says
    // another encoding of them was written for another layout, so it is refused and not relaid.
    const relaid = anyImport[1].types.find(([type, { literal }]) => literal?.encoding !== undefined
        && !sameEncoding(literal.encoding, any.defines?.types.find(([k]) => k === type)?.[1].literal?.encoding))
    if (relaid !== undefined) { return done(error(`the program's Any encodes the literals of ${relaid[0]} otherwise than the Any that it is linked with`)) }
    // So with the shapes of its words: a program that declares none is of any Any, and one that declares them is of
    // an Any that declares the same, in whatever order.
    const reshaped = anyImport[1].types.find(([type, { shapes }]) => {
        const theirs = any.defines?.types.find(([k]) => k === type)?.[1].shapes
        return shapes !== undefined && (theirs === undefined || !sameShapes(shapes, theirs))
    })
    if (reshaped !== undefined) { return done(error(`the program's Any declares other shapes of ${reshaped[0]} than the Any that it is linked with`)) }
    // A program that builds arrays of the IR heap calls them through `Arrays`, which only an Any that holds them has.
    const holdsArrays = any.exports.includes('array_begin')
    if (!holdsArrays && program.imports.find(([k]) => k === 'Arrays') !== undefined) { return done(error('the program imports Arrays, and Any holds no arrays')) }
    // The host and `linkBrackets` know Any's own functions by their prefix where Any holds arrays.
    const prefixed = holdsArrays ? [...program.functions, ...(program.constants ?? [])].find(([k]) => k.startsWith(linkedAnyName(''))) : undefined
    if (prefixed !== undefined) { return done(error(`${prefixed[0]} is named as Any's linked functions are, which a program may not be where Any holds arrays`)) }
    const withoutAny = program.imports.filter(([k]) => k !== 'Any' && k !== 'Arrays')
    const refImport = any.imports.find(([k]) => k === 'Ref')
    if (refImport === undefined) { return done(error('Any imports no Ref')) }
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
    // The host's readers and admission stay where Any holds arrays, with `forget`, and `ir_object`, so the host can admit a host
    // object at entry (containers.md OQ1); `host_call` and the frame readers where it holds function values, and
    // `make_function` and each `fixed_begin_p`, whose `code_bits` lets `call`'s `code_at` type its code (ir-functions code_at rule).
    /** @type {readonly string[]} */
    const roots = [...hooks, ...holdsArrays ? ['ir_object', 'forget', 'length', 'host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_string', 'host_dup', 'array_begin', 'array_push', 'array_seal', 'object_begin', 'object_push', 'object_seal', 'big_alloc', 'big_finish', 'host_big_count', 'host_big_sign', 'host_big_limbs'] : [], ...holdsFunctions ? ['make_function', 'fixed_begin_0', 'fixed_begin_1', 'fixed_begin_2', 'fixed_begin_3', 'host_call', 'function_length', 'host_frame_length', 'host_frame_item'] : []]
    const { types } = any.defines
    /** The program with what it links of Any. @type {(m: Pick<Module, 'constants' | 'functions'>) => Split<Result<Module, string>>} */
    const joined = m => {
        /** @type {NonNullable<Module['defines']>} */
        const defines = {
            name: /** @type {string} */ (definedBy(any)),
            types: types.map(([type, d]) => /** @type {const} */ ([type, {
                ...d,
                ...(d.kind === undefined ? {} : { kind: linkedAnyName(d.kind) }),
                ...(d.dup === undefined ? {} : { dup: linkedAnyName(d.dup) }),
                ...(d.drop === undefined ? {} : { drop: linkedAnyName(d.drop) }),
            }])),
        }
        // Host admission of a plain object needs WASM exports, as linkHeap exports the brackets:
        // `ir_object` to copy at entry, and `forget` to drop a borrowed IR object the host still owns.
        const hostObjects = holdsArrays
            ? [...linkedAnyHostNames, ...linkedAnyEntryNames].filter(name => m.functions.find(([k]) => k === name) !== undefined
                && !program.exports.includes(name))
            : []
        return done(ok({ imports, defines, ...m, exports: [...program.exports, ...hostObjects] }))
    }
    return splitOk(joined, merged({ prefix: linkedAnyName, redirect, rename, roots })(any, program))
}

/** {@link linkAnySplit}, one part after another. @type {(any: Module) => (program: Module) => Result<Module, string>} */
export const linkAny = any => program => settleSplit(linkAnySplit(any)(program))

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
 * The most constants of a program that take a root of the Heap's table
 * each: about half of its 4,029 entries, so that the rest stay for what the
 * host holds.
 */
export const ownRoots = /** @type {const} */ (2048)

/** The constant `k` of value `value`, handed to `Any.root_constant` as `init` makes it. @type {(k: string, c: ConstantOf<Term>) => readonly [string, ConstantOf<Term>]} */
const rootedConstant = (k, { type, value }) => [k, {
    type,
    value: let_(`root.${k}`, value, v => let_(`rooted.${k}`, call('Any', 'root_constant', [v]), () => v)),
}]

/** The constants that one array of {@link holders} holds: the longest array made whole holds them and the array before it. */
const heldByOne = wholes.length - 1

/** The name of the array `j` of {@link holders}. @type {(j: number) => string} */
const holderName = j => `#held${j}`

/**
 * Constants of the IR heap's arrays that hold the constants `names`, at
 * least one: each array holds the next few and the array before it, so the
 * last holds them all, and it alone takes a root.
 *
 * @type {(names: readonly string[]) => readonly (readonly [string, ConstantOf<Term>])[]}
 */
const holders = names => {
    const last = Math.ceil(names.length / heldByOne) - 1
    return generate(last + 1, j => {
        /** @type {readonly string[]} */
        const held = [...names.slice(j * heldByOne, (j + 1) * heldByOne), ...(j === 0 ? [] : [holderName(j - 1)])]
        const k = holderName(j)
        /** @type {ConstantOf<Term>} */
        const c = { type: array, value: call('Arrays', `array_of_${held.length}`, held.map(x => constant('self', x))) }
        return j === last ? rootedConstant(k, c) : [k, c]
    })
}

/**
 * A program whose constants that may hold a block of the IR heap, a long
 * string or bigint, an array or an object where the program imports `Arrays`, or
 * a function where `functions` says the program makes its functions in the
 * IR heap (`functions`, `false` unless given; the lowering passes whether
 * it makes them there: wherever it holds containers in the IR heap), are each
 * held by a root of the Heap's table once `init` has made them (H4e,
 * [h4.md, choice 3](../../../../doc/sasha-gil/ir/h4.md#3-root-table)):
 * the value of each such constant that a function reads, other than a read
 * of one of Any's own constants, is bound, handed to `Any.root_constant`,
 * which roots it where it names a block of the IR heap, and answered. The recount
 * after a caught throw frees each block that no root holds, and a global
 * is not one, so a constant that `concat` makes at `init` would otherwise
 * be freed under it. A constant that only other constants read takes no
 * root: nothing reads its global after `init`, and what `init` made of it
 * is held by the constants that hold it.
 *
 * The table has 4,029 entries, so a program of more than {@link ownRoots}
 * such constants keeps them in arrays of the IR heap instead, which
 * `init` makes last and which take one root together ({@link holders}): the
 * recount counts an array's items as it counts a root. A program that
 * imports no `Arrays` has no such array, and each constant takes a root,
 * however many there are.
 *
 * Runs before {@link linkAny}, which merges
 * `root_constant` from a withHeap Any; a program that imports no `Any` is
 * refused.
 *
 * @type {(program: Module, functions?: boolean) => Result<Module, string>}
 */
export const rootConstants = (program, functions = false) => {
    if (program.imports.find(([k]) => k === 'Any') === undefined) { return error('the program imports no Any') }
    // A program that imports `Arrays` builds its arrays in the IR heap.
    const arrays = program.imports.some(([k]) => k === 'Arrays')
    const mayHold = mayHoldBlock(arrays, functions)
    const read = fromValues(program.functions.flatMap(([, f]) => uses(f.body)))
    const constants = program.constants ?? []
    // A read of one of Any's own constants (`undefined`, `null`, `true`, `false`) holds no block, whatever its type.
    const names = constants.flatMap(([k, c]) => mayHold(c.type) && contains(k)(read) && !(c.value[0] === 'constant' && c.value[1] === 'Any') ? [k] : [])
    if (arrays && names.length > ownRoots) { return ok({ ...program, constants: [...constants, ...holders(names)] }) }
    const rooted = fromValues(names)
    return ok({ ...program, constants: constants.map(([k, c]) => contains(k)(rooted) ? rootedConstant(k, c) : [k, c]) })
}

/** The name of a String short-path function in a program that links it: `string.length`. @type {(name: string) => string} */
export const linkedStringName = name => `string.${name}`

/**
 * String ops that an IR String module may take over. A short-only module
 * exports length/unit; the heap module also exports concat/substring
 * ([crossing.md](../../../../doc/sasha-gil/ir/crossing.md) H3d) and
 * `from_unit`, the short string of one unit (no-Rust 7e5).
 *
 * @type {readonly string[]}
 */
const stringOps = ['length', 'unit', 'concat', 'substring', 'from_unit']

/**
 * A program that links a String IR module
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S3;
 * [long-strings.md](../../../../doc/sasha-gil/ir/long-strings.md) H3d):
 * keeps the `String` import for the long miss and for allocators, rewrites
 * every call of an op that the String module exports to a linked name
 * `string.length`, and merges the bodies of String that the program
 * reaches. A short-only module's bodies keep their `String.*` imports for
 * the long miss; the heap module's bodies read only strings of the IR, and
 * misuse any other (no-Rust 7e5). The program must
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
 * @type {(stringModule: Module) => (program: Module) => Split<Result<Module, string>>}
 */
export const linkStringSplit = stringModule => program => {
    if (definedBy(program) !== 'Any') { return done(error('the program does not define Any')) }
    if (program.imports.find(([k]) => k === 'String') === undefined) {
        return done(error('the program imports no String'))
    }
    // Heap String bodies call Heap.alloc; after linkAny(withHeap) the
    // program already imports Heap. Refuse a missing import — do not
    // inspect Any's hook bodies (matched modules arrive by construction).
    if (stringModule.imports.find(([k]) => k === 'Heap') !== undefined
        && program.imports.find(([k]) => k === 'Heap') === undefined) {
        return done(error('the program imports no Heap'))
    }
    const redirected = stringOps.filter(name => stringModule.exports.includes(name))
    /** The program with what it links of String. @type {(m: Pick<Module, 'constants' | 'functions'>) => Split<Result<Module, string>>} */
    const joined = m => {
        // String-module imports the program lacks (Memory, Units, Metrics, …):
        // keep the program's entry when present, otherwise take the module's.
        const fromString = stringModule.imports.filter(([k]) =>
            program.imports.find(([j]) => j === k) === undefined)
        /** @type {Module['imports']} */
        const imports = [...fromString, ...program.imports]
        const unitName = linkedStringName('unit')
        // Open CodeUnit → u(16) only on the linked unit the program reached.
        const functions = m.functions.map(([name, f]) => name !== unitName ? /** @type {const} */ ([name, f])
            : /** @type {const} */ ([name, { ...f, result: u(16), body: as(u(16), f.body) }]))
        return done(ok({
            imports,
            defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
            ...m,
            functions,
            exports: program.exports,
        }))
    }
    return splitOk(joined, merged({
        prefix: linkedStringName,
        redirect: (module, name, use) => module === 'String' && use === 'call' && redirected.includes(name),
        roots: [],
    })(stringModule, program))
}

/** {@link linkStringSplit}, one part after another. @type {(stringModule: Module) => (program: Module) => Result<Module, string>} */
export const linkString = stringModule => program => settleSplit(linkStringSplit(stringModule)(program))

/** L1's reads of a member, whose answer the container that they read keeps. */
const l1Reads = fromValues(['get', 'getOther'].map(linkedName))

/** The linked function that answers an item of a container. */
const itemName = linkedAnyName('item')

/** The runtime's functions that L1's reads answer from: an item of a container, and the string of one unit. */
const readSources = fromValues([itemName, linkedStringName('from_unit')])

/**
 * A program whose L1 reads of a member, `l1.get` and `l1.getOther`, lend
 * what they answer, so that a program that only reads it counts nothing:
 * the item stays its container's, and the string of one unit holds no
 * block. It asks this where the runtime's functions that they answer from,
 * as linked, lend too, so it follows Any and String; over any other runtime
 * the reads answer an owner, as before. The
 * [check of the owned stage](../../check/owned/module.f.js) refuses a body
 * that would lend what it owns.
 *
 * @type {(program: Module) => Module}
 */
export const lendReads = program => {
    const { functions } = program
    const lent = functions.some(([k]) => k === itemName)
        && functions.every(([k, f]) => !contains(k)(readSources) || f.lends === true)
    return lent ? { ...program, functions: functions.map(([k, f]) => [k, contains(k)(l1Reads) ? lends(f) : f]) } : program
}

/** The name of a Heap function or constant in a program that links it: `heap.alloc`. @type {(name: string) => string} */
export const linkedHeapName = name => `heap.${name}`

/** Heap functions a link keeps even when the program never names them: the brackets, the recovery, and the root table. */
const heapKeptNames = /** @type {const} */ (['enter', 'leave', 'note_throw', 'recover', 'depth', 'recover_to', 'root', 'hold', 'park', 'unroot', 'has_thrown', 'take_thrown'])

/** Heap exports the host contract lets a host call. The brackets and `park` stay linked and unexported (C4). */
const heapHostNames = /** @type {const} */ (['depth', 'recover_to', 'root', 'hold', 'unroot', 'has_thrown', 'take_thrown'])

/** What an arena for a host that works in copies of the process has beside these: such a host calls each. */
const heapCopyNames = /** @type {const} */ (['copy_start', 'copy_size', 'copy_place'])

/** Heap exports supplied by the linker for host coordination. */
export const linkedHeapHostNames = heapHostNames.map(linkedHeapName)

/** Whether a use of the heap is met for the first time, and the uses met with it. @type {(use: readonly ['call' | 'constant', string], seen: StringSet) => readonly [boolean, StringSet]} */
const isFirst = ([use, name], seen) => {
    const key = `${use} ${name}`
    return [!contains(key)(seen), set(key)(seen)]
}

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
 * every link keeps (the host names and `check`), is refused. An arena for
 * a host that works in copies of the process has those functions kept and
 * exported too.
 *
 * @type {(heapModule: Module) => (program: Module) => Split<Result<Module, string>>}
 */
export const linkHeapSplit = heapModule => program => {
    if (definedBy(program) !== 'Any') { return done(error('the program does not define Any')) }
    if (program.imports.find(([k]) => k === 'Heap') === undefined) {
        return done(error('the program imports no Heap'))
    }
    const arenaFns = heapModule.functions.map(([k]) => k)
    const arenaConsts = (heapModule.constants ?? []).map(([k]) => k)
    // Heap members the program still calls or reads (Any's hooks after
    // linkAny, String bodies, the program's own). Refuse an arena that
    // lacks the matching kind of member — a function call needs a
    // function, a constant read needs a constant.
    /** @type {(t: Term) => readonly (readonly ['call' | 'constant', string])[]} */
    const heapUses = t => namesOf(t).flatMap(f => f[0] !== 'code' && f[1] === 'Heap' ? [/** @type {const} */ ([f[0], f[2]])] : [])
    /** The program linked, of what each of its functions uses of the Heap. @type {(found: readonly (readonly (readonly ['call' | 'constant', string])[])[]) => Split<Result<Module, string>>} */
    const linkedWith = found => {
        const raw = [
            ...found.flatMap(x => x),
            ...(program.constants ?? []).flatMap(([, c]) => heapUses(c.value)),
        ]
        // Each use once, in the order of its first: a program has a use at each of its calls of the heap.
        const firsts = toArray(stateScan(isFirst)(emptySet)(raw))
        const needed = raw.filter((_, k) => firsts[Number(k)])
        const missing = needed.find(([use, name]) =>
            !(use === 'constant' ? arenaConsts.includes(name) : arenaFns.includes(name)))
        if (missing !== undefined) {
            const [use, name] = missing
            return done(error(use === 'constant'
                ? `the Heap arena has no constant ${name}`
                : `the Heap arena has no ${name}`))
        }
        const copying = heapCopyNames.filter(name => heapModule.exports.includes(name))
        // The host brackets and every crossing's copy rely on these, whether or not the program names them: an arena
        // without one would link with no error, and its crossings would copy unchecked.
        const absent = [...heapKeptNames, 'check'].find(name => !arenaFns.includes(name))
        if (absent !== undefined) { return done(error(`the Heap arena has no ${absent}`)) }
        const withoutHeap = program.imports.filter(([k]) => k !== 'Heap')
        // Arena imports the program lacks (Memory, Metrics, …): keep the
        // program's entry when present, otherwise take the arena's.
        const fromArena = heapModule.imports.filter(([k]) =>
            withoutHeap.find(([j]) => j === k) === undefined)
        /** @type {Module['imports']} */
        const imports = [...fromArena, ...withoutHeap]
        /** The program with what it links of the arena. @type {(m: Pick<Module, 'constants' | 'functions'>) => Split<Result<Module, string>>} */
        const joined = m => {
            // The Heap interface's alloc counts new; the arena bodies do not carry that
            // mark (standalone proofs call alloc for raw addresses). Once the arena's
            // alloc is linked, a seal of a counted string may take its bits, so the
            // flag moves with it. A program function already named `heap.alloc` that
            // stayed because Heap.alloc was never reached must not get the mark.
            const alloc = linkedHeapName('alloc')
            const allocReached = needed.some(([use, name]) => use === 'call' && name === 'alloc')
            /** @type {Module['functions']} */
            const functions = !allocReached ? m.functions
                : m.functions.map(([k, f]) => k === alloc
                    ? /** @type {const} */ ([k, { ...f, counts: /** @type {const} */ ('new') }])
                    : /** @type {const} */ ([k, f]))
            // The host calls depth, recover_to, and the root ops. enter, leave,
            // note_throw, recover, and park stay linked and unexported (C4).
            /** @type {readonly string[]} */
            const hostHeap = [...linkedHeapHostNames, ...copying.map(linkedHeapName)]
                .filter(name => functions.find(([k]) => k === name) !== undefined
                    && !program.exports.includes(name))
            return done(ok({
                imports,
                defines: /** @type {NonNullable<Module['defines']>} */ (program.defines),
                ...m,
                functions,
                exports: [...program.exports, ...hostHeap],
            }))
        }
        return splitOk(joined, merged({
            prefix: linkedHeapName,
            redirect: module => module === 'Heap',
            // Host brackets call these beside NaNVM enter/leave/recover; keep
            // them even when the program body never names Heap.root/enter, and
            // `check`, which a crossing's copy of an IR string reads through.
            roots: [...heapKeptNames, 'check', ...copying],
        })(heapModule, program))
    }
    return splitMap(([, f]) => heapUses(f.body), program.functions, linkedWith)
}

/** {@link linkHeapSplit}, one part after another. @type {(heapModule: Module) => (program: Module) => Result<Module, string>} */
export const linkHeap = heapModule => program => settleSplit(linkHeapSplit(heapModule)(program))

/**
 * Whether `module.name` makes a function of the host's: L0's
 * `Functions.make_function`, whose code the host calls itself. Any's
 * `make_function` makes a function of the IR heap, which the host calls
 * through `any.host_call`, an entry of its own (S2 step 2b).
 *
 * @type {(module: string, name: string) => boolean}
 */
const isHostMake = (module, name) => module === 'Functions' && name === 'make_function'

/**
 * The codes that a term hands the host as the entry of a function: the
 * code of L0's `Functions.make_function`.
 *
 * @type {(t: Term) => readonly string[]}
 */
const hostCodes = collect(t => {
    if (t[0] !== 'call') { return [] }
    const [, module, name, args] = t
    return isHostMake(module, name) && args[0]?.[0] === 'code' ? [args[0][1]] : []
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
 * `leave` (no-Rust L3, host-boundary-inventory.md D10 c): each export but the host-only ones of Any and the Heap
 * keeps its name as an entry that brackets a call of its body, which moves
 * to `bracket.body.*`, and every call and code of it in the program names
 * the body, so a call inside the program enters nothing. Each code that
 * the program hands the host as the entry of a function of the host's,
 * L0's `Functions.make_function`, is `bracket.code.*`, which brackets a
 * call of the code; a function of the IR heap the host calls through
 * `any.host_call`, an export bracketed as the others are. A host then
 * calls only `recover` (`recover_to`) after a trap. A program
 * that links no Heap is as it was; one whose names would collide with a
 * bracket's is refused.
 *
 * A pending recount runs in the next outermost `enter` (no-Rust 7c1), not
 * in `leave`, since an entry's result may be a block of the IR heap that
 * only a local holds until the host reads it.
 *
 * @type {(program: Module) => Split<Result<Module, string>>}
 */
export const linkBracketsSplit = program => {
    const has = (/** @type {string} */ name) => program.functions.some(([k]) => k === name)
    if (!has(linkedHeapName('enter')) || !has(linkedHeapName('leave'))) { return done(ok(program)) }
    /** @type {readonly string[]} */
    const hostOnly = [...linkedAnyHostNames, ...linkedHeapHostNames, ...heapCopyNames.map(linkedHeapName)]
    const entries = program.exports.filter(k => !hostOnly.includes(k) && has(k))
    const constantsOf = program.constants ?? []
    const toBody = renamed((module, name, use) =>
        module === 'self' && (use === 'call' || use === 'code') && entries.includes(name) ? bracketBodyName(name) : null)
    /** The program with its entries, of its functions, each with the codes that it hands the host. @type {(written: readonly (readonly [readonly [string, Fn], readonly string[]])[]) => Split<Result<Module, string>>} */
    const bracketedOf = written => {
        const constants = constantsOf.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: toBody(c.value) }]))
        // the code of an export is already its body's (`toBody`), and its bracketed entry is the export itself (Codex P2
        // on #4564)
        /** The export whose body `c` is, or `null`. @type {(c: string) => string | null} */
        const exportOf = c => entries.find(k => bracketBodyName(k) === c) ?? null
        /** The entry that the host calls for the code `c`. @type {(c: string) => string} */
        const hostEntry = c => exportOf(c) ?? bracketCodeName(c)
        const handed = [...written.flatMap(([, codes]) => codes), ...constants.flatMap(([, c]) => hostCodes(c.value))]
            .filter(c => exportOf(c) === null)
        const codes = handed.filter((c, i) => handed.indexOf(c) === i)
        const names = [...entries.map(bracketBodyName), ...codes.map(bracketCodeName)]
        const collide = [...program.functions, ...constantsOf].find(([k]) => names.includes(k))
        if (collide !== undefined) { return done(error(`${collide[0]} is already a function or constant of the program`)) }
        /** @type {(t: Term) => Term} */
        const toEntry = walked(t => {
            if (t[0] !== 'call') { return t }
            const [, module, name, args] = t
            if (isHostMake(module, name) && args[0]?.[0] === 'code') {
                return call(module, name, [['code', hostEntry(args[0][1])], ...args.slice(1)])
            }
            return t
        })
        const absent = codes.find(c => !has(c))
        if (absent !== undefined) { return done(error(`${absent}: a code that the host calls is no function of the program`)) }
        const moved = written.flatMap(([[k, f], makes]) => {
            const body = makes.length === 0 ? f : { ...f, body: toEntry(f.body) }
            return entries.includes(k)
                ? [/** @type {const} */ ([bracketBodyName(k), body]), /** @type {const} */ ([k, bracketed(f.params, f.result, bracketBodyName(k))])]
                : [/** @type {const} */ ([k, body])]
        })
        const codeEntries = codes.map(c => {
            const f = /** @type {NonNullable<ReturnType<typeof program.functions.find>>} */ (program.functions.find(([k]) => k === c))
            return /** @type {const} */ ([bracketCodeName(c), bracketed(f[1].params, f[1].result, c)])
        })
        return done(ok({
            ...program,
            constants: constants.map(([k, c]) => /** @type {const} */ ([k, { ...c, value: toEntry(c.value) }])),
            functions: [...moved, ...codeEntries],
        }))
    }
    /** A function of the program that calls the bodies of its entries, with the codes that it hands the host. @type {(entry: readonly [string, Fn]) => readonly [readonly [string, Fn], readonly string[]]} */
    const writtenOf = ([k, f]) => {
        const body = toBody(f.body)
        return [[k, { ...f, body }], hostCodes(body)]
    }
    return splitMap(writtenOf, program.functions, bracketedOf)
}

/** {@link linkBracketsSplit}, one part after another. @type {(program: Module) => Result<Module, string>} */
export const linkBrackets = program => settleSplit(linkBracketsSplit(program))

/** The import name of a host function of a linked program. @type {(module: string, name: string) => string} */
const hostRow = (module, name) => hostRename.find(([m, n]) => m === module && n === name)?.[2] ?? name

/** A term of a linked program, with each host call and constant named as the host contract names it, and the very term where none is renamed. @type {(t: Term) => Term} */
const namedHost = walked(t => {
    if (t[0] !== 'call' && t[0] !== 'constant') { return t }
    const [, module, name] = t
    const to = hostRow(module, name)
    return to === name ? t : t[0] === 'call' ? ['call', module, to, t[3]] : ['constant', module, to]
})

/**
 * A linked program's imports, named as the host contract names them
 * ([host-contract.md §8](../../../../doc/sasha-gil/ir/host-contract.md#8-the-rename-after-this-note)):
 * every `fjs:l0` import moves to `fjs:host`, and the host's function rows
 * take `fn_dup`, `fn_drop`, `fn_length`, `fn_text`, `fn_call` and `fn_same`.
 * Of L1's native rows, which linking has replaced by bodies of the IR, the
 * host's `pow` alone is left, and moves there too.
 * `kind_ref`, `memory`, `table`, `data_base` and `table_base` keep their names,
 * and an import of any other ABI keeps that.
 * Calls and constants of those rows follow the new names. A module that is
 * not a linked program keeps the L0 names.
 *
 * @type {(program: Module) => Module}
 */
export const nameHost = program => ({
    ...program,
    imports: program.imports.map(([k, i]) => /** @type {const} */ ([k, {
        ...i,
        abi: i.abi === 'fjs:l0' || i.abi === 'fjs:l1-native' ? 'fjs:host' : i.abi,
        functions: i.functions.flatMap(([name, s]) => {
            const row = hostRow(k, name)
            return i.abi === 'fjs:l1-native' && row === name ? [] : [/** @type {const} */ ([row, s])]
        }),
    }])),
    constants: (program.constants ?? []).map(([k, c]) => /** @type {const} */ ([k, { ...c, value: namedHost(c.value) }])),
    functions: program.functions.map(([k, f]) => /** @type {const} */ ([k, { ...f, body: namedHost(f.body) }])),
})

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
