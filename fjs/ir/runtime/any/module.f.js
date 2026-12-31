/**
 * Any written in the IR over the NaN box
 * ([runtime-in-ir.md](../../../../doc/sasha-gil/ir/runtime-in-ir.md)
 * checkpoint 4d-2,
 * [defined-hooks.md](../../../../doc/sasha-gil/ir/defined-hooks.md)):
 * the module defines `any`, counts a reference through `Ref`, and answers
 * the scalar functions and constants with bit operations. `number` joins
 * the copy variants. Linking it into programs is checkpoint 4e.
 *
 * Beside the two variants that programs link today, {@link module} and
 * {@link checked}, two more know the IR heap
 * ([long-strings.md](../../../../doc/sasha-gil/ir/long-strings.md), H3a):
 * a reference whose kind nibble is 9 is a long string in it, of kind 4,
 * which the hooks count through the Heap's `dup` and `drop` and `free` at
 * a count of 0, while NaNVM's references count through `Ref` as before.
 * {@link withHeap} imports the Heap interface, and
 * {@link checkedWithHeap}, for a debug build, the debug arena's, whose
 * `type_of` checks the block that a reference names. No program links
 * them: a program links the Any of
 * [`functions`](../functions/module.f.js), which holds arrays, objects and
 * function values too (S2 step 3). String's heap module takes its own
 * hooks from {@link withHeap}.
 *
 * @module
 *
 * @import { Fn, Interface, Module, Shapes, Term, WordTest } from '../../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { kinds, ref } from '../../l0/module.f.js'
import { boxOf as referenceOf, pairsOf, shapesOf } from '../claims/module.f.js'
import { stock } from '../claims/stock.f.js'
import { claim as stringClaim } from '../string/claim.f.js'
import { rep } from '../string/rep.f.js'
import { patterns, v1EnabledTags } from '../string/short.f.js'
import { EXP, IR_STRING, REF_TAG, STATIC_STRING, TAG8, isStaticStringTerm, DYN_REF, FALSE, KIND, NULL, TRUE, UNDEFINED, blockTerm, isNumberTerm, isRefTerm } from '../box/module.f.js'
import { debugIface as debugHeap, iface as heap } from '../heap/module.f.js'
import {
    and, assumed, bool, call, canon, constant, eq, f64, f64c, false_, float, fn, from_bits, hint, if_, int, le, let_,
    make, misuse, n, ne, only, or, own, seal, sealed, shr, signature, to_bits, true_, u, unit, unseal,
} from '../../module.f.js'

/** A value of unknown kind, as this module defines it. */
export const any = sealed('Any', 'any')

/**
 * The names of Any's hooks and of the parts that they are written in:
 * `dup_block`, `drop_block` and `drop_last` are in a module that knows the
 * IR heap and in no other. A module that takes Any's hooks as its own
 * takes each function so named.
 *
 * @type {readonly string[]}
 */
export const hookNames = ['isRef', 'dup', 'drop', 'dup_block', 'drop_block', 'drop_last', 'kind']

/** A boolean of `any`. */
const boolean = only(any, 'boolean')

/** A number of `any`. */
const number = only(any, 'number')

/** A reference of `any`: an array, an object or a function. */
const reference = only(any, 'array', 'object', 'function')

/**
 * L0's kind of a scalar tag `(b >> 4) & 3`: boolean 2, undefined 0, null 1,
 * which is `((tag) + 1) % 3` over that tag. The IR has no integer remainder,
 * so the three tags are named.
 *
 * @type {(b: Term) => Term}
 */
export const scalarKind = b => let_('tag', and(shr(b, n(4n)), n(3n)), tag =>
    if_(eq(tag, n(1n)), n(2n), if_(eq(tag, n(2n)), n(0n), n(1n))))

/** String literals of `any`, as L0's Any makes them. */
const stringLiteral = { variant: 'string', module: 'String', member: 'make_string' }

