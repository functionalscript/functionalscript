/** Proof of the claims of the runtime's components: when they clash, and the shapes and the nibbles that they give. */

import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../../asserts/module.f.js'
import { malformed, undeclared, unowned } from '../../check/known/module.f.js'
import { kinds } from '../../l0/module.f.js'
import { and, bool, call, eq, equal, fn, get, if_, let_, make, misuse, n, or, shr, u, unit } from '../../module.f.js'
import { checkedBlockOf, defines, hostKinds, hostUnit, irRefOf, nibbleKind, stringNibbles } from '../any/module.f.js'
import { iface as heapIface } from '../heap/module.f.js'
import { IR_BIGINT } from '../bigint/module.f.js'
import { DYN_REF, IR_STRING, REF_TAG, STATIC_STRING, blockTerm, isRefBits, isRefTerm, isStaticStringTerm } from '../box/module.f.js'
import { IR_ARRAY, IR_OBJECT, arrayType, objectType } from '../containers/module.f.js'
import { IR_FUNCTION, functionType } from '../functions/module.f.js'
import { checkedWithFunctions, withFunctions } from '../functions/stock.f.js'
import { rep } from '../string/rep.f.js'
import { boxOf, clash, invalid, pairsOf, shapesOf, unfit } from './module.f.js'
import { stock } from './stock.f.js'

const [string, bigint, array, object, functions] = stock

