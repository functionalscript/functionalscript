/**
 * String runtime-module manifests and short-string tag names
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S1).
 *
 * @module
 */

import type { Module, StaticBlock, Term } from '../../types.ts'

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
 * One form in which a new string's block is written, a part of {@link StringRep}: what makes the block, and
 * what writes its length and its units.
 */
export type StringForm = Pick<StringRep, 'fresh' | 'writable' | 'setLength' | 'first' | 'bytes' | 'store' | 'copies' | 'staticCopies'>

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
    /**
     * The bytes of the count of units, which are the first of the block. A record may keep more in its
     * header than the count; a static literal's encoding, as it is today, lays out a block only where
     * they are the whole of `header`, and the checker asks that of the encoding and not of a record.
     */
    readonly lengthBytes: bigint
    /** The bytes of one unit. */
    readonly unit: bigint
    /**
     * The layout of a static block where it is not that of a block that `fresh` makes, which is `header`,
     * `lengthBytes` and `unit`: the literal encoding of the type takes it from here.
     */
    readonly staticBlock?: StaticBlock
    /**
     * The form that takes less room and does not hold every string, where the record has one: `join` writes a
     * string in it where every unit fits, and in the record's own form otherwise. Its `store` is of a unit
     * that was read to fit. `fits` tells whether each unit of the string `s` of `len` units does, where
     * `unitOf` reads one of them.
     */
    readonly thin?: StringForm & {
        readonly fits: (s: Term, len: Term, unitOf: (i: Term) => Term) => Term
    }
    /** Whether the bits `b` of a reference are a long string of the IR heap. */
    readonly isBlock: (b: Term) => Term
    /** Whether the bits `b` are a static string, whose block is the program's data. */
    readonly isStatic: (b: Term) => Term
    /**
     * The address of the block that the bits `b` of a long string name, for a read: a static one's is in
     * the bits, and the Heap checks one of its own, by `held`, the same bits as the caller's own check of
     * a box answers them, or by `b` with none.
     */
    readonly block: (b: Term, held?: Term) => Term
    /**
     * A new string of `units` units, sealed from its first owner: its length and its units are not written yet.
     * `setLength`, `first`, `bytes`, `unitAt`, `load`, `store` and `unit` are of such a block, in the function
     * that made it or that it was handed to for its writing. A string that came from elsewhere may lie
     * otherwise, and is read by `length`, `unitOf`, `copies`, `staticCopies`, `alike`, `before`, `head`, `begins` and
     * `hostUnits`.
     */
    readonly fresh: (units: Term) => Term
    /** The unit `i` of the block at `p` of any long string, or its first unit with no `i`. */
    readonly unitOf: (p: Term, i?: Term) => Term
    /**
     * Whether the bits `b` of a reference are a long string of the heap whose units lie as `fresh`'s do, so
     * that one copy of the memory from `first` of its block writes them into a block that `fresh` made.
     */
    readonly copies: (b: Term) => Term
    /** The same of the bits `b` of a static string, which {@link isStatic} takes: whether its units lie as `fresh`'s do. */
    readonly staticCopies: (b: Term) => Term
    /**
     * The address at which a host reads the units of the long string of the bits `b`, for as long as the
     * string is: one byte each at a multiple of 8, and else two, low first (`hostUnitAt` of
     * [any](../any/module.f.js)). The Heap checks a block of its own by `held`, as `block` does.
     */
    readonly hostUnits: (b: Term, held: Term) => Term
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
    /**
     * The address at which the length and the units of the string `s` are written: of a string that `fresh`
     * made, in the function that made it or that it was handed to for its writing, before anyone reads it.
     * It is the term that the function's own check takes for it, and opens no other value.
     */
    readonly writable: (s: Term) => Term
    /**
     * What tells the block at `p` from most others with no walk of its units: `found` of a mask and of a
     * head. `begins` of another string's bits with them answers true for every string of the same units,
     * so a string that it refuses is another one; one that it takes may be another one too, and its units
     * decide.
     */
    readonly head: (p: Term, found: (mask: Term, head: Term) => Term) => Term
    /**
     * Whether the block of a long string of the bits `b`, static or of the heap, begins with `head` under
     * `mask`, as `head` of another block gave them. Its reads are inside the block of every string that
     * the representation admits, the shortest one too.
     */
    readonly begins: (b: Term, mask: Term, head: Term) => Term
    /** Whether the blocks at `p` and `q` hold the same units. */
    readonly alike: (p: Term, q: Term) => Term
    /** Whether the units of the block at `p` come before those of the block at `q`, as `<` of two strings orders them. */
    readonly before: (p: Term, q: Term) => Term
    /** The unit at the address `at`. */
    readonly load: (at: Term) => Term
    /** The store of `unit` at the address `at`. */
    readonly store: (at: Term, unit: Term) => Term
}

/**
 * What a representation with blocks of its own makes otherwise than the
 * stock one, for String's module over the IR heap: the block of a `concat`
 * of `total` units of the bits `x` and `y`, of the forms `fa` and `fb` and
 * the lengths `la` and `lb`; the block of a `substring` of `k` units from
 * `start` of the bits `x` of the form `f`; and the functions that those
 * call.
 */
export type Made = {
    readonly whole?: (total: Term, x: Term, fa: Term, la: Term, y: Term, fb: Term, lb: Term) => Term
    readonly part?: (k: Term, x: Term, f: 0n | 1n, start: Term) => Term
    readonly functions?: Module['functions']
}
