/**
 * What the host proofs ask of the C compilers that they build with.
 *
 * @module
 */

/** The warnings of a compiler, clang or gcc: none, but for clang a local that a path may read before it sets it, which is an error, since the emitter gives a local no value where it declares it. @type {(cc: string) => readonly string[]} */
export const warnings = cc => cc === 'clang' ? ['-Wno-everything', '-Werror=uninitialized', '-Werror=sometimes-uninitialized', '-Werror=conditional-uninitialized'] : ['-w']
