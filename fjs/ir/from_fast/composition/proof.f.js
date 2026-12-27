/** Proof of the supported program provider selections. */

import { assert, assertEq, assertError, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { components, compose } from './module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/stock.f.js'
import { checkedPaged, copied, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

/** @type {(...args: Parameters<typeof components>) => import('./types.ts').Providers} */
const providers = options => assertOk(compose(components(options)))

export const proof = {
    compatibility: () => {
        const selected = components({ debug: true })
        const arena = components({ paged: false }).heap
        const ordinary = components({}).heap
        assertEq(assertError(compose({ ...selected, heap: arena })), 'checked Any requires Heap.type_of, which release arena does not provide as an exported function')
        assertEq(assertError(compose({ ...selected, heap: ordinary })), 'checked Any requires Heap.type_of, which paged heap does not provide as an exported function')
        const { heap } = selected
        /** @type {string} */
        const missing = 'checked Any requires Heap.type_of, which checked paged heap does not provide as an exported function'
        /** @type {string} */
        const incompatible = 'checked Any requires Heap.type_of, but checked paged heap exports it with an incompatible signature'
        /** @param {typeof heap.module} module */
        const why = module => assertError(compose({ ...selected, heap: { ...heap, module } }))
        assertEq(why({ ...heap.module, exports: heap.module.exports.filter(k => k !== 'type_of') }), missing)
        assertEq(why({ ...heap.module, functions: heap.module.functions.filter(([k]) => k !== 'type_of') }), missing)
        assertEq(why({ ...heap.module, functions: heap.module.functions.map(([k, f]) => [k, k === 'type_of' ? { ...f, params: [] } : f]) }), incompatible)
        assertEq(why({ ...heap.module, functions: heap.module.functions.map(([k, f]) => [k, k === 'type_of' ? { ...f, counts: 'dup' } : f]) }), incompatible)
    },
    // the claims that the root checks are the selected Any's own: each a claim of its type, standing together, and
    // giving the very shapes that it declares, so the root accepts no list that Any's seals would not be checked by
    claims: () => {
        const selected = components({})
        const [string, bigint] = selected.claims
        const no = (/** @type {typeof selected.claims} */ claims) => assertError(compose({ ...selected, claims }))
        assertOk(compose(selected))
        assertOk(compose(components({ debug: true })))
        // a claim that is none of the type's: a variant, a nibble, a kind, a block type
        assertEq(no([{ ...string, variant: 'symbol' }, bigint]), "the claims of Any's word: String claims the variant symbol, which is no variant of the type")
        assertEq(no([string, { ...bigint, block: { nibble: 16n, kind: 5n, type: 0x50n } }]), "the claims of Any's word: BigInt claims the nibble 16, and a nibble is 0 to 15")
        assertEq(no([string, { ...bigint, block: { nibble: 10n, kind: 4n, type: 0x50n } }]), "the claims of Any's word: BigInt claims the kind 4 for bigint, whose kind is 5")
        assertEq(no([string, { ...bigint, block: { nibble: 10n, kind: 5n, type: 0x40n } }]), "the claims of Any's word: BigInt claims the block type 0x40, and a block of the kind 5 has a type of 0x50 to 0x5f")
        // two claims of one thing, and a claim of a nibble of a reference that the host gives
        assertEq(no([...selected.claims, { ...bigint, component: 'Other' }]), "the claims of Any's word: BigInt and Other both claim the variant bigint")
        assertEq(no([string, { ...bigint, block: { nibble: 9n, kind: 5n, type: 0x50n } }]), "the claims of Any's word: String and BigInt both claim the nibble 9")
        assertEq(no([string, { ...bigint, block: { nibble: 8n, kind: 5n, type: 0x50n } }]), "the claims of Any's word: BigInt claims the nibble 8, which is a reference of the host's")
        // claims that are sound among themselves and are not the ones that Any declares: fewer, more, another nibble,
        // another word. A seal in Any is checked by what Any declares, so the root takes no other list
        const other = "the claims of Any's word: the type declares other shapes than the claims give"
        assertEq(no([string, bigint]), other)
        assertEq(no(selected.claims.map(c => c === bigint ? { ...bigint, block: { nibble: 14n, kind: 5n, type: 0x50n } } : c)), other)
        assertEq(no(selected.claims.map(c => c === bigint ? { ...bigint, free: [] } : c)), other)
        assertEq(no(selected.claims.map(c => c === bigint ? { ...bigint, free: [[0x7FF0_0000_0000_0001n, 0x7FF0_0000_0000_0001n], [0x7FF0_0000_0000_0001n, 0x7FF0_0000_0000_0001n]] } : c)), other)
        assertEq(no(selected.claims.map(c => c === bigint ? { ...bigint, free: [[0x7FF0_0000_0000_0003n, 0x7FF0_0000_0000_0001n]] } : c)), other)
        const { component } = selected.any
        /** @param {typeof component.module} module */
        const why = module => assertError(compose({ ...selected, any: { ...selected.any, component: { ...component, module } } }))
        const { defines: _, ...bare } = component.module
        assertEq(why(bare), 'Any defines no type any')
        assertEq(why({ ...component.module, defines: { name: 'Any', types: [] } }), 'Any defines no type any')
        // an Any that declares no shapes, or names no owner that a seal makes, declares none of the claims
        const defines = assertNotNullish(component.module.defines)
        const def = defines.types[0][1]
        const shapes = assertNotNullish(def.shapes)
        /** @param {typeof def} d */
        const defined = d => why({ ...component.module, defines: { ...defines, types: [[defines.types[0][0], d]] } })
        const { shapes: _shapes, ...unshaped } = def
        assertEq(defined(unshaped), other)
        assertEq(defined({ ...unshaped, shapes: { owners: shapes.owners, free: shapes.free } }), other)
        // the hosts read the units of a string two bytes each, a static one's too: an Any whose static blocks have
        // units of another width is no Any of theirs, and one with no encoding has no static block
        const literal = assertNotNullish(def.literal)
        const encoding = assertNotNullish(literal.encoding)
        assertEq(defined({ ...def, literal: { ...literal, encoding: { ...encoding, block: { ...encoding.block, unit: 1n } } } }),
            "Any's static strings have units of 1 bytes, and the hosts read units of 2")
        const { encoding: _encoding, ...hosted } = literal
        assertOk(compose({ ...selected, any: { ...selected.any, component: { ...component, module: { ...component.module, defines: { ...defines, types: [[defines.types[0][0], { ...def, literal: hosted }]] } } } } }))
        // and one that declares the claims and counts other words than they are made of is refused as its declaration is
        assertEq(defined({ ...def, shapes: { ...shapes, owners: [[0xFFF0_0000_0000_0003n, 0xFFF0_0000_0000_0002n]] } }),
            "the claims of Any's word: the made owner 0xffff000000000003/0x7ff9000000000002 is inside no owner's pattern")
    },
    // every program links Any's module that holds function values, its debug variant under `debug` or `checkedKind`
    // (S2 step 3: the strings-only Any of `containers: false` is gone)
    providers: () => {
        const plain = providers({})
        assert(plain.heap === paged)
        assert(plain.string === stringWithHeap)
        assert(plain.any === withFunctions)
        const counted = providers({ checkedKind: true, paged: false })
        assert(counted.heap === countedHeap)
        assert(counted.any === checkedWithFunctions)
        assert(providers({ paged: false }).heap === releaseHeap)
        // the heap for a host that works in copies of the process, but where the heap is a debug one or no paged one
        const copies = providers({ copies: true })
        assert(copies.heap === copied)
        assert(copies.any === withFunctions)
        assert(providers({ copies: true, debug: true }).heap === checkedPaged)
        assert(providers({ copies: true, paged: false }).heap === releaseHeap)
        const debug = providers({ debug: true })
        assert(debug.heap === checkedPaged)
        assert(debug.any === checkedWithFunctions)
    },
}
