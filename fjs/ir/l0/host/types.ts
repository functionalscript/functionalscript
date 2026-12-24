/**
 * The `fjs:l0` imports as a JavaScript host gives them.
 *
 * @module
 */

import type { Kind } from '../../../wasm/runtime/l0/types.ts'
import type { StringEmit } from '../../runtime/string/types.ts'

/** The String module's emit policy, as the hosts take it. */
export type { StringEmit }

/**
 * The functions of the `fjs:l0` imports that [the interfaces of
 * L0](../module.f.js) bind, over the L0 view, each on a handle as the
 * WebAssembly JavaScript API passes an `i64`: a `bigint`. A `bool` goes back
 * as `0` or `1`, and a length and a unit as the numbers they are, as an
 * index comes. `from_unit`, `concat`, `substring`, `item`, `join`, `key`
 * and `text` answer the value that they make or read, which a host gives a
 * handle. `find` answers an `i32`.
 */
export type View = {
    readonly kind: (h: bigint) => Kind
    readonly to_f64: (h: bigint) => number
    readonly from_f64: (x: number) => number
    readonly to_bool: (h: bigint) => 0 | 1
    readonly from_bool: (b: 0 | 1) => boolean
    readonly same: (a: bigint, b: bigint) => 0 | 1
    readonly length: (h: bigint) => number
    readonly unit: (h: bigint, i: number) => number
    readonly from_unit: (c: number) => string
    readonly concat: (a: bigint, b: bigint) => string
    readonly substring: (s: bigint, start: number, end: number) => string
    readonly item: (c: bigint, i: number) => unknown
    readonly find: (o: bigint, k: bigint) => number
    readonly join: (parts: bigint, separator: bigint) => string
    readonly key: (o: bigint, i: number) => string
    readonly text: (f: bigint) => string | undefined
}

/**
 * The `fjs:l0` imports of a host that counts: Any's constants, each an
 * immutable global of its NaN box, the view's readers over boxes, `dup` and
 * `drop`, which count a dyn-ref's cell, Ref's `kind_ref` / `dup_ref` /
 * `drop_ref` / `same_ref`, and `from_unit`, `concat`, `substring`, `item`,
 * `join`, `key` and `text`, which make a box that the caller owns. `find`
 * answers an `i32`. The memory that the host makes holds a module's data
 * segments at `data_base`, from which `make_string` makes a box of a string
 * of the UTF-16 units at an address.
 * A builder is an `i32` handle: `begin_array` makes one of a number of
 * items, `begin_object` one of a number of properties, `push` or
 * `push_property` takes over a cell as its next item or property,
 * `push_all` borrows a cell of an array and adds each of its items, and
 * `seal` ends it and makes a cell of the array or the object. `call`
 * borrows a function and an arguments array and answers a new cell of the
 * result; a throw from the function keeps the value and traps.
 * `make_function` takes over a frame array and a text and makes a cell of
 * a JavaScript function that calls the module's code through the table
 * that the host makes, which the module fills from `table_base`, and
 * `frame` answers a new cell of an item of the frame of such a function. `throw` takes over a cell, keeps its
 * value and returns, so that the `unreachable` after its call traps.
 */
