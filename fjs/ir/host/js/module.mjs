/**
 * A host for the `fjs:l0` imports that counts every value, so that a
 * misplaced `dup` or `drop` shows: the [L0 view's imports](../../l0/host/module.f.js)
 * over cells that it holds, each a value and a count. Every `i64` that
 * crosses the ABI is a NaN box
 * ([runtime-in-ir.md](../../../../doc/sasha-gil/ir/runtime-in-ir.md)
 * checkpoint 4e): a number, `undefined`, `null` or a boolean is its own
 * bits, and a reference packs a cell index in a dyn-ref box.
 *
 * - **A short bigint is a scalar box**
 *   ([bigint.md, choice 1](../../../../doc/sasha-gil/ir/bigint.md#1-a-short-bigints-box)):
 *   a bigint whose magnitude is below `2^51` is made as one, and a short
 *   bigint is read, kept and dropped as a number is, where it enters the
 *   program from the host (`own`). `make_bigint` makes a cell of words in
 *   the memory, of NaNVM's canonical form alone, and NaNVM's rows answer
 *   cells (`made`), as NaNVM's `.wasm` does, so a program's own
 *   conversion of a NaNVM bigint to short runs here too.
 * - **A cell holds a counted value.** Long strings, long bigints, arrays,
 *   objects and functions live in cells. A handle in a dyn-ref box names
 *   a cell by its index. A handle that names no cell throws, and so does
 *   one whose cell a `drop` freed.
 * - **Short strings are scalar boxes**
 *   ([short-strings.md](../../../../doc/sasha-gil/ir/short-strings.md)
 *   S2): the host **accepts** every well-formed Sergey short-string tag
 *   in `read` / `kind` / `dup` / `drop` (pass-through bits, like a
 *   number). **Emission** is per String-manifest policy: this host
 *   defaults to A (`emitA`, always dyn-ref) as the control; pass
 *   `emitB` (`shortWhenEnabled` + v1 tags) to pack when a concrete tag
 *   fits. NaNVM defaults to B after the S4 decision gate.
 * - **`dup` and `drop` count references.** On a dyn-ref they add or take
 *   one from its cell; on a scalar box they leave the bits alone. `Ref`'s
 *   `dup_ref` / `drop_ref` / `kind_ref` / `same_ref` do the same over
 *   bits that must be a live reference.
 * - **A copy value is not counted.** Any names `undefined`, `null`,
 *   `boolean` and `number` as its copy variants: `from_f64` and
 *   `from_bool` answer immediates, and a `dup` or a `drop` of one is a
 *   no-op. A short-string box is the same for counting.
 * - **What a constant holds is kept.** Any's `undefined`, `null`, `true`
 *   and `false` are their NaN boxes, as immutable globals. `keep` keeps
 *   every cell alive at its count. `live` then tells what a call
 *   changed: a cell that is not kept and is alive, and a kept one at
 *   another count, `0` where it was freed.
 * - **A builder is a handle of its own**, an `i32` that names an array or
 *   an object that is not sealed yet
 *   ([L0 design §8](../../../../doc/sasha-gil/wasm/l0-design.md#8-containers-a-builder-handle-then-seal)):
 *   `begin_array(n)` begins one of `n` items and `begin_object(n)` one of
 *   `n` properties, `push` or `push_property` takes over a box as its next
 *   item or property (and the key, a string), a count of it that a `drop`
 *   would take away, `push_all` borrows a box of an array and adds each
 *   of its items, and `seal` ends the builder and makes a box of the
 *   array or the object, which the caller owns
 *   ([§9](../../../../doc/sasha-gil/wasm/l0-design.md#9-objects-the-runtime-keeps-keys-unique-and-ordered):
 *   a repeated key keeps its first position and its last value). A push
 *   or a `push_all` past `n` items, a seal of fewer, and a handle of no builder, or of one
 *   that is sealed, throw. `builders` tells which are not sealed.
 * - **`call` invokes an existing function value**
 *   ([L0 design §12](../../../../doc/sasha-gil/wasm/l0-design.md#12-functions-a-code-index-a-frame-a-length-and-a-text)):
 *   it borrows a box that holds a JavaScript function and a box that
 *   holds a sealed array of arguments, applies the function to those
 *   arguments, and answers a new box of the result. A throw from the
 *   function keeps its value as `throw` does and traps. A value that is
 *   not a function, or arguments that are not an array, trap as misuse.
 * - **`make_function` makes a JavaScript function of the module's code**
 *   ([slice 11b](../../todo/slices.md#decisions-for-slice-11-2026-11-20)):
 *   it takes over a box of a sealed frame array and a box of a text, a
 *   string or `undefined`, and makes a box of a function whose `length`
 *   is the one given. A call of the function, from `call` or from
 *   JavaScript, makes a box of the function itself and one of its
 *   arguments array, calls the code at its index in the table that the
 *   host makes, with both borrowed, and frees them after. A throw of the code keeps its value, so the
 *   function throws that value, which `call` keeps again. `frame(self, i)`
 *   makes a box of item `i` of the frame, and `text` answers the text
 *   given. A frame that is not an array, a text that is not a string, a
 *   `frame` of a function that `make_function` did not make, or past its
 *   frame, and a call of an index that holds no code, throw.
 * - **A throw keeps its value**
 *   ([L0 design §13](../../../../doc/sasha-gil/wasm/l0-design.md#13-errors-a-throw-traps)):
 *   `throw` takes over a box, as `push` does, keeps its value and
 *   returns, so that the `unreachable` after its call traps. The host then
 *   asks `has_thrown`, and `thrown` makes a box of the value, which the
 *   caller owns. `fail` keeps a value the same way without a box, for a
 *   FunctionalScript throw that a native import rethrows after recording
 *   it. `recover` frees what the frames that the trap abandoned held: each
 *   cell that is not kept, each kept one counted more than it was kept at,
 *   back to that count, and each builder that is not sealed, and it forgets
 *   a value that no one asked for. It answers the cells that it freed,
 *   each with the counts it took away, so a proof tells a throw that left
 *   nothing behind. It cannot give back a count that a module took away
 *   from a cell that it borrowed, so `live` still shows one.
 * - **The host makes the memory**, as a loader does
 *   ([L0 design §5](../../../../doc/sasha-gil/wasm/l0-design.md#5-memory-and-table-made-by-the-loader-imported-by-both-modules)):
 *   the region of a module's data segments starts at `data_base`, past
 *   bytes that the host keeps for itself, and holds as many bytes as the
 *   module's `fjs.layout` asks for. It makes the table too, of as many
 *   entries as the layout asks for, which the module fills from
 *   `table_base`, `0`. `make_string(ptr, len)` makes a box of
 *   the string of the `len` UTF-16 units at `ptr`, the low byte of each
 *   first, and throws where they reach past the memory.
 *
 * Counting is state, and a WebAssembly import has nowhere else to keep it,
 * so this is a host boundary in plain JavaScript beside the
 * FunctionalScript of the view
 * ([fjs/AGENTS.md §3.1](../../../../AGENTS.md#31-immutability-and-purity)).
 *
 * @module
 *
 * @import { Admitted, ArgsReaders, Counting, HostReference, IrFunctions, Scope, ShortBits, StringEmit } from '../../l0/host/types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 */

import { emitA, emitB, enabledTagsOf, isShort, maxEnabledLen, packEnabled, unpack } from '../../runtime/string/short.f.js'
import { kind as valueKind } from '../../../wasm/runtime/l0/module.f.js'
import { view } from '../../l0/host/module.f.js'
import { limbsMost } from '../../runtime/bigint/module.f.js'
import { error } from '../../../wasm/runtime/l1/error/module.f.js'
import { DYN_REF, FALSE, KIND, NAN, NULL, STATIC_STRING, TRUE, UNDEFINED, isNumberBits, isRefBits, isShortBigintBits, shortBigintBits, shortBigintOf } from '../../runtime/box/module.f.js'
import { IR_ARRAY, IR_OBJECT } from '../../runtime/containers/module.f.js'

export { emitA, emitB }

/**
 * Whether `v` is a plain object that Containers may seal, not an array.
 *
 * @type {(v: unknown) => boolean}
 */
export const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Whether bits are an array of the IR heap (`IR_ARRAY` kind). @type {(b: bigint) => boolean} */
export const isIrArrayBits = b => isRefBits(b) && (BigInt.asUintN(64, b) & KIND) === (IR_ARRAY & KIND)

/**
 * The readers of an IR value that a program exports, `any.length` and
 * Any's value readers (no-Rust 7c1), or `null` where it exports one not:
 * a program that holds no containers of the IR heap.
 *
 * @type {(exports: WebAssembly.Exports) => ArgsReaders | null}
 */
export const argsReadersOf = exports => {
    const length = exports['any.length']
    const has_thrown = exports['heap.has_thrown']
    const take_thrown = exports['heap.take_thrown']
    const thrown = typeof has_thrown === 'function' && typeof take_thrown === 'function'
        ? { has_thrown, take_thrown }
        : null
    const bracket = bracketOf(exports)
    /** @type {readonly string[]} */
    const valueNames = ['host_kind', 'host_units', 'host_units_length', 'host_raw_item', 'host_raw_key', 'host_big_count', 'host_big_sign', 'host_big_limbs', 'forget']
    return typeof length === 'function' && valueNames.every(k => typeof exports[`any.${k}`] === 'function')
        ? /** @type {ArgsReaders} */ (/** @type {unknown} */ ({ length, thrown, bracket, values: Object.fromEntries(valueNames.map(k => [k, exports[`any.${k}`]])) }))
        : null
}

/**
 * Whether bits are a value of the IR's own (no-Rust 7c1): a static string,
 * or a reference of the IR heap (a string, a bigint, an array, an object or
 * a function), which the host reads through the program's readers.
 *
 * @type {(b: bigint) => boolean}
 */
export const isIrValueBits = b => {
    const x = BigInt.asUintN(64, b)
    if ((x & 0xFFFF_FFFF_0000_0007n) === STATIC_STRING) { return true }
    if (!isRefBits(b)) { return false }
    const k = (x & KIND) >> 48n
    return k >= 9n && k <= 13n
}

/** Whether bits are a function of the IR heap (`IR_FUNCTION`'s nibble, 13). @type {(b: bigint) => boolean} */
export const isIrFunctionBits = b => isRefBits(b) && ((BigInt.asUintN(64, b) & KIND) >> 48n) === 13n

