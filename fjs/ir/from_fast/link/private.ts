/**
 * Types private to the proofs of linked programs.
 *
 * @module
 */

import type { ContractHost } from '../../l0/host/types.ts'

/**
 * What a proof needs of a loaded program: its exports, and its host, whose
 * `recover` follows a throw that the host read.
 */
export type _Loaded = {
    readonly exports: WebAssembly.Exports
    readonly host: ContractHost
}

/**
 * The names that a linking still has to read, as a stack: a list of names
 * from its `k`th on, and the lists under it.
 */
export type _Pending = {
    readonly names: readonly string[]
    readonly k: number
    readonly next: _Pending | null
}
