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