/**
 * The state of each JavaScript function that stands for a function of the
 * IR heap: its bits, the scope that it borrows it in or the root entry that
 * keeps it, and the calls it makes.
 *
 * @type {WeakMap<Function, { readonly bits: bigint, readonly scope: Scope | null, handle: number | null, readonly fns: IrFunctions, readonly answers: Scope }>}
 */
const irFunctions = new WeakMap()

/**
 * The JavaScript function that calls the IR's function `bits`: borrowed in
 * `scope`, or kept by the root entry `handle`. A call admits its arguments
 * as one rooted IR array, roots a borrowed function for the call, calls
 * `any.host_call` (an entry that brackets the Heap), reads the result and
 * gives everything back; past its scope, or after `release`, a call is
 * refused.
 *
 * A function of the IR's in a result is borrowed in `answers`: the scope
 * of the function, or, for a kept one, a scope of its own that its
 * `release` ends (no-Rust 7e5).
 *
 * @type {(fns: IrFunctions, bits: bigint, scope: Scope | null, handle: number | null, answers?: Scope | null) => (...xs: unknown[]) => unknown}
 */
const irFunction = (fns, bits, scope, handle, answers = scope) => {
    /** @type {(...xs: unknown[]) => unknown} */
    const f = (...xs) => {
        const s = /** @type {NonNullable<ReturnType<typeof irFunctions.get>>} */ (irFunctions.get(f))
        if (s.scope === null && s.handle === null) { throw 'fjs:l0 host: a call of an IR function after its release' }
        if (s.scope !== null && !s.scope.live) { throw 'fjs:l0 host: a call of an IR function past its borrow: keep it while it is borrowed' }
        const args = fns.args(xs)
        // a recount at the call's `enter` keeps what the root table holds: the function, while it is borrowed
        const held = s.handle === null ? fns.root(fns.dup(bits)) : null
        try {
            return entered(fns.bracket, () => {
                const r = fns.call(bits, args.box)
                // a function of the IR's in the result is borrowed as long as this function is (no-Rust 7e5): the
                // result stays held until the scope of its answers ends
                /** @type {Map<bigint, unknown>} */
                const memo = new Map()
                let heldResult = false
                try {
                    const got = fns.read(r, memo, s.answers)
                    if (isRefBits(r) && [...memo.values()].some(isIrFunction)) {
                        // the host's own values that it reaches are pinned with it, so the host's recover
                        // leaves them while the function in it may still be called (Codex P1 on #4552)
                        const pinned = fns.reached(r)
                        fns.pin(pinned, 1)
                        s.answers.holds.push({ handle: fns.hold(r), pinned })
                        heldResult = true
                    }
                    return got
                } finally { if (!heldResult) { fns.forget(r) } }
            }, fns.caught)
        } finally {
            fns.forget(fns.unroot(/** @type {number} */ (args.handle)))
            if (held !== null) { fns.forget(fns.unroot(held)) }
        }
    }
    Object.defineProperty(f, 'length', { value: fns.length(bits) })
    irFunctions.set(f, { bits, scope, handle, fns, answers: answers ?? { live: true, holds: [] } })
    return f
}

/**
 * Ends `scope`: what the host borrows in it is refused from now on, and
 * each result that it holds for a function in it is given back, with the
 * pins of the host's values that the result reaches (no-Rust 7e5).
 *
 * @type {(fns: IrFunctions | null, scope: Scope) => void}
 */
export const endScope = (fns, scope) => {
    scope.live = false
    const { holds } = scope
    while (holds.length > 0) {
        const { handle, pinned } = /** @type {Scope['holds'][number]} */ (holds.pop())
        if (fns !== null) {
            fns.forget(fns.unroot(handle))
            fns.pin(pinned, -1)
        }
    }
}

/** A function of the IR heap that the host borrows in `scope`. @type {(fns: IrFunctions, bits: bigint, scope: Scope) => (...xs: unknown[]) => unknown} */
const borrowedFunction = (fns, bits, scope) => irFunction(fns, bits, scope, null)

/** Whether `f` is a function of the IR's that the host reads, borrowed or kept (no-Rust 7c2b). @type {(f: unknown) => boolean} */
export const isIrFunction = f => typeof f === 'function' && irFunctions.has(/** @type {(...xs: unknown[]) => unknown} */ (f))

/**
 * The function of the IR heap that `f` borrows, kept past its borrow by a
 * root entry of the Heap (no-Rust 7c2b, host-boundary-inventory.md D4 a):
 * a new JavaScript function, whose `release` gives the entry back, once; a
 * call after it is refused. Refused for a value that is no such function,
 * and for one whose borrow has ended.
 *
 * @type {(f: unknown) => ((...xs: unknown[]) => unknown) & { readonly release: () => void }}
 */
export const keepFunction = f => {
    const s = typeof f === 'function' ? irFunctions.get(f) : undefined
    if (s === undefined) { throw 'fjs:l0 host: keep of a value that is no function of the IR' }
    if (s.scope !== null ? !s.scope.live : s.handle === null) { throw 'fjs:l0 host: keep of an IR function past its borrow' }
    // a root that no open call owns: kept inside a host callee that then throws, it outlives that call's recover
    const handle = s.fns.hold(s.fns.dup(s.bits))
    // the host's own values that its frame reaches are kept with it, so the host's recover leaves them (Codex P1 on
    // #4515); the frame does not change, so its release gives back the same ones
    const pinned = s.fns.reached(s.bits)
    s.fns.pin(pinned, 1)
    const kept = irFunction(s.fns, s.bits, null, handle)
    /** @type {() => void} */
    const release = () => {
        const k = /** @type {NonNullable<ReturnType<typeof irFunctions.get>>} */ (irFunctions.get(kept))
        if (k.handle === null) { throw 'fjs:l0 host: a release of an IR function after its release' }
        const h = k.handle
        k.handle = null
        endScope(s.fns, k.answers)
        s.fns.pin(pinned, -1)
        s.fns.forget(s.fns.unroot(h))
    }
    return Object.assign(kept, { release })
}

/**
 * The bits of the IR's function that `v` stands for, a new owner of them,
 * where `v` is one that `fns`'s program made and may still be called, or
 * `null`: so a function of the IR's that the host hands back is the same
 * function.
 *
 * @type {(fns: IrFunctions | null, v: unknown) => bigint | null}
 */
export const irFunctionOwner = (fns, v) => fns === null ? null : irFunctionOwnerIn(fns.exports, v)

/**
 * {@link irFunctionOwner} of a function that the program of `exports` made.
 *
 * @type {(exports: WebAssembly.Exports, v: unknown) => bigint | null}
 */
const irFunctionOwnerIn = (exports, v) => {
    const s = typeof v === 'function' ? irFunctions.get(v) : undefined
    if (s === undefined || s.fns.exports !== exports) { return null }
    const fns = s.fns
    if (s.scope !== null ? !s.scope.live : s.handle === null) { throw 'fjs:l0 host: an IR function handed back past its borrow' }
    return fns.dup(s.bits)
}


/**
 * The host's calls of functions of the IR heap, where the program exports
 * `any.host_call` and what admission needs, or `null`. `own` and `drop` are
 * the host's, `read` reads a call's result (where a function of the IR's
 * in it is borrowed in the scope given, no-Rust 7e5), `caught` the value
 * that a trapped call threw, and `pin` raises or lowers the count at which
 * the host keeps each of its values that a kept function reaches (Codex
 * P1 on #4515).
 *
 * @type {(exports: WebAssembly.Exports, readers: ArgsReaders, own: (v: unknown) => bigint, drop: (b: bigint) => void, memory: WebAssembly.Memory, read: IrFunctions['read'], caught: (e: unknown) => unknown, pin?: IrFunctions['pin'], short?: ShortBits | null) => IrFunctions | null}
 */
export const irFunctionsOf = (exports, readers, own, drop, memory, read, caught, pin = () => {}, short = null) => {
    const call = exportOf(exports, 'any', 'host_call')
    const root = exportOf(exports, 'heap', 'root')
    const unroot = exportOf(exports, 'heap', 'unroot')
    const hold = exportOf(exports, 'heap', 'hold')
    const dup = exportOf(exports, 'any', 'host_dup')
    const forget = exportOf(exports, 'any', 'forget')
    const length = exportOf(exports, 'any', 'function_length')
    const frameLength = exportOf(exports, 'any', 'host_frame_length')
    const frameItem = exportOf(exports, 'any', 'host_frame_item')
    if (frameLength === undefined || frameItem === undefined) { return null }
    if (call === undefined || root === undefined || hold === undefined || unroot === undefined || dup === undefined || forget === undefined || length === undefined) { return null }
    /** @type {IrFunctions | null} */
    let fns = null
    /** @type {(v: unknown) => bigint | null} */
    let borrowedNow = () => null
    const admit = deepAdmitOf(exports, own, drop, memory, v => irFunctionOwner(fns, v) ?? borrowedNow(v), short)
    if (admit === null) { return null }
    const rooted = /** @type {(b: bigint) => number} */ (root)
    fns = {
        exports,
        readers,
        bracket: bracketOf(exports),
        call: /** @type {(f: bigint, args: bigint) => bigint} */ (call),
        root: rooted,
        hold: /** @type {(b: bigint) => number} */ (hold),
        unroot: /** @type {(h: number) => bigint} */ (unroot),
        dup: /** @type {(b: bigint) => bigint} */ (dup),
        forget: /** @type {(b: bigint) => unknown} */ (forget),
        length: /** @type {(f: bigint) => number} */ (length),
        // the arguments as one IR array, admitted in one pass and rooted for the call
        args: xs => {
            const [box] = admit([xs])
            try {
                return { box, handle: rooted(box) }
            } catch (e) {
                /** @type {(b: bigint) => unknown} */ (forget)(box)
                throw e
            }
        },
        // `borrowed` answers a new owner of a container of the IR's that the host read and still borrows
        admit: (v, borrowed = () => null) => {
            borrowedNow = borrowed
            try { return admit([v])[0] } finally { borrowedNow = () => null }
        },
        read,
        caught,
        reached: b => reachedOf(readers, /** @type {(f: bigint) => number} */ (frameLength), /** @type {(f: bigint, i: number) => bigint} */ (frameItem))(b),
        pin,
    }
    return fns
}

