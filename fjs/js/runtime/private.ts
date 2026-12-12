import type { StringMap } from '../../types/object/types.ts'

/** A completed run of adjacent blocks, linked to the preceding runs. */
export type _FromEntriesRun = {
    readonly value: StringMap<unknown>
    readonly size: number
    readonly rest: _FromEntriesRun | null
}
