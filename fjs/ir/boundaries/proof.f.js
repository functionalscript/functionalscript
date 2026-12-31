/**
 * Proofs of the boundaries between the aspects of `fjs/ir`: the area of a
 * path, where a specifier leads, the rule of {@link crossings} on modules
 * written here, and {@link sources} over a tree of the virtual file system.
 * The tree itself is judged in [proof.mjs](./proof.mjs), whose effect is
 * reading it.
 *
 * @import { Source } from './types.ts'
 * @import { Dir } from '../../effects/node/virtual/types.ts'
 */

import { assertEq, assertError, assertOk } from '../../asserts/module.f.js'
import { virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { apart, areaOf, crossings, known, resolve, sources } from './module.f.js'

/** What `crossings` says of one module. @type {(path: string, imports: Source[1]) => string} */
const crossed = (path, imports) => crossings([[path, imports]]).join('; ')

export const proof = {
    // an area is the first folder, `.` for none, and two folders where the two are an area of their own
    areas: () => {
        assertEq(areaOf('module.f.js'), '.')
        assertEq(areaOf('check/module.f.js'), 'check')
        assertEq(areaOf('check/owned/module.f.js'), 'check')
        assertEq(areaOf('pipeline/module.f.js'), 'pipeline')
        assertEq(areaOf('pipeline/literals/module.f.js'), 'pipeline/literals')
        assertEq(areaOf('runtime/string/short.f.js'), 'runtime')
        assertEq(areaOf('c/host/text/module.f.js'), 'c/host')
        assertEq(areaOf('c/effects/module.f.js'), 'c')
    },
    // a specifier is read from the module's folder, and one that leaves `fjs/ir` leads nowhere
    resolved: () => {
        assertEq(resolve('check/module.f.js', './owned/module.f.js'), 'check/owned/module.f.js')
        assertEq(resolve('check/owned/module.f.js', '../../module.f.js'), 'module.f.js')
        assertEq(resolve('check/module.f.js', '../l0/module.f.js'), 'l0/module.f.js')
        assertEq(resolve('check/module.f.js', '../../types/result/module.f.js'), null)
        assertEq(resolve('module.f.js', '../../../x.f.js'), null)
        // as the compiler reads it: encoded dots are dots, and a way out and back leads where it leads
        assertEq(resolve('check/module.f.js', './%2e%2e/l0/module.f.js'), 'l0/module.f.js')
        assertEq(resolve('check/module.f.js', '../../ir/l0/module.f.js'), 'l0/module.f.js')
        assertEq(resolve('check/module.f.js', 'node:fs'), null)
    },
    // an aspect imports itself and what it may, and each other import is a line
    crossings: () => {
        assertEq(crossed('check/module.f.js', [['../module.f.js', 'u'], ['./owned/module.f.js', 'checkOwned'], ['../../asserts/module.f.js', 'assert']]), '')
        assertEq(crossed('check/module.f.js', [['../l0/module.f.js', 'ref']]), 'check/module.f.js: ref from l0/module.f.js, disciplines from runtime')
        assertEq(crossed('module.f.js', [['./check/module.f.js', 'check']]), 'module.f.js: check from check/module.f.js, language from disciplines')
        assertEq(crossed('wasm/module.f.js', [['../pipeline/literals/module.f.js', 'placeOf'], ['../inline/module.f.js', 'inlineHooks']]),
            'wasm/module.f.js: inlineHooks from inline/module.f.js, emitters from passes')
        assertEq(crossed('records/module.f.js', [['../check/module.f.js', 'check'], ['../l0/module.f.js', 'any']]), 'records/module.f.js: any from l0/module.f.js, passes from runtime')
        assertEq(crossed('build/module.f.js', [['../from_fast/module.f.js', 'lower'], ['../wasm/module.f.js', 'emit'], ['../runtime/any/module.f.js', 'module']]), '')
    },
    // an area of no aspect is refused where a module stands in it and where one imports it, unless it stands apart
    unlisted: () => {
        assertEq(crossed('novel/module.f.js', [['../module.f.js', 'u']]), 'novel/module.f.js: novel is an area of no aspect')
        assertEq(crossed('check/module.f.js', [['../novel/module.f.js', 'x']]), 'check/module.f.js: x from novel/module.f.js, disciplines from novel, an area of no aspect')
        assertEq(crossed('check/module.f.js', [['../benchmark/programs.f.js', 'x']]), 'check/module.f.js: x from benchmark/programs.f.js, disciplines from benchmark, an area of no aspect')
        assertEq(apart.map(area => crossed(`${area}/module.f.js`, [['../l0/module.f.js', 'any']])).join(''), '')
    },
    // the crossings that are left are lines of the rule's own spelling
    known: () => {
        assertEq(crossed('c/host/embedded/module.f.js', [['../../../from_fast/bound/module.f.js', 'helperCodeOf']]), known[0])
        assertEq(crossed('check/module.f.js', [['../l0/module.f.js', 'hostRename']]), known[1])
    },
    // the modules of a tree with their imports, sorted, proofs and test libraries left out
    sources: () => {
        /** @type {Dir} */
        const root = {
            ir: {
                'module.f.js': [utf8('export const u = 1\n')],
                'proof.f.js': [utf8('not a module')],
                'testlib.f.js': [utf8('not a module')],
                'README.md': [utf8('# IR\n')],
                records: { 'module.f.js': [utf8("import { any } from '../l0/module.f.js'\nimport { u } from '../module.f.js'\nexport const v = [any, u]\n")] },
                l0: { 'module.f.js': [utf8('export const any = 0\n')], 'x.proof.f.js': [utf8('not a module')] },
            },
        }
        const [, r] = virtualAt(root)(sources('ir'))
        const read = assertOk(r)
        assertEq(read.map(([path, imports]) => `${path}(${imports.map(([specifier, name]) => `${name} from ${specifier}`).join(', ')})`).join(' '),
            'l0/module.f.js() module.f.js() records/module.f.js(any from ../l0/module.f.js, u from ../module.f.js)')
        assertEq(crossings(read).join('; '), 'records/module.f.js: any from l0/module.f.js, passes from runtime')
    },
    // a tree that is not there, and a module that the front end refuses, are errors in words
    unread: () => {
        const [, none] = virtualAt({})(sources('ir'))
        assertEq(typeof assertError(none), 'string')
        const [, bad] = virtualAt({ ir: { 'module.f.js': [utf8('export const = 1\n')] } })(sources('ir'))
        assertEq(assertError(bad), 'ir/module.f.js: unexpected `=`')
    },
}