/**
 * The words of `any` that the checker reads
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md)):
 * what the components that every program links claim of it
 * ([stock](../claims/stock.f.js)), and what this module counts. A word
 * that holds a count is a dynamic reference of any nibble, the very test
 * of `isRef` that `dup` and `drop` count by, so a reference that the host
 * gives is an owner too. A seal makes an owner of a claimed nibble alone,
 * and the words of a string and of a bigint that hold no address are the
 * short strings, each by its pattern, and the short bigint.
 *
 * @type {Shapes}
 */
const shapes = { owners: [[REF_TAG, DYN_REF]], ...shapesOf(stock) }

/**
 * The `any` that this module defines and its importers see: L0's Any with
 * `number` among the copy variants, so a value narrowed to a number needs no
 * count.
 *
 * @type {Interface['types']}
 */
const types = [['any', {
    variants: kinds,
    kind: 'kind',
    carrier: 'i64',
    dup: 'dup',
    drop: 'drop',
    copy: ['undefined', 'null', 'boolean', 'number'],
    literal: stringLiteral,
    shapes,
}]]

/**
 * The interface that importers of this module see: {@link types}, its
 * constants and its functions.
 *
 * @type {Interface}
 */
export const iface = {
    abi: 'fjs:l0',
    types,
    constants: [
        ['undefined', only(any, 'undefined')],
        ['null', only(any, 'null')],
        ['true', boolean],
        ['false', boolean],
    ],
    functions: [
        ['kind', signature([['v', any]], int(0n, 8n))],
        ['to_f64', signature([['v', number]], f64c)],
        ['from_f64', signature([['x', f64]], number)],
        ['to_bool', signature([['v', boolean]], bool)],
        ['from_bool', signature([['b', bool]], boolean)],
        ['same', signature([['a', reference], ['b', reference]], bool)],
        ['address', signature([['a', reference]], f64)],
        ['dup', signature([['v', any]], any)],
        ['drop', signature([own('v', any)], unit)],
    ],
}

/**
 * How this module defines `any`: its variants, its carrier, and the hooks
 * that tell its kind and count it. A module that defines Any for its own
 * check, as String's IR module does, takes this one.
 *
 * @type {NonNullable<Module['defines']>}
 */
export const defines = { name: 'Any', types }

/**
 * The bytes of a unit of a string that a host admits: a host writes each
 * unit at the `host_units` of a `host_string` as a UTF-16 unit of two
 * bytes, low byte first. What it reads at `host_units` may be narrower
 * ({@link hostUnitAt}).
 */
export const hostUnit = /** @type {const} */ (2n)

/**
 * The bytes of each unit of a string whose units lie at `address`, which
 * `host_units` answered: one byte, the unit's low byte with a high byte of
 * 0, where the address is a multiple of 8, and the two of {@link hostUnit}
 * at 4 past one. Any other address tells no width, and the answer is
 * `null`: a host refuses it before it reads or writes there, whatever the
 * count of units. It is the hosts' contract (the owner's decision of
 * 2026-12-28,
 * [host-contract.md](../../../../doc/sasha-gil/ir/host-contract.md)): a
 * block lies at a multiple of 8, so a provider of strings says the width
 * by the bytes of its header, and a host reads the units where they lie.
 *
 * @type {(address: number) => 1 | 2 | null}
 */
export const hostUnitAt = address => address % 8 === 0 ? 1 : address % 8 === 4 ? 2 : null

/** Any with module-data string literals. @type {NonNullable<Module['defines']>} */
export const heapDefines = {
    ...defines,
    types: [['any', { ...types[0][1], literal: { ...stringLiteral, encoding: {
        carrier: 'i64', staticTag: STATIC_STRING, unitShift: 8n,
        shortTags: v1EnabledTags.map(tag => patterns.filter(([name]) => name === tag)[0][2]),
        // a static block is laid out as a block of the heap is: String's representation reads both
        block: { header: rep.header, length: rep.lengthBytes, unit: rep.unit, most: rep.most },
    } } }]],
}

/**
 * Any's definition for a representation of strings whose static block is
 * laid out as `block`, or as the stock one where it says none, with the
 * `tests` of a word that it declares: where it says neither, the one
 * definition, the same object.
 *
 * @type {(block?: import('../../types.ts').StaticBlock, tests?: readonly WordTest[]) => NonNullable<Module['defines']>}
 */