export type Imports = {
    readonly memory: WebAssembly.Memory
    readonly data_base: WebAssembly.Global
    readonly table: WebAssembly.Table
    readonly table_base: WebAssembly.Global
    readonly make_string: (ptr: number, len: number) => bigint
    readonly make_bigint: (sign: number, ptr: number, len: number) => bigint
    readonly sign: (b: bigint) => number
    readonly read_words: (b: bigint, start: number, len: number, ptr: number) => void
    /** Loader-reserved address past the data segment for one word of `read_words`. */
    readonly scratch: () => number
    readonly undefined: WebAssembly.Global
    readonly null: WebAssembly.Global
    readonly true: WebAssembly.Global
    readonly false: WebAssembly.Global
    readonly kind: (h: bigint) => Kind
    readonly to_f64: (h: bigint) => number
    readonly from_f64: (x: number) => bigint
    readonly to_bool: (h: bigint) => 0 | 1
    readonly from_bool: (b: 0 | 1) => bigint
    readonly same: (a: bigint, b: bigint) => 0 | 1
    readonly length: (h: bigint) => number
    readonly unit: (h: bigint, i: number) => number
    readonly dup: (h: bigint) => bigint
    readonly drop: (h: bigint) => void
    readonly kind_ref: (b: bigint) => Kind
    readonly dup_ref: (b: bigint) => bigint
    readonly drop_ref: (b: bigint) => void
    readonly same_ref: (a: bigint, b: bigint) => 0 | 1
    readonly from_unit: (c: number) => bigint
    readonly concat: (a: bigint, b: bigint) => bigint
    readonly substring: (s: bigint, start: number, end: number) => bigint
    readonly item: (c: bigint, i: number) => bigint
    readonly find: (o: bigint, k: bigint) => number
    readonly begin_array: (n: number) => number
    readonly begin_object: (n: number) => number
    readonly push: (b: number, v: bigint) => void
    readonly push_all: (b: number, a: bigint) => void
    readonly push_property: (b: number, k: bigint, v: bigint) => void
    readonly seal: (b: number) => bigint
    readonly join: (parts: bigint, separator: bigint) => bigint
    readonly key: (o: bigint, i: number) => bigint
    readonly make_function: (code: number, frame: bigint, length: number, text: bigint) => bigint
    readonly call: (f: bigint, args: bigint) => bigint
    readonly text: (f: bigint) => bigint
    readonly throw: (v: bigint) => void
    readonly frame: (self: bigint, i: number) => bigint
    readonly fn_dup: (b: bigint) => bigint
    readonly fn_drop: (b: bigint) => void
    readonly fn_same: (a: bigint, b: bigint) => 0 | 1
    readonly fn_length: (h: bigint) => number
    readonly fn_text: (f: bigint) => bigint
    readonly fn_call: (f: bigint, args: bigint) => bigint
    readonly pow: (a: number, b: number) => number
}

/**
 * A host that counts every counted value: its imports, the value that a handle
 * names, `keep`, which keeps every cell alive at its count, and the cells
 * that are not as they were kept, each a handle and its count, in the order
 * they were made: a cell alive that is not kept, and a kept one at another
 * count, `0` where a `drop` freed it. `builders` are the handles of the
 * builders that are not sealed, in the order they were begun. The
 * runtime's host-only exports
 * ([L0 design §13](../../../../doc/sasha-gil/wasm/l0-design.md#13-errors-a-throw-traps))
 * read a throw after a trap: `has_thrown` answers `1` where a throw keeps a
 * value, `thrown` a handle of a new cell of it, which the caller owns, and
 * `recover` frees what the trap abandoned, and answers the cells that it
 * freed, each a handle and the counts it took away.
 *
 * A copy value, `undefined`, `null`, a boolean, a number or a well-formed
 * short-string box, is not counted: where an import, `own` or `thrown`
 * would make a new box of one, it answers the value's own NaN-box bits,
 * which no one owns, and a `dup` or a `drop` of those bits is a no-op. A
 * reference is a dyn-ref box that packs a cell index; `dup` and `drop`
 * count that cell. Short-string **emission** follows the host's
 * {@link StringEmit} policy: NaNVM defaults to B (`emitB`); the counting
 * host defaults to A (`emitA`) as the dyn-ref control
 * ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md) S4).
 */
/**
 * The rows of a program's `fjs:host` imports that the contract host
 * answers: the eleven of [host-contract.md §3](../../../../doc/sasha-gil/ir/host-contract.md),
 * and `kind_ref`, which only a debug or checked program imports, for the
 * kind of a host reference.
 */
export type ContractImports = Pick<Imports, 'memory' | 'table' | 'data_base' | 'table_base' | 'fn_dup' | 'fn_drop' | 'fn_length' | 'fn_text' | 'fn_call' | 'fn_same' | 'pow' | 'kind_ref'>

/**
 * The [contract host](../../host/js/module.mjs): a counting host whose
 * imports are only {@link ContractImports}, so that a module importing any
 * other row fails to instantiate on it.
 */
export type ContractHost = Omit<Counting, 'imports' | 'made'> & { readonly imports: ContractImports }

/** The bits of a value that a box of its own holds, or `null`, with no cell made. */
export type ShortBits = (value: unknown) => bigint | null

