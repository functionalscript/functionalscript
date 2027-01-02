/**
 * Types for the CI workflow generator.
 *
 * @module
 */

import type { Architecture, Jobs, MetaStep, Os } from './common/types.ts'

/**
 * What the packed-package check asks of the tarball as a clean consumer: a
 * published module and a runtime export it must load; its `types.ts` spelled
 * as a consumer spells it, `types.js`; a declared type, a value of that type,
 * and one that is not — the negative control, which must fail to type-check.
 * Every path is relative to the package root, as a consumer's specifier is.
 */
export type PackageConsumer = {
    readonly module: string
    readonly value: string
    readonly types: string
    readonly type: string
    readonly accepted: string
    readonly refused: string
}

/**
 * Other Node releases the packed package must install and run on, beside the
 * pinned one: each installs the tarball anew, where a release that the
 * package's `engines.node` does not admit is an error, and then runs the
 * commands in the consumer's directory.
 */
export type PackageNodes = {
    readonly versions: readonly string[]
    readonly commands: readonly string[]
}

export type Setup = {
    /** Fully assembled project jobs, outside platform setup and successful-check caching. */
    readonly extraJobs?: Jobs,
    /** Use existing project-owned mise manifests instead of the default generated Nix setup. */
    readonly environment?: 'mise',
    readonly nodeExtra: (os: Os, architecture: Architecture) => readonly MetaStep[],
    /**
     * Further checks of the canonical `node` job, after the project's tests
     * and before its package is packed: what only the project can name.
     */
    readonly sourceExtra?: readonly MetaStep[],
    /**
     * Further canonical jobs, each a check of the project's own that is too
     * long for the `node` job: given the environment and the successful-check
     * cache as the generator's own jobs are.
     */
    readonly sourceJobs?: Jobs,
    /**
     * Cache successful check groups by their committed inputs. Supported only
     * for FunctionalScript's own repository: `fjs ci init` reads its job
     * configuration from `fjs/ci/self`, not the caller's setup. Other projects
     * should leave this unset.
     */
    readonly smart?: boolean,
    /**
     * The consumer half of the packed-package check, when the project has a
     * module to offer it; without one the check reads the shipped
     * declarations alone, since the generator cannot know what another
     * package publishes.
     */
    readonly packageConsumer?: PackageConsumer,
    /** The packed-package check on other Node releases; none unless the project names them. */
    readonly packageNodes?: PackageNodes,
    /**
     * The platforms whose jobs run in the merge queue only, skipped on a pull
     * request's commits. A skipped job counts as passed for a required status
     * check, so it still gates the merge — once, in the queue, rather than on
     * every push. A project with no merge queue would never run them, so the
     * default is none. `ubuntu` carries the formatting and WASM checks with
     * it: they are steps of `ubuntu-arm`.
     */
    readonly mergeQueueOnly?: readonly Os[],
}