export const definesOf = (block, tests = []) => {
    if (block === undefined && tests.length === 0) { return heapDefines }
    const [[name, def]] = heapDefines.types
    const literal = assertNotNullish(def.literal)
    return { ...heapDefines, types: [[name, {
        ...def,
        ...(block === undefined ? {} : { literal: { ...literal, encoding: { ...assertNotNullish(literal.encoding), block } } }),
        tests,
    }]] }
}

/**
 * The kind of a reference's bits read from its `tttt` nibble by `pairs`
 * of a nibble and the L0 kind that it holds, with no call: bits whose
 * nibble is none of those are forged, and trap as a misuse, so `kind` may
 * not fail, as `checked`'s `kind_ref` may not.
 *
 * @type {(pairs: readonly (readonly [bigint, bigint])[]) => (b: Term) => Term}
 */
export const nibbleKind = pairs => b => let_('t', and(shr(b, n(48n)), n(0xFn)), t =>
    pairs.reduceRight((rest, [nibble, k]) => if_(eq(t, n(nibble)), n(k), rest), assumed('not a value')))

/**
 * NaNVM's nibbles, each L0's own kind, 4 string to 8 function: the host's
 * cells, which Any that knows no IR heap ({@link module}, {@link checked})
 * reads, for a module with no IR heap.
 */
export const nanvmKinds = /** @type {const} */ ([[4n, 4n], [5n, 5n], [6n, 6n], [7n, 7n], [8n, 8n]])

/**
 * The nibble of the only reference of the host's that a program linked with
 * the IR heap meets, a function of the host's, with L0's kind (S2 step 4):
 * the host admits its strings, bigints, arrays and objects into the IR heap
 * at entry, so no reference of the host's holds one.
 */
export const hostKinds = /** @type {const} */ ([[8n, 8n]])

/**
 * The kind of a reference's bits read from its `tttt` nibble, which holds
 * L0's kind (4 string to 8 function), with no call. NaNVM does not check
 * the handle here, so the bits of a dropped reference answer the kind they
 * had; `dup`, `drop` and `same` still go through `Ref`, which checks it.
 * The lifetime pass and the owned check keep a checked program from
 * reading a reference that it dropped.
 *
 * @type {(b: Term) => Term}
 */
const tagKind = nibbleKind(nanvmKinds)

/**
 * The nibbles of the references into the IR heap where it holds long
 * strings alone, each with L0's kind: 9 is a string.
 *
 * @type {readonly (readonly [bigint, bigint])[]}
 */
export const stringNibbles = pairsOf([stringClaim])

/**
 * The kind of a reference's bits as NaNVM answers it: `Ref.kind_ref`, which
 * checks that the handle is live and that `tttt` is the kind it keeps for
 * it, and traps otherwise.
 *
 * @type {(b: Term) => Term}
 */
const checkedKind = b => call('Ref', 'kind_ref', [b])

/**
 * {@link checkedKind} of a reference of the host's where the IR heap holds
 * the rest: only a function of the host's, of {@link hostKinds}, and any
 * other is misuse, as the plain variant's bits say (S2 step 4).
 *
 * @type {(b: Term) => Term}
 */
const hostKind = b => let_('host', checkedKind(b), k => hostKinds.reduceRight((rest, [, kind]) => if_(eq(k, n(kind)), n(kind), rest), misuse('not a value')))

/** The sign bit, which a static string has and a string of the heap has not. */
const SIGN = /** @type {const} */ (0x8000_0000_0000_0000n)

/** The bits of a reference that tell its kind. */
const REF_KIND = REF_TAG | KIND

/**
 * The tests of a word that holds no reference ({@link WordTest}). A number
 * is a word whose exponent is not all ones, or that has the number's tag. A
 * short string has bit 2 or bit 3 with the low two bits clear, and a short
 * bigint has bit 0.
 *
 * @type {readonly WordTest[]}
 */
