import type { Interface } from '../../types.ts'

/**
 * The interfaces that the binding rules hold a module's imports to: the
 * `Memory` that the target binds with instructions, the `Ref` whose
 * functions are the host's own, and the names that the host gives them,
 * each a module, a member and the host's name of it.
 */
export type Reference = {
    readonly memory: readonly [string, Interface]
    readonly ref: readonly [string, Interface]
    readonly rename: readonly (readonly [string, string, string])[]
}
