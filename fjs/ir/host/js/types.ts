/**
 * Types of the JavaScript host: what the [test host](./test/module.mjs)'s
 * rows of the L0 view need of the [counting host](./module.mjs) they extend.
 *
 * @module
 */

import type { Held, State } from './state/types.ts'
import type { ArgsReaders, Counting, Imports } from '../../l0/host/types.ts'

/** The rows that the counting host answers itself: the contract's (under their L0 names) and the WebAssembly objects. */
export type CoreRows = 'memory' | 'data_base' | 'table' | 'table_base' | 'length' | 'kind_ref' | 'dup_ref' | 'drop_ref' | 'same_ref' | 'call' | 'text'
    | 'fn_dup' | 'fn_drop' | 'fn_length' | 'fn_text' | 'fn_call' | 'fn_same' | 'pow'

/** The rows of the L0 view that only the test host answers. */
export type ViewImports = Omit<Imports, CoreRows>

/** The frame and the text of a function that `make_function` made. */
export type Made = { readonly items: readonly unknown[], readonly text: string | undefined }

/** What the rows of the L0 view need of the counting host. */
export type HostInternals = {
    /** A new box of `value`: a cell, but for a value that a box of its own holds. */
    readonly make: (value: unknown, enters?: boolean) => bigint
    /** The host's value of bits that are not the IR's. */
    readonly read: (b: bigint) => unknown
    readonly dup: (b: bigint) => bigint
    /** A drop of a cell's count. */
    readonly drop: (b: bigint) => void
    /** A drop where the bits may be the IR's too. */
    readonly dropAny: (b: bigint) => void
    /** A new owner of a value that the host answers to the program, admitted where the IR heap holds it. */
    readonly ownAdmitted: (value: unknown) => bigint
    /** The value that a throw of the IR's holds, read and given back. */
    readonly readThrown: (h: bigint) => unknown
    /** The string of `len` UTF-16 units at `ptr` of the memory. */
    readonly units: (ptr: number, len: number) => string
    /** A constant of Any: its NaN box as an immutable global. */
    readonly constant: (bits: bigint) => WebAssembly.Global
    /** The L0 view over the host's `read`. */
    readonly v: ReturnType<typeof import('../../l0/host/module.f.js').view>
    readonly memory: WebAssembly.Memory
    readonly data: number
    readonly scratch: number
    readonly table: WebAssembly.Table
    readonly made: WeakMap<object, Made>
    /** Where the region of a module's data segments starts. */
    readonly dataBase: number
    readonly beginBuilder: (kind: 'array' | 'object', n: number) => number
    readonly holdThrow: (value: unknown) => void
    readonly takeHeld: () => Held | null
    readonly getState: () => State
    readonly setState: (s: State) => void
    readonly bracket: () => ArgsReaders['bracket']
    readonly readers: () => ArgsReaders | null
}

/** The counting host with only its core rows as imports, and the internals that the test host's rows need. */
export type CountingCore = Omit<Counting, 'imports'> & {
    readonly imports: Pick<Imports, CoreRows>
    readonly internals: HostInternals
}