const plainTests = [
    ['undefined', TAG8, UNDEFINED, true],
    ['null', TAG8, NULL, true],
    ['boolean', TAG8, FALSE, true],
    ['number', EXP, EXP, false],
    ['number', TAG8, EXP, true],
    ['string', EXP | 7n, EXP | 4n, true],
    ['string', EXP | 11n, EXP | 8n, true],
    ['bigint', EXP | 1n, EXP | 1n, true],
]

/**
 * The tests of a word that answer as `kind` does with no call
 * ({@link WordTest}), where the references are those of `pairs`, a nibble
 * and the kind that it holds. The mask of a long string leaves the sign
 * out, so one test takes the heap's and a static one.
 *
 * @type {(pairs: readonly (readonly [bigint, bigint])[]) => readonly WordTest[]}
 */
export const wordTests = pairs => [
    ...plainTests,
    ...pairs.map(([nibble, kind]) => {
        const box = referenceOf(nibble)
        return /** @type {const} */ ([kinds[Number(kind)], box === IR_STRING ? REF_KIND ^ SIGN : REF_KIND, box, true])
    }),
]

/**
 * Whether the bits `b` of a reference name a block of the IR heap, by
 * `pairs` of its nibbles: its kind nibble is one of theirs. Where the
 * nibbles are all those that agree on some of their bits, as 9 alone, or 9
 * and 11, which agree on all but bit 1, one `and` and one compare test
 * them; where they follow one another, as 9 to 13, the first and the last
 * bound them; otherwise each is compared in turn.
 *
 * @type {(pairs: readonly (readonly [bigint, bigint])[]) => (b: Term) => Term}
 */
export const irRefOf = pairs => {
    const nibbles = pairs.map(([x]) => x)
    const [first] = nibbles
    // the bits on which every nibble agrees with the first
    const mask = nibbles.reduce((m, x) => m & ~(x ^ first), 0xFn)
    const matching = [0n, 1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n, 10n, 11n, 12n, 13n, 14n, 15n].filter(x => (x & mask) === (first & mask))
    return matching.length === nibbles.length
        ? b => eq(and(b, n(mask << 48n)), n((first & mask) << 48n))
        : nibbles.every((x, k) => x === first + BigInt(k))
        ? b => if_(le(n(first << 48n), and(b, n(KIND))), le(and(b, n(KIND)), n((first + BigInt(nibbles.length - 1)) << 48n)), false_)
        : b => nibbles.reduceRight((rest, x) => if_(eq(and(b, n(KIND)), n(x << 48n)), true_, rest), false_)
}

/**
 * The box `b` of a reference into the IR heap whose nibbles and kinds are
 * `pairs`, for a debug build: the box must have no bit but its kind's, its
 * heap tag's (bits 32 to 47, which the heap compares) and its block's, and
 * the kind of its block, the high nibble of the debug heap's `type_of`,
 * which traps where the box's tag is not its block's, its count is 0 or no
 * block is there, must be the kind of its nibble. Any other box is a
 * misuse.
 *
 * @type {(pairs: readonly (readonly [bigint, bigint])[]) => (b: Term) => Term}
 */
export const checkedBlockOf = pairs => {
    // one nibble: the box's own bits name it, and its kind is a literal
    const [[nibble, kind]] = pairs
    return pairs.length === 1
        ? b => if_(eq(and(b, n(0xFFFF_0000_FFFF_FFFFn)), or(n(DYN_REF | (nibble << 48n)), blockTerm(b))),
            let_('type', call('Heap', 'type_of', [b]), t => if_(eq(shr(t, n(4n)), n(kind)), b, misuse('not a value'))),
            misuse('not a value'))
        : b => if_(eq(and(b, n(0xFFF0_0000_FFFF_FFFFn)), or(n(DYN_REF), blockTerm(b))),
            let_('type', call('Heap', 'type_of', [b]), t => if_(eq(shr(t, n(4n)), nibbleKind(pairs)(b)), b, misuse('not a value'))),
            misuse('not a value'))
}

/**
 * The box that the hooks hand the Heap for the box `b` of a reference into
 * the IR heap, which names its block whatever kind it carries: `b`
 * itself, or in a debug build `b` after a check of its block takes it, so
 * that a forged box traps before any count changes. `null` where the
 * module knows no IR heap.
 *
 * @typedef {((b: Term) => Term) | null} BlockOf
 */