export const proof = {
    // the stock claims stand together, and their shapes are a well-formed declaration of Any's type
    stock: () => {
        assertEq(clash(stock), null)
        assertEq(malformed({ owners: [[REF_TAG, DYN_REF]], ...shapesOf(stock) }, { variants: kinds, bits: 64, owns: true }), null)
        // the claims alone count nothing: what is counted is the defining type's to say
        assertEq(malformed({ owners: [], ...shapesOf(stock) }, { variants: kinds, bits: 64, owns: false }), "the made owner 0xffff000000000003/0x7ff9000000000002 is inside no owner's pattern")
    },
    // the production Any: what it declares agrees with the test that its dup and drop count by, and with the claims
    any: () => {
        const def = defines.types[0][1]
        const shapes = assertNotNullish(def.shapes)
        assertEq(undeclared(def), null)
        // one owner pattern, the very mask and value of isRef
        assertEq(shapes.owners.length, 1)
        assertEq(shapes.owners[0][0], REF_TAG)
        assertEq(shapes.owners[0][1], DYN_REF)
        // a seal makes an owner of each claimed nibble, over an address of 32 and of 48 bits, and isRef holds of its word
        const made = /** @type {const} */ ([9n, 10n, 11n, 12n, 13n]).map(nibble => `${unowned(def, boxOf(nibble), 32n)} ${unowned(def, boxOf(nibble), 48n)} ${isRefBits(boxOf(nibble) | 0x1000n)}`)
        assertEq(made.join('; '), 'null null true; null null true; null null true; null null true; null null true')
        // and of no other: a reference of the host's (nibble 8), an unclaimed nibble, a reference with no nibble, a static
        // string, and no tag
        const no = (/** @type {bigint} */ tag) => unowned(def, tag, 32n)
        assertEq(no(boxOf(8n)), 'its shapes hold no owner of the tag 0x7ff8000000000002 over 32 bits of address')
        assertEq(no(boxOf(14n)), 'its shapes hold no owner of the tag 0x7ffe000000000002 over 32 bits of address')
        assertEq(no(DYN_REF), 'its shapes hold no owner of the tag 0x7ff0000000000002 over 32 bits of address')
        assertEq(no(STATIC_STRING), 'its shapes hold no owner of the tag 0xfff9000000000002 over 32 bits of address')
        assertEq(no(0n), 'its shapes hold no owner of the tag 0x0 over 32 bits of address')
        // no word without an address is one that dup and drop count, whatever its other bits: each pattern excludes isRef's
        assertEq(shapes.free.filter(([, mask, value]) => (mask & REF_TAG & (value ^ DYN_REF)) === 0n).length, 0)
        assertEq(shapes.free.filter(([, , value]) => isRefBits(value)).length, 0)
        // a host's reference is counted, so a declaration that called its word free would be refused
        assertEq(undeclared({ ...def, shapes: { ...shapes, free: [...shapes.free, ['function', 0xFFFF_0000_0000_0003n, boxOf(8n)]] } }),
            "function's 0xffff000000000003/0x7ff8000000000002 does not exclude the owner 0xfff0000000000003/0x7ff0000000000002")
        // the nibbles that Any's kind reads are the host's and the claimed ones, each once
        assertEq([...hostKinds, ...pairsOf(stock)].map(([nibble, kind]) => `${nibble}:${kind}`).join(' '), '8:8 9:4 10:5 11:6 12:7 13:8')
    },
    // the boxes and the block types that the components spell are the ones that they claim
    spelled: () => {
        assertEq(boxOf(9n), IR_STRING)
        assertEq(IR_BIGINT, 0x7FFA_0000_0000_0002n)
        assertEq(IR_ARRAY, 0x7FFB_0000_0000_0002n)
        assertEq(IR_OBJECT, 0x7FFC_0000_0000_0002n)
        assertEq(IR_FUNCTION, 0x7FFD_0000_0000_0002n)
        assertEq(arrayType, 0x60n)
        assertEq(objectType, 0x70n)
        assertEq(functionType, 0x80n)
        assertEq(string.block?.type, 0x40n)
        assertEq(bigint.block?.type, 0x50n)
    },
    // an owner for each block, a reference of its nibble, and each free word with its variant
    shapes: () => {
        const { made: owners, free } = shapesOf([bigint, array])
        assertEq(owners.length, 2)
        assertEq(owners[0][0], 0xFFFF_0000_0000_0003n)
        assertEq(owners[0][1], IR_BIGINT)
        assertEq(owners[1][1], IR_ARRAY)
        assertEq(free.length, 1)
        assertEq(free[0][0], 'bigint')
        assertEq(free[0][1], 0x7FF0_0000_0000_0001n)
        assertEq(free[0][2], 0x7FF0_0000_0000_0001n)
        assertEq(shapesOf(stock).made.length, 5)
        assertEq(shapesOf(stock).free.length, 10)
        assertEq(shapesOf([{ ...bigint, block: null }]).made.length, 0)
    },
    // one claim against the type: its variant is the type's, also where it claims no word and no block, and its
    // block's nibble, kind and type are those that the type and the Heap read
    invalid: () => {
        const of = invalid(kinds)
        assertEq(stock.map(of).filter(x => x !== null).length, 0)
        assertEq(of({ ...bigint, block: null }), null)
        assertEq(of({ component: 'X', variant: 'symbol', free: [], block: null }), 'X claims the variant symbol, which is no variant of the type')
        assertEq(of({ ...string, variant: 'symbol' }), 'String claims the variant symbol, which is no variant of the type')
        assertEq(of({ ...bigint, block: { nibble: 16n, kind: 5n, type: 0x50n } }), 'BigInt claims the nibble 16, and a nibble is 0 to 15')
        assertEq(of({ ...bigint, block: { nibble: -1n, kind: 5n, type: 0x50n } }), 'BigInt claims the nibble -1, and a nibble is 0 to 15')
        assertEq(of({ ...bigint, block: { nibble: 0n, kind: 5n, type: 0x5Fn } }), null)
        assertEq(of({ ...bigint, block: { nibble: 15n, kind: 5n, type: 0x50n } }), null)
        assertEq(of({ ...bigint, block: { nibble: 10n, kind: 6n, type: 0x60n } }), 'BigInt claims the kind 6 for bigint, whose kind is 5')
        assertEq(of({ ...bigint, block: { nibble: 10n, kind: 5n, type: 0x60n } }), 'BigInt claims the block type 0x60, and a block of the kind 5 has a type of 0x50 to 0x5f')
        assertEq(of({ ...bigint, block: { nibble: 10n, kind: 5n, type: 0x150n } }), 'BigInt claims the block type 0x150, and a block of the kind 5 has a type of 0x50 to 0x5f')
        assertEq(of({ ...bigint, block: { nibble: 10n, kind: 5n, type: 0x5n } }), 'BigInt claims the block type 0x5, and a block of the kind 5 has a type of 0x50 to 0x5f')
        assertEq(of({ ...bigint, block: { nibble: 10n, kind: 5n, type: -0x50n } }), 'BigInt claims the block type 0x-50, and a block of the kind 5 has a type of 0x50 to 0x5f')
        // a kind is a nibble of a block's type, so a variant past the sixteenth has no blocks: with a kind of 15 the
        // type is a byte still, and with one of 16 it would be none
        const many = /** @type {const} */ ([...kinds, 'v9', 'v10', 'v11', 'v12', 'v13', 'v14', 'v15', 'v16'])
        assertEq(invalid(many)({ component: 'X', variant: 'v15', free: [], block: { nibble: 14n, kind: 15n, type: 0xFFn } }), null)
        assertEq(invalid(many)({ component: 'X', variant: 'v16', free: [], block: { nibble: 14n, kind: 16n, type: 0x100n } }),
            'X claims blocks of v16, whose kind 16 is past 15, the most that the type of a block holds')
        assertEq(invalid(many)({ component: 'X', variant: 'v16', free: [], block: null }), null)
    },
    // the rule of a block's type is the Heap's and Any's own, and no example's: the Heap's `alloc` takes a type of 8
    // bits, and a checked Any takes a reference into the IR heap where the high nibble of the type that the debug
    // Heap answers for its block is the kind of its nibble
    types: () => {
        const alloc = assertNotNullish(heapIface.functions.find(([k]) => k === 'alloc'))[1]
        assertStructurallySame(alloc.params[0][1], u(8))
        const b = get('b')
        const pairs = pairsOf(stock)
        assertStructurallySame(checkedBlockOf(pairs)(b), if_(eq(and(b, n(0xFFF0_0000_FFFF_FFFFn)), or(n(DYN_REF), blockTerm(b))),
            let_('type', call('Heap', 'type_of', [b]), t => if_(eq(shr(t, n(4n)), nibbleKind(pairs)(b)), b, misuse('not a value'))),
            misuse('not a value')))
        // and each stock claim's type is the one that its component hands to `alloc`: the claim is the one place
        // that names it
        assertEq(stock.flatMap(c => c.block === null ? [] : [`${c.variant} 0x${c.block.type.toString(16)}`]).join(', '), 'string 0x40, bigint 0x50, array 0x60, object 0x70, function 0x80')
    },
    // the claims against the type that declares them: the stock ones are the production Any's, and a list that the
    // type does not declare is refused, sound as it may be among its own claims
    unfit: () => {
        const def = defines.types[0][1]
        const shapes = assertNotNullish(def.shapes)
        const other = 'the type declares other shapes than the claims give'
        assertEq(unfit(stock, def, [8n]), null)
        assertEq(unfit(stock, def), null)
        assertEq(unfit(stock, def, [13n]), "Functions claims the nibble 13, which is a reference of the host's")
        assertEq(unfit([string, { ...bigint, variant: 'symbol' }], def), 'BigInt claims the variant symbol, which is no variant of the type')
        assertEq(unfit([string, string], def), 'String and String both claim the variant string')
        assertEq(unfit([string, bigint], def), other)
        assertEq(unfit(stock, { variants: kinds }), other)
        assertEq(unfit(stock, { variants: kinds, shapes: { owners: shapes.owners, free: shapes.free } }), other)
        assertEq(unfit(stock, { variants: kinds, shapes: { ...shapes, made: [] } }), other)
        assertEq(unfit(stock, { variants: kinds, shapes: { ...shapes, free: shapes.free.map(([v, m, x]) => [v, m, x === 0x7FF0_0000_0000_0001n ? 0x7FF0_0000_0000_0003n : x]) } }), other)
        assertEq(unfit(stock, { variants: kinds, shapes: { ...shapes, free: shapes.free.map(([, m, x]) => ['string', m, x]) } }), other)
        // a sixth component stands with the five where the type is one that declares it: a variant, a nibble, a kind
        // and a block type that no one has, and the shapes of the six
        const six = /** @type {const} */ ([...stock, { component: 'Symbols', variant: 'symbol', free: [], block: { nibble: 14n, kind: 9n, type: 0x90n } }])
        const wider = /** @type {const} */ ({ variants: [...kinds, 'symbol'], shapes: { owners: shapes.owners, ...shapesOf(six) } })
        assertEq(unfit(six, wider, [8n]), null)
        assertEq(malformed(wider.shapes, { variants: wider.variants, bits: 64, owns: true }), null)
        assertEq(unowned({ ...def, ...wider }, boxOf(14n), 32n), null)
        // while the production Any declares five, so the six are not its claims
        assertEq(unfit(six, def, [8n]), 'Symbols claims the variant symbol, which is no variant of the type')
        // two components' words with no address may not be one word: the declaration of such claims is not well formed
        assertEq(malformed({ owners: shapes.owners, ...shapesOf([string, { ...bigint, free: string.free }]) }, { variants: kinds, bits: 64, owns: true }),
            "string's 0xffffffffffffffff/0x7ff0000000000008 does not exclude bigint's 0xffffffffffffffff/0x7ff0000000000008")
    },
    // what Any's dup and drop count, read from their bodies: a word that isRef takes, and no other; of those, a
    // reference of a claimed nibble through the Heap, and every other, the host's, through Ref. A static string has
    // the sign bit that a dynamic reference has not, so isRef refuses it and nothing counts it
    counted: () => {
        const irRef = irRefOf(pairsOf(stock))
        const pinned = /** @type {const} */ ([withFunctions, checkedWithFunctions]).map(m => {
            const body = (/** @type {string} */ k) => assertNotNullish(m.functions.find(([f]) => f === k))[1].body
            assert(equal(body('isRef'), fn([['b', u(64)]], bool, b => isRefTerm(b)).body))
            assert(equal(body('dup'), fn([['b', u(64)]], u(64), b => if_(call('self', 'isRef', [b]), if_(irRef(b), call('self', 'dup_block', [b]), call('Ref', 'dup_ref', [b])), b)).body))
            assert(equal(body('drop'), fn([['b', u(64)]], unit, b => if_(call('self', 'isRef', [b]), if_(irRef(b), call('self', 'drop_block', [b]), call('Ref', 'drop_ref', [b])), make([]))).body))
            const def = assertNotNullish(m.defines).types[0][1]
            return `${def.dup} ${def.drop}`
        })
        assertEq(pinned.join(', '), 'dup drop, dup drop')
        assertEq(isRefBits(boxOf(8n) | 0x1000n), true)
        assertEq(isRefBits(STATIC_STRING | 0x1000n), false)
        assertEq(isRefBits(0x7FF0_0000_0000_0001n), false)
    },
    // a static string is laid out as one of the heap is, and as the hosts read both: the encoding of Any's literals
    // takes the bytes of the length and of a unit from String's representation, whose unit is the hosts', and its
    // tag is the one that the representation tells a static string by
    literals: () => {
        const encoding = assertNotNullish(assertNotNullish(withFunctions.defines).types[0][1].literal?.encoding)
        assertEq(encoding.block.header, rep.header)
        assertEq(encoding.block.length, rep.lengthBytes)
        // the length that the record reads is the four bytes that the encoding writes, and they are its whole header
        assert(equal(rep.length(get('b')), call('Memory', 'load32', [get('b')])))
        assertEq(rep.lengthBytes, 4n)
        assertEq(rep.header, rep.lengthBytes)
        assertEq(encoding.block.unit, rep.unit)
        assertEq(rep.unit, hostUnit)
        assertEq(encoding.staticTag, STATIC_STRING)
        assert(equal(rep.isStatic(get('b')), isStaticStringTerm(get('b'))))
    },
    // the nibbles with the kinds that the host reads, in the claims' order
    pairs: () => {
        const pairs = pairsOf([{ ...bigint, block: null }, object, functions])
        assertEq(pairs.length, 2)
        assertEq(pairs[0][0], 12n)
        assertEq(pairs[0][1], 7n)
        assertEq(pairs[1][0], 13n)
        assertEq(pairs[1][1], 8n)
        assertEq(stringNibbles.length, 1)
        assertEq(stringNibbles[0][0], 9n)
        assertEq(stringNibbles[0][1], 4n)
    },
    // no two claims are of one variant, nibble, kind or type of block; a claim with no block clashes only by its variant
    clash: () => {
        const free = /** @type {const} */ ({ ...bigint, block: null })
        assertEq(clash([]), null)
        // a nibble of the host's is no component's to claim
        assertEq(clash(stock, [8n]), null)
        assertEq(clash(stock, [8n, 12n]), "Containers claims the nibble 12, which is a reference of the host's")
        assertEq(clash([free], [10n]), null)
        assertEq(clash([string, free, { ...array, block: null }]), null)
        assertEq(clash([string, { ...free, variant: 'string' }]), 'String and BigInt both claim the variant string')
        assertEq(clash([array, string, { ...object, block: array.block }]), 'Containers and Containers both claim the nibble 11')
        assertEq(clash([functions, { ...bigint, block: { nibble: 10n, kind: 8n, type: 0x50n } }]), 'Functions and BigInt both claim the kind 8')
        assertEq(clash([functions, { ...bigint, block: { nibble: 10n, kind: 5n, type: 0x80n } }]), 'Functions and BigInt both claim the block type 0x80')
    },
}
