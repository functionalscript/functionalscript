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
 * GitHub as the link that leaves the site. Home is the site's own
 * introduction, {@link homeSource} ({@link homeContent}); Specification is
 * the language specification and its references
 * ([`./specification`](./specification/module.f.js)); Tools is the CLI's
 * README ({@link toolsContent}); Demos is the online compiler
 * ({@link onlineCompiler}), as the dev site runs it
 * ([`../todo/production-site-mvp.md`](../todo/production-site-mvp.md)).
 *
 * **Its own directory, not the dev site's tree.** It writes everything under
 * {@link outputDirectory}, which the deployment script uploads whole: the pages,
 * the stylesheet and the icons, each at the root-relative path the dev site
 * serves it at, so the shared parts link the same URLs on both sites.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../effects/types.ts'
 * @import { Access, Catch, Import, Mkdir, NodeProgramOptions, ReadFile, ReadWhole, Readdir, Rm, Write, WriteBytes, WriteFile } from '../../effects/node/types.ts'
 * @import { Build, NavLink, PageDemo, Site, Walked } from '../page/types.ts'
 * @import { StringSet } from '../../types/string_set/types.ts'
 * @import { Element } from '../../media/html/types.ts'
 * @import { Blocks } from '../../media/markdown/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { SpecPage } from './specification/types.ts'
 */

import { foldStep, forEachStep, history, historyStep, ioError, mapStep, pureError, pureOk, step } from '../../effects/module.f.js'
import { exitStep, mkdir, readUtf8File, readWhole, writeChunks, writeUtf8File } from '../../effects/node/module.f.js'
import { tryParseBlocks } from '../../media/markdown/module.f.js'
import { ok } from '../../types/result/module.f.js'
import { contains, set as addPath, empty as noPaths } from '../../types/string_set/module.f.js'
import { readmeName, readmeNodes, readmeSection, slug } from '../readme/module.f.js'
import { concat as pathConcat, parent } from '../../path/module.f.js'
import { catalogueLayout, demoRuntime, demoSection, pageHref, pagePath, pageTitle, readmeDescription, repository, siteDescription, siteName, siteShell } from '../page/module.f.js'
import { logoPath, stylesheet, stylesheetPath } from '../style/module.f.js'
import { cliMain, cliRuntime } from '../cli/module.f.js'
import { stringLiteral } from '../../js/string_escape/module.f.js'
import { _isPage, _prerender, _reachable, _readBuild, _walk } from '../module.f.js'
import { productionSiteDir } from '../../dev/module.f.js'
import { earlyInputCapture } from '../demo/sharing/module.f.js'
import { chaptersLabel, cliRoute, outputFormats, panel, panelSections, publicHref, routeOf, siteHref, sourceFile, specPages, specRoute, specSources } from './specification/module.f.js'

/**
 * Where the site is written: {@link productionSiteDir}.
 *
 * @type {string}
 */
export const outputDirectory = productionSiteDir

/** The Tools section's route, which the header links. @type {string} */
export const toolsRoute = 'tools'

/** The Demos section's route, which the header links. @type {string} */
export const demosRoute = 'demos'

/**
 * The site's sections after Home, each a directory with its page: the
 * header links them in this order.
 *
 * @type {readonly { readonly dir: string, readonly title: string }[]}
 */
