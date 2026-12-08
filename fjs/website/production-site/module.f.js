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
 * **One page per section.** The sections are the header's navigation —
 * Specification, Tools and Demos, with the logo and the name as Home and
 * GitHub as the link that leaves the site. Home is the root README's
 * introduction and Getting Started ({@link homeContent}); each other
 * section is a placeholder until its own task writes it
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
 * @import { Access, Mkdir, NodeProgramOptions, ReadFile, ReadWhole, Readdir, Rm, Write, WriteBytes, WriteFile } from '../../effects/node/types.ts'
 * @import { Build, NavLink, Site } from '../page/types.ts'
 * @import { Element } from '../../media/html/types.ts'
 * @import { Blocks } from '../../media/markdown/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { _Walked } from '../private.ts'
 */

import { forEachStep, history, historyStep, ioError, pureError, pureOk, step } from '../../effects/module.f.js'
import { exitStep, mkdir, readUtf8File, readWhole, writeChunks, writeUtf8File } from '../../effects/node/module.f.js'
import { tryParseBlocks } from '../../media/markdown/module.f.js'
import { ok } from '../../types/result/module.f.js'
import { readmeName, readmeNodes, readmeSection, resolveHref, slug } from '../readme/module.f.js'
import { devOrigin } from '../origin/module.f.js'
import { concat as pathConcat, parent } from '../../path/module.f.js'
import { pageHref, pagePath, pageTitle, productionSiteDir, repository, siteDescription, siteName, siteShell } from '../page/module.f.js'
import { logoPath, stylesheet, stylesheetPath } from '../style/module.f.js'
import { _isPage, _readBuild, _walk } from '../module.f.js'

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
 * The root README's sections the home page shows, by their anchors, beside
 * its introduction: what a reader needs to start. Vision, Applications,
 * Design Principles, Sponsors and License stay on the README.
 *
 * @type {readonly string[]}
 */
export const homeSections = ['getting-started']

/**
 * The README's blocks the home page shows: its introduction, everything
 * before its first `##` section, and each of the {@link homeSections} with
 * its subsections.
 *
 * **Chosen by heading, not by wording.** A section is in or out by its
 * anchor, the identity GitHub links it by, so rewording a paragraph never
 * moves it on or off the page.
 *
 * @type {(blocks: Blocks) => Blocks}
 */
export const homeBlocks = blocks => blocks.reduce(
    /** @type {(state: readonly [Blocks, boolean], block: Blocks[number]) => readonly [Blocks, boolean]} */
    (([kept, keep], block) => {
        const shown = block[0] === 'heading' && block[1] === 2 ? homeSections.includes(slug(block[2])) : keep
        return [shown ? [...kept, block] : kept, shown]
    }),
    /** @type {readonly [Blocks, boolean]} */ ([[], true]))[0]

/**
 * Where a README's link goes from the home page: where it goes on the dev
 * site, which is the repository served, and so on the dev site.
 *
 * **The dev site's rule, not a second one.** The link resolves as it would
 * on the dev site's root page — a directory or its README to its page, any
 * other file to GitHub at the build's commit — and a root-relative answer
 * is then put under {@link devOrigin}.
 *
 * @type {(commit: string | null) => (isPage: (path: string) => boolean) => (href: string) => Result<string, string>}
 */
export const devHref = commit => isPage => href => {
    const resolved = resolveHref(commit)(isPage)('.')(href)
    return resolved[0] === 'ok' && resolved[1].startsWith('/') ? ok(`${devOrigin}${resolved[1]}`) : resolved
}

/**
 * The home page's article: the {@link homeBlocks} of the root README's
 * `text`, rendered as the dev site renders a README, its links resolved
 * against the repository `tree` ({@link devHref}); or why it cannot be.
 *
 * @type {(commit: string | null) => (tree: readonly _Walked[]) => (text: string) => Result<readonly Element[], string>}
 */
export const homeContent = commit => tree => text => {
    const blocks = tryParseBlocks(text)
    if (blocks[0] === 'error') { return blocks }
    const rendered = readmeNodes(devHref(commit)(_isPage(tree)([])))(homeBlocks(blocks[1]))
    return rendered[0] === 'error' ? rendered : ok(readmeSection(readmeName)(rendered))
}

/**
 * Where a reader goes after Getting Started: each of the {@link sections}.
 *
 * @type {readonly Element[]}
 */
export const next = [
    ['h2', 'Where next'],
    ['ul', ...sections.map(({ dir, title }) => /** @type {Element} */ (['li', ['a', { href: pageHref(dir) }, title]]))],
]

/**
 * Every page of the site, as its directory and its HTML: Home at the root,
 * with `home` as its content, then each of the {@link sections}.
 *
 * @type {(build: Build) => (home: readonly Element[]) => readonly (readonly [string, string])[]}
 */
export const pages = build => home => {
    const shell = siteShell(productionSite)(build)
    /** @type {readonly [string, string]} */
    const homePage = ['.', shell({ href: pageHref('.'), title: siteName, description: siteDescription })(
        ['main', ...home, ...next])]
    return [homePage, ...sections.map(({ dir, title }) => /** @type {const} */ ([dir,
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
 * The whole site, written for `build` with `home` as the home page's
 * content: the pages, the stylesheet, then the {@link assets}.
 *
 * @type {(build: Build) => (home: readonly Element[]) => Effect<Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>}
 */
export const writeSite = build => home => {
    const written = forEachStep(pureOk(pages(build)(home)), writePage)
    const styled = step(written, () => writeUtf8File(outputPath(stylesheetPath.slice(1)), stylesheet))
    return step(styled, () => forEachStep(pureOk(assets), copyAsset))
}

/**
 * `npm run production-site`: the build the dev site's pages get
 * ({@link _readBuild}), so a preview's pages name its branch and commit and
 * every page's footer links the same funding channels; then the repository
 * walked and the root README read, for the home page.
 *
 * **A README the home page cannot render fails the build.** The dev site
 * shows such a README as a note on its directory's page; here it is the
 * home page, and a home page that is a note is not one to publish.
 *
 * @type {(options: NodeProgramOptions) => Effect<Access | Mkdir | ReadFile | ReadWhole | Readdir | Rm | Write | WriteBytes | WriteFile, 0, number>}
 */
export const main = ({ env }) => {
    const build = history(_readBuild(env))
    const walked = historyStep(build, () => _walk('.'))
    const read = historyStep(walked, () => readUtf8File(readmeName))
    const content = step(read, ([text, tree, b]) => {
        const home = homeContent(b.commit)(tree)(text)
        return home[0] === 'error'
            ? pureError(ioError({ message: `${readmeName}: ${home[1]}` }))
            : pureOk(/** @type {const} */ ([b, home[1]]))
    })
    const written = step(content, ([b, home]) => writeSite(b)(home))
    return exitStep(written)
}