/**
 * The references to the host's own values that the IR value `b0` reaches:
 * through the items of its arrays, the values of its objects and the
 * frames of its functions, each block of the IR heap walked once, each
 * reference named by the block that holds it and its slot (no-Rust 7c2b,
 * Codex P1 and P2 on #4515).
 *
 * @type {(readers: ArgsReaders, frameLength: (f: bigint) => number, frameItem: (f: bigint, i: number) => bigint) => (b0: bigint) => readonly HostReference[]}
 */
const reachedOf = (readers, frameLength, frameItem) => b0 => {
    const r = readers.values
    /** @type {HostReference[]} */
    const out = []
    /** @type {Set<bigint>} */
    const seen = new Set()
    /** Walks a new owner `h` of the item `at` of `holder`, then forgets it. @type {(h: bigint, holder: bigint, at: number) => void} */
    const item = (h, holder, at) => {
        try { walk(h, holder, at) } finally { r.forget(h) }
    }
    /** @type {(b: bigint, holder: bigint, at: number) => void} */
    const walk = (b, holder, at) => {
        if (!isRefBits(b)) { return }
        if (!isIrValueBits(b)) {
            out.push({ holder, at, cell: b })
            return
        }
        const key = BigInt.asUintN(64, b)
        if (seen.has(key)) { return }
        seen.add(key)
        if (isIrFunctionBits(b)) {
            const len = frameLength(b)
            for (let i = 0; i < len; i += 1) { item(frameItem(b, i), key, i) }
            return
        }
        const kind = r.host_kind(b)
        if (kind === 2 || kind === 3) {
            const len = readers.length(b)
            for (let i = 0; i < len; i += 1) { item(r.host_raw_item(b, i), key, i) }
        }
    }
    walk(b0, -1n, 0)
    return out
}

/**
 * Records in `cells`, with `null`, each array, object or function that the
 * host's own container `v` holds at any depth and that `cells` does not
 * know yet: they live in no cell of their own, and stay the host's values.
 *
 * @type {(v: object, cells: Map<unknown, bigint | null>) => void}
 */
const hostWithin = (v, cells) => {
    if (typeof v === 'function') { return }
    for (const x of Object.values(v)) {
        if ((typeof x === 'object' || typeof x === 'function') && x !== null && !cells.has(x)) {
            cells.set(x, null)
            hostWithin(x, cells)
        }
    }
}

/**
 * The value of the IR's `b`, which the host borrows (no-Rust 7c1,
 * host-boundary-inventory.md D1 B and D2): read through the program's
 * readers, a string's units from `memory`, an array's items and an object's
 * properties one by one, each a new owner that the host forgets once read,
 * a long bigint's limbs in place, and a function of the IR heap as a
 * borrowed JavaScript function where the host calls them (`fns`); any
 * other value of the IR's is misuse (S2: nothing crosses into the host's
 * form). Bits of no value of the IR's the host reads with `read` alone. One read keeps a memo of the arrays and
 * objects that it read, by their bits, so an IR value that a result, or a
 * call's arguments, hold twice is one host value (`a === a` holds across
 * the boundary); a caller that reads several values as one passes the same
 * `memo` to each.
 *
 * Where the host calls functions of the IR heap itself (`fns`), each one
 * read is a JavaScript function that borrows it while `scope` is live: the
 * host keeps it past that with {@link keepFunction}. `cells` learns, for
 * each array, object or function of the host's own that the value holds at
 * any depth, its bits (no-Rust 7e5, Codex P2 on #4549), so a callee that
 * answers one answers that same value. A container or function that a
 * host's own container holds has no bits of its own: `cells` learns it
 * with `null`, and a callee that answers it gets a new owner of that same
 * value (Codex P2 on #4549, second round). `functions` keeps the function
 * that each function of the IR's read as, `memo` by default; a holder that
 * reads one value again passes its own, so that a function reads as the
 * same one each time.
 *
 * @type {(readers: ArgsReaders | null, memory: () => ArrayBuffer, read: (h: bigint) => unknown, drop: (h: bigint) => void, fns?: IrFunctions | null) => (b: bigint, memo?: Map<bigint, unknown>, scope?: Scope, cells?: Map<unknown, bigint | null>, functions?: Map<bigint, unknown>) => unknown}
 */
export const irReader = (readers, memory, read, drop, fns = null) => (b0, memo = new Map(), scope = { live: true, holds: [] }, cells = new Map(), functions = memo) => {
    /** @type {(b: bigint) => unknown} */
    const value = b => {
        if (!isIrValueBits(b)) {
            const v = read(b)
            if (isRefBits(b) && (typeof v === 'object' || typeof v === 'function') && v !== null) {
                cells.set(v, b)
                hostWithin(v, cells)
            }
            return v
        }
        if (readers === null) { throw 'fjs:l0 host: read of a value of the IR before bind' }
        const r = readers.values
        // a function of the IR heap, where the host calls one itself: borrowed while `scope` is (no-Rust 7c2b, D4)
        if (fns !== null && isIrFunctionBits(b)) {
            const fkey = BigInt.asUintN(64, b)
            if (functions.has(fkey)) { return functions.get(fkey) }
            const f = borrowedFunction(fns, b, scope)
            functions.set(fkey, f)
            return f
        }
        /** @type {(h: bigint) => unknown} */
        const owned = h => {
            try { return value(h) } finally { r.forget(h) }
        }
        const kind = r.host_kind(b)
        const key = BigInt.asUintN(64, b)
        if ((kind === 2 || kind === 3) && memo.has(key)) { return memo.get(key) }
        switch (kind) {
            case 1: {
                const ptr = r.host_units(b) >>> 0
                const len = r.host_units_length(b) >>> 0
                const bytes = new DataView(memory())
                if (ptr < 0 || ptr + 2 * len > bytes.byteLength) { throw 'fjs:l0 host: units past the memory' }
                let out = ''
                for (let k = 0; k < len; k += 0x1000) {
                    out += String.fromCharCode(...Array.from({ length: Math.min(0x1000, len - k) }, (_, j) => bytes.getUint16(ptr + 2 * (k + j), true)))
                }
                return out
            }
            case 2: {
                const len = /** @type {ArgsReaders} */ (readers).length(b)
                /** @type {unknown[]} */
                const items = []
                memo.set(key, items)
                for (let i = 0; i < len; i += 1) { items.push(owned(r.host_raw_item(b, i))) }
                return items
            }
            case 3: {
                const len = /** @type {ArgsReaders} */ (readers).length(b)
                /** @type {StringMap<unknown>} */
                const o = {}
                memo.set(key, o)
                for (let i = 0; i < len; i += 1) {
                    const k = /** @type {string} */ (owned(r.host_raw_key(b, i)))
                    // defined, not assigned, so a key such as `__proto__` is a property as `Object.fromEntries` makes one
                    Object.defineProperty(o, k, { value: owned(r.host_raw_item(b, i)), enumerable: true, writable: true, configurable: true })
                }
                return o
            }
            case 5: {
                // a long bigint of the IR heap: its 32-bit limbs, low first, read in place (no-Rust 7e5)
                const count = r.host_big_count(b) >>> 0
                const ptr = r.host_big_limbs(b) >>> 0
                const bytes = new DataView(memory())
                if (ptr + 4 * count > bytes.byteLength) { throw 'fjs:l0 host: limbs past the memory' }
                // hexadecimal digits, high limb first, so the host makes the magnitude in one step
                let hex = '0x0'
                for (let k = count - 1; k >= 0; k -= 1) { hex += bytes.getUint32(ptr + 4 * k, true).toString(16).padStart(8, '0') }
                const m = BigInt(hex)
                return r.host_big_sign(b) === 1 ? -m : m
            }
            case 0: return read(b)
            default: throw 'fjs:l0 host: a value of the IR that the host does not read'
        }
    }
    return value(b0)
}

/**
 * The program's Heap `depth` and `recover_to`, which a host needs to give
 * up what a trapped entry abandoned (no-Rust L3), or `null` where it
 * exports either not. Found apart from the readers of IR arrays, since a
 * program that holds no containers brackets its Heap too.
 *
 * @type {(exports: WebAssembly.Exports) => NonNullable<ArgsReaders['bracket']> | null}
 */
export const bracketOf = exports => {
    const depth = exports['heap.depth']
    const recover_to = exports['heap.recover_to']
    return typeof depth === 'function' && typeof recover_to === 'function'
        ? /** @type {NonNullable<ArgsReaders['bracket']>} */ (/** @type {unknown} */ ({ depth, recover_to }))
        : null
}

/**
 * Calls `f`, an entry of the program that brackets itself with the Heap's
 * `enter` and `leave` (no-Rust L3, host-boundary-inventory.md D10 c), and
 * where `f` throws past an entry that it opened, gives up what the call
 * abandoned with the Heap's `recover_to` of the depth before it, after
 * `caught` reads what was thrown, and throws what `caught` answers.
 *
 * @type {<T>(bracket: ArgsReaders['bracket'], f: () => T, caught: (e: unknown) => unknown) => T}
 */
export const entered = (bracket, f, caught) => {
    const d = bracket === null ? 0 : bracket.depth()
    try {
        return f()
    } catch (e) {
        const v = caught(e)
        if (bracket !== null && bracket.depth() > d) { bracket.recover_to(d) }
        throw v
    }
}

/**
 * Whether `v`, a value that the host read, holds a function at any depth:
 * a value read from the IR heap is acyclic by construction.
 *
 * @type {(v: unknown) => boolean}
 */
const reachesFunction = v => typeof v === 'function'
    || (typeof v === 'object' && v !== null && Object.values(v).some(reachesFunction))

/**
 * The program's pending throw, where one waits in its Heap (no-Rust 7b3,
 * host-boundary-inventory.md D6): its owner taken from the Heap, the IR's
 * value as it is, which the caller owns (S2: no crossing), or `null`.
 *
 * @type {(readers: ArgsReaders | null) => bigint | null}
 */
export const takeIrThrown = readers => {
    const t = readers?.thrown ?? null
    return t === null || t.has_thrown() === 0 ? null : t.take_thrown()
}

/** Whether the program has a pending throw in its Heap. @type {(readers: ArgsReaders | null) => boolean} */
export const hasIrThrown = readers => {
    const t = readers?.thrown ?? null
    return t !== null && t.has_thrown() !== 0
}

