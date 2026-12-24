import { assertEq, assertError, assertOk } from '../../../../asserts/module.f.js'
import { l1Source, sourceOf } from './module.f.js'

export const proof = /** @type {const} */ ({
    sourceOf: () => {
        const { fast, imports } = assertOk(sourceOf("import { x } from './x.f.js'\nexport const f = v => v + x\n"))
        assertEq(fast.exit[0], 'yield')
        assertEq(imports.map(x => x.specifier).join(), './x.f.js')
        assertEq(assertError(sourceOf('export const')).startsWith('parse: '), true)
        assertEq(assertError(sourceOf('export const f = (a, b) => a == b\n')), '== AST-to-FAST conversion is not implemented')
    },
    // The error table is an import of L1, whatever module of the tree reads it.
    l1Source: () => {
        const text = /** @type {const} */ ("import { error } from './error/module.f.js'\nexport const f = () => error.a\n")
        assertEq(assertOk(l1Source(path => path === 'module.f.js' ? text : null)).imports.map(x => x.specifier).join(), './error/module.f.js')
        assertEq(assertError(l1Source(() => null)), 'module.f.js: no such file')
    },
})
