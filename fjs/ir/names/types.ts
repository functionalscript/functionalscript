import type { StringSet } from '../../types/string_set/types.ts'

/**
 * A set of names, with how many it holds: a plain list `few` while the
 * names are few, and the tree `set` otherwise, where `few` is `null`.
 */
export type Names = {
    readonly few: readonly string[] | null
    readonly set: StringSet
    readonly size: number
}
