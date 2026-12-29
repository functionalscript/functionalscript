/**
 * @import { Dir, State } from '../../../effects/node/virtual/types.ts'
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { exitCode, readUtf8File } from '../../../effects/node/module.f.js'
import { defaultNodeProgramOptions, virtualAt } from '../../../effects/node/virtual/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { hostData, l1Data, l1Files, main } from './module.f.js'

/** A repository of an L1 of one function, `text`, and a C host. @type {(text: string, l1?: Dir) => Dir} */
const root = (text, l1 = { 'error': { 'module.f.js': [utf8("export const error = { a: 'A' }")] } }) => ({
    'fjs': {
        'ir': { 'c': { 'host': Object.fromEntries(['host.h', 'effects.h', 'copies.h', 'image.h', 'host.c', 'effects.c', 'copies.c', 'image.c', 'main.c'].map(name => [name, [utf8(`of ${name}`)]])) } },
        'wasm': { 'runtime': { 'l1': { ...l1, 'module.f.js': [utf8(text)] } } },
    },
})

/** The state after the generator ran in `dir`, and its exit code. @type {(dir: Dir) => readonly [State, number]} */
const ran = dir => {
    const [state, r] = virtualAt(dir)(main(defaultNodeProgramOptions))
    return [state, exitCode(r)]
}

export const proof = {
    writes: () => {
        const [state, code] = ran(root('export const f = v => v\n'))
        assertEq(code, 0, state.stderr)
        /** @type {(path: string) => string} */
        const text = path => assertOk(virtualAt(state.root)(readUtf8File(path))[1])
        assert(text(hostData).includes('["effects.c","of effects.c"]'))
        assert(text(`${l1Data}/module.js`).includes("export const parts = [part0]"))
        assert(text(`${l1Data}/rest.js`).includes('\\nsa\\nsA\\n'))
    },
    refuses: () => {
        assertEq(ran({})[1], 1)
        // no error table, and an L1 that does not parse
        const [noErrors, code] = ran(root('export const f = v => v\n', {}))
        assertEq(code, 1)
        assert(noErrors.stderr.startsWith('fjs/wasm/runtime/l1: '), noErrors.stderr)
        assertEq(ran(root('export const'))[1], 1)
    },
    // The statements go to a new file past about 90,000 characters, in their order.
    parts: () => {
        const long = 'x'.repeat(50_000)
        const statements = [0, 1, 2].map(k => /** @type {const} */ (['define', k, long, 'required']))
        const files = l1Files({ fast: { statements, exit: ['yield', []] }, imports: [], errors: [] })
        assertEq(files.map(([path]) => path.slice(l1Data.length + 1)).join(), 'part0.js,part1.js,rest.js,module.js')
        assert(files[1][1].includes('sdefine\\ni2\\n'))
    },
}