/** The hooks' box where no check is asked for: the box itself. @type {(b: Term) => Term} */
const plainBlock = b => b

/**
 * `body` of the box that `block` answers for `b`: `b` itself, with no
 * local, where no check is asked for.
 *
 * @type {(block: (b: Term) => Term, b: Term, body: (p: Term) => Term) => Term}
 */
const boxOf = (block, b, body) => block === plainBlock ? body(b) : let_('p', block(b), body)

/**
 * What a variant of this module that knows the IR heap holds in it, beside
 * long strings: `pairs` of each nibble of a reference into the IR heap and
 * the L0 kind that it holds; `released`, of the box of a block whose count
 * reached 0 and the box that `block` answers for it, what the last drop
 * does before the Heap's `free` takes the block, or `null` where no block
 * holds a reference; `same`, whether `same` compares references into the
 * IR heap, arrays, objects and functions, by their bits; `members`,
 * whether a function of the IR heap may be a member of a group, which is
 * the same function as another block of the same group and member, so that
 * `same` and `address` ask the module's `member_same` and
 * `member_address` of it; and `functions` and `exports`, of the box check `block`, those of the
 * module that holds them, as Containers' arrays do.
 *
 * @typedef {{
 *     readonly pairs: readonly (readonly [bigint, bigint])[]
 *     readonly released: ((b: Term, p: Term) => Term) | null
 *     readonly staticBlock?: import('../../types.ts').StaticBlock
 *     readonly same: boolean
 *     readonly members?: boolean
 *     readonly imports: Module['imports']
 *     readonly functions: (block: (b: Term) => Term) => readonly (readonly [string, Fn])[]
 *     readonly exports: readonly string[]
 * }} HeapHolds
 */

/** Long strings alone: an IR string holds units, and no reference. @type {HeapHolds} */
const stringsAlone = { pairs: stringNibbles, released: null, same: false, imports: [], functions: () => [], exports: [] }

/**
 * The hook `dup` over bits: a reference counts through `Ref`, or where
 * `block` is given and `irRef` says it names a block of the IR heap,
 * through the Heap's `dup` of the block that `block` answers, and every
 * other box passes through.
 *
 * @type {(block: BlockOf, irRef: (b: Term) => Term) => (b: Term) => Term}
 */
const dupOf = (block, irRef) => b => if_(call('self', 'isRef', [b]),
    block !== null ? if_(irRef(b), call('self', 'dup_block', [b]), call('Ref', 'dup_ref', [b]))
        : call('Ref', 'dup_ref', [b]),
    b)

/**
 * The hook `drop` over bits: a reference counts through `Ref`, or where
 * `block` is given and `irRef` says it names a block of the IR heap,
 * through the Heap's `drop` of the block that `block` answers, and at a
 * count of 0 `released` gives up what the block holds, where it holds
 * references, before the Heap's `free` takes the block. Every other box
 * needs nothing.
 *
 * @type {(block: BlockOf, irRef: (b: Term) => Term) => (b: Term) => Term}
 */
const dropOf = (block, irRef) => b => if_(call('self', 'isRef', [b]),
    block !== null ? if_(irRef(b), call('self', 'drop_block', [b]), call('Ref', 'drop_ref', [b]))
        : call('Ref', 'drop_ref', [b]),
    make([]))

/**
 * The last owner of the block of the IR heap that the box `b` names, given
 * up, where `p` is the box that `block` answered for it: `released` gives
 * up what the block holds, where it holds references, and the Heap's
 * `free` takes the block.
 *
 * @type {(released: HeapHolds['released']) => (b: Term, p: Term) => Term}
 */
const lastOf = released => (b, p) => released === null ? call('Heap', 'free', [p]) : let_('released', released(b, p), () => call('Heap', 'free', [p]))

