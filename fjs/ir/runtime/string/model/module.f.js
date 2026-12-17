/**
 * A plain FunctionalScript model of String's IR module where the IR heap
 * holds long strings ([heap.f.js](../heap.f.js),
 * [long-strings.md, choice 2](../../../../../doc/sasha-gil/ir/long-strings.md#2-which-long-strings-live-in-the-ir-heap)),
 * which the module's host proof runs beside its WASM on the same
 * operations: each result must have the model's form and units, and where
 * the model answers an operand itself, the operand's bits.
 *
 * - **A string is its form and its units** ({@link Str}): a short box, a
 *   block in the IR heap, or the host's own.
 * - **What the IR makes** is short where it has 2 units at most, as
 *   NaNVM's emit policy B boxes them, and a block otherwise.
 * - **A string of the host's is misuse** (no-Rust 7e5): every string that
 *   a program holds is the IR's, since the host admits its own at entry,
 *   so each operation fails, `null`, where an operand is the host's.
 * - **`concat`** of two strings that are short or in the IR heap answers
 *   the other where one is empty, and what the IR makes otherwise.
 * - **`substring`** answers `null` where `0 <= start <= end <= length`
 *   does not hold, where the module fails. Every unit is the string
 *   itself, and any other part what the IR makes.
 * - **No cap in the model.** A sum past `0x1FFF_FFE8` units is out of
 *   memory in the module ([crossing.md](../../../../../doc/sasha-gil/ir/crossing.md));
 *   no proof of the model reaches that, so the model has none.
 *
 * @module
 *
 * @import { Str } from './types.ts'
 */

/** The string of `units` that the IR makes: short at 2 units at most, and a block otherwise. @type {(units: readonly number[]) => Str} */
export const made = units => ({ form: units.length <= 2 ? 'short' : 'ir', units })

/** `concat` of `a` and `b`, or `null` where the module fails, an operand of the host's. @type {(a: Str, b: Str) => Str | null} */
export const concat = (a, b) =>
    a.form === 'host' || b.form === 'host' ? null
    : a.units.length === 0 ? b
    : b.units.length === 0 ? a
    : made([...a.units, ...b.units])

/** `substring` of `s` from `start` to `end`, or `null` where the module fails. @type {(s: Str, start: number, end: number) => Str | null} */
export const substring = (s, start, end) =>
    s.form === 'host' || !(0 <= start && start <= end && end <= s.units.length) ? null
    : start === 0 && end === s.units.length ? s
    : made(s.units.slice(start, end))

/** The unit `i` of `s`, or `null` where the module fails: past its end, or of the host's. @type {(s: Str, i: number) => number | null} */
export const unit = (s, i) => s.form !== 'host' && 0 <= i && i < s.units.length ? s.units[Number(i)] : null
