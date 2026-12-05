/**
 * The runtime as the generators and the harness need it: where
 * [`fjs/js/runtime`](../../js/runtime/module.f.js) is authored, where
 * `npm run gen` compiles it to — Rust for `nanvm-lib`, EDAG for the corpus
 * proof — and the runtime loaded from its source, for the fixture
 * expectations [`../harness`](../harness/module.f.js) interprets under it.
 *
 * The source is resolved once by the compiler, then written as Rust and
 * an ordinary JavaScript module holding EDAG data. The latter exports an
 * explicit unknown boundary so TypeScript need not expand the graph's
 * shared subgraphs into a declaration. The load goes through `runtimeAt`,
 * which the compile command uses too, with the repository root as the
 * package the generators run from.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../effects/types.ts'
 * @import { ReadWhole, ResolveFileModule } from '../../effects/node/types.ts'
 * @import { _CompileOp } from '../../compiler/types.ts'
 * @import { Object as HostObject } from '../../edag/host/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 */

import { ioError, pureError, pureOk, resultStep, step } from '../../effects/module.f.js'
import { writeFiles } from '../../effects/node/module.f.js'
import { runtimeSource } from '../../compiler/module.f.js'
import { runtimeAt } from '../../compiler/transpiler/module.f.js'
import { resolve } from '../../compiler/edag/module.f.js'
import { generateRuntime } from '../../compiler/rust/runtime/module.f.js'
import { _tryUnknownStringify } from '../../media/datajs/serializer/module.f.js'
import { unwrap } from '../../types/result/module.f.js'

/** Where the runtime is authored, from the repository root the generators run from. */
export const source = runtimeSource('.')

/**
 * Where its Rust goes: under `nanvm/lib/tests/test/`, outside what the
 * library ships. The library's own tests reach it through a `#[path]` in
 * `vm/runtime.rs`, since a `gen.` name is not a Rust identifier. The
 * operator corpus does not read it: each of its files carries its own.
 */
export const rustPath = 'nanvm/lib/tests/test/gen.runtime.rs'
export const nativeRustPath = /** @type {const} */ ('nanvm/fjsrs/tests/generated/gen.runtime.native.rs')

/**
 * Where the CLI, demos and corpus proofs import the common runtime as data.
 * The generator links the authored source so it can recreate this file
 * after a clean.
 */
export const edagPath = 'fjs/js/runtime/gen.edag.js'

/**
 * The numerical kernel's notice must survive compilation into distributed Rust source.
 * @type {string}
 */
const numericalNotice = `/*
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 * Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this software is freely
 * granted, provided that this notice is preserved.
 */
`

/**
 * The runtime module linked into one graph, from its source: what a
 * generator of `.rs` modules hands the compiler for each to carry
 * (`compileFile` in [`../../compiler`](../../compiler/module.f.js)). A
 * source the linker refuses is the failure of whatever generator asked.
 *
 * @type {() => Effect<ReadWhole | ResolveFileModule, Exp, IoChannel>}
 */
export const linked = () => resultStep(resolve(source), result => {
    const [kind, value] = result
    return kind === 'ok' ? pureOk(value) : pureError(ioError({ message: `${source}: ${value.message}` }))
})

/**
 * The runtime linked into one graph and written as Rust and typed JavaScript
 * data. A resolved EDAG is a valid acyclic data graph by construction, so a
 * serializer refusal would violate the compiler's invariant. A source the
 * linker refuses or a module the Rust printer refuses remains a diagnostic.
 *
 * @type {() => Effect<_CompileOp, void, IoChannel>}
 */
export const generate = () => step(linked(), value => {
    /** @type {(readonly [string, string])[]} */
    let files = []
    for (const path of [rustPath, nativeRustPath]) {
        const [tag, rust] = generateRuntime(value, path === nativeRustPath, true)
        if (tag === 'error') { return pureError(ioError({ message: `${path}: ${rust}` })) }
        files = [...files, [path, `${rust}\n${numericalNotice}`]]
    }
    return writeFiles([
        ...files,
        [edagPath, `${numericalNotice}${unwrap(_tryUnknownStringify(value))}\n`],
    ])
})

/**
 * The runtime interpreted from its source: its `runtime` export, the host
 * object an executor takes. A source the interpreter cannot load, or one exporting
 * no `runtime` object, is the failure of whatever generator asked for it.
 *
 * @type {() => Effect<ReadWhole | ResolveFileModule, HostObject, IoChannel>}
 */
export const load = () => resultStep(runtimeAt(source), result => {
    const [kind, value] = result
    return kind === 'ok' ? pureOk(value) : pureError(ioError({ message: `${value.path}: ${value.message}` }))
})