/**
 * The items of the IR array `args`, which the host borrows for a call
 * (host-boundary-inventory.md D1 B, D2): each a new owner from
 * `any.host_raw_item`, read as it is and forgotten.
 * `cells` learns, for each array, object or function of the host's own
 * that an item holds at any depth, its bits (no-Rust 7e5).
 *
 * @type {(readers: ArgsReaders | null, read: (h: bigint, memo?: Map<bigint, unknown>, scope?: Scope, cells?: Map<unknown, bigint | null>) => unknown, args: bigint, scope?: Scope, memo?: Map<bigint, unknown>, cells?: Map<unknown, bigint | null>) => unknown[]}
 */
export const irArgs = (readers, read, args, scope = { live: true, holds: [] }, memo = new Map(), cells = new Map()) => {
    if (readers === null) { throw 'fjs:l0 host: call of an IR arguments array before bind' }
    const len = readers.length(args)
    /** @type {unknown[]} */
    const items = []
    for (let i = 0; i < len; i += 1) {
        const h = readers.values.host_raw_item(args, i)
        try { items.push(read(h, memo, scope, cells)) } finally { readers.values.forget(h) }
    }
    return items
}

/** Whether bits are an object of the IR heap (`IR_OBJECT` kind). @type {(b: bigint) => boolean} */
export const isIrObjectBits = b => isRefBits(b) && (BigInt.asUintN(64, b) & KIND) === (IR_OBJECT & KIND)

/**
 * The program's export `name`, as a program that links a module exports it
 * (`any.name`, `heap.name`) or as the module alone does (`name`), or
 * `undefined` where it is none or no function.
 *
 * @type {(exports: WebAssembly.Exports, module: string, name: string) => unknown}
 */
export const exportOf = (exports, module, name) => {
    const f = exports[`${module}.${name}`] ?? exports[name]
    return typeof f === 'function' ? f : undefined
}

/**
 * The host's deep copy of its values into the IR heap (no-Rust 7c2,
 * host-boundary-inventory.md D3 and D9), where the program exports Any's
 * builders: a string that is not short is a new string of the IR heap,
 * whose units the host writes into `memory`; an array and a plain object
 * are built with Any's `array_*` and `object_*`, each item admitted the
 * same way; a long bigint is a new one of the IR heap whose limbs the host
 * writes (no-Rust 7e5); any other value, such as a function, is the host's
 * own, as `own` makes it. One pass, one call of the answer, keeps a
 * memo of the arrays and objects it admitted, so the same host value is the
 * same IR value (`f(o, o)` sees `o === o`), each place a new owner; a value
 * that holds itself is refused, and a refused pass gives back every owner
 * that it made before it throws. `null` where the program exports no
 * builders.
 *
 * A function of the IR's that the host hands back is its own bits again
 * (`ownIr`, no-Rust 7c2b). Where the host passes `short`, a string or a
 * bigint that a box of its own holds is its bits, and one that does not is
 * built in the IR heap with no cell of the host's made first (S3); without
 * it, `own` makes one to learn which, and drops it.
 *
 * @type {(exports: WebAssembly.Exports, own: (value: unknown) => bigint, drop: (b: bigint) => void, memory: WebAssembly.Memory | undefined, ownIr?: (v: unknown) => bigint | null, short?: ShortBits | null) => ((values: readonly unknown[]) => readonly bigint[]) | null}
 */
export const deepAdmitOf = (exports, own, drop, memory, ownIr = () => null, short = null) => {
    const names = ['host_string', 'host_units', 'host_dup', 'array_begin', 'array_push', 'array_seal', 'object_begin', 'object_push', 'object_seal', 'forget']
    const fs = names.map(k => exportOf(exports, 'any', k))
    if (memory === undefined || fs.some(f => f === undefined)) { return null }
    const [string, units, dup, arrayBegin, arrayPush, arraySeal, objectBegin, objectPush, objectSeal, forget] =
        /** @type {((...xs: readonly (bigint | number)[]) => bigint)[]} */ (fs)
    /** @type {readonly string[]} */
    const bigNames = ['big_alloc', 'host_big_limbs', 'big_finish']
    const bs = bigNames.map(k => exportOf(exports, 'any', k))
    const [bigAlloc, bigLimbs, bigFinish] = /** @type {((...xs: readonly (bigint | number)[]) => bigint)[]} */ (bs)
    /**
     * A long bigint as a new one of the IR heap (no-Rust 7e5): a block of its
     * 32-bit limbs, which the host writes low first, made a value by Any's
     * `big_finish`. Past NaNVM's limit of `2^14` words it is refused, as the
     * IR refuses a result past it (D5). Where the program exports none of
     * these, it is the host's own.
     *
     * @type {(v: bigint) => bigint}
     */
    const big = v => {
        if (short !== null) {
            const bits = short(v)
            if (bits !== null) { return bits }
            if (bs.some(f => f === undefined)) { return own(v) }
        } else {
            const b = own(v)
            if (!isRefBits(b) || bs.some(f => f === undefined)) { return b }
            drop(b)
        }
        const m = v < 0n ? -v : v
        const hex = m.toString(16)
        const count = Math.ceil(hex.length / 8)
        if (count > limbsMost) { throw error.bigintTooLarge }
        const out = bigAlloc(count)
        const ptr = Number(bigLimbs(out)) >>> 0
        const bytes = new DataView(/** @type {WebAssembly.Memory} */ (memory).buffer)
        for (let k = 0; k < count; k += 1) {
            const end = hex.length - 8 * k
            bytes.setUint32(ptr + 4 * k, parseInt(hex.slice(Math.max(0, end - 8), end), 16), true)
        }
        return bigFinish(out, v < 0n ? 1 : 0, count)
    }
    /** @type {(v: string) => bigint} */
    const text = v => {
        if (short !== null) {
            const bits = short(v)
            if (bits !== null) { return bits }
        } else {
            const b = own(v)
            if (!isRefBits(b)) { return b }
            drop(b)
        }
        const s = string(v.length)
        const ptr = Number(units(s)) >>> 0
        const bytes = new DataView(memory.buffer)
        for (let k = 0; k < v.length; k += 1) { bytes.setUint16(ptr + 2 * k, v.charCodeAt(k), true) }
        return s
    }
    return values => {
        /** The arrays and objects of this pass: each one's IR value, or `null` while it is built. @type {Map<object, bigint | null>} */
        const memo = new Map()
        /** @type {(v: unknown) => bigint} */
        const value = v => {
            if (typeof v === 'string') { return text(v) }
            if (typeof v === 'bigint') { return big(v) }
            const ir = ownIr(v)
            if (ir !== null) { return ir }
            if (!Array.isArray(v) && !plainObject(v)) { return own(v) }
            const o = /** @type {object} */ (v)
            const seen = memo.get(o)
            if (seen === null) { throw 'fjs:l0 host: admission of a value that holds itself' }
            if (seen !== undefined) { return dup(seen) }
            memo.set(o, null)
            /** @type {bigint} */
            let box
            if (Array.isArray(v)) {
                let b = arrayBegin(v.length)
                try {
                    for (const x of v) { b = arrayPush(b, value(x)) }
                } catch (e) {
                    // a refused item: what the builder holds is given back with it
                    forget(b)
                    throw e
                }
                box = arraySeal(b)
            } else {
                const entries = Object.entries(/** @type {object} */ (v))
                let b = objectBegin(entries.length)
                try {
                    for (const [k, x] of entries) {
                        const key = text(k)
                        /** @type {bigint} */
                        let item
                        try {
                            item = value(x)
                        } catch (e) {
                            forget(key)
                            throw e
                        }
                        b = objectPush(b, key, item)
                    }
                } catch (e) {
                    forget(b)
                    throw e
                }
                box = objectSeal(b)
            }
            memo.set(o, box)
            return box
        }
        /** The values of this pass admitted so far, each given back where a later one is refused. @type {bigint[]} */
        const done = []
        try {
            for (const v of values) { done.push(value(v)) }
        } catch (e) {
            for (const b of done) { forget(b) }
            throw e
        }
        return done
    }
}

/**
 * The values `values` admitted for a program that holds objects in the IR
 * heap, in one pass of `deepAdmitOf` where the program exports Any's
 * builders and the host passes its memory, or else each plain object copied
 * with `any.ir_object` (or `ir_object` on a standalone Any module), so
 * `find` / `item` stay on the IR path
 * ([containers.md, OQ1](../../../../doc/sasha-gil/ir/containers.md#open-questions)).
 * Each value of the IR's goes into the Heap's root table with `heap.root`,
 * so that the recount after a caught throw keeps it while the host holds it
 * ([host-held-roots.md, E1 and E2](../../../../doc/sasha-gil/ir/host-held-roots.md#51-contract-prop)).
 * Call it while no call is open: a root taken during one is that call's,
 * and its abandonment revokes it. Where the program has no `ir_object`
 * (a module that holds no containers), each value is only `own`'d, the host's own. A
 * program that has `ir_object` but no `root` is refused, as is a batch where
 * a value's `root` traps: every box the batch made is given back, the root
 * entries it took with `heap.unroot`, the IR owners it has not rooted with
 * `any.forget`, and the host's own boxes (functions) with the host's
 * `drop`.
 *
 * @type {(exports: WebAssembly.Exports, own: (value: unknown) => bigint, values: readonly unknown[], host: { readonly drop: (b: bigint) => void, readonly memory: WebAssembly.Memory | undefined, readonly short?: ShortBits }) => readonly Admitted[]}
 */
export const admitHostObjects = (exports, own, values, host) => {
    const ir = exportOf(exports, 'any', 'ir_object')
    if (ir === undefined) { return values.map(v => ({ box: own(v), handle: null })) }
    const admit = /** @type {(b: bigint) => bigint} */ (ir)
    const root = /** @type {((b: bigint) => number) | undefined} */ (exportOf(exports, 'heap', 'root'))
    if (root === undefined) { throw 'fjs:l0 host: an IR object admitted where no heap.root keeps it' }
    const deep = deepAdmitOf(exports, own, host.drop, host.memory, v => irFunctionOwnerIn(exports, v), host.short ?? null)
    const boxes = deep !== null ? deep(values) : values.map(v => plainObject(v) ? admit(own(v)) : own(v))
    /** @type {Admitted[]} */
    const admitted = []
    for (const [k, box] of boxes.entries()) {
        if (!isIrValueBits(box)) {
            admitted.push({ box, handle: null })
            continue
        }
        try {
            admitted.push({ box, handle: root(box) })
        } catch (e) {
            // a refused batch gives back every box it made: the root entries it took, the IR owners it has not
            // rooted yet, and the host's own boxes, so neither a full root table nor the host keeps what no one holds
            const forget = forgetOf(exports)
            for (const later of boxes.slice(k)) {
                if (isIrValueBits(later)) { forget(later) } else { host.drop(later) }
            }
            for (const a of admitted) { dropAdmitted(exports, host.drop, a) }
            throw e
        }
    }
    return admitted
}

