/**
 * The types of the C host's build ([`build.mjs`](./build.mjs)).
 *
 * @module
 */

/** How to build a directory of C, where the defaults do not do. */
export type BuildOptions = {
    /** The C compiler: `clang`. */
    readonly cc?: string | undefined
    /** The program to write: `program` in the directory. */
    readonly out?: string | undefined
    /** How many compilers run at once: as many as the machine runs. */
    readonly jobs?: number | undefined
    /** The flags after the ones that every build needs: `-O2`. */
    readonly flags?: readonly string[] | undefined
    /** Whether the files are optimized together: yes. */
    readonly lto?: boolean | undefined
    /** The arguments of the run that a build with PGO learns from: no PGO. */
    readonly pgo?: readonly string[] | undefined
}