export type Counting = {
    readonly imports: Imports
    /**
     * Drops a box that the host gave the caller (`own`, `first`, a result
     * it read): a host function's cell, an owner in the IR heap (its root
     * entry given back) or a copy value. Host side only; a program drops a
     * host function with `fn_drop`.
     */
    readonly drop: (b: bigint) => void
    /** The NaN boxes of the first values, in their order. */
    readonly first: readonly bigint[]
    readonly has_thrown: () => 0 | 1
    readonly thrown: () => bigint
    readonly recover: () => readonly (readonly [handle: bigint, count: number])[]
    /**
     * A value that the caller holds (an owner from {@link own} or
     * {@link take}, a copy value, a host function's cell), read with no
     * change of who owns what. An owner of the IR's that the caller does not
     * hold is refused: an entry's result is taken first.
     */
    readonly read: (h: bigint) => unknown
    /**
     * Takes over an owner that the caller was given, an entry's result or a
     * {@link thrown} value, and reads it: the caller's until its
     * {@link drop}, across traps, throws and recovery. Each owner is taken
     * once: an entry that answers a value the caller holds answers one more
     * owner of it, with the same bits, which is taken and dropped as well.
     */
    readonly take: (h: bigint) => unknown
    /**
     * A new owner of `value`, the caller's until its {@link drop}, across
     * traps, throws and recovery: a copy value's bits; on the contract host,
     * a string, a bigint, an array or an object admitted into the IR heap
     * and held in a root entry, and a host function's cell whose count is
     * kept; on the test host, a cell of anything that is not a copy value.
     */
    readonly own: (value: unknown) => bigint
    /**
     * The bits of `value` where a box of its own holds it (a copy value, a
     * short string, a bigint that fits short), with no cell made, or `null`
     * where only a cell or the IR heap holds it (S3): admission asks this
     * rather than make a cell to learn it.
     */
    readonly short?: ShortBits
    /**
     * Test host only: a cell of the host's for `value` (a long string or
     * bigint, an array or an object: kinds 4-7), even of a bigint that
     * {@link own} would make short, for witnesses that a program refuses
     * such a value. The contract host has none (S3): no JavaScript caller
     * of it can make a cell of kinds 4-7.
     */
    readonly made?: (value: unknown) => bigint
    /**
     * Records `value` as the thrown value, the way the host records a
     * throw of a JavaScript function that a program called: `has_thrown`
     * then answers `1` and `thrown` the value. A JavaScript caller that
     * stands between a program and a throw uses it, as the IR heap's
     * [bracket](../../runtime/heap/bracket.mjs) does.
     */
    readonly fail: (value: unknown) => void
    readonly keep: () => void
    readonly live: () => readonly (readonly [handle: bigint, count: number])[]
    readonly builders: () => readonly number[]
    /**
     * Points the host at the instance's exports, once it is made: a call
     * of a host function whose arguments are an array of the IR heap reads
     * them through `any.length` and Any's value readers (no-Rust 7b1, 7c1).
     * Answers whether the instance exports them; a host left unbound
     * refuses such a call. `trapped`, which the loader gives, is what a trap
     * of the instance reads as: a debug build's names its site
     * ([host-contract.md R8](../../../../doc/sasha-gil/ir/host-contract.md#5-rules)).
     */
    readonly bind?: (exports: WebAssembly.Exports, trapped?: (e: unknown) => unknown) => boolean
    /**
     * Admits each first box of a long string or a long bigint into the IR
     * heap, as `own` makes one, once the bound program's `init` ran, and
     * roots it while the host keeps it (no-Rust 7e5): no row of the program
     * reads a string or a long bigint of the host's.
     */
    readonly admitFirst?: () => void
}

/** The readers of an IR array's items that a host calls, as {@link Counting.bind} finds them. */
export type ArgsReaders = {
    readonly length: (a: bigint) => number
    /**
     * The program's pending throw (no-Rust 7b3), where it links the Heap and
     * Any holds its throws: whether one waits, and its owner taken from the
     * Heap, the IR's value as it is (S2).
     */
    readonly thrown: {
        readonly has_thrown: () => number
        readonly take_thrown: () => bigint
    } | null
    /**
     * The Heap's bracket, where the program links one (no-Rust L3): the
     * program's entries enter and leave it themselves, so a host that calls
     * one reads `depth` first, and after a trap that it catches gives up
     * what the call abandoned with `recover_to` of that depth.
     */
    readonly bracket: {
        readonly depth: () => number
        readonly recover_to: (d: number) => unknown
    } | null
    /**
     * Any's readers of a value of the IR's (no-Rust 7c1): an export's
     * result, and each item of a call's arguments, stay the IR's, and the
     * host reads them through these.
     */
    readonly values: {
        readonly host_kind: (v: bigint) => number
        readonly host_units: (s: bigint) => number
        readonly host_units_length: (s: bigint) => number
        readonly host_raw_item: (c: bigint, i: number) => bigint
        readonly host_raw_key: (o: bigint, i: number) => bigint
        readonly host_big_count: (b: bigint) => number
        readonly host_big_sign: (b: bigint) => number
        readonly host_big_limbs: (b: bigint) => number
        readonly forget: (v: bigint) => unknown
    }
}