/** The program's `any.forget`, which a host that holds IR objects needs. @type {(exports: WebAssembly.Exports) => (b: bigint) => void} */
const forgetOf = exports => {
    const forget = exportOf(exports, 'any', 'forget')
    if (forget === undefined) { throw 'fjs:l0 host: an IR object held where no any.forget releases it' }
    return /** @type {(b: bigint) => void} */ (forget)
}

/**
 * Release a value that `admitHostObjects` admitted, once: an IR object's
 * root entry is taken back with `heap.unroot`, which answers its owner, and
 * that owner is dropped with `any.forget`; a box of the host's own goes to
 * the host's `drop`. A second release of the same entry traps, as its
 * handle is stale, and so does one that a `recover` revoked.
 *
 * @type {(exports: WebAssembly.Exports, drop: (b: bigint) => void, a: Admitted) => void}
 */
export const dropAdmitted = (exports, drop, { box, handle }) => {
    if (handle === null) {
        if (isIrValueBits(box)) { throw 'fjs:l0 host: an IR value held with no root entry' }
        drop(box)
        return
    }
    const unroot = exportOf(exports, 'heap', 'unroot')
    if (unroot === undefined) { throw 'fjs:l0 host: a root entry held where no heap.unroot gives it back' }
    forgetOf(exports)(/** @type {(h: number) => bigint} */ (unroot)(handle))
}

/** An i64 as the WebAssembly JavaScript API passes one. @type {(b: bigint) => bigint} */
const i64 = b => BigInt.asIntN(64, b)


/**
 * UTF-16 units of a JS string (surrogate pairs stay as two units).
 *
 * @type {(s: string) => readonly number[]}
 */
const unitsOf = s => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i))

/**
 * Units of a well-formed short-string box, `'bad'` when the bits look
 * short but match no Sergey tag, or `null` when they are not in the short
 * family. A `'bad'` box must trap as not a value, never as a dyn-ref.
 *
 * @type {(b: bigint) => readonly number[] | 'bad' | null}
 */
const shortUnits = b => {
    const x = BigInt.asUintN(64, b)
    if (!isShort(x)) { return null }
    const u = unpack(x)
    return u[0] === 'ok' ? u[1] : 'bad'
}

/**
 * Whether bits are a recognized scalar: a number, one of Any's four
 * constant boxes, or a well-formed short string. NaNVM's `dup` / `drop`
 * only pass through inlines; anything else goes through `get` / `take`
 * and traps when unboxing fails.
 *
 * @type {(b: bigint) => boolean}
 */
const isScalarBits = b => {
    if (isNumberBits(b)) { return true }
    const x = BigInt.asUintN(64, b)
    if (x === UNDEFINED || x === NULL || x === FALSE || x === TRUE) { return true }
    if (isShortBigintBits(b)) { return true }
    const s = shortUnits(b)
    return s !== null && s !== 'bad'
}

/** The cell index packed in a dyn-ref box. @type {(b: bigint) => bigint} */
const handleOf = b => (BigInt.asUintN(64, b) >> 2n) & 0x3fff_ffff_ffffn

/** A number's box: its bits, with every NaN the one NaN. @type {(x: number) => bigint} */
const numberBox = x => i64(Number.isNaN(x) ? NAN : BigInt(floatBits(x)))

/** The IEEE bits of a float, as an unsigned 64-bit integer. @type {(x: number) => bigint} */
const floatBits = x => {
    const buf = new ArrayBuffer(8)
    new DataView(buf).setFloat64(0, x, true)
    return new DataView(buf).getBigUint64(0, true)
}

/** The float of IEEE bits. @type {(b: bigint) => number} */
const floatOf = b => {
    const buf = new ArrayBuffer(8)
    new DataView(buf).setBigUint64(0, BigInt.asUintN(64, b), true)
    return new DataView(buf).getFloat64(0, true)
}

/** Where the region of a module's data segments starts: past bytes that a runtime would keep for itself. */
const dataBase = 0x100

/**
 * The test host: a counting host that answers the contract rows and every
 * row of the L0 view (`make_string`, Words, the Containers builders,
 * `kind`, `same`, `throw`, `make_function`, `frame` and the rest, and host
 * cells of kinds 4-7), for the unit proofs of modules that are not
 * programs and import `fjs:l0`. A linked program runs on {@link jsHost},
 * which answers only the contract.
 *
 * Its first boxes are those of `values`, each a scalar
 * immediate or a counted cell, and whose memory holds `data` bytes of a
 * module's data segments at `data_base`, then `scratch` bytes for
 * `Words.read_words`, and whose table holds `entries` of its code at
 * `table_base`. `stringEmit` selects whether allocating string imports may
 * return a short box (B) or always a dyn-ref (A). Default stays
 * {@link emitA} (control / proof host); NaNVM defaults to {@link emitB}.
 * Pass {@link emitB} for short emit on this host too.
 *
 * @type {(values: readonly unknown[], data?: number, entries?: number, stringEmit?: StringEmit, scratch?: number) => Counting}
 */
export const jsTestHost = (values, data = 0, entries = 0, stringEmit = emitA, scratch = 0) => countingHost(false, values, data, entries, stringEmit, scratch)

/**
 * The counting host of {@link jsTestHost}, and, where `contract`, the
 * contract host's: its `own` admits a string, a bigint, an array or an
 * object into the IR heap, as the loader admits a program's inputs (D9), and
 * makes no host cell of a string, a bigint, an array or an object (S3, Sasha
 * 2026-12-16); only a function of the host's stays a cell of its own.
 *
 * @type {(contract: boolean, values: readonly unknown[], data: number, entries: number, stringEmit: StringEmit, scratch: number) => Counting}
 */