export const sections = [
    { dir: specRoute, title: 'Specification' },
    { dir: toolsRoute, title: 'Tools' },
    { dir: demosRoute, title: 'Demos' },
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

/** The drawer script, root-relative. @type {string} */
export const drawerRuntime = '/fjs/website/directory-runtime.mjs'

/**
 * The Specification section's pages: the production site, loading the
 * drawer that holds the panel on a narrow screen, with the panel's sections
 * as its buttons.
 *
 * @type {Site}
 */
export const specSite = {
    ...productionSite,
    scripts: [['script', { type: 'module' },
        `import { startDirectoryDrawer } from '${drawerRuntime}'\nstartDirectoryDrawer(document.querySelector('[data-directory-layout]'), [${panelSections.map(stringLiteral).join(', ')}])`]],
}

/** The online compiler, the Demos page's demo, root-relative. @type {string} */
export const onlineCompiler = '/fjs/compiler/demo.f.js'

/**
 * The Demos page: the production site, loading what a demo needs before its
 * runtime has loaded, as the dev site's pages do.
 *
 * @type {Site}
 */
export const demosSite = { ...productionSite, scripts: [earlyInputCapture] }

/**
 * The scripts the site's pages load, as repository paths: what, with every
 * module they import, the site serves. The online compiler is one, though
 * no page imports it by name: the demo runtime loads it with `import()`,
 * which the import graph cannot follow.
 *
 * @type {readonly string[]}
 */
export const scripts = [drawerRuntime.slice(1), cliRuntime.slice(1), demoRuntime.slice(1), onlineCompiler.slice(1)]

/**
 * What introduces the online compiler: its name, and where its outputs are
 * specified. What it does is the demo's own description, which it shows.
 *
 * @type {readonly Element[]}
 */
export const demosIntro = [
    ['h1', 'Online compiler'],
    ['p', 'What each output holds, and what it refuses: ', ['a', { href: pageHref(routeOf(outputFormats)) }, 'Output formats'], '.'],
]

/**
 * The home page's source: an introduction written for a reader new to
 * FunctionalScript, rather than the root README, which is written for
 * GitHub, npm and contributors.
 *
 * @type {string}
 */
export const homeSource = 'fjs/website/production-site/home.md'

/**
 * A README's blocks a page shows: its introduction, everything before its
 * first `##` section, and each section whose anchor is `shown`, with its
 * subsections.
 *
 * **Chosen by heading, not by wording.** A section is in or out by its
 * anchor, the identity GitHub links it by, so rewording a paragraph never
 * moves it on or off the page.
 *
 * @type {(shown: (anchor: string) => boolean) => (blocks: Blocks) => Blocks}
 */
export const selectSections = shown => blocks => blocks.reduce(
    // One block: kept where its section is shown, a `##` heading starting
    // the next section. It reads `shown`, so it stays in this scope.
    /** @type {(state: readonly [Blocks, boolean], block: Blocks[number]) => readonly [Blocks, boolean]} */
    (([kept, keep], block) => {
        const inShown = block[0] === 'heading' && block[1] === 2 ? shown(slug(block[2])) : keep
        return [inShown ? [...kept, block] : kept, inShown]
    }),
    /** @type {readonly [Blocks, boolean]} */ ([[], true]))[0]

/** Where the CLI's README is, which the Tools page shows. @type {string} */
export const toolsSource = 'fjs'

/** The CLI's README, as the Tools page reads it. @type {string} */
export const toolsReadme = pathConcat(toolsSource)(readmeName)

/**
 * The CLI README's sections the Tools page leaves out, by their anchors:
 * the preview commands, which the main site does not document, and the
 * code's layout, which is for contributors.
 *
 * @type {readonly string[]}
 */
export const toolsHidden = ['preview', 'architecture']

/**
 * The CLI README's blocks the Tools page shows: all but the
 * {@link toolsHidden}.
 *
 * @type {(blocks: Blocks) => Blocks}
 */
export const toolsBlocks = selectSections(anchor => !toolsHidden.includes(anchor))

/**
 * Whether a repository path is a page of the Specification section, from a
 * walked `tree`.
 *
 * @type {(tree: readonly Walked[]) => (path: string) => boolean}
 */
const isSpecPageOf = tree => {
    const pages = specSources(tree).reduce(
        /** @type {(set: StringSet, path: string) => StringSet} */((set, path) => addPath(path)(set)), noPaths)
    return path => contains(path)(pages)
}

/**
 * The site's routes a page may link by their own path, `/tools/` say: each
 * section and the CLI reference. No repository path holds them, so only a
 * page written for this site links them.
 *
 * @type {readonly string[]}
 */
export const siteRoutes = [...sections.map(({ dir }) => dir), cliRoute]

/**
 * Where a link to one of the {@link siteRoutes} goes, `/route/` with an
 * optional fragment: its page. Any other link is `null`.
 *
 * @type {(href: string) => string | null}
 */
export const routeHref = href => {
    const hash = href.indexOf('#')
    const cut = hash === -1 ? href.length : hash
    const path = href.slice(0, cut)
    const route = path.slice(1, -1)
    return path.startsWith('/') && path.endsWith('/') && siteRoutes.includes(route)
        ? `${pageHref(route)}${href.slice(cut)}`
        : null
}

/**
 * Where a README's link goes on this site, from `dir` in a walked `tree`:
 * a {@link routeHref} opens its page, and any other link follows the
 * Specification section's rule ({@link siteHref}), with the dev site's pages
 * and this section's.
 *
 * @type {(commit: string | null) => (tree: readonly Walked[]) => (dir: string) => (href: string) => Result<string, string>}
 */
export const treeHref = commit => tree => {
    const resolve = siteHref(commit)(_isPage(tree)([]))(isSpecPageOf(tree))
    return dir => {
        const fromDir = resolve(dir)
        return href => {
            const route = routeHref(href)
            return route === null ? fromDir(href) : ok(route)
        }
    }
}

/**
 * Where a link on a page of the Specification section goes, from `dir` in a
 * walked `tree`: a {@link routeHref} opens its page, and any other link
 * follows {@link publicHref}, which refuses what a public page does not hold.
 *
 * @type {(tree: readonly Walked[]) => (dir: string) => (href: string) => Result<string, string>}
 */
export const specHref = tree => {
    const resolve = publicHref(isSpecPageOf(tree))
    return dir => {
        const fromDir = resolve(dir)
        return href => {
            const route = routeHref(href)
            return route === null ? fromDir(href) : ok(route)
        }
    }
}

/**
 * A page's article: the README in `dir`, its `text`, with the blocks
 * `select` keeps, rendered as the dev site renders a README, its links
 * resolved against the repository `tree` ({@link treeHref}); or why it
 * cannot be.
 *
 * @type {(select: (blocks: Blocks) => Blocks) => (dir: string) => (commit: string | null) => (tree: readonly Walked[]) => (text: string) => Result<readonly Element[], string>}
 */
export const readmeContent = select => dir => commit => tree => text => {
    const blocks = tryParseBlocks(text)
    if (blocks[0] === 'error') { return blocks }
    const rendered = readmeNodes(treeHref(commit)(tree)(dir))(select(blocks[1]))
    return rendered[0] === 'error' ? rendered : ok(readmeSection(readmeName)(rendered))
}

/**
 * The home page's article: the whole of {@link homeSource}, its links
 * resolved from its own directory.
 *
 * @type {(commit: string | null) => (tree: readonly Walked[]) => (text: string) => Result<readonly Element[], string>}
 */
export const homeContent = readmeContent(blocks => blocks)(parent(homeSource))

/**
 * The Tools page's article: the CLI README's {@link toolsBlocks}.
 *
 * @type {(commit: string | null) => (tree: readonly Walked[]) => (text: string) => Result<readonly Element[], string>}
 */
export const toolsContent = readmeContent(toolsBlocks)(toolsSource)

/**
 * What follows the Tools page's article: where the commands are described
 * in full, on the Specification section, rather than repeated here.
 *
 * @type {readonly Element[]}
 */
export const toolsReference = [
    ['h2', 'Reference'],
    ['ul',
        ['li', ['a', { href: pageHref(cliRoute) }, 'CLI Reference'], ': every command, its usage and examples'],
        ['li', ['a', { href: pageHref(routeOf(outputFormats)) }, 'Output formats'], ': what ', ['code', 'fjs compile'], ' writes for each output name']],
]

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
 * with `home` as its content; the Specification section's `spec` pages and
 * the CLI reference, each beside the section's panel; the Tools page, with
 * `tools` as its content and the {@link toolsReference}; and the Demos page,
 * the {@link demosIntro} and `demo`, the online compiler.
 *
 * **The CLI reference without its documentation links.** Each command's
 * "Complete documentation" is a README in the repository, which only the dev
 * site serves, so the production site leaves the links out until it decides
 * where they should go
 * ([production-cli-documentation-links](../todo/production-cli-documentation-links.md)).
 *
 * @type {(build: Build) => (home: readonly Element[]) => (spec: readonly SpecPage[]) => (tools: readonly Element[]) => (demo: PageDemo) => readonly (readonly [string, string])[]}
 */
export const pages = build => home => spec => tools => demo => {
    const shell = siteShell(productionSite)(build)
    const specShell = siteShell(specSite)(build)
    /** @type {(route: string) => (main: Element) => Element} */
    const beside = route => catalogueLayout(chaptersLabel)(panel(spec)(route))
    /** @type {readonly [string, string]} */
    const homePage = ['.', shell({ href: pageHref('.'), title: siteName, description: siteDescription })(
        ['main', ...home, ...next])]
    const specificationPages = spec.map(({ route, title, article }) => /** @type {const} */ ([route,
        specShell({ href: pageHref(route), title: pageTitle(title), description: readmeDescription(article) ?? siteDescription })(
            beside(route)(['main', ...article]))]))
    /** @type {readonly [string, string]} */
    const cliPage = [cliRoute, specShell({ href: pageHref(cliRoute), title: pageTitle('CLI Reference'), description: siteDescription })(
        beside(cliRoute)(cliMain({ preview: false, docHref: null })))]
    /** @type {readonly [string, string]} */
    const toolsPage = [toolsRoute, shell({ href: pageHref(toolsRoute), title: pageTitle('Tools'), description: readmeDescription(tools) ?? siteDescription })(
        ['main', ...tools, ...toolsReference])]
    /** @type {readonly [string, string]} */
    const demosPage = [demosRoute, siteShell(demosSite)(build)({ href: pageHref(demosRoute), title: pageTitle('Online compiler'), description: siteDescription })(
        ['main', ...demosIntro, ...demoSection(demo)])]
    return [homePage, ...specificationPages, cliPage, toolsPage, demosPage]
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
 * The whole site, written for `build` with `home` as the home page's content,
 * `spec` as the Specification section's pages, `tools` as the Tools page's
 * content and `demo` as the Demos page's: the pages, the
 * stylesheet, then the {@link assets} and the `modules` the pages' scripts
 * load.
 *
 * @type {(build: Build) => (home: readonly Element[]) => (spec: readonly SpecPage[]) => (tools: readonly Element[]) => (demo: PageDemo) => (modules: readonly string[]) => Effect<Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>}
 */
export const writeSite = build => home => spec => tools => demo => modules => {
    const written = forEachStep(pureOk(pages(build)(home)(spec)(tools)(demo)), writePage)
    const styled = step(written, () => writeUtf8File(outputPath(stylesheetPath.slice(1)), stylesheet))
    return step(styled, () => forEachStep(pureOk([...assets, ...modules]), copyAsset))
}

/**
 * Each of `paths` read as `[path, text]`, in order.
 *
 * @type {(paths: readonly string[]) => Effect<ReadFile, readonly (readonly [string, string])[], IoChannel>}
 */
const readSources = paths => foldStep(pureOk(paths), /** @type {readonly (readonly [string, string])[]} */ ([]),
    path => read => mapStep(readUtf8File(sourceFile(path)), text => [...read, /** @type {const} */ ([path, text])]))

/**
 * `npm run production-site`: the build the dev site's pages get
 * ({@link _readBuild}), so a preview's pages name its branch and commit and
 * every page's footer links the same funding channels; then the repository
 * walked, the {@link homeSource}, the CLI's README and the specification's sources
 * read, the modules the pages' {@link scripts} reach found, and the online
 * compiler's first view rendered, as the dev site renders a demo's.
 *
 * **A page that cannot be rendered fails the build.** The dev site shows a
 * README it refuses as a note on its directory's page; here it is the home
 * page, the Tools page or a page of the specification, and a note is not
 * one to publish.
 *
 * @type {(options: NodeProgramOptions) => Effect<Access | Catch | Import | Mkdir | ReadFile | ReadWhole | Readdir | Rm | Write | WriteBytes | WriteFile, 0, number>}
 */
export const main = ({ env }) => {
    const build = history(_readBuild(env))
    const walked = historyStep(build, () => _walk('.'))
    const read = historyStep(walked, () => readUtf8File(homeSource))
    const readTools = historyStep(read, () => readUtf8File(toolsReadme))
    const sourced = historyStep(readTools, (_tools, _text, tree) => readSources(specSources(tree)))
    const reached = historyStep(sourced, () => _reachable(scripts))
    const rendered = historyStep(reached, () => _prerender(onlineCompiler))
    const content = step(rendered, ([demo, modules, sources, toolsText, text, tree, b]) => {
        const home = homeContent(b.commit)(tree)(text)
        if (home[0] === 'error') { return pureError(ioError({ message: `${homeSource}: ${home[1]}` })) }
        const tools = toolsContent(b.commit)(tree)(toolsText)
        if (tools[0] === 'error') { return pureError(ioError({ message: `${toolsReadme}: ${tools[1]}` })) }
        const spec = specPages(specHref(tree))(sources)
        return spec[0] === 'error'
            ? pureError(ioError({ message: spec[1] }))
            : pureOk(/** @type {const} */ ([b, home[1], spec[1], tools[1], demo, modules]))
    })
    const written = step(content, ([b, home, spec, tools, demo, modules]) => writeSite(b)(home)(spec)(tools)(demo)(modules))
    return exitStep(written)
}
