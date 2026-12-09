/**
 * The production site, `functionalscript.com`: the user-facing site for
 * learning and using FunctionalScript, beside the dev site at `fjs.dev`,
 * which is the repository served.
 *
 * **Built from the dev site's parts.** Every page is {@link siteShell}'s, with
 * the dev site's header, footer, stylesheet, logo and favicon; only the
 * {@link productionSite} it is given differs. So the two sites look like one
 * project, and a change to one of those parts reaches both.
 *
 * **One page per section, each a placeholder for now.** The sections are the
 * header's navigation — Specification, Tools and Demos, with the logo and the
 * name as Home and GitHub as the link that leaves the site — and each
 * section's content is its own task
 * ([`../todo/production-site-mvp.md`](../todo/production-site-mvp.md)).
 *
 * **Its own directory, not the dev site's tree.** It writes everything under
 * {@link outputDirectory}, which the `fjs` Worker uploads whole: the pages,
 * the stylesheet and the icons, each at the root-relative path the dev site
 * serves it at, so the shared parts link the same URLs on both sites.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../effects/types.ts'
 * @import { Access, Mkdir, NodeProgramOptions, ReadFile, ReadWhole, Rm, Write, WriteBytes, WriteFile } from '../../effects/node/types.ts'
 * @import { Build, NavLink, Site } from '../page/types.ts'
 */

import { forEachStep, pureOk, step } from '../../effects/module.f.js'
import { exitStep, mkdir, readWhole, writeChunks, writeUtf8File } from '../../effects/node/module.f.js'
import { concat as pathConcat, parent } from '../../path/module.f.js'
import { pageHref, pagePath, pageTitle, productionSiteDir, repository, siteDescription, siteName, siteShell } from '../page/module.f.js'
import { logoPath, stylesheet, stylesheetPath } from '../style/module.f.js'
import { _readBuild } from '../module.f.js'

/**
 * Where the site is written: {@link productionSiteDir}.
 *
 * @type {string}
 */
export const outputDirectory = productionSiteDir

/**
 * The site's sections after Home, each a directory with its page: the
 * header links them in this order.
 *
 * @type {readonly { readonly dir: string, readonly title: string }[]}
 */
export const sections = [
    { dir: 'specification', title: 'Specification' },
    { dir: 'tools', title: 'Tools' },
    { dir: 'demos', title: 'Demos' },
]

/**
 * The header's navigation: each section, then the repository.
 *
 * @type {readonly NavLink[]}
 */
export const links = [
    ...sections.map(({ dir, title }) => ({ text: title, href: pageHref(dir) })),
    { text: 'GitHub', href: repository },
]

/**
 * The production site, as {@link siteShell} takes it.
 *
 * **No origin yet.** A page gives its absolute URL and card image only where
 * the site publishes card images, and this one does not yet; so every page
 * gets the small card and no `og:url`, as a local build of the dev site does.
 *
 * **No scripts yet.** The dev site's pages load the demo input capture and
 * the fragment runtime; a page here that has a demo will bring what it needs.
 *
 * @type {Site}
 */
export const productionSite = { links, origin: () => null, scripts: [] }

/**
 * What a section's page says until its content is written.
 *
 * @type {string}
 */
export const placeholder = 'This page is coming soon.'

/**
 * Every page of the site, as its directory and its HTML: Home at the root,
 * then each of the {@link sections}.
 *
 * @type {(build: Build) => readonly (readonly [string, string])[]}
 */
export const pages = build => {
    const shell = siteShell(productionSite)(build)
    /** @type {readonly [string, string]} */
    const home = ['.', shell({ href: pageHref('.'), title: siteName, description: siteDescription })(
        ['main', ['h1', siteName], ['p', siteDescription]])]
    return [home, ...sections.map(({ dir, title }) => /** @type {const} */ ([dir,
        shell({ href: pageHref(dir), title: pageTitle(title), description: siteDescription })(
            ['main', ['h1', title], ['p', placeholder]])]))]
}

/**
 * The files the shared parts link, copied as they are: the favicon a browser
 * asks for unprompted, and the logo the header and the icons share. Each is
 * served at its repository path, as the dev site serves it.
 *
 * @type {readonly string[]}
 */
export const assets = ['favicon.ico', logoPath.slice(1)]

/** @type {(path: string) => string} */
const outputPath = path => pathConcat(outputDirectory)(path)

/** @type {(page: readonly [string, string]) => Effect<Mkdir | Rm | WriteBytes | WriteFile, void, IoChannel>} */
const writePage = ([dir, html]) => {
    const made = mkdir(outputPath(dir), { recursive: true })
    return step(made, () => writeUtf8File(outputPath(pagePath(dir)), html))
}

/** @type {(path: string) => Effect<Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>} */
const copyAsset = path => {
    const made = mkdir(outputPath(parent(path)), { recursive: true })
    const read = step(made, () => readWhole(path))
    return step(read, chunks => writeChunks(outputPath(path), chunks))
}

/**
 * The whole site, written for `build`: the pages, the stylesheet, then the
 * {@link assets}.
 *
 * @type {(build: Build) => Effect<Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>}
 */
export const writeSite = build => {
    const written = forEachStep(pureOk(pages(build)), writePage)
    const styled = step(written, () => writeUtf8File(outputPath(stylesheetPath.slice(1)), stylesheet))
    return step(styled, () => forEachStep(pureOk(assets), copyAsset))
}

/**
 * `npm run production-site`: the build the dev site's pages get
 * ({@link _readBuild}), so a preview's pages name its branch and commit and
 * every page's footer links the same funding channels.
 *
 * @type {(options: NodeProgramOptions) => Effect<Access | Mkdir | ReadFile | ReadWhole | Rm | Write | WriteBytes | WriteFile, 0, number>}
 */
export const main = ({ env }) => exitStep(step(_readBuild(env), writeSite))