/**
 * The function `root_constant` where `block` is given: a constant of the
 * program that holds a block of the IR heap, a long string or a container,
 * takes a root of the Heap's table once, as `init` makes it, so the
 * recount after a caught throw counts the global that holds it and does
 * not free its block
 * ([h4.md, choice 3](../../../../doc/sasha-gil/ir/h4.md#3-root-table),
 * H4e). The constant keeps its owner, and the root is never taken back, as
 * the constant is never dropped. Every other value needs no root. `block`
 * checks the box first in a debug build.
 *
 * @type {(block: BlockOf, irRef: (b: Term) => Term) => readonly (readonly [string, Fn])[]}
 */
const rootConstantOf = (block, irRef) => block === null ? [] : [
    ['root_constant', fn([['v', any]], unit, v => let_('b', unseal(v), b =>
        if_(call('self', 'isRef', [b]),
            if_(irRef(b), boxOf(block, b, p => let_('handle', call('Heap', 'root', [p]), () => make([]))), make([])),
            make([]))))],
]

/**
 * `same` of two references: the host's `same_ref`, which traps on a
 * dropped or forged box, or where `irRef` is given, the bits of two
 * references of which one names a block of the IR heap, which is the same
 * reference only where the bits are one, and never one of the host's (S2:
 * no reference of the IR heap has a copy of the host's). Where `check` is
 * given, as in a debug build, each operand of the IR heap goes through it
 * first, so a dropped or forged one traps, as `same_ref` traps on the
 * host's.
 *
 * @type {(irRef: ((b: Term) => Term) | null, check: ((b: Term) => Term) | null, members?: boolean) => (a: Term, b: Term) => Term}
 */
const sameOf = (irRef, check, members = false) => (a, b) => {
    if (irRef === null) { return call('Ref', 'same_ref', [unseal(a), unseal(b)]) }
    /** Two references of the IR heap whose bits differ: one where both are a member of one group. @type {(x: Term, y: Term) => Term} */
    const apart = (x, y) => members ? call('self', 'member_same', [x, y]) : false_
    /** `then` once `v`, a reference of the IR heap, passes `check`. @type {(name: string, v: Term, then: Term) => Term} */
    const valid = (name, v, then) => check === null ? then : let_(name, check(v), () => then)
    // Two references of the IR heap are one only where their bits are; one of the host's is no reference of the IR heap.
    return let_('x', unseal(a), x => let_('y', unseal(b), y =>
        if_(irRef(x),
            valid('x.block', x, if_(irRef(y), valid('y.block', y, if_(eq(x, y), true_, apart(x, y))), false_)),
            if_(irRef(y), valid('y.block', y, false_), call('Ref', 'same_ref', [x, y])))))
}

/**
 * `address` of a reference, which a reference map's trie takes its path
 * from: where its block is in the IR heap, the low word of its bits, as a
 * float, so one block has one address and two live blocks two; or `0` for
 * a reference of the host's, or where `irRef` is `null`, since the IR may
 * read no address of the host's (the host gives one value two cells). A
 * map finds a key by `same`, so `0` is correct, and only slower: the
 * host's keys make a list. Where `check` is given, as in a debug build, a
 * reference of the IR heap goes through it first, so a dropped or forged
 * one traps.
 *
 * @type {(irRef: ((b: Term) => Term) | null, check: ((b: Term) => Term) | null, members?: boolean) => (a: Term) => Term}
 */
const addressOf = (irRef, check, members = false) => a => {
    const none = float(n(0n))
    if (irRef === null) { return none }
    // a member of a group: the byte of its group's block at its place in the group
    const at = /** @type {(x: Term) => Term} */ (x => members ? float(call('self', 'member_address', [x])) : float(and(x, n(0xFFFF_FFFFn))))
    return let_('x', unseal(a), x => if_(irRef(x),
        check === null ? at(x) : let_('x.block', check(x), () => at(x)),
        none))
}

