/** @import { Module, Term } from '../types.ts' */
import { assertEq, assertError, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { call, eq, fn, get, if_, n, seal, sealed, u } from '../module.f.js'
import { check, checkPlain } from '../check/module.f.js'
import { lifetime } from '../lifetime/module.f.js'
import { inline } from '../inline/module.f.js'
import { emit } from '../wasm/module.f.js'
import { descriptor as a, provider as first } from './a.f.js'
import { descriptor as b, provider as second } from './b.f.js'
import { compose, packet, left, right } from './module.f.js'

const wire = () => assertNotNullish(compose(a, b))
/** @type {(m: Module) => ReturnType<typeof emit>} */
const wasm = m => emit(assertOk(check(assertOk(lifetime(m)))))
const typeA = sealed(a[0], 'Packet')
const typeB = sealed(b[0], 'Packet')
const word = n(0xa123_4567n)

<<<<<<< HEAD
export const proof = {
=======
export const proof = /** @type {const} */ ({
>>>>>>> origin/v3
    composition: () => {
        wasm(first[0])
        wasm(second[0])
        wasm(wire())
        wasm(assertOk(inline(wire())))
        assertEq(compose(a, [b[0], ['B', 32, 5n, 3, 21, 8]]), null)
        assertEq(compose(a, [b[0], ['B', 64, 0xbn, 4, 52, 8]]), null)
        assertEq(compose(a, [b[0], a[1]]), null)
        assertEq(compose(a, [b[0], ['B', 32, 0xcn, 4, 20, 8]]), null)
        assertEq(compose(['Fake', a[1]], b), null)
        assertEq(compose(a, [b[0], ['B', 32, 0x10n, 4, 20, 8]]), null)
        assertEq(compose(a, [a[0], b[1]]), null)
    },
    authority: () => {
        const m = wire()
        const forge = fn([], typeA, seal(typeA, word))
        const foreign = assertError(checkPlain({ imports: m.imports, functions: [['forge', forge]], exports: [] }))
        assertEq(foreign.includes('only the module that defines PacketA'), true)
        const other = assertError(checkPlain({ ...second[0], imports: [[a[0], first[1]]],
            functions: [...second[0].functions, ['forge', forge]] }))
        assertEq(other.includes('only the module that defines PacketA'), true)
        // The defining module can lie. Its name and even its code are trusted.
        assertOk(checkPlain({ ...first[0], functions: [['lie', fn([], typeA, seal(typeA, n(0xb000_0000n)))]], exports: [] }))
        assertOk(checkPlain({ ...m, functions: [...m.functions, ['lie', fn([], right, seal(right, word))]] }))
<<<<<<< HEAD
        const same = { ...first[1], abi: b[0], functions: [] }
=======
        const same = /** @type {const} */ ({ ...first[1], abi: b[0], functions: [] })
>>>>>>> origin/v3
        assertEq(checkPlain({ imports: [[a[0], first[1]], [b[0], same]],
            functions: [['confuse', fn([['v', typeB]], typeA, get('v'))]], exports: [] })[0], 'error')
        assertEq(checkPlain({ ...m, functions: [...m.functions, ['raw', fn([], packet, call('self', 'injectA', [word]))]] })[0], 'error')
    },
    narrowing: () => {
        const m = wire()
        const v = get('v')
        /** @type {(body: Term) => Module} */
        const using = body => ({ ...m, functions: [...m.functions, ['probe', fn([['v', packet]], u(16), body)]] })
        const direct = call('self', 'readA', [v])
        assertEq(checkPlain(using(direct))[0], 'error')
        assertEq(checkPlain(using(if_(eq(call('self', 'kind', [v]), n(0n)), direct, n(0n))))[0], 'error')
        assertEq(checkPlain(using(call('self', 'readA', [seal(left, word)])))[0], 'ok')
    },
<<<<<<< HEAD
}
=======
})
>>>>>>> origin/v3
