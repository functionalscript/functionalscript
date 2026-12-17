/**
 * Where a build of the site is published: the dev site, a branch's
 * preview, or nowhere a link can reach.
 *
 * Two sites: the dev site — issues, project structure, the repository
 * served — and the project's production site, `functionalscript.com`,
 * published from `production-site/`. Each has its own Worker for previews.
 *
 * **One home for the preview alias**, because two readers need it to agree:
 * the upload names the preview by it (`--preview-alias` in
 * [`../cloudflare`](../cloudflare/module.f.js)), and a page gives its own
 * URL by it. A second spelling of the rule would let a page point at a
 * preview the upload never made.
 *
 * @module
 */

/** The Worker name in `wrangler.jsonc`, which shares the alias's DNS label. */
const workerName = /** @type {const} */ ('functionalscript')

/** The Worker the production site's previews are uploaded to. */
const productionPreviewWorker = /** @type {const} */ ('fjs')

/** The account's `workers.dev` subdomain, under which every preview is published. */
const workersSubdomain = /** @type {const} */ ('functionalscript.workers.dev')

/** The alias's budget: a DNS label is 63 characters, shared with a dash and the Worker name. */
const aliasBudget = 63 - 1 - workerName.length

/** The characters an alias keeps; every run of others becomes one hyphen. */
const aliasCharacters = /** @type {const} */ ('abcdefghijklmnopqrstuvwxyz0123456789')

/** A string's hyphen-separated parts, without empty ones, rejoined. */
const trimHyphens = (/** @type {string} */ s) => s.split('-').filter(part => part !== '').join('-')

/**
 * Where the dev site is published: the origin of every absolute URL a build
 * of `main` gives of itself.
 *
 * @type {string}
 */
export const devOrigin = 'https://fjs.dev'

/**
 * A branch's preview alias, as the upload names it: lowercased, every run of
 * other characters a hyphen, cut to the DNS label's budget, with no hyphen at
 * either end. `null` for a branch with no usable alias, one that is empty or
 * does not begin with a letter, which the upload refuses.
 *
 * Different branch names can normalize to the same alias, as Workers Builds
 * aliases can; name preview branches distinctly.
 *
 * @type {(branch: string) => string | null}
 */
export const previewAlias = branch => {
    const alias = trimHyphens(trimHyphens(branch.toLowerCase().split('')
        .map(c => aliasCharacters.includes(c) ? c : '-')
        .join('')).slice(0, aliasBudget))
    return alias !== '' && aliasCharacters.slice(0, 26).includes(alias.slice(0, 1)) ? alias : null
}

/** The origin of a preview `alias` uploaded to `worker`. */
const previewOrigin = (/** @type {string} */ worker) => (/** @type {string} */ alias) =>
    `https://${alias}-${worker}.${workersSubdomain}`

/**
 * The origin a build of `branch` is published at, or `null` where nothing a
 * link can reach is.
 *
 * - `main` is the dev site: the website workflow deploys it, as the Worker's
 *   Cloudflare production deployment, from a push to `main` alone.
 * - Any other branch is its preview, at its {@link previewAlias}. A fork's
 *   pull request uploads none, so its URL names a preview that does not
 *   exist; that is harmless, since nothing links it.
 * - A local build, which names no branch, and a branch with no alias have no
 *   origin.
 *
 * @type {(branch: string | null) => string | null}
 */
export const origin = branch => {
    if (branch === null) { return null }
    if (branch === 'main') { return devOrigin }
    const alias = previewAlias(branch)
    return alias === null ? null : previewOrigin(workerName)(alias)
}

/**
 * Where the production site is published: the origin of every absolute URL
 * a build of `main` gives of itself.
 *
 * @type {string}
 */
export const productionOrigin = 'https://functionalscript.com'

/**
 * The production site's preview alias for pull request `number`: the upload
 * names a preview by the pull request rather than by its branch
 * (`WORKERS_CI_BRANCH: pr-<number>` in the website workflow).
 *
 * @type {(number: string) => string}
 */
export const productionPreviewAlias = number => `pr-${number}`

/**
 * The origin a build of the production site is published at, from the pull
 * request it is built for, if any, and its `branch`; `null` where nothing a
 * link can reach is.
 *
 * - `main` is `functionalscript.com`.
 * - A pull request's build is its preview, at its
 *   {@link productionPreviewAlias} on the production site's preview Worker.
 *   A fork's pull request uploads none, which is harmless, as for the dev
 *   site's {@link origin}.
 * - A local build names neither, and has no origin.
 *
 * @type {(pullRequest: string | null) => (branch: string | null) => string | null}
 */
export const productionSiteOrigin = pullRequest => branch =>
    branch === 'main' ? productionOrigin
        : pullRequest === null ? null
            : previewOrigin(productionPreviewWorker)(productionPreviewAlias(pullRequest))
