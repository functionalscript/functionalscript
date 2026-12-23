/**
 * A module tree as one module: the normalized FAST of a root module, with
 * the modules it imports, directly or through each other, linked into it
 * as the compiler links a program, but for the modules that `externals`
 * names, which stay imports of the result. That is how the lowering reads
 * [L1](../../../wasm/runtime/l1/module.f.js) once it is split into files:
 * one module over the L0 view, the native rows, the error table and the
 * case tables, as it read L1 when it was one file.
 *
 * The paths are relative to the root's directory, and `read` answers a
 * file's text by such a path, `null` where there is none. An external is
 * named by its specifier as the root would import it, and an import of it
 * from any module of the tree, by whatever specifier reaches the same
 * file, is that specifier in the result's imports, once for each name, in
 * the order they are met.
 *
 * An import selects the value of the export alone, not the other
 * computations of its module, which the compiler's linker keeps beside it
 * so that a module is evaluated whole: a re-export, `export const a = b`
 * of an import `b`, is then the function itself, as the lowering reads an
 * export, and a module of the tree computes nothing but what its importers
 * read. That holds for a tree of definitions, as L1 is.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { AstImport } from '../../../compiler/ast/types.ts'
 * @import { Block } from '../../../js/ast/types.ts'
 * @import { Exp } from '../../../edag/types.ts'
 * @import { _Resolved } from '../../../compiler/edag/types.ts'
 * @import { _State } from './types.ts'
 */

import { error, mapOk, ok } from '../../../types/result/module.f.js'
import { _linking, _moduleExports } from '../../../compiler/edag/module.f.js'
import { parse } from '../../../compiler/transpiler/module.f.js'
import { toFast } from '../../../edag/to_fast/module.f.js'
import { concat, normalize, parent } from '../../../path/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'

/** The arguments of the result, which its import `i` is a property of. */
const args = /** @type {const} */ (['args'])

/**
 * The result's import of `name` from the external `specifier`, as the
 * module reads it, with the imports so far, which gain it where it is new.
 *
 * @type {(imports: readonly AstImport[], specifier: string, name: string | null) => readonly [Exp, readonly AstImport[]]}
 */
const external = (imports, specifier, name) => {
    const found = imports.findIndex(x => x.specifier === specifier && entry(x, 'name') === name)
    const i = found < 0 ? imports.length : found
    const all = found < 0 ? [...imports, { specifier, json: false, name }] : imports
    return [name === null ? ['.', args, i] : ['.', ['.', args, i], name], all]
}

/**
 * The module at `path` linked over its imports, with the state that has it,
 * where `stack` is the chain of modules being linked that reach it.
 *
 * @type {(read: (path: string) => string | null, externals: readonly (readonly [string, string])[]) => (path: string, stack: readonly string[], state: _State) => Result<readonly [_Resolved, _State], string>}
 */
const linkedOf = (read, externals) => {
    /** @type {(path: string, stack: readonly string[], state: _State) => Result<readonly [_Resolved, _State], string>} */
    const link = (path, stack, state) => {
        const done = state.linked.find(([p]) => p === path)
        if (done !== undefined) { return ok([done[1], state]) }
        if (stack.includes(path)) { return error(`${path}: circular dependency`) }
        const text = read(path)
        if (text === null) { return error(`${path}: no such file`) }
        const parsed = parse(path)(text)
        if (parsed[0] === 'error') { return error(`${path}: ${parsed[1].message}`) }
        const module = parsed[1]
        const dir = parent(path)
        /** @type {Exp[]} */
        let bound = []
        let s = state
        for (const imported of module.imports) {
            const { specifier, json } = imported
            const name = entry(imported, 'name') ?? null
            if (json) { return error(`${path}: a JSON import is not in a bundle`) }
            const target = concat(dir)(specifier)
            const ext = externals.find(([p]) => p === target)
            if (ext !== undefined) {
                const [value, imports] = external(s.imports, ext[1], name)
                bound = [...bound, value]
                s = { ...s, imports }
            } else {
                const inner = link(target, [...stack, path], s)
                if (inner[0] === 'error') { return inner }
                const { exports } = inner[1][0]
                const value = name === null ? exports : _moduleExports(exports).find(([, k]) => k === name)?.[2]
                if (value === undefined) { return error(`${target}: module has no ${name} export`) }
                bound = [...bound, value]
                s = inner[1][1]
            }
        }
        const made = _linking.module({ id: path, path, json: false }, bound, module, null)
        if (made[0] === 'error') { return error(`${path}: ${made[1].message}`) }
        return ok([made[1], { ...s, linked: [...s.linked, [path, made[1]]] }])
    }
    return link
}

/**
 * The normalized FAST of the module tree at `root`, over the modules that
 * `externals` names, and its imports, which are those modules' exports,
 * as {@link sourceOf} of [`l1/source`](../l1/source/module.f.js) answers for one file.
 *
 * @type {(read: (path: string) => string | null, root: string, externals: readonly string[]) => Result<{ readonly fast: Block, readonly imports: readonly AstImport[] }, string>}
 */
export const bundle = (read, root, externals) => {
    const dir = parent(root)
    const named = externals.map(x => /** @type {const} */ ([concat(dir)(x), x]))
    const linked = linkedOf(read, named)(normalize(root), [], { linked: [], imports: [] })
    if (linked[0] === 'error') { return linked }
    const [{ exports }, { imports }] = linked[1]
    return mapOk(/** @type {(fast: Block) => { readonly fast: Block, readonly imports: readonly AstImport[] }} */ (fast => ({ fast, imports })))(toFast(exports))
}
