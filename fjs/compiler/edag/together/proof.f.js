/**
 * @import { Dir, State } from '../../../effects/node/virtual/types.ts'
 * @import { Vec } from '../../../types/bit_vec/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { partialRun } from '../../../effects/mock/module.f.js'
import { ioError } from '../../../effects/module.f.js'
import { nodeCommands } from '../../../effects/node/module.f.js'
import { emptyState, virtualAt, virtualOperationMap } from '../../../effects/node/virtual/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { u8ListToVecMsb } from '../../../types/bit_vec/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { entries } from '../../../types/ordered_map/module.f.js'
import { error } from '../../../types/result/module.f.js'
import { resolve } from '../module.f.js'
import { linkTogether, resolveTogether } from './module.f.js'

/** A file of the virtual file system. @type {(text: string) => readonly Vec[]} */
const file = text => [utf8(text)]

/** Both links of `m.f.js` answer the same, a program or a refusal, which `tag` says. @type {(tag: 'ok' | 'error', root: Dir, path?: string) => () => void} */
const same = (tag, root, path = 'm.f.js') => () => {
    const expected = virtualAt(root)(resolve(path))[1]
    assertEq(expected[0], tag)
    assertStructurallySame(virtualAt(root)(resolveTogether(path))[1], expected)
}

const leaf = file('export const x = [1]\nexport default x\n')

export const proof = {
    alone: same('ok', { 'm.f.js': file('export default 1\n') }),
    chain: same('ok', { 'm.f.js': file("import a from './a.f.js'\nexport default [a]\n"), 'a.f.js': file("import { x } from './b.f.js'\nexport default [x, x]\n"), 'b.f.js': leaf }),
    diamond: same('ok', {
        'm.f.js': file("import a from './a.f.js'\nimport b from './b.f.js'\nexport default [a, b]\n"),
        'a.f.js': file("import c from './c.f.js'\nexport default [c]\n"),
        'b.f.js': file("import c, { x } from './c.f.js'\nexport default [c, x]\n"),
        'c.f.js': leaf,
    }),
    // a diamond of imports joins at one module
    joined: () => {
        const root = { 'm.f.js': file("import a from './a.f.js'\nimport b from './b.f.js'\nexport default [a, b]\n"), 'a.f.js': file("import { x } from './c.f.js'\nexport default x\n"), 'b.f.js': file("import { x } from './c.f.js'\nexport default x\n"), 'c.f.js': leaf }
        const [tag, value] = virtualAt(root)(resolveTogether('m.f.js'))[1]
        assertEq(tag, 'ok')
        const [, [[, , pair]]] = /** @type {any} */ (value)
        assertEq(pair[1][0], pair[1][1])
    },
    // the modules that several programs reach are made once, without the refused one, the one that imports it and the one that is not there
    several: () => {
        /** @type {Dir} */
        const root = {
            'a.f.js': file("import { x } from './c.f.js'\nexport default x\n"),
            'b.f.js': file("import { x } from './c.f.js'\nexport default x\n"),
            'c.f.js': leaf,
            'd.f.js': file('export default (\n'),
            'e.f.js': file("import d from './d.f.js'\nexport default d\n"),
            'f.json': file('1'),
        }
        const [tag, linked] = virtualAt(root)(linkTogether(['a.f.js', 'e.f.js', 'b.f.js', 'none.f.js', 'f.json']))[1]
        assert(tag === 'ok')
        const made = toArray(entries(linked)).map(([, module]) => module)
        assertEq(made.map(({ path }) => path).join(), 'a.f.js,b.f.js,c.f.js')
        assertEq(made[0].imports[0], made[1].imports[0])
    },
    // a path that the host does not resolve makes no module
    unresolved: () => {
        const run = partialRun(nodeCommands)({ ...virtualOperationMap, resolveFileModule: () => (/** @type {State} */ state) => [state, error(ioError({ message: 'no file' }))] })
        assertStructurallySame(run({ ...emptyState, root: { 'm.f.js': leaf } })(linkTogether(['m.f.js']))[1], ['ok', null])
    },
    json: same('ok', { 'm.f.js': file("import d from './d.json' with { type: 'json' }\nexport default d\n"), 'd.json': file('{"a":[1]}') }),
    jsonNull: same('ok', { 'm.f.js': file("import d from './d.json' with { type: 'json' }\nexport default d\n"), 'd.json': file('null') }),
    jsonRoot: same('ok', { 'd.json': file('[1]') }, 'd.json'),
    missingRoot: same('error', {}),
    missing: same('error', { 'm.f.js': file("import a from './a.f.js'\nexport default a\n") }),
    syntax: same('error', { 'm.f.js': file("import a from './a.f.js'\nexport default a\n"), 'a.f.js': file('export default (\n') }),
    // the first refusal in the walk's order, not the nearest to the root
    order: same('error', {
        'm.f.js': file("import a from './a.f.js'\nimport b from './b.f.js'\nexport default [a, b]\n"),
        'a.f.js': file("import c from './c.f.js'\nexport default c\n"),
        'b.f.js': file('export default )\n'),
        'c.f.js': file('export default ]\n'),
    }),
    // a file that is no UTF-8
    text: same('error', { 'm.f.js': file("import a from './a.f.js'\nexport default a\n"), 'a.f.js': [u8ListToVecMsb([0xFF])] }),
    // a module that parses and does not lower, and one that imports it
    unlowered: same('error', { 'm.f.js': file("import b from './b.f.js'\nexport default b\n"), 'b.f.js': file('export default a => a == 1\n') }),
    // a host whose `parallel` fails
    failed: () => {
        const run = partialRun(nodeCommands)({ ...virtualOperationMap, parallel: () => (/** @type {State} */ state) => [state, error(ioError({ message: 'no copies' }))] })
        const [, [tag, e]] = run({ ...emptyState, root: { 'm.f.js': leaf } })(resolveTogether('m.f.js'))
        assertEq(tag, 'error')
        assertEq(/** @type {{ readonly message: string }} */ (e).message, 'no copies')
    },
    cycle: same('error', { 'm.f.js': file("import a from './a.f.js'\nexport default a\n"), 'a.f.js': file("import m from './m.f.js'\nexport default m\n") }),
    noExport: same('error', { 'm.f.js': file("import { y } from './a.f.js'\nexport default y\n"), 'a.f.js': leaf }),
    attribute: same('error', { 'm.f.js': file("import d from './d.json'\nexport default d\n"), 'd.json': file('1') }),
    // refused where it is misspelled, though another import of the file is right
    attributeTwice: same('error', { 'm.f.js': file("import d from './d.json' with { type: 'json' }\nimport e from './d.json'\nexport default [d, e]\n"), 'd.json': file('1') }),
    bare: same('error', { 'm.f.js': file("import a from 'a'\nexport default a\n") }),
}
