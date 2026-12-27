/**
 * String runtime-module manifests and short-string tag names
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S1).
 *
 * @module
 */

import type { Term } from '../../types.ts'

/** Sergey's scalar short-string encodings. */
export type ShortTag =
    | 'empty'
    | 's1x16'
    | 's2x16'
    | 's3x16'
    | 's4x7'
    | 's5x7'
    | 's6x7'
    | 's7x7'
    | 's8x6'

/** WASM local type a template-form `str` layout may claim. */
export type SlotType = 'i32' | 'i64' | 'f64'

/**
 * How one logical String op is supplied: an L0 import, an inlined
 * template, or a no-op (`null`, e.g. memory-saving `unpack`).
 * `op` is the import or template member name (`name` is a prohibited
 * property read in FunctionalScript).
 */
export type FunctionForm =
    | { readonly kind: 'import', readonly op: string }
    | { readonly kind: 'template', readonly op: string }
    | { readonly kind: 'null' }

/**
 * Whether allocating string imports on a counting / NaNVM host may return
 * a short-string box ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md)
 * S2 / S4 decision gate). Prefer named policies `emitA` / `emitB` from
 * `short.f.js`: A is always dyn-ref (counting default); B is short when a
 * v1-enabled tag fits (NaNVM default). A miss or a disabled tag is forced
 * long, never refused.
 */
export type StringEmit =
    | { readonly kind: 'alwaysDynRef' }
    | { readonly kind: 'shortWhenEnabled', readonly enabledTags: readonly ShortTag[] }

/**
 * One String runtime-module variant: the interface programs see is fixed;
 * only this configuration swaps (design experiment plan).
 */
export type Manifest = {
    readonly id: 'A' | 'B' | 'C'
    readonly moduleName: string
    readonly version: string
    /** Encoding Any must supply; A accepts either. */
    readonly requiresAny: 'any' | 'nan'
    readonly slots: readonly SlotType[]
    readonly unpack: FunctionForm
    readonly length: FunctionForm
    /** L0 name `unit`; modular-runtime memo spelling `at` — one op. */
    readonly unit: FunctionForm
    /** The host's emit policy for this variant, with its enabled tags. */
    readonly emit: StringEmit
    /** Long-string import path when the short arm does not apply. */
    readonly longPath: string
    /** C-flag vs C-sentinel; only meaningful for variant C (open Q2). */
    readonly layout?: 'C-flag' | 'C-sentinel'
}

/**
 * How a long string lies in a block of the IR heap, as builders of terms
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), decision 4).
 * A component that makes or reads a string's block writes it with these,
 * and so names no offset, width or block type of its own. Each field is
 * named and typed so that it can later be a function of the IR.
 */
export type StringRep = {
    /** The most units of a long string. */
    readonly most: bigint
    /** The bytes of a block before its units. */
    readonly header: bigint
    /** The bytes of one unit. */
    readonly unit: bigint
    /** Whether the bits `b` of a reference are a long string of the IR heap. */
    readonly isBlock: (b: Term) => Term
    /** Whether the bits `b` are a static string, whose block is the program's data. */
    readonly isStatic: (b: Term) => Term
    /** A new string of `units` units, sealed from its first owner: its length and its units are not written yet. */
    readonly fresh: (units: Term) => Term
    /** The length in units of the block at `p`. */
    readonly length: (p: Term) => Term
    /** The store of the length `units` of the block at `p`. */
    readonly setLength: (p: Term, units: Term) => Term
    /** The address of the first unit of the block at `p`. */
    readonly first: (p: Term) => Term
    /** The bytes of `units` units. */
    readonly bytes: (units: Term) => Term
    /** The address of the unit `i` of the block at `p`. */
    readonly unitAt: (p: Term, i: Term) => Term
    /** The unit at the address `at`. */
    readonly load: (at: Term) => Term
    /** The store of `unit` at the address `at`. */
    readonly store: (at: Term, unit: Term) => Term
}