const countingHost = (contract, values, data, entries, stringEmit, scratch) => {
    /** The short encodings this host may make, and the most units any of them holds. */
    const enabledTags = enabledTagsOf(stringEmit)
    const maxLen = maxEnabledLen(enabledTags)
    /** @type {Map<bigint, { readonly value: unknown, readonly count: number }>} */
    const cells = new Map()
    /** The count at which each kept cell was kept. @type {Map<bigint, number>} */
    const kept = new Map()
    /**
     * How many counts of each cell the contract host's `own` answered, or its
     * `take` took over, that the host has not dropped: each is kept, so that no `recover` takes it.
     *
     * @type {Map<bigint, number>}
     */
    const ownedCells = new Map()
    /**
     * One more count of the host's function cell `b` that the host owns, by
     * `own` or `take`: kept, so that no `recover` takes it, until the host's
     * `drop` of one owner of it gives one back. Each owner of the cell that
     * the host drops was owned this way, so a drop of an entry's result that
     * answers a function the host owns leaves the owner that `own` answered
     * (Codex P1 on #4689).
     *
     * @type {(b: bigint) => void}
     */
    const keepOwned = b => {
        const h = handleOf(b)
        ownedCells.set(h, (ownedCells.get(h) ?? 0) + 1)
        kept.set(h, (kept.get(h) ?? 0) + 1)
    }
    /**
     * How many pinned values reach each reference to a host's value, by its
     * holder and slot: the first raises its value's kept count, the last
     * lowers it (Codex P2 on #4515).
     *
     * @type {Map<string, number>}
     */
    const pins = new Map()
    let next = 0n
    /** @type {(h: bigint) => { readonly value: unknown, readonly count: number }} */
    const cell = h => {
        const c = cells.get(h)
        if (c === undefined) { throw 'fjs:l0 host: not a handle' }
        return c
    }
    /** A dyn-ref box of a live cell. @type {(h: bigint, kind: number) => bigint} */
    const boxRef = (h, kind) => i64(DYN_REF | (BigInt(kind) << 48n) | (h << 2n))
    /** The kind nibble `tttt` packed in a dyn-ref box. @type {(b: bigint) => number} */
    const kindOf = b => Number((BigInt.asUintN(64, b) >> 48n) & 0xfn)
    /** @type {(b: bigint) => bigint} */
    const refHandle = b => {
        if (!isRefBits(b)) { throw 'fjs:l0 host: not a value' }
        const h = handleOf(b)
        const { value } = cell(h)
        // NaNVM checks the box's kind against the value it keeps for the
        // handle; a forged `tttt` must trap the same way.
        if (kindOf(b) !== valueKind(value)) { throw 'fjs:l0 host: not a value' }
        return h
    }
    /**
     * The bits of `value` where a box of its own holds it, a scalar or a short
     * string, and, where the value `enters` the program from the host, a
     * bigint that fits short: no cell is made, and no one owns them. `null`
     * where only a cell or the IR heap holds it. Admission asks this rather
     * than make a cell and drop it (S3).
     *
     * @type {(value: unknown, enters?: boolean) => bigint | null}
     */
    const shortBits = (value, enters = true) => {
        if (value === undefined) { return i64(UNDEFINED) }
        if (value === null) { return i64(NULL) }
        if (value === true) { return i64(TRUE) }
        if (value === false) { return i64(FALSE) }
        if (typeof value === 'number') { return numberBox(value) }
        if (enters && typeof value === 'bigint') {
            const bits = shortBigintBits(value)
            if (bits !== null) { return i64(bits) }
        }
        if (typeof value === 'string' && value.length <= maxLen) {
            const packed = packEnabled(unitsOf(value), enabledTags)
            if (packed[0] === 'ok') { return i64(packed[1]) }
        }
        return null
    }
    /**
     * The box of a value that the host makes: a cell, but for a scalar, a
     * short string, and, where the value `enters` the program from the
     * host, a bigint that fits short. NaNVM's own rows and `make_bigint`
     * answer a cell for every bigint, as NaNVM's `.wasm` does, so that a
     * program's conversion of one to short is proved here too.
     *
     * @type {(value: unknown, enters?: boolean) => bigint}
     */
    const make = (value, enters = false) => {
        const bits = shortBits(value, enters)
        if (bits !== null) { return bits }
        const h = next
        next = h + 1n
        cells.set(h, { value, count: 1 })
        return boxRef(h, valueKind(value))
    }
    /** @type {(b: bigint) => unknown} */
    const read = b => {
        if (isNumberBits(b)) { return floatOf(b) }
        const x = BigInt.asUintN(64, b)
        if (x === UNDEFINED) { return undefined }
        if (x === NULL) { return null }
        if (x === FALSE) { return false }
        if (x === TRUE) { return true }
        if (isShortBigintBits(b)) { return shortBigintOf(b) }
        const short = shortUnits(b)
        if (short === 'bad') { throw 'fjs:l0 host: not a value' }
        if (short !== null) { return String.fromCharCode(...short) }
        return cell(refHandle(b)).value
    }
    /** @type {(b: bigint) => bigint} */
    const dup = b => {
        if (isScalarBits(b)) { return b }
        const h = refHandle(b)
        const { value, count } = cell(h)
        cells.set(h, { value, count: count + 1 })
        return b
    }
    /**
     * One count of the cell that `b` names given back. Where it was the last,
     * the cell ends, and with it each owner of it that `own` or `take` answered
     * and the host has not dropped: such an owner's count went into a value of
     * the IR's (an admission puts the host's function into an array or an
     * object), and the IR gave it back (Codex P2 on #4689).
     *
     * @type {(b: bigint) => void}
     */
    const drop = b => {
        if (isScalarBits(b)) { return }
        const h = refHandle(b)
        const { value, count } = cell(h)
        if (count === 1) {
            cells.delete(h)
            const owned = ownedCells.get(h)
            if (owned !== undefined) {
                ownedCells.delete(h)
                const k = (kept.get(h) ?? 0) - owned
                if (k > 0) { kept.set(h, k) } else { kept.delete(h) }
            }
        } else {
            cells.set(h, { value, count: count - 1 })
        }
    }
    /**
     * The builders that are not sealed: an array or an object, how many
     * items each takes, and those it has (for an object, each a key and a
     * value).
     *
     * @type {Map<number, { readonly kind: 'array' | 'object', readonly length: number, readonly items: readonly unknown[] }>}
     */
    const builders = new Map()
    let nextBuilder = 0
    /** @type {(b: number) => { readonly kind: 'array' | 'object', readonly length: number, readonly items: readonly unknown[] }} */
    const builder = b => {
        const x = builders.get(b)
        if (x === undefined) { throw 'fjs:l0 host: not a builder' }
        return x
    }
    /** @type {(kind: 'array' | 'object', n: number) => number} */
    const begin = (kind, n) => {
        const b = nextBuilder
        nextBuilder = b + 1
        builders.set(b, { kind, length: n, items: [] })
        return b
    }
    /** A constant of Any: its NaN box as an immutable global. @type {(bits: bigint) => WebAssembly.Global} */
    const constant = bits => new WebAssembly.Global({ value: 'i64', mutable: false }, i64(bits))
    /** The value that a throw keeps, until `thrown` or `recover` takes it. @type {{ readonly value: unknown } | null} */
    let held = null
    /** The frame and the text of each function that `make_function` made. @type {WeakMap<object, { readonly items: readonly unknown[], readonly text: string | undefined }>} */
    const made = new WeakMap()
    /** The table of the module's code, which it fills from `table_base`. */
    const table = new WebAssembly.Table({ element: 'anyfunc', initial: entries })
    const v = view(read)
    const memory = new WebAssembly.Memory({ initial: Math.ceil((dataBase + data + scratch) / 0x1_0000) })
    /** @type {(ptr: number, len: number) => string} */
    const units = (ptr, len) => {
        const bytes = new DataView(memory.buffer)
        if (ptr < 0 || len < 0 || ptr + 2 * len > bytes.byteLength) { throw 'fjs:l0 host: make_string past the memory' }
        // in chunks, as NaNVM's JS reader does: V8 caps how many arguments a call takes
        let out = ''
        for (let k = 0; k < len; k += 0x1000) {
            out += String.fromCharCode(...Array.from({ length: Math.min(0x1000, len - k) }, (_, j) => bytes.getUint16(ptr + 2 * (k + j), true)))
        }
        return out
    }
    /** The program's Heap bracket, once `bind` finds it. @type {ArgsReaders['bracket']} */
    let bracket = null
    /** The instance's readers of an IR array, once `bind` finds them. @type {ArgsReaders | null} */
    let readers = null
    /** The first boxes, one per value: `admitFirst` admits a long string into the IR heap. */
    const first = values.map(v => make(v, true))
    /** `read`, where bits are the IR's too, once `bind` finds Any's readers (no-Rust 7c1). @type {(b: bigint, memo?: Map<bigint, unknown>, scope?: Scope, cells?: Map<unknown, bigint | null>, functions?: Map<bigint, unknown>) => unknown} */
    const readAny = (b, memo, scope, cells, functions) => irReader(readers, () => memory.buffer, read, drop, fns)(b, memo, scope, cells, functions)
    /**
     * The scopes of the results that the host read and has not given back,
     * by their bits: a function of the IR's that one holds is borrowed until
     * the host drops it (no-Rust 7c2b). The host takes each result that it
     * owns once: a take moves the host's count of it into a root entry (D2)
     * that no call owns (`heap.hold`), so that neither the recount that
     * follows a throw, at the next outermost `enter`, nor the `recover` of
     * a call that a host callback abandons after it read the result, takes
     * what the host may still call (Codex P1 on #4515), and a drop gives one
     * entry back. Results with the same bits, a constant that two calls answer,
     * are one value: what the host borrows in them ends with the drop of
     * the last (Codex P2 on #4515). The host's own values that a held
     * result reaches, through IR arrays, objects and the frames of its
     * functions, are pinned with its entry, as `keepFunction` pins them, so
     * that the host's `recover` leaves them while the host may still call
     * or drop the result (Codex P1 on #4515, second round).
     *
     * `functions` keeps the function that each function of the IR's in the
     * value read as, so that every `take` and `read` of the value while the
     * host holds it answers the same one.
     *
     * @type {Map<bigint, { scopes: Scope[], handles: (number | null)[], pins: (readonly HostReference[])[], functions: Map<bigint, unknown> }>}
     */
    const resultScopes = new Map()
    /**
     * Moves the host's count of `b`, an owner of the IR's that it holds,
     * into a root entry that no call owns (`heap.hold`), with the host's
     * values that `b` reaches pinned, in a scope of its own that ends with
     * the host's `drop` of it: neither the recount after a throw nor the
     * `recover` of an abandoned call takes it. `take` does this for a
     * result, `own` for what it admits. Where the root or the walk is
     * refused, nothing stays taken.
     *
     * @type {(b: bigint) => Scope}
     */
    const holdOwner = b => {
        /** @type {Scope} */
        const scope = { live: true, holds: [] }
        const key = BigInt.asUintN(64, b)
        const handle = fns === null || !isRefBits(b) ? null : fns.hold(b)
        /** @type {readonly HostReference[]} */
        let pinned = []
        if (fns !== null && handle !== null) {
            try {
                pinned = fns.reached(b)
            } catch (e) {
                fns.unroot(handle)
                throw e
            }
            fns.pin(pinned, 1)
        }
        const seen = resultScopes.get(key)
        if (seen !== undefined) {
            seen.scopes.push(scope)
            seen.handles.push(handle)
            seen.pins.push(pinned)
        } else {
            resultScopes.set(key, { scopes: [scope], handles: [handle], pins: [pinned], functions: new Map() })
        }
        return scope
    }
    /**
     * The exported `take`: the host takes over an owner that it was given,
     * an entry's result or a thrown value, and reads it. An owner of the
     * IR's is held in a scope of its own until its `drop` ({@link holdOwner}).
     * Where the root is refused, the owner is given back before the refusal.
     *
     * @type {(b: bigint) => unknown}
     */
    const readResult = b => {
        if (!isIrValueBits(b)) {
            if (contract && isRefBits(b)) { keepOwned(b) }
            return read(b)
        }
        /** @type {Scope} */
        let scope
        try {
            scope = holdOwner(b)
        } catch (e) {
            // a take that the root table refuses still ends the owner it was given, as a refused `own` gives back
            // what it admitted: nothing stays half taken, and the caller has nothing to drop
            if (fns !== null) { fns.forget(b) }
            throw e
        }
        return readAny(b, undefined, scope, undefined, resultScopes.get(BigInt.asUintN(64, b))?.functions)
    }
    /**
     * The exported `read`: a value that the host holds, read with no change
     * of who owns what. An owner of the IR's must be held, by `own` or
     * `take`: the bits alone do not say whether an entry's result is one more
     * owner of a value that the host holds (an entry that answers its
     * argument), so a result is taken, never read, first.
     *
     * @type {(b: bigint) => unknown}
     */
    const readHeld = b => {
        if (!isIrValueBits(b)) { return read(b) }
        if (!isRefBits(b)) { return readAny(b, undefined, { live: true, holds: [] }) }
        const seen = resultScopes.get(BigInt.asUintN(64, b))
        if (seen === undefined) { throw 'fjs:l0 host: read of a value of the IR that the host does not hold: take a result first' }
        return readAny(b, undefined, seen.scopes[seen.scopes.length - 1], undefined, seen.functions)
    }
    /** `drop`, where bits are the IR's too: the IR forgets them, and what the host borrowed in them ends. @type {(b: bigint) => void} */
    const dropAny = b => {
        if (!isIrValueBits(b)) {
            if (isRefBits(b)) {
                // a count that `own` answered or `take` took over, kept until now
                const h = handleOf(b)
                const n = ownedCells.get(h) ?? 0
                if (n > 0) {
                    if (n === 1) { ownedCells.delete(h) } else { ownedCells.set(h, n - 1) }
                    const k = (kept.get(h) ?? 0) - 1
                    if (k > 0) { kept.set(h, k) } else { kept.delete(h) }
                }
            }
            return drop(b)
        }
        if (readers === null) { throw 'fjs:l0 host: drop of a value of the IR before bind' }
        const r = readers.values
        const key = BigInt.asUintN(64, b)
        const reads = resultScopes.get(key)
        if (reads === undefined) {
            r.forget(b)
            return
        }
        const handle = reads.handles.pop() ?? null
        const pinned = reads.pins.pop() ?? []
        if (reads.handles.length === 0) {
            resultScopes.delete(key)
            for (const scope of reads.scopes) { endScope(fns, scope) }
        }
        if (fns !== null && handle !== null) {
            // the IR forgets the result first, so that a host value it holds is given back while still pinned
            fns.forget(fns.unroot(handle))
            fns.pin(pinned, -1)
        } else {
            r.forget(b)
        }
    }
    /**
     * What a value thrown in the program, taken from its Heap as the IR's (S2: no crossing), reads as for the host.
     * One that holds a function of the IR stays held as a read result does, a root that a recover keeps, so that the
     * function stays callable for as long as the host may hold it (Codex P2 on #4563); one that holds none is given
     * back at once.
     *
     * @type {(h: bigint) => unknown}
     */
    const readThrown = h => {
        const value = readResult(h)
        if (!reachesFunction(value)) { dropAny(h) }
        return value
    }
    /**
     * A new owner of `value`, where a string that no short box holds, or a
     * bigint that no short box holds, is admitted into the IR heap once the
     * program is bound, as the loader admits its inputs (no-Rust 7e5): no
     * row of the program reads a string or a long bigint of the host's. The
     * host's rows that read a host container or a host function's frame
     * answer an item this way too (Codex P2 on #4554, third round).
     *
     * @type {(value: unknown) => bigint}
     */
    const ownAdmitted = value => {
        if (typeof value !== 'string' && typeof value !== 'bigint') { return make(value, true) }
        const bits = shortBits(value)
        if (bits !== null) { return bits }
        if (fns !== null) { return fns.admit(value) }
        // before `bind`, a value stays the host's; a module without Any's readers (one that holds no
        // containers) admits through Any's builders where it has them
        return strings === null ? make(value, true) : strings([value])[0]
    }
    /**
     * The contract host's new owner of `value`: a string, a bigint, an array
     * or a plain object is admitted into the IR heap in one deep pass
     * (`deepAdmitOf`: shared items stay shared, a value that holds itself is
     * refused with what the pass made given back), a snapshot that a later
     * change of the host's value does not reach; a function is the host's
     * own cell, as before; a scalar or a short string or bigint is its bits.
     * Before `bind` finds the program's readers there is no IR heap to admit
     * into: a value that only the IR heap holds is refused.
     *
     * @type {(value: unknown) => bigint}
     */
    const ownContract = value => {
        const admitted = typeof value === 'string' || typeof value === 'bigint' || Array.isArray(value) || plainObject(value)
        if (!admitted) { return make(value, true) }
        if (fns !== null) { return fns.admit(value) }
        const bits = shortBits(value)
        if (bits === null) { throw 'fjs:l0 host: own of a value that only the IR heap holds, before the program is bound' }
        return bits
    }
    /**
     * The host's `own`: {@link ownAdmitted} ({@link ownContract} on the
     * contract host), where an owner of the IR's that
     * it admits is held by the host until its `drop` ({@link holdOwner}), so
     * that a call that traps, a throw, and the recovery after them leave it.
     * Where the root is refused, the admitted value is given back before
     * the refusal.
     *
     * @type {(value: unknown) => bigint}
     */
    const ownHeld = value => {
        const b = contract ? ownContract(value) : ownAdmitted(value)
        if (contract && isRefBits(b) && !isIrValueBits(b)) {
            // a cell of the host's, a function: the count that `own` answers is kept, so no `recover` takes it, until
            // the host's `drop` of it
            keepOwned(b)
            return b
        }
        if (fns === null || !isIrValueBits(b) || !isRefBits(b)) { return b }
        try {
            holdOwner(b)
        } catch (e) {
            fns.forget(b)
            throw e
        }
        return b
    }
    /** The value that a trapped call of the program threw: the host's, or the one that waits in its Heap. @type {(e: unknown) => unknown} */
    const caught = e => {
        if (held === null) {
            const h = takeIrThrown(readers)
            if (h === null) { return e }
            return readThrown(h)
        }
        const { value } = held
        held = null
        return value
    }
    /** The host's calls of functions of the IR heap, once `bind` finds what they need (no-Rust 7c2b). @type {IrFunctions | null} */
    let fns = null
    /** The admission of the host's strings into the IR heap, once `bind` finds Any's builders, for a program without `fns`. @type {((values: readonly unknown[]) => readonly bigint[]) | null} */
    let strings = null
    /** The program's exports, once `bind` finds them. @type {WebAssembly.Exports | null} */
    let bound = null
    /** The host before the program's contract names are aliased onto its imports. @type {Omit<import('../../l0/host/types.ts').Counting, 'imports' | 'drop'> & { readonly imports: Omit<import('../../l0/host/types.ts').Imports, 'fn_dup' | 'fn_drop' | 'fn_same' | 'fn_length' | 'fn_text' | 'fn_call'> }} */
    const host = {
        imports: {
            memory,
            data_base: new WebAssembly.Global({ value: 'i32', mutable: false }, dataBase),
            table,
            table_base: new WebAssembly.Global({ value: 'i32', mutable: false }, 0),
            make_string: (ptr, len) => make(units(ptr, len)),
            make_bigint: (sign, ptr, len) => {
                const bytes = new DataView(memory.buffer)
                if (ptr < 0 || len < 0 || ptr + 8 * len > bytes.byteLength) { throw 'fjs:l0 host: make_bigint past the memory' }
                const words = Array.from({ length: len }, (_, k) => bytes.getBigUint64(ptr + 8 * k, true))
                // NaNVM's canonical form: a sign of -1, 0 or 1, no word for 0 alone, and no top word of 0
                if (sign < -1 || sign > 1 || (sign === 0) !== (len === 0) || (len > 0 && words[len - 1] === 0n)) { throw 'fjs:l0 host: make_bigint of a form that is not canonical' }
                const m = words.reduceRight((a, w) => (a << 64n) + w, 0n)
                return make(sign < 0 ? -m : m)
            },
            // Words.sign / Words.read_words / Words.scratch: admit a host bigint into the IR (B2c).
            /** @type {(b: bigint) => number} */
            sign: b => {
                const x = read(b)
                if (typeof x !== 'bigint') { throw 'fjs:l0 host: sign of a value that is not a bigint' }
                return x === 0n ? 0 : x < 0n ? -1 : 1
            },
            // Past the data segment: admit's one-word `read_words` buffer (B2c).
            scratch: () => dataBase + data,
            /** @type {(b: bigint, start: number, len: number, ptr: number) => void} */
            read_words: (b, start, len, ptr) => {
                const x = read(b)
                if (typeof x !== 'bigint') { throw 'fjs:l0 host: read_words of a value that is not a bigint' }
                const m = x < 0n ? -x : x
                const bytes = new DataView(memory.buffer)
                if (start < 0 || len < 0 || ptr < 0 || ptr + 8 * len > bytes.byteLength) {
                    throw 'fjs:l0 host: read_words past the memory'
                }
                // Loader-reserved region only, as NaNVM's `.wasm` `region("read_words", ...)`.
                if (ptr < dataBase || ptr + 8 * len > dataBase + data + scratch) {
                    throw 'fjs:l0 host: read_words: out of bounds'
                }
                // Word count of the magnitude, as NaNVM's `range` on `b.length()`.
                let words = 0
                for (let t = m; t > 0n; t >>= 64n) { words += 1 }
                if (start > words || len > words - start) {
                    throw 'fjs:l0 host: read_words: not a range'
                }
                let rest = m >> (64n * BigInt(start))
                for (let k = 0; k < len; k += 1) {
                    bytes.setBigUint64(ptr + 8 * k, BigInt.asUintN(64, rest), true)
                    rest >>= 64n
                }
            },
            undefined: constant(UNDEFINED),
            null: constant(NULL),
            true: constant(TRUE),
            false: constant(FALSE),
            kind: v.kind,
            to_f64: v.to_f64,
            from_f64: x => make(v.from_f64(x)),
            to_bool: v.to_bool,
            from_bool: b => make(v.from_bool(/** @type {0 | 1} */ (b))),
            same: v.same,
            length: v.length,
            unit: v.unit,
            dup,
            drop: dropAny,
            kind_ref: b => valueKind(cell(refHandle(b)).value),
            dup_ref: b => {
                refHandle(b)
                return dup(b)
            },
            drop_ref: b => {
                refHandle(b)
                drop(b)
            },
            // Reference identity is the JS value in the cell, as NaNVM's
            // `same_ref` compares the objects behind the handles and as
            // Any.same does: two cells of one array are one value, even when
            // their handles differ.
            same_ref: (a, b) => cell(refHandle(a)).value === cell(refHandle(b)).value ? 1 : 0,
            from_unit: c => make(v.from_unit(c)),
            concat: (a, b) => make(v.concat(a, b)),
            substring: (s, start, end) => make(v.substring(s, start, end)),
            item: (c, i) => ownAdmitted(v.item(c, i)),
            find: v.find,
            begin_array: n => begin('array', n),
            begin_object: n => begin('object', n),
            push: (b, h) => {
                const { kind, length, items } = builder(b)
                if (kind !== 'array') { throw 'fjs:l0 host: push of an object builder' }
                if (items.length >= length) { throw 'fjs:l0 host: push past the length of a builder' }
                const value = read(h)
                drop(h)
                builders.set(b, { kind, length, items: [...items, value] })
            },
            push_all: (b, a) => {
                const { kind, length, items } = builder(b)
                if (kind !== 'array') { throw 'fjs:l0 host: push_all of an object builder' }
                const all = read(a)
                if (!Array.isArray(all)) { throw 'fjs:l0 host: push_all of a value that is not an array' }
                if (items.length + all.length > length) { throw 'fjs:l0 host: push_all past the length of a builder' }
                builders.set(b, { kind, length, items: [...items, ...all] })
            },
            push_property: (b, k, h) => {
                const { kind, length, items } = builder(b)
                if (kind !== 'object') { throw 'fjs:l0 host: push_property of an array builder' }
                if (items.length >= length) { throw 'fjs:l0 host: push_property past the length of a builder' }
                const key = read(k)
                if (typeof key !== 'string') { throw 'fjs:l0 host: push_property of a key that is not a string' }
                const value = read(h)
                drop(k)
                drop(h)
                builders.set(b, { kind, length, items: [...items, [key, value]] })
            },
            seal: b => {
                const { kind, length, items } = builder(b)
                if (items.length !== length) { throw 'fjs:l0 host: seal of a builder that is not full' }
                builders.delete(b)
                if (kind === 'array') { return make(items) }
                // A repeated key keeps its first position and its last value.
                /** @type {Map<string, unknown>} */
                const last = new Map()
                /** @type {string[]} */
                const order = []
                for (const [key, value] of /** @type {readonly (readonly [string, unknown])[]} */ (items)) {
                    if (!last.has(key)) { order.push(key) }
                    last.set(key, value)
                }
                return make(Object.fromEntries(order.map(key => [key, last.get(key)])))
            },
            join: (parts, separator) => make(v.join(parts, separator)),
            key: (o, i) => ownAdmitted(v.key(o, i)),
            make_function: (code, frame, length, text) => {
                const items = read(frame)
                const t = read(text)
                if (!Array.isArray(items)) { throw 'fjs:l0 host: make_function of a frame that is not an array' }
                if (t !== undefined && typeof t !== 'string') { throw 'fjs:l0 host: make_function of a text that is not a string' }
                drop(frame)
                drop(text)
                /** @type {(...args: unknown[]) => unknown} */
                const fn = (...args) => {
                    const c = code >= 0 && code < table.length ? table.get(code) : null
                    if (typeof c !== 'function') { throw 'fjs:l0 host: make_function of no code' }
                    const self = make(fn)
                    const a = make(args)
                    try {
                        // the code's entry brackets itself (no-Rust L3); a trap that it abandons is recovered here
                        return entered(bracket, () => {
                            const r = c(self, a)
                            const value = read(r)
                            drop(r)
                            return value
                        }, e => {
                            // a throw of the code traps, and the value that it keeps is the function's throw: the
                            // host's, or the one that waits in the program's Heap
                            if (held === null) {
                                const h = takeIrThrown(readers)
                                if (h === null) { return e }
                                return readThrown(h)
                            }
                            const { value } = held
                            held = null
                            return value
                        })
                    } finally {
                        drop(self)
                        drop(a)
                    }
                }
                Object.defineProperty(fn, 'length', { value: length })
                made.set(fn, { items, text: t })
                return make(fn)
            },
            call: (f, args) => {
                const fn = read(f)
                // what the callee borrows of its arguments ends with its call (no-Rust 7c2b)
                /** @type {Scope} */
                const scope = { live: true, holds: [] }
                /** One memo for every argument: a value that two of them hold is one host value. @type {Map<bigint, unknown>} */
                const memo = new Map()
                /** The bits of each host's own container or function that an argument holds. @type {Map<unknown, bigint | null>} */
                const cells = new Map()
                const a = isIrArrayBits(args) ? irArgs(readers, readAny, args, scope, memo, cells) : read(args)
                if (typeof fn !== 'function') { throw 'fjs:l0 host: call of a non-function' }
                if (!Array.isArray(a)) { throw 'fjs:l0 host: call args is not an array' }
                try {
                    const out = fn(...a)
                    // an array or object of the IR's that the callee was given and answers is that value again
                    // (Codex P2 on #4509), so `f(a) === a` holds across the call
                    /** The IR's bits of each container that the callee borrows, by the host value it read. @type {Map<unknown, bigint>} */
                    const given = new Map([...memo].flatMap(([b, v]) => typeof v === 'object' && v !== null ? [/** @type {const} */ ([v, b])] : []))
                    /** @type {(v: unknown) => bigint | null} */
                    const borrowed = v => {
                        const b = given.get(v)
                        if (b !== undefined) { return fns === null ? null : fns.dup(b) }
                        const c = cells.get(v)
                        return c === undefined ? null : c === null ? make(v) : dup(c)
                    }
                    // what the callee answers is copied into the IR at its entry, as a program's inputs are (D9,
                    // no-Rust 7e5): a container of the IR's that it was given, or a function of the IR's, comes back
                    // as itself, a value of the host's that it was given comes back as that same value, and only a
                    // host function stays the host's
                    return irFunctionOwner(fns, out) ?? borrowed(out) ?? (fns !== null ? fns.admit(out, borrowed) : typeof out === 'string' ? ownAdmitted(out) : make(out))
                } catch (e) {
                    if (held !== null) { throw 'fjs:l0 host: a throw after a throw' }
                    held = { value: e }
                    throw e
                } finally {
                    endScope(fns, scope)
                }
            },
            text: f => {
                const m = made.get(/** @type {object} */ (read(f)))
                const t = m === undefined ? v.text(f) : m.text
                return typeof t === 'string' ? ownAdmitted(t) : make(t)
            },
            throw: h => {
                if (held !== null) { throw 'fjs:l0 host: a throw after a throw' }
                // the thrown value may be the IR's, a bigint row's error text where Any holds no throws (S2); a
                // value of the host's is read and given back, whatever it holds
                if (isIrValueBits(h)) {
                    held = { value: readThrown(h) }
                } else {
                    const value = read(h)
                    drop(h)
                    held = { value }
                }
            },
            frame: (self, i) => {
                const m = made.get(/** @type {object} */ (read(self)))
                if (m === undefined) { throw 'fjs:l0 host: frame of a function that make_function did not make' }
                if (i < 0 || i >= m.items.length) { throw 'fjs:l0 host: frame past its length' }
                return ownAdmitted(m.items[i])
            },
        },
        first,
        has_thrown: () => held !== null || hasIrThrown(readers) ? 1 : 0,
        thrown: () => {
            if (held === null) {
                const h = takeIrThrown(readers)
                if (h === null) { throw 'fjs:l0 host: nothing was thrown' }
                return h
            }
            const { value } = held
            held = null
            return make(value)
        },
        recover: () => {
            held = null
            builders.clear()
            // the entries that the trap abandoned in the IR heap are given up first, their marks and what only they
            // held, so a host that recovers at its top needs no bracket of its own; what the IR gives back of the
            // host's is then counted below
            if (bracket !== null && bracket.depth() > 0) { bracket.recover_to(0) }
            /** @type {(readonly [bigint, number])[]} */
            const freed = []
            for (const [h, { value, count }] of [...cells]) {
                const k = kept.get(h) ?? 0
                if (count <= k) { continue }
                freed.push([h, count - k])
                if (k === 0) {
                    cells.delete(h)
                } else {
                    cells.set(h, { value, count: k })
                }
            }
            return freed
        },
        read: readHeld,
        take: readResult,
        own: ownHeld,
        short: value => shortBits(value),
        made: make,
        fail: value => {
            if (held !== null) { throw 'fjs:l0 host: a throw after a throw' }
            held = { value }
        },
        keep: () => {
            for (const [h, { count }] of cells) { kept.set(h, count) }
        },
        live: () => [
            ...[...cells].flatMap(([h, { count }]) => kept.get(h) === count ? [] : [/** @type {const} */ ([h, count])]),
            ...[...kept.keys()].flatMap(h => cells.has(h) ? [] : [/** @type {const} */ ([h, 0])]),
        ],
        builders: () => [...builders.keys()],
        admitFirst: () => {
            // a first box of a long string or a long bigint is the host's until the bound program's `init` ran, then
            // the IR's, rooted while the host keeps it as `admitHostObjects` roots an input, so that no recover takes
            // it (Codex P2 on #4554, second and third rounds)
            for (let i = 0; i < first.length; i += 1) {
                const v = values[i]
                if (typeof v !== 'string' && typeof v !== 'bigint' || isIrValueBits(first[i]) || !isRefBits(first[i])) { continue }
                const b = ownAdmitted(v)
                if (!isIrValueBits(b)) {
                    drop(b)
                    continue
                }
                const root = bound === null ? undefined : exportOf(bound, 'heap', 'root')
                if (root === undefined) { throw 'fjs:l0 host: an IR value admitted where no heap.root keeps it' }
                /** @type {(b: bigint) => number} */ (root)(b)
                drop(first[i])
                first[i] = b
            }
        },
        bind: exports => {
            bound = exports
            readers = argsReadersOf(exports)
            fns = readers === null ? null : irFunctionsOf(exports, readers, value => make(value, true), drop, memory,
                (b, memo, scope) => irReader(readers, () => memory.buffer, read, drop, fns)(b, memo, scope), caught,
                (references, by) => {
                    for (const { holder, at, cell } of references) {
                        // a reference that another pinned value reaches already raised its value's count
                        const key = `${holder}:${at}`
                        const n = (pins.get(key) ?? 0) + by
                        if (n > 0) { pins.set(key, n) } else { pins.delete(key) }
                        if (by === 1 ? n !== 1 : n !== 0) { continue }
                        const h = handleOf(cell)
                        const k = (kept.get(h) ?? 0) + by
                        if (k > 0) { kept.set(h, k) } else { kept.delete(h) }
                    }
                }, shortBits)
            bracket = bracketOf(exports)
            strings = fns !== null ? null : deepAdmitOf(exports, value => make(value, true), drop, memory, undefined, shortBits)
            return readers !== null
        },
    }
    return {
        ...host,
        drop: dropAny,
        imports: {
            ...host.imports,
            fn_dup: host.imports.dup_ref,
            fn_drop: host.imports.drop_ref,
            fn_length: host.imports.length,
            fn_text: host.imports.text,
            fn_call: host.imports.call,
            fn_same: host.imports.same_ref,
        },
    }
}

