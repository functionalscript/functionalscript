/**
 * The one lowering of a demo's IR program to WebAssembly bytes, shared by
 * [`emit.mjs`](./emit.mjs), which writes the bytes the pages load, and
 * [`proof.mjs`](./proof.mjs), which runs them: L1's text and error
 * table lowered as the runtime, then the program's `ir.f.js` lowered,
 * linked, given lifetimes, checked and emitted.
 *
 * @module
 *
 * @import { Module } from '../../../ir/types.ts'
 */

import { readFileSync } from 'node:fs'
import { assertOk } from '../../../asserts/module.f.js'
import { write } from '../../../media/wasm/binary/write/module.f.js'
import { check } from '../../../ir/check/module.f.js'
import { lower } from '../../../ir/from_fast/module.f.js'
import { errorTable } from '../../../ir/from_fast/link/module.f.js'
import { l1Runtime, l1Whole, sourceOf } from '../../../ir/from_fast/testlib.f.js'
import { readL1 } from '../../../ir/from_fast/bundle/module.mjs'
import { lifetime } from '../../../ir/lifetime/module.f.js'
import { emit } from '../../../ir/wasm/module.f.js'

/** A path from the repository's root, as a URL. @type {(path: string) => URL} */
export const here = path => new URL(`../../../../${path}`, import.meta.url)

/** The IR module of a file's text. @type {(path: URL, table: Parameters<typeof lower>[0], runtime: NonNullable<Parameters<typeof lower>[1]>) => Module} */
const fromText = (path, table, runtime) => {
    const { fast, imports } = assertOk(sourceOf(readFileSync(path, 'utf8')))
    return assertOk(lower(table, runtime)(fast, imports))
}

/** L1's error table, from its text. */
const errors = assertOk(errorTable(assertOk(sourceOf(readFileSync(here('fjs/wasm/runtime/l1/error/module.f.js'), 'utf8'))).fast))

/** L1 as one module, read from its files. */
const l1 = assertOk(readL1())

/** L1 lowered once from its files, with its error table, as every program's runtime. */
const runtime = { ...l1Runtime(errors), l1: assertOk(lower(l1Whole, l1Runtime(errors))(l1.fast, l1.imports)) }

/**
 * The WebAssembly bytes of the demo `name`'s `ir.f.js`. A module that check
 * refuses throws with check's reason.
 *
 * @type {(name: string) => Uint8Array<ArrayBuffer>}
 */
export const programBytes = name => {
    const m = assertOk(lifetime(fromText(here(`fjs/nanvm/demos/${name}/ir.f.js`), {}, runtime)))
    const [tag, checked] = check(m)
    if (tag !== 'ok') { throw new Error(String(checked)) }
    return new Uint8Array(write(emit(checked)))
}
