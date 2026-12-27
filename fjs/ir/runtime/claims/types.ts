import type { Pattern } from '../../types.ts'

/**
 * What a component of the runtime claims of the word of a sealed type
 * for one variant of it
 * ([declared-shapes.md](../../../../doc/sasha-gil/ir/declared-shapes.md), Claims).
 */
export type Claim = {
    /** The component that claims, for a message. */
    readonly component: string
    /** The variant of the type whose values the claim is of. */
    readonly variant: string
    /** The words of the variant that hold no address, each a mask and a value. */
    readonly free: readonly Pattern[]
    /** The variant's blocks in the heap, where it has them. */
    readonly block: Block | null
}

/** A variant's blocks in the heap: the kind nibble of a reference to one, the kind that the host reads, and the type that the Heap's `alloc` takes. */
export type Block = {
    readonly nibble: bigint
    readonly kind: bigint
    readonly type: bigint
}
