/** Proof of the supported program provider selections. @import { Fn } from '../../types.ts' */

import { assert, assertEq, assertError, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { equal } from '../../module.f.js'
import { components, compose, fitting, provided } from './module.f.js'
import { checkedWithFunctions, withFunctions } from '../../runtime/functions/stock.f.js'
import { checkedPaged, copied, counted as countedHeap, module as releaseHeap, paged } from '../../runtime/heap/module.f.js'
import { withHeap as stringWithHeap } from '../../runtime/string/heap.f.js'

/** @type {(...args: Parameters<typeof components>) => import('./types.ts').Providers} */
const providers = options => assertOk(compose(options))

/** Why components do not fit, which they must not. @type {(c: import('./types.ts').Components) => string} */
const unfitting = c => assertNotNullish(fitting(c))

export const proof = {
    compatibility: () => {
        const selected = components({ debug: true })
        const arena = components({ paged: false }).heap
        const ordinary = components({}).heap
        assertEq(unfitting({ ...selected, heap: arena }), 'checked Any requires Heap.type_of, which release arena does not provide as an exported function')
        assertEq(unfitting({ ...selected, heap: ordinary }), 'checked Any requires Heap.type_of, which paged heap does not provide as an exported function')
        const { heap } = selected
        /** @type {string} */
        const missing = /** @type {const} */ ('checked Any requires Heap.type_of, which checked paged heap does not provide as an exported function')
        /** @type {string} */
        const incompatible = /** @type {const} */ ('checked Any requires Heap.type_of, but checked paged heap exports it with an incompatible signature')
        /** @param {typeof heap.module} module */
        const why = module => unfitting({ ...selected, heap: { ...heap, module } })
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
        const no = (/** @type {typeof selected.claims} */ claims) => unfitting({ ...selected, claims })
        assertEq(fitting(selected), null)
        assertEq(fitting(components({ debug: true })), null)
        assertOk(compose({ debug: true }))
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
        const why = module => unfitting({ ...selected, any: { ...selected.any, component: { ...component, module } } })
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
        // an Any whose static blocks have units of another width than its String's is no Any of that String, and
        // one with no encoding has no static block
        const literal = assertNotNullish(def.literal)
        const encoding = assertNotNullish(literal.encoding)
        assertEq(defined({ ...def, literal: { ...literal, encoding: { ...encoding, block: { ...encoding.block, unit: 1n } } } }),
            'String defines another type any than Any does')
        const { encoding: _encoding, ...hosted } = literal
        const hostedDefines = /** @type {const} */ ({ ...defines, types: [[defines.types[0][0], { ...def, literal: hosted }]] })
        const hostedAny = /** @type {const} */ ({ ...selected.any, component: { ...component, module: { ...component.module, defines: hostedDefines } } })
        // with the stock String, which encodes its literals, it does not fit; and with a String that is changed to
        // define the same, the two agree and still are no Any and no String that the root builds
        assertEq(unfitting({ ...selected, any: hostedAny }), 'String defines another type any than Any does')
        assertEq(unfitting({ ...selected, any: hostedAny, string: { ...selected.string, defines: hostedDefines } }), "Any's module is none that the root builds")
        // and one that declares the claims and counts other words than they are made of is refused as its declaration is
        assertEq(defined({ ...def, shapes: { ...shapes, owners: [[0xFFF0_0000_0000_0003n, 0xFFF0_0000_0000_0002n]] } }),
            "the claims of Any's word: the made owner 0xffff000000000003/0x7ff9000000000002 is inside no owner's pattern")
    },
    // Any's module and String's are built from one record of strings. The caller chooses by a name, so `compose`
    // answers no other composition; and the components of two records, put together by hand, do not fit: the
    // type that String defines is not the one that Any defines, by the layout of a static block
    records: () => {
        const [stock, narrow] = /** @type {const} */ ([components({}), components({ strings: 'narrow' })])
        assertEq(fitting(stock), null)
        const other = /** @type {const} */ ('String defines another type any than Any does')
        assertEq(unfitting({ ...stock, string: narrow.string }), other)
        assertEq(unfitting({ ...components({ debug: true }), string: narrow.string }), 'String defines another type any than checked Any does')
        // a String that defines none, and one whose shapes are another's
        const { defines: _, ...bare } = stock.string
        assertEq(unfitting({ ...stock, string: bare }), other)
        const defines = assertNotNullish(stock.string.defines)
        const [[name, def]] = defines.types
        /** @type {(d: typeof def) => string | null} */
        const defined = d => fitting({ ...stock, string: { ...stock.string, defines: { ...defines, types: [[name, d]] } } })
        // a String that defines the same and is not the root's own
        assertEq(defined({ ...def }), "String's module is not the one that the root builds with Any's")
        const shapes = assertNotNullish(def.shapes)
        assertEq(defined({ ...def, shapes: { ...shapes, free: shapes.free.slice(1) } }), other)
        const { shapes: _shapes, ...shapeless } = def
        assertEq(defined(shapeless), other)
        const literal = assertNotNullish(def.literal)
        const encoding = assertNotNullish(literal.encoding)
        const { encoding: _encoding, ...made } = literal
        assertEq(defined({ ...def, literal: made }), other)
        assertEq(defined({ ...def, literal: { ...literal, member: 'other' } }), other)
        assertEq(defined({ ...def, literal: { ...literal, encoding: { ...encoding, staticTag: encoding.staticTag + 8n } } }), other)
        assertEq(defined({ ...def, literal: { ...literal, encoding: { ...encoding, shortTags: encoding.shortTags.slice(1) } } }), other)
        assertEq(defined({ ...def, variants: def.variants.slice(1) }), other)
        // a String whose encoding has another most count, or a wide block, defines another type, and is told so
        for (const block of [{ ...encoding.block, most: encoding.block.most - 1n }, { ...encoding.block, wide: { header: 4n, length: 4n, unit: 2n, mark: 0x8000_0000n } }]) {
            assertEq(defined({ ...def, literal: { ...literal, encoding: { ...encoding, block } } }), other)
        }
        // its copy variants are part of what the two define: a String that names none, or others, and an Any that names none
        const { copy: _copy, ...counting } = def
        assertEq(assertNotNullish(def.copy).length > 0, true)
        assertEq(defined(counting), other)
        assertEq(defined({ ...def, copy: assertNotNullish(def.copy).slice(1) }), other)
        const anyDefines = assertNotNullish(stock.any.component.module.defines)
        const { copy: _anyCopy, ...anyCounting } = anyDefines.types[0][1]
        assertEq(unfitting({ ...stock, any: { ...stock.any, component: { ...stock.any.component, module: { ...stock.any.component.module, defines: { ...anyDefines, types: [[anyDefines.types[0][0], anyCounting]] } } } } }), other)
        // the narrow strings with their own Any compose, in every choice of Heap, which is the stock strings' one: a
        // block of a string holds no owner, and the hosts read its units where they lie
        for (const options of /** @type {const} */ ([{}, { debug: true }, { paged: false }, { debug: true, paged: false }])) {
            const built = assertOk(compose({ ...options, strings: 'narrow' }))
            assertEq(built.string, narrow.string)
            assert(built.heap === assertOk(compose(options)).heap)
        }
        // components that do not fit are no providers
        assertEq(assertError(provided({ ...stock, string: narrow.string })), other)
        // and with the stock Any, the stock String, which is the stock composition
        assertOk(compose({ strings: 'stock' }))
    },
    // What the parts declare of each other may be changed together, and a body with its declarations left as they
    // were, so the root takes the parts of the compositions that it builds itself and no others (R1a): not a Heap or a
    // `host_units` of another body, the narrow strings with the stock `host_units`, and the parts of two of its own compositions.
    built: () => {
        const [stock, narrow] = [components({}), components({ strings: 'narrow' })]
        // each composition that the root builds is one
        for (const strings of /** @type {const} */ (['stock', 'narrow'])) {
            for (const debug of [false, true]) {
                for (const paged of [false, true]) { assertEq(fitting(components({ strings, debug, paged })), null) }
            }
        }
        // a Heap built apart that is the same part for part is the same Heap, and a label says nothing; one with a
        // function of another body is none that the root builds
        const { module } = narrow.heap
        assertEq(fitting({ ...narrow, heap: { label: 'another name', module: { ...module, functions: module.functions.map(([name, f]) => [name, { ...f }]) } } }), null)
        const free = assertNotNullish(components({ paged: false }).heap.module.functions.find(([name]) => name === 'free'))[1]
        assertEq(unfitting({ ...narrow, heap: { ...narrow.heap, module: { ...module, functions: module.functions.map(([name, f]) => [name, name === 'free' ? free : f]) } } }),
            "paged heap is no Heap that the root builds with Any's module")
        // and one with a function that differs in one part alone, its body as it was, whichever part: the table has each
        // that a function may have but its body, which its type holds it to
        /** @type {{ readonly [K in Exclude<keyof Fn, 'body'>]-?: Fn[K] }} */
        const parts = { params: [], result: ['int', 0n, 7n], inline: 'never', counts: 'new', slot: 'lend', root: 'parked', lends: true, extractsCodeUnits: true }
        // the module's own `free`, which has another value of each part, so that one part alone changes
        /** @type {{ readonly [k: string]: unknown }} */
        const own = assertNotNullish(module.functions.find(([name]) => name === 'free'))[1]
        for (const [part, value] of Object.entries(parts)) {
            assert(!equal(entry(own, part), value), `free has this ${part} itself`)
            const changed = module.functions.map(([name, f]) => /** @type {const} */ ([name, name === 'free' ? { ...f, [part]: value } : f]))
            assertEq(unfitting({ ...narrow, heap: { ...narrow.heap, module: { ...module, functions: changed } } }), "paged heap is no Heap that the root builds with Any's module")
        }
        // Any's `host_units` of another body, under the same declarations: the narrow strings with the stock one,
        // which would answer the hosts a narrow block's units at the wrong address, and the stock strings with the narrow one
        /** `c` with Any's function `k` as `from` has it. @type {(c: typeof stock, k: string, from: typeof stock) => typeof stock} */
        const withFn = (c, k, from) => {
            const f = assertNotNullish(from.any.component.module.functions.find(([name]) => name === k))[1]
            const { module } = c.any.component
            return { ...c, any: { ...c.any, component: { ...c.any.component, module: { ...module, functions: module.functions.map(([name, g]) => [name, name === k ? f : g]) } } } }
        }
        assertEq(unfitting(withFn(narrow, 'host_units', stock)), "Any's module is none that the root builds")
        assertEq(unfitting(withFn(stock, 'host_units', narrow)), "Any's module is none that the root builds")
        assertEq(fitting(withFn(narrow, 'host_units', narrow)), null)
        const checked = components({ strings: 'narrow', debug: true })
        assertEq(unfitting(withFn(checked, 'host_units', components({ debug: true }))), "checked Any's module is none that the root builds")
        // a String of the same definitions with a function of the stock String's
        const fill = assertNotNullish(stock.string.functions.find(([name]) => name === 'concat'))[1]
        assertEq(unfitting({ ...narrow, string: { ...narrow.string, functions: narrow.string.functions.map(([name, g]) => [name, name === 'concat' ? fill : g]) } }),
            "String's module is not the one that the root builds with Any's")
        // the parts of two compositions of the root's own: a Heap of other checks than Any's, and other claims
        assertEq(unfitting({ ...narrow, heap: checked.heap }), "checked paged heap is no Heap that the root builds with Any's module")
        assertEq(unfitting({ ...stock, heap: components({ debug: true, paged: false }).heap }), "counted arena is no Heap that the root builds with Any's module")
        assertEq(unfitting({ ...stock, any: { ...stock.any, requiresTypeOf: components({ debug: true }).any.requiresTypeOf } }),
            'Any requires Heap.type_of, which paged heap does not provide as an exported function')
        assertEq(unfitting({ ...checked, any: { ...checked.any, requiresTypeOf: null } }), 'the claims and what checked Any requires of the Heap are not those that the root builds')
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