/**
 * A value that the host admitted at entry and holds past the call: its
 * box, which the host passes as a borrow, and, for an IR object, the root
 * entry that owns it, so the recount after a caught throw keeps it
 * ([host-held-roots.md](../../../../doc/sasha-gil/ir/host-held-roots.md#51-contract-prop), E1).
 * `null` where the box is the host's own.
 */
export type Admitted = {
    readonly box: bigint
    readonly handle: number | null
}

/**
 * What the host borrows a value of the IR's in: live until the host gives
 * that value back, the result that held it or the arguments of the host's
 * call.
 */
export type Scope = {
    /**
     * Mutable on purpose (AGENTS.md "Types are readonly" exception, for
     * reviewer sign-off on #4515): a borrow ends when the host gives back
     * the value it came in, after every wrapper made in it was handed out,
     * so the end has to reach wrappers the host already holds. Each wrapper
     * keeps the scope object and checks this field at each call; the host
     * that made the scope is the only writer, and turns it `false` once.
     */
    live: boolean
    /**
     * The root entries (`heap.hold`) of results of calls of IR functions
     * borrowed in this scope that hold IR functions (no-Rust 7e5): a
     * function in such a result is borrowed as long as the function that
     * answered it, so its result stays held until the scope ends, and the
     * host that ends the scope gives each entry back. With each entry,
     * the host's own values that the result reaches, which the host pins
     * until then, as a kept function's (Codex P1 on #4552). Mutable for
     * the reason `live` is; only the host's calls push to it.
     */
    readonly holds: { readonly handle: number, readonly pinned: readonly HostReference[] }[]
}

/**
 * A reference to a host's own value that the IR heap holds: the bits of
 * the value (`cell`), and the block of the IR heap that holds it
 * (`holder`, its bits as unsigned, or `-1n` for a value that is itself the
 * host's) with its slot there (`at`).
 */
export type HostReference = {
    readonly holder: bigint
    readonly at: number
    readonly cell: bigint
}

/**
 * A host's calls of functions of the IR heap (no-Rust 7c2b,
 * host-boundary-inventory.md D2, D4, D9): the program's `any.host_call`,
 * `heap.root`, `heap.hold` (a root that no call owns, for a kept
 * function), `heap.unroot`, `any.host_dup` and `any.forget`; `args`,
 * which admits the arguments of a call as one rooted IR array; `admit`,
 * which copies a container that a host's function answers into the IR
 * heap, as an owned box (D9); `read`,
 * which reads a call's result; and `caught`, which answers the value that a
 * trapped call threw.
 */
export type IrFunctions = {
    readonly exports: WebAssembly.Exports
    readonly readers: ArgsReaders
    readonly bracket: ArgsReaders['bracket']
    readonly call: (f: bigint, args: bigint) => bigint
    readonly root: (b: bigint) => number
    readonly hold: (b: bigint) => number
    readonly unroot: (h: number) => bigint
    readonly dup: (b: bigint) => bigint
    readonly forget: (b: bigint) => unknown
    readonly length: (f: bigint) => number
    readonly args: (xs: readonly unknown[]) => Admitted
    readonly admit: (v: unknown, borrowed?: (v: unknown) => bigint | null) => bigint
    readonly read: (r: bigint, memo?: Map<bigint, unknown>, scope?: Scope) => unknown
    readonly caught: (e: unknown) => unknown
    /**
     * The references to the host's own values that an IR value reaches
     * (no-Rust 7c2b, Codex P1 on #4515), each named by the IR block that
     * holds it and its slot there, and `pin`, which raises (`1`) or lowers
     * (`-1`) the pins of each, so a caught throw's recover leaves what a
     * kept function or a held result still holds. A reference that two
     * pinned values reach, through one shared block, raises the count at
     * which the host keeps its value once, as the block holds it once
     * (Codex P2 on #4515).
     */
    readonly reached: (b: bigint) => readonly HostReference[]
    readonly pin: (references: readonly HostReference[], by: 1 | -1) => void
}

/**
 * A module that the [loader](./load.mjs) loaded: its exports, its host,
 * and what a trap of it reads as, which a caller passes what its own call
 * of an export threw through: in a debug build, its site's text
 * ([host-contract.md R8](../../../../doc/sasha-gil/ir/host-contract.md#5-rules)).
 */
export type Loaded<H> = {
    readonly exports: WebAssembly.Exports
    readonly host: H
    readonly trapped: (e: unknown) => unknown
}
