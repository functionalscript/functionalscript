/**
 * The declarations in [`../node/types.ts`](../node/types.ts), pinned to the
 * schemas of [`./module.f.js`](./module.f.js): an operation derived from its
 * schema is exactly the operation declared by hand.
 *
 * @module
 */

import type { Assert } from '../../asserts/types.ts'
import type { Check, CheckRaw, Ts } from '../../rtti/ts/types.ts'
import type { Type } from '../../rtti/types.ts'
import type { Vec } from '../../types/bit_vec/types.ts'
import type { Mkdir, ReadFile, Readdir, ResolveFileModule, Rm, Write, WriteBytes, WriteFile, WriteUtf8File } from '../node/types.ts'
import type { Read } from '../common/types.ts'
import type { Operation, Param, Return } from '../types.ts'
import type { mkdir, nothing, read, readFile, readdir, resolveFileModule, rm, vec, write, writeBytes, writeFile, writeUtf8File } from './module.f.js'

// Rebuilding the call signature drops the Phantom field, forcing a structural
// check of the runtime schema. CheckRaw also pins that its root excludes absence.
// The raw and annotated types intentionally differ: bigint / Vec, undefined / void.
type _VecSchema = Assert<CheckRaw<bigint, () => ReturnType<typeof vec>>>
type _NothingSchema = Assert<CheckRaw<undefined, () => ReturnType<typeof nothing>>>
type _Vec = Assert<Check<Vec, typeof vec>>
type _Nothing = Assert<Check<void, typeof nothing>>

/** An operation as its schema derives it: the tag and a function of the parameters. */
export type Derived<O extends { readonly name: string, readonly params: readonly Type[], readonly answer: Type }> =
    Ts<O['params']> extends infer P extends readonly unknown[]
        ? readonly [O['name'], (...params: P) => Ts<O['answer']>]
        : never

/** Compare parameters as data: function assignability permits dropping optional arguments. */
type _Signature<O extends Operation> = readonly [O[0], Readonly<Param<O>>, Return<O>]

/**
 * Mutual assignability, where `Equal` would be too strict: a struct with an
 * optional member derives as an intersection of its required and optional
 * fields, which `Equal` tells from the one object type declared by hand
 * though neither admits a value the other does not.
 *
 * Parameter tuples retain the distinction between absence and a present
 * `undefined` under `exactOptionalPropertyTypes`: removing `undefined` from
 * `mkdir.params` fails here as well as in the runtime proof.
 */
type _Same<A extends Operation, B extends Operation> =
    readonly [_Signature<A>] extends readonly [_Signature<B>]
        ? readonly [_Signature<B>] extends readonly [_Signature<A>] ? true : false
        : false

type _Mkdir = Assert<_Same<Derived<typeof mkdir>, Mkdir>>
type _ReadFile = Assert<_Same<Derived<typeof readFile>, ReadFile>>
type _ResolveFileModule = Assert<_Same<Derived<typeof resolveFileModule>, ResolveFileModule>>
type _Readdir = Assert<_Same<Derived<typeof readdir>, Readdir>>
type _WriteFile = Assert<_Same<Derived<typeof writeFile>, WriteFile>>
type _WriteUtf8File = Assert<_Same<Derived<typeof writeUtf8File>, WriteUtf8File>>
type _WriteBytes = Assert<_Same<Derived<typeof writeBytes>, WriteBytes>>
type _Rm = Assert<_Same<Derived<typeof rm>, Rm>>
type _Write = Assert<_Same<Derived<typeof write>, Write>>
type _Read = Assert<_Same<Derived<typeof read>, Read>>