/**
 * Any's IR module with the kind of a reference given by `refKind`, whose
 * hooks count references into the IR heap through `heap`, the Heap
 * interface that it imports, on the block that `block` answers, and that
 * holds in it what `holds` says, or that knows no IR heap where `heap` is
 * `null`: it defines `any`, imports `Ref`, and exports the functions and
 * constants of {@link iface}, plus `isRef` for proofs; with the IR heap,
 * `root_constant` too, which a program's `init` calls on its constants,
 * and what `holds` adds. `check`, where given, checks each reference of
 * the IR heap that `same` compares. `tests` are those that the type
 * declares, none where `kind` checks more than the word.
 *
 * @type {(refKind: (b: Term) => Term, heap: Interface | null, block: BlockOf, holds: HeapHolds, check?: ((b: Term) => Term) | null, tests?: readonly WordTest[]) => Module}
 */
const moduleOf = (refKind, heap, block, holds, check = null, tests = []) => {
    const irRef = irRefOf(holds.pairs)
    return {
        imports: heap === null ? [ref] : [ref, ['Heap', heap], ...holds.imports],
        defines: heap === null ? defines : definesOf(holds.staticBlock, tests),
        constants: [
            ['undefined', { type: only(any, 'undefined'), value: seal(only(any, 'undefined'), n(UNDEFINED)) }],
            ['null', { type: only(any, 'null'), value: seal(only(any, 'null'), n(NULL)) }],
            ['false', { type: boolean, value: seal(boolean, n(FALSE)) }],
            ['true', { type: boolean, value: seal(boolean, n(TRUE)) }],
        ],
        functions: [
            // Whether bits are a dynamic reference: two bit operations, which the inline pass writes into each hook that asks.
            ['isRef', hint({ inline: 'always' }, fn([['b', u(64)]], bool, b => isRefTerm(b)))],
            // Hooks over bits: count a reference through Ref, or through the Heap where it is one, pass every other box through.
            // Each is tests of the bits and one call, so that a call with a number, a boolean or a short string, which is
            // most calls, saves no register and enters no frame. A block of the IR heap goes on to `dup_block` or
            // `drop_block`, which count it, and its last owner from there to `drop_last`, which gives up what it holds.
            // `drop_last` is written into no caller, in C neither: its body saves registers that the other drops, most
            // of them, would save and restore for nothing.
            ['dup', fn([['b', u(64)]], u(64), dupOf(block, irRef))],
            ['drop', hint({ inline: 'always' }, fn([['b', u(64)]], unit, dropOf(block, irRef)))],
            ...(block === null ? [] : /** @type {const} */ ([
                ['dup_block', fn([['b', u(64)]], u(64), b => let_('counted', call('Heap', 'dup', [block(b)]), () => b))],
                ['drop_block', fn([['b', u(64)]], unit, b => boxOf(block, b, p => if_(call('Heap', 'drop', [p]), call('self', 'drop_last', [b, p]), make([]))))],
                ['drop_last', hint({ inline: 'never' }, fn([['b', u(64)], ['p', u(64)]], unit, lastOf(holds.released)))],
            ])),
            // L0's kind from the box: references (by `refKind`), which one mask tells and most values that a program
            // asks about are, then numbers, short bigints, short strings, and scalar tags.
            ['kind', hint({ inline: 'units' }, fn([['v', any]], int(0n, 8n), v => let_('b', unseal(v), b =>
                if_(call('self', 'isRef', [b]), refKind(b),
                    if_(isNumberTerm(b), n(3n),
                        if_(eq(and(b, n(1n)), n(1n)), n(5n),
                            if_(ne(and(b, n(0xCn)), n(0n)), n(4n),
                                block === null ? scalarKind(b) : if_(isStaticStringTerm(b), n(4n), scalarKind(b)))))))))],
            // A number's bits as an f64c; a float as a number's bits.
            ['to_f64', hint({ inline: 'always' }, fn([['v', number]], f64c, v => canon(from_bits(unseal(v)))))],
            ['from_f64', hint({ inline: 'always' }, fn([['x', f64]], number, x => seal(number, to_bits(canon(x)))))],
            // A boolean's sign bit; a bool as the true or false box.
            ['to_bool', hint({ inline: 'always' }, fn([['v', boolean]], bool, v => ne(shr(unseal(v), n(63n)), n(0n))))],
            ['from_bool', hint({ inline: 'always' }, fn([['b', bool]], boolean, b => if_(b, seal(boolean, n(TRUE)), seal(boolean, n(FALSE)))))],
            // Reference identity: the host's, which traps on a dropped or forged box, or the bits of a reference of the IR heap.
            ['same', hint({ inline: 'always' }, fn([['a', reference], ['b', reference]], bool, heap === null || !holds.same ? sameOf(null, null) : sameOf(irRef, check, holds.members === true)))],
            // A reference's address in the IR heap, which a reference map's trie takes its path from; 0 for the host's.
            ['address', fn([['a', reference]], f64, heap === null || !holds.same ? addressOf(null, null) : addressOf(irRef, check, holds.members === true))],
            // Owned-stage helpers for proofs on NaNVM: copy, move, drop, and the constants.
            ['keep', fn([['v', any]], any, v => v)],
            ['take', fn([own('v', any)], any, v => v)],
            ['forget', fn([own('v', any)], u(8), () => n(1n))],
            ['undefinedOf', fn([], only(any, 'undefined'), () => constant('self', 'undefined'))],
            ['nullOf', fn([], only(any, 'null'), () => constant('self', 'null'))],
            ['falseOf', fn([], boolean, () => constant('self', 'false'))],
            ['trueOf', fn([], boolean, () => constant('self', 'true'))],
            ...rootConstantOf(block, irRef),
            ...(block === null ? [] : holds.functions(block)),
        ],
        exports: [
            'isRef', 'kind', 'to_f64', 'from_f64', 'to_bool', 'from_bool', 'same', 'address', 'dup', 'drop',
            'keep', 'take', 'forget', 'undefinedOf', 'nullOf', 'falseOf', 'trueOf',
            ...(heap === null ? [] : holds.exports),
        ],
    }
}

