/**
 * The type of a module's `fjs.layout` section, as
 * [the codec](./module.f.js) writes and reads it.
 *
 * @module
 */

/**
 * What a module asks its loader to reserve before it makes the module
 * ([L0 design §5](../../../../doc/sasha-gil/wasm/l0-design.md#5-memory-and-table-made-by-the-loader-imported-by-both-modules)):
 * the bytes of its data segments, the scratch space after them (for
 * `Words.read_words` / `Words.scratch`), and the entries of its table.
 */
export type Layout = {
    readonly data: number
    readonly scratch: number
    readonly entries: number
}

/**
 * The section's numbers in its order: {@link Layout}'s data, scratch and
 * entries, and the fewest bytes of a unit of a string that a host may read
 * in the module's memory, which the section holds where they are 1.
 * [The codec](./module.f.js) keeps them as a tuple, since FunctionalScript
 * refuses a property named `entries`.
 */
export type Fields = readonly [data: number, scratch: number, entries: number, unit: 1 | 2]