/**
 * The `fjs:host` rows that {@link jsHost} answers: the ten of
 * [host-contract.md §3](../../../../doc/sasha-gil/ir/host-contract.md),
 * then `kind_ref`, outside §3, which only a debug or checked program
 * imports.
 *
 * @type {readonly (keyof import('../../l0/host/types.ts').ContractImports)[]}
 */
export const contractRows = ['memory', 'table', 'data_base', 'table_base', 'fn_dup', 'fn_drop', 'fn_length', 'fn_text', 'fn_call', 'fn_same', 'kind_ref']

/**
 * The contract host: {@link jsTestHost} with only {@link contractRows} as
 * its imports, so that a module importing any other row, an L0 view row or
 * a test name, fails to instantiate on it
 * ([split-test-host.md](./todo/split-test-host.md)). Its host-side API
 * (`own`, `read`, `drop`, `keep`, `recover`, `bind`, ...) is the test
 * host's, but for `own`, which admits a string, a bigint, an array or an
 * object into the IR heap rather than make a cell of the host's.
 *
 * @type {(values: readonly unknown[], data?: number, entries?: number, stringEmit?: StringEmit, scratch?: number) => import('../../l0/host/types.ts').ContractHost}
 */
export const jsHost = (values, data = 0, entries = 0, stringEmit = emitA, scratch = 0) => {
    const host = countingHost(true, values, data, entries, stringEmit, scratch)
    const imports = /** @type {import('../../l0/host/types.ts').ContractImports} */ (Object.freeze(Object.fromEntries(contractRows.map(k => [k, host.imports[k]]))))
    return { ...host, imports }
}