/**
 * Any's IR module, which programs link: the kind of a reference is read
 * from its bits ({@link tagKind}).
 *
 * @type {Module}
 */
export const module = moduleOf(tagKind, null, null, stringsAlone)

/**
 * Any's IR module for a debug build: the kind of a reference is NaNVM's
 * checked `kind_ref` ({@link checkedKind}), so a dropped or forged reference
 * traps there too. `lower` links it where its runtime says `checkedKind`.
 *
 * @type {Module}
 */
export const checked = moduleOf(checkedKind, null, null, stringsAlone)

/**
 * Any's IR modules where the IR heap holds what `holds` says: `plain`,
 * where a reference into the IR heap reads its kind from its bits, as
 * every other kind, and the hooks count it through the Heap interface that
 * it imports; and `checked`, for a debug build, where the kind of one, and
 * the hooks before they count one, ask the debug heap's `type_of`, through
 * the debug interface that it imports, so a dropped or forged reference
 * into the IR heap traps, and changes no count, and every other reference
 * asks NaNVM's `kind_ref`.
 *
 * @type {(holds: HeapHolds) => { readonly plain: Module, readonly checked: Module }}
 */
export const heapModules = holds => {
    const irRef = irRefOf(holds.pairs)
    const checkedBlock = checkedBlockOf(holds.pairs)
    /** @type {readonly (readonly [bigint, bigint])[]} */
    const pairs = [...hostKinds, ...holds.pairs]
    return {
        plain: moduleOf(nibbleKind(pairs), heap, plainBlock, holds, null, wordTests(pairs)),
        checked: moduleOf(b => if_(irRef(b), let_('block', checkedBlock(b), () => nibbleKind(holds.pairs)(b)), hostKind(b)), debugHeap, checkedBlock, holds, checkedBlock),
    }
}

/** Any's IR modules where the IR heap holds long strings alone. */
const strings = heapModules(stringsAlone)

/**
 * Any's IR module where the IR heap holds long strings: nibble 9 is a
 * string's, read from the bits as every other kind, and the hooks count it
 * through the Heap interface that it imports.
 *
 * @type {Module}
 */
export const withHeap = strings.plain

/**
 * {@link checked} where the IR heap holds long strings: the kind of one,
 * and the hooks before they count one, ask the debug arena's `type_of`,
 * through the debug interface that it imports, so a dropped or forged
 * reference into the IR heap traps, and changes no count.
 *
 * @type {Module}
 */
export const checkedWithHeap = strings.checked
