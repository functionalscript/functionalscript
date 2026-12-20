/**
 * @import { AstImport } from '../../../compiler/ast/types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { bundle } from './module.f.js'
import { sourceOf } from '../testlib.f.js'

/** A tree of files by path. @type {(files: StringMap<string>) => (path: string) => string | null} */
const reader = files => path => entry(files, path) ?? null

/** The names of a result's imports, by specifier. @type {(imports: readonly AstImport[]) => readonly string[]} */
const named = imports => imports.map(x => `${x.specifier} ${entry(x, 'name')}`)

/**
 * A root that re-exports `f` of `./a/module.f.js`, which reads `g` of
 * `./b/module.f.js`, which `./a` also reaches through `./c`, and `x` of the
 * external `./ext.f.js`, which `./b` imports by another specifier and
 * `./c` for its effect alone.
 */
const tree = /** @type {const} */ ({
    'module.f.js': "import { f as fBody } from './a/module.f.js'\nexport const f = fBody\n",
    'a/module.f.js': "import { g } from '../b/module.f.js'\nimport { x } from '../ext.f.js'\nimport {} from '../c/module.f.js'\nexport const f = v => g(v) + x\n",
    'b/module.f.js': "import { x } from '../ext.f.js'\nexport const g = v => v * x\n",
    'c/module.f.js': "import {} from '../ext.f.js'\nimport {} from '../b/module.f.js'\nexport const h = 1\n",
})

export const proof = {
    oneFile: () => {
        const text = /** @type {const} */ ("import { x } from './ext.f.js'\nexport const f = v => v + x\n")
        const one = assertOk(sourceOf(text))
        const b = assertOk(bundle(reader({ 'module.f.js': text }), 'module.f.js', ['./ext.f.js']))
        assertStructurallySame(b.fast, one.fast)
        assertStructurallySame(b.imports, one.imports)
    },
    tree: () => {
        const { fast, imports } = assertOk(bundle(reader(tree), 'module.f.js', ['./ext.f.js']))
        assertEq(named(imports).join(', '), './ext.f.js x, ./ext.f.js null')
        const [tag, values] = fast.exit
        assertEq(tag, 'yield')
        const exported = values instanceof Array ? values[0] : null
        assertEq(exported instanceof Array && exported[0] === 'object' ? exported[1].map(e => e[1]).join(', ') : null, 'f')
    },
    refusals: () => {
        const at = (/** @type {StringMap<string>} */ files) => assertError(bundle(reader(files), 'module.f.js', ['./ext.f.js']))
        assertEq(at({}), 'module.f.js: no such file')
        assertEq(at({ 'module.f.js': "import { a } from './a.f.js'\nexport const b = a\n", 'a.f.js': "import { b } from './module.f.js'\nexport const a = b\n" }), 'module.f.js: circular dependency')
        assertEq(at({ 'module.f.js': 'export const' }).startsWith('module.f.js: '), true)
        assertEq(at({ 'module.f.js': "import a from './a.json' with { type: 'json' }\nexport const b = a\n" }), 'module.f.js: a JSON import is not in a bundle')
        assertEq(at({ 'module.f.js': "import { a } from './a.f.js'\nexport const b = a\n", 'a.f.js': 'export const c = 1\n' }), 'a.f.js: module has no a export')
        assertEq(at({ 'module.f.js': 'export const f = (a, b) => a == b\n' }), 'module.f.js: == AST-to-FAST conversion is not implemented')
        assertEq(at({ 'module.f.js': "import { a } from './a.f.js'\nexport const b = a\n", 'a.f.js': 'export const' }).startsWith('a.f.js: '), true)
    },
}
