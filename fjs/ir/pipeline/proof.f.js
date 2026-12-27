/**
 * @import { Module, Typed } from '../types.ts'
 * @import { Profile } from './types.ts'
 */

import { assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { l0 } from '../l0/module.f.js'
import { assumed, f64, fn, hint, if_, inside, le, u } from '../module.f.js'
import { module as anyModule } from '../runtime/any/module.f.js'
import { cChecked, cRelease, chainOf, ownedChainOf, ownedReadyOf, readyOf, run, staged, stagesOf, wasmChecked, wasmRelease } from './module.f.js'

const word = u(32)

/** Any's module with `dup` hinted `always`, and `tested`, whose test leads only to an assumed trap. @type {Module} */
const hooked = {
    ...anyModule,
    functions: [
        ...anyModule.functions.map(([k, f]) => /** @type {const} */ ([k, k === 'dup' ? hint({ inline: 'always' }, f) : f])),
        ['tested', fn([['a', word], ['b', word]], word, (a, b) => if_(le(a, b), a, assumed('no')))],
    ],
}

/** How many terms of the kind `kind` a typed term holds. @type {(kind: Typed[1][0]) => (x: Typed) => number} */
const count = kind => {
    /** @type {(x: Typed) => number} */
    const f = ([, t]) => inside(t).reduce((sum, x) => sum + f(x), t[0] === kind ? 1 : 0)
    return f
}

/** How many calls of `dup` of the module itself a typed term holds. @type {(x: Typed) => number} */
const dups = ([, t]) => inside(t).reduce((sum, x) => sum + dups(x), t[0] === 'call' && t[1] === 'self' && t[2] === 'dup' ? 1 : 0)

/** What a profile makes of {@link hooked}: the `match`es of `tested`, and the calls of `dup` in the module's functions. @type {(profile: Profile) => readonly [number, number]} */
const made = profile => {
    const { functions } = assertOk(readyOf(profile)(hooked)).module
    return [
        functions.reduce((sum, [k, f]) => sum + (k === 'tested' ? count('match')(f.body) : 0), 0),
        functions.reduce((sum, [, f]) => sum + dups(f.body), 0),
    ]
}

/** @type {Module} */
const small = { imports: l0, functions: [['f', fn([['a', f64]], f64, a => a)]], exports: ['f'] }

export const proof = {
    // The stages of each profile in use, pinned: a stage that a change loses or moves fails here.
    stages: {
        cRelease: () => assertStructurallySame(stagesOf(chainOf(cRelease)), ['lifetime', 'check', 'assume', 'ready']),
        cChecked: () => assertStructurallySame(stagesOf(chainOf(cChecked)), ['lifetime', 'check', 'ready']),
        wasmRelease: () => assertStructurallySame(stagesOf(chainOf(wasmRelease)), ['lifetime', 'check', 'assume', 'hooks', 'ready']),
        wasmChecked: () => assertStructurallySame(stagesOf(chainOf(wasmChecked)), ['lifetime', 'check', 'hooks', 'ready']),
        // A module whose author wrote each `dup` and `drop` has no `lifetime` stage.
        owned: () => {
            assertStructurallySame(stagesOf(ownedChainOf(cRelease)), ['check', 'assume', 'ready'])
            assertStructurallySame(stagesOf(ownedChainOf(wasmRelease)), ['check', 'assume', 'hooks', 'ready'])
        },
    },
    // What the chain answers says which profile and which stages made it.
    ready: () => {
        const ready = assertOk(readyOf(wasmRelease)(small))
        assertEq(ready.profile, wasmRelease)
        assertStructurallySame(ready.stages, stagesOf(chainOf(wasmRelease)))
        assertEq(ready.module.functions[0][1].fails, false)
        assertStructurallySame(assertOk(ownedReadyOf(cChecked)(small)).stages, ['check', 'ready'])
    },
    // A release build has no test that leads only to an assumed trap, and a build that copies hooks has no call of one.
    passes: () => {
        const [keptTests, keptCalls] = made(cChecked)
        assertEq(keptTests, 1)
        assertEq(keptCalls > 0, true)
        assertStructurallySame(made(cRelease), [0, keptCalls])
        assertStructurallySame(made(wasmChecked), [1, 0])
        assertStructurallySame(made(wasmRelease), [0, 0])
    },
    // A refusal names its stage, and no stage after it runs.
    refusals: () => {
        /** @type {Module} */
        const untyped = { imports: [], functions: [['f', fn([['a', f64]], word, a => a)]], exports: ['f'] }
        assertEq(assertError(ownedReadyOf(cRelease)(untyped)).startsWith('check: '), true)
        assertEq(assertError(run({ ...chainOf(cRelease), plain: [['first', () => ['error', 'no']], ['second', m => ['ok', m]]] })(small)), 'first: no')
        assertEq(assertError(run({ ...chainOf(cRelease), typed: [['third', () => ['error', 'no']]] })(small)), 'third: no')
        assertEq(assertError(run({ ...chainOf(cRelease), ready: ['last', () => ['error', 'no']] })(small)), 'last: no')
        // The stage's name stands apart for a caller that sorts refusals.
        assertStructurallySame(assertError(staged({ ...chainOf(cRelease), typed: [['third', () => ['error', 'no']]] })(small)), ['third', 'no'])
    },
}
