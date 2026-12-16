/**
 * @import { Dir, _Entity } from '../../effects/node/virtual/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Build } from '../page/types.ts'
 * @import { Env } from '../../effects/node/types.ts'
 * @import { Element } from '../../media/html/types.ts'
 * @import { SpecPage } from './specification/types.ts'
 * @import { PageDemo, Walked } from '../page/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { exitCode } from '../../effects/node/module.f.js'
import { defaultNodeProgramOptions, virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { demoRuntime, devLinks, repository, siteDescription } from '../page/module.f.js'
import { stylesheet } from '../style/module.f.js'
import { assets, cards, demosIntro, demosRoute, demosSite, drawerRuntime, homeContent, homeSource, links, main, next, onlineCompiler, outputDirectory, pages, productionSite, pullRequestOf, routeHref, scripts, sections, selectSections, siteRoutes, specHref, specSite, toolsBlocks, toolsContent, toolsHidden, toolsReadme, toolsReference, toolsRoute, treeHref } from './module.f.js'
import { renderSource, siteHref } from './specification/module.f.js'
import { tryParseBlocks } from '../../media/markdown/module.f.js'
import { element } from '../../media/html/module.f.js'
import { concat } from '../../types/string/module.f.js'
import { devOrigin } from '../origin/module.f.js'
import { ok } from '../../types/result/module.f.js'

/** @type {(text: string) => readonly Vec[]} */
const file = text => [utf8(text)]

/** @type {(entity: _Entity | undefined, name: string) => string} */
const textOf = (entity, name) => {
    assert(entity instanceof Array, `expected ${name} to be a file`)
    return entity.map(value => utf8ToString(/** @type {Vec} */ (value))).join('')
}

/**
 * A README in the shape of the repository's root one: an introduction, a
 * section with a subsection, and another section.
 *
 * @type {string}
 */
const readme = '# FunctionalScript\n\nSee [the spec](./spec/README.md).\n\n## Getting Started\n\nInstall it.\n\n### Compiling a module\n\nRun [it](spec/command-line/output/README.md).\n\n## License\n\nMIT.\n'

/**
 * The home page's source, linking the specification from its own directory
 * and the Demos section by its route.
 *
 * @type {string}
 */
const homeText = '# FunctionalScript\n\nSee [the spec](../../../spec/README.md).\n\n## Getting Started\n\n[Try it](/demos/).\n'

/**
 * A CLI README in the shape of the repository's: an introduction, a section
 * the Tools page shows, linking the specification, and the Preview (with a
 * subsection) and Architecture it leaves out.
 *
 * @type {string}
 */
const toolsText = '# fjs\n\nThe CLI.\n\n## Commands\n\nSee [output](../spec/command-line/output/README.md).\n\n## Preview\n\nRun `fjs-preview`.\n\n### Commands\n\nMore.\n\n## Architecture\n\nModules.\n'

/**
 * The README, the directory it links, and the two icons the shared parts
 * link, as the repository holds them.
 *
 * @type {Dir}
 */
const tree = {
    'README.md': file(readme),
    'favicon.ico': file('ico'),
    fjs: {
        'cli.f.js': file('export default 0\n'),
        'README.md': file(toolsText),
        website: {
            'favicon.svg': file('svg'),
            'directory-runtime.mjs': file('export const startDirectoryDrawer = () => {}\n'),
            'cli-runtime.mjs': file("import { matches } from './cli/search/module.f.js'\n"),
            cli: { search: { 'module.f.js': file('export const matches = 0\n') } },
            'production-site': { 'home.md': file(homeText) },
        },
    },
    spec: {
        'README.md': file('# Spec\n\n- [Command line](./command-line/README.md)\n'),
        'command-line': { 'README.md': file('# Command Line\n\nSee [the output](./output/README.md).\n'), output: { 'README.md': file('# Output\n') } },
    },
}

/**
 * Runs the program over {@link tree} with `env`, answering the site it wrote
 * and its exit code.
 *
 * @type {(env: Env, extra?: Dir) => readonly [Dir, number]}
 */
const run = (env, extra = {}) => {
    const [state, result] = virtualAt({ ...tree, ...extra })(main({ ...defaultNodeProgramOptions, env }))
    return [/** @type {Dir} */ (entry(state.root, outputDirectory)), exitCode(result)]
}

/** @type {(site: Dir, path: readonly string[]) => string} */
const pageAt = (site, path) => textOf(
    path.reduce((at, name) => /** @type {Dir} */ (entry(at, name)), site)['index.html'],
    `the page for ${path.join('/')}`)

/** @type {Build} */
const local = { commit: null, branch: null, funding: [] }

/** A home page's content, as a test passes it. @type {readonly Element[]} */
const home = [['p', 'home']]

/** A Tools page's content, as a test passes it. @type {readonly Element[]} */
const toolsPage = [['p', 'tools']]

/** The Demos page's demo, rendered as the build renders it. @type {PageDemo} */
const demo = { path: onlineCompiler, view: ['p', 'compiler'] }

/**
 * The walked tree of the proof's repository, as `treeHref` takes it.
 *
 * @type {readonly Walked[]}
 */
const walked = [
    { path: '.', files: ['README.md'], dirs: ['fjs', 'spec'] },
    { path: 'fjs', files: ['README.md', 'cli.f.js'], dirs: [] },
    { path: 'spec', files: ['README.md'], dirs: ['command-line'] },
    { path: 'spec/command-line', files: ['README.md'], dirs: ['output'] },
    { path: 'spec/command-line/output', files: ['README.md'], dirs: [] },
]

/**
 * The Specification section's pages, rendered from the proof's sources.
 *
 * @type {readonly SpecPage[]}
 */
const spec = [['spec', '# Spec\n\n- [Command line](./command-line/README.md)\n'], ['spec/command-line', '# Command Line\n'], ['spec/command-line/output', '# Output\n']]
    .flatMap(([path, text]) => {
        const page = renderSource(siteHref(null)(() => false)(p => ['spec', 'spec/command-line', 'spec/command-line/output'].includes(p)))(path)(text)
        return page[0] === 'ok' ? [page[1]] : []
    })

/** A commit, as a build names it. @type {string} */
const commit = '0123456789abcdef0123456789abcdef01234567'

export const proof = {
    // Specification, Tools and Demos, then GitHub; the logo and the name
    // are Home.
    navigation: () => {
        assertStructurallySame(sections.map(({ dir }) => dir), ['specification', 'tools', 'demos'])
        assertStructurallySame(links, [
            { text: 'Specification', href: '/specification/index.html' },
            { text: 'Tools', href: '/tools/index.html' },
            { text: 'Demos', href: '/demos/index.html' },
            { text: 'GitHub', href: repository },
        ])
    },
    // The dev site's parts, with none of the dev site's links.
    pages: () => {
        const written = pages(null)(local)(home)(spec)(toolsPage)(demo)
        assertStructurallySame(written.map(([dir]) => dir), ['.', 'specification', 'specification/command-line', 'specification/command-line/output', 'specification/cli', 'tools', 'demos'])
        for (const [dir, html] of written) {
            assert(html.includes('<header><nav aria-label="Site"><a href="/index.html" data-home="">'), html)
            assert(html.includes('<a href="/specification/index.html">Specification</a><a href="/tools/index.html">Tools</a>'
                + `<a href="/demos/index.html">Demos</a><a href="${repository}">GitHub<span aria-hidden="true"> ↗</span></a>`), html)
            for (const { href } of devLinks.slice(0, -1)) { assert(!html.includes(`href="${href}"`), href) }
            assert(html.includes('<link rel="stylesheet" href="/_main.css">'), html)
            // Only the Specification section loads the drawer, and only the
            // Demos page a demo.
            assertEq(html.includes(`import { startDirectoryDrawer } from '${drawerRuntime}'`), dir.startsWith('specification'))
            assertEq(html.includes(`import { startDemo } from '${demoRuntime}'`), dir === demosRoute)
            // A local build has no origin: the small card, and no absolute URL.
            assert(html.includes('<meta name="twitter:card" content="summary">'), html)
            assert(!html.includes('og:url'), html)
        }
        const [[, homePage], [, specification], , [, output], [, cli], [, tools], [, demos]] = written
        assert(homePage.includes(`<title>FunctionalScript</title>`), homePage)
        // The home content, then where a reader goes next.
        assert(homePage.includes('<main><p>home</p><h2>Where next</h2><ul><li><a href="/specification/index.html">Specification</a></li>'), homePage)
        // A page of the specification: its source, beside the panel, marked in it.
        assert(specification?.includes('<title>Spec · FunctionalScript</title>'), specification)
        assert(specification?.includes('<div data-directory-layout=""><aside data-catalogue="" aria-label="Specification">'), specification)
        assert(specification?.includes('<a href="/specification/index.html" aria-current="page">Overview</a>'), specification)
        assert(specification?.includes('<main><article data-readme="">'), specification)
        // The drawer opens by the panel's two sections.
        assert(specification?.includes(`startDirectoryDrawer(document.querySelector('[data-directory-layout]'), ["Specification", "Reference"])`), specification)
        assert(output?.includes('<title>Output · FunctionalScript</title>'), output)
        // The CLI reference, beside the same panel.
        assert(cli?.includes('<title>CLI Reference · FunctionalScript</title>'), cli)
        assert(cli?.includes('<a href="/specification/cli/index.html" aria-current="page">CLI Reference</a>'), cli)
        assert(cli?.includes('<main data-cli="">'), cli)
        // Without its documentation links, which only the dev site serves.
        assert(!cli?.includes('Complete documentation'), cli)
        // Only the stable commands: no preview command or its help.
        assert(cli?.includes('<strong>fjs compile</strong>'), cli)
        assert(!cli?.includes('fjs-preview'), cli)
        // The Tools page: its content, then where the commands are described in full.
        assert(tools?.includes('<title>Tools · FunctionalScript</title>'), tools)
        assert(tools?.includes('<main><p>tools</p><h2>Reference</h2><ul><li><a href="/specification/cli/index.html">CLI Reference</a>'), tools)
        assert(tools?.includes('<a href="/specification/command-line/output/index.html">Output formats</a>: what <code>fjs compile</code> writes'), tools)
        assertEq(toolsReference.length, 2)
        // The online compiler, with its first view, run by the dev site's runtime.
        assert(demos?.includes('<title>Online compiler · FunctionalScript</title>'), demos)
        assert(demos?.includes('<main><h1>Online compiler</h1><p>What each output holds, and what it refuses: <a href="/specification/command-line/output/index.html">Output formats</a>.</p>'), demos)
        assert(demos?.includes(`<div data-demo="${onlineCompiler}" data-demo-scope="${onlineCompiler}">`), demos)
        assert(demos?.includes('compiler'), demos)
        assertEq(demosIntro.length, 2)
    },
    // A preview's pages name its branch and commit, as the dev site's do.
    preview: () => {
        const [, homePage] = pages(null)({ commit: null, branch: 'claude/x', funding: [] })(home)(spec)(toolsPage)(demo)[0]
        assert(homePage.includes(`<p data-build="">Preview: <a href="${repository}/tree/claude/x">claude/x</a></p>`), homePage)
    },
    // The dev site's footer, with the same funding channels.
    footer: () => {
        const [, homePage] = pages(null)({ commit: null, branch: null, funding: [{ description: 'Patreon', address: 'https://patreon.com/x' }] })(home)(spec)(toolsPage)(demo)[0]
        assert(homePage.includes('<footer data-funding="">Support FunctionalScript: <a href="https://patreon.com/x">Patreon'), homePage)
    },
    site: () => {
        assertEq(productionSite(null).origin('main'), 'https://functionalscript.com')
        assertEq(productionSite('7').origin('claude/x'), 'https://pr-7-fjs.functionalscript.workers.dev')
        assertEq(productionSite(null).origin(null), null)
        assertStructurallySame(assets, ['favicon.ico', 'fjs/website/favicon.svg'])
    },
    // The dev site's card tags, at the site's origin: each page's own URL,
    // and its own card where its content is a rendered README.
    cards: () => {
        const article = /** @type {readonly Element[]} */ ([['article', { 'data-readme': '' }, ['p', 'tools']]])
        const written = pages('7')({ commit: null, branch: 'claude/x', funding: [] })(home)(spec)(article)(demo)
        const origin = 'https://pr-7-fjs.functionalscript.workers.dev'
        for (const [, html] of written) {
            assert(html.includes('<meta name="twitter:card" content="summary_large_image">'), html)
            assert(html.includes('<meta property="og:title"'), html)
            assert(html.includes('<meta property="og:description"'), html)
        }
        const [[, homePage], [, specification], , , [, cli], [, tools], [, demos]] = written
        assert(homePage.includes(`<meta property="og:url" content="${origin}/index.html">`), homePage)
        assert(homePage.includes(`<meta property="og:image" content="${origin}/_card.png">`), homePage)
        assert(specification?.includes(`<meta property="og:url" content="${origin}/specification/index.html">`), specification)
        assert(specification?.includes(`<meta property="og:image" content="${origin}/specification/_card.png">`), specification)
        assert(specification?.includes('<meta property="og:image:alt" content="Spec · FunctionalScript">'), specification)
        assert(tools?.includes(`<meta property="og:image" content="${origin}/tools/_card.png">`), tools)
        // The CLI reference and the Demos page, which are not READMEs, too.
        assert(cli?.includes(`<meta property="og:image" content="${origin}/specification/cli/_card.png">`), cli)
        assert(cli?.includes('<meta property="og:image:alt" content="CLI Reference · FunctionalScript">'), cli)
        assert(demos?.includes(`<meta property="og:image" content="${origin}/demos/_card.png">`), demos)
        assertStructurallySame(cards(home)(spec)(article)(demo).map(([dir]) => dir), ['.', 'specification', 'specification/command-line', 'specification/command-line/output', 'tools', 'specification/cli', 'demos'])
        // Home's card always, the site's name where its content is not a
        // README; a Tools page that is not one has none.
        const [homeCard, cliCard, demosCard] = cards(home)([])(toolsPage)(demo)
        assertStructurallySame(homeCard, ['.', [['h1', 'FunctionalScript'], ['p', siteDescription]]])
        // The reference as its page shows it, and the compiler's first view.
        assertEq(cliCard?.[0], 'specification/cli')
        assertEq(demosCard?.[0], 'demos')
        assertStructurallySame(demosCard?.[1].slice(0, 2), demosIntro)
    },
    pullRequestOf: () => {
        assertEq(pullRequestOf({ PULL_REQUEST_NUMBER: '42' }), '42')
        assertEq(pullRequestOf({ PULL_REQUEST_NUMBER: '' }), null)
        assertEq(pullRequestOf({}), null)
        assertEq(pullRequestOf({ PULL_REQUEST_NUMBER: '4x' }), null)
    },
    // Every page, the stylesheet and both icons, under the output directory
    // and nowhere else.
    writes: () => {
        const [site, code] = run({ WORKERS_CI_BRANCH: 'claude/x', PULL_REQUEST_NUMBER: '7' }, {
            'funding.json': file('{"funding":{"channels":[{"address":"https://patreon.com/x","description":"Patreon"}]}}'),
        })
        assertEq(code, 0)
        assert(pageAt(site, []).includes('Preview: '), pageAt(site, []))
        assert(pageAt(site, []).includes('Patreon'), pageAt(site, []))
        assert(pageAt(site, []).includes('<meta property="og:url" content="https://pr-7-fjs.functionalscript.workers.dev/index.html">'), pageAt(site, []))
        // A card page beside each page with a card of its own, and their list.
        assertEq(textOf(site['_cards.json'], '_cards.json'), '[".","specification","specification/command-line","specification/command-line/output","tools","specification/cli","demos"]')
        assert(textOf(site['_card.html'], '_card.html').includes('data-card'), '_card.html')
        assert(textOf(/** @type {Dir} */ (site.tools)['_card.html'], 'tools/_card.html').includes('The CLI.'), 'tools/_card.html')
        const demosCard = textOf(/** @type {Dir} */ (site.demos)['_card.html'], 'demos/_card.html')
        assert(demosCard.includes('Online compiler') && !demosCard.includes('startDemo'), demosCard)
        const cliCard = textOf(/** @type {Dir} */ (/** @type {Dir} */ (site.specification).cli)['_card.html'], 'specification/cli/_card.html')
        assert(cliCard.includes('FunctionalScript CLI') && !cliCard.includes('cli-runtime.mjs'), cliCard)
        // The compiler is not in this tree, so its first view is left to the
        // runtime, as the dev site leaves a demo it cannot render.
        assert(pageAt(site, ['demos']).includes(`<div data-demo="${onlineCompiler}" data-demo-scope="${onlineCompiler}"></div>`), pageAt(site, ['demos']))
        assertEq(textOf(site['_main.css'], '_main.css'), stylesheet)
        assertEq(textOf(site['favicon.ico'], 'favicon.ico'), 'ico')
        assertEq(textOf(/** @type {Dir} */ (/** @type {Dir} */ (site.fjs).website)['favicon.svg'], 'favicon.svg'), 'svg')
    },
    // A README's introduction, and the sections whose anchors are shown.
    selectSections: () => {
        const blocks = tryParseBlocks(readme)
        assert(blocks[0] === 'ok', 'parsed')
        assertStructurallySame(selectSections(() => false)(blocks[1]), blocks[1].slice(0, 2))
        assertStructurallySame(selectSections(() => true)(blocks[1]), blocks[1])
    },
    // All of the CLI README but its preview commands and its Architecture.
    toolsBlocks: () => {
        assertEq(toolsRoute, 'tools')
        assertEq(toolsReadme, 'fjs/README.md')
        assertStructurallySame(toolsHidden, ['preview', 'architecture'])
        const blocks = tryParseBlocks(toolsText)
        assert(blocks[0] === 'ok', 'parsed')
        assertStructurallySame(toolsBlocks(blocks[1]), blocks[1].slice(0, 4))
    },
    // Its links resolve from its own directory, the specification's here.
    toolsContent: () => {
        const content = toolsContent(null)(walked)(toolsText)
        assert(content[0] === 'ok', 'rendered')
        const text = content[1].map(e => concat(element(e))).join('')
        assert(text.includes('href="/specification/command-line/output/index.html"'), text)
        assert(!text.includes('Architecture'), text)
        assert(!text.includes('fjs-preview'), text)
    },
    // The site's own introduction, not the root README.
    homeSource: () => assertEq(homeSource, 'fjs/website/production-site/home.md'),
    // A section or the CLI reference, by its route, opens its page.
    routeHref: () => {
        assertStructurallySame(siteRoutes, ['specification', 'tools', 'demos', 'specification/cli'])
        assertEq(routeHref('/demos/'), '/demos/index.html')
        assertEq(routeHref('/specification/cli/#usage'), '/specification/cli/index.html#usage')
        // Only a whole route, root-relative and ending with a slash.
        assertEq(routeHref('/tools'), null)
        assertEq(routeHref('tools/'), null)
        assertEq(routeHref('/fjs/'), null)
        assertEq(routeHref('/'), null)
        assertEq(routeHref('#demos'), null)
    },
    // A route opens its page, a link into the specification opens it here;
    // any other, on the dev site.
    treeHref: () => {
        const href = treeHref(null)(walked)('.')
        assertStructurallySame(href('/tools/'), ok('/tools/index.html'))
        assertStructurallySame(href('./spec/README.md'), ok('/specification/index.html'))
        assertStructurallySame(href('spec/command-line/output/README.md'), ok('/specification/command-line/output/index.html'))
        assertStructurallySame(href('fjs/'), ok(`${devOrigin}/fjs/index.html`))
        assertStructurallySame(treeHref(commit)(walked)('.')('fjs/cli.f.js'), ok(`${repository}/blob/${commit}/fjs/cli.f.js`))
    },
    // A page of the section links its own pages and a route, and an address
    // outside the repository; a file, and the dev site, are refused.
    specHref: () => {
        const href = specHref(walked)('spec')
        assertStructurallySame(href('/tools/'), ok('/tools/index.html'))
        assertStructurallySame(href('./command-line/README.md#x'), ok('/specification/command-line/index.html#x'))
        assertStructurallySame(href('https://tc39.es/ecma262/#sec-x'), ok('https://tc39.es/ecma262/#sec-x'))
        assertEq(href('../fjs/cli.f.js')[0], 'error')
        assertEq(href('../fjs/')[0], 'error')
        assertEq(href(`${devOrigin}/fjs/`)[0], 'error')
    },
    // The Specification section loads the drawer; the scripts the site
    // serves are the drawer's and the CLI reference's.
    scripts: () => {
        assertStructurallySame(scripts, ['fjs/website/directory-runtime.mjs', 'fjs/website/cli-runtime.mjs', 'fjs/website/demo-runtime.mjs', 'fjs/compiler/demo.f.js'])
        assertStructurallySame(specSite(null).links, productionSite(null).links)
        assertEq(specSite(null).scripts.length, 1)
        assertStructurallySame(demosSite(null).links, productionSite(null).links)
        assertEq(demosSite(null).scripts.length, 1)
    },
    homeContent: {
        // Rendered as the dev site renders a README, inside its article.
        rendered: () => {
            const content = homeContent(null)(walked)(homeText)
            assert(content[0] === 'ok', 'rendered')
            const text = content[1].map(e => concat(element(e))).join('')
            assert(text.startsWith('<article data-readme="">'), text)
            // Its links resolve from its own directory, and a route opens
            // its page.
            assert(text.includes('href="/specification/index.html"'), text)
            assert(text.includes('href="/demos/index.html"'), text)
            // The whole source: every section.
            assert(text.includes('Getting Started'), text)
        },
        // A source the parser refuses, and one whose link the page cannot place.
        refusedText: () => assertEq(homeContent(null)([])('```\n')[0], 'error'),
        refusedLink: () => assertEq(homeContent(null)([])('[out](../../../../x)\n')[0], 'error'),
    },
    // The site's introduction on the home page, not the root README, then
    // where to go next.
    writesHome: () => {
        const [site, code] = run({})
        assertEq(code, 0)
        const homePage = pageAt(site, [])
        assert(homePage.includes('<article data-readme="">'), homePage)
        assert(homePage.includes('href="/specification/index.html"'), homePage)
        assert(homePage.includes('href="/demos/index.html">Try it'), homePage)
        assert(!homePage.includes('Install it.'), homePage)
        assertEq(next.length, 2)
        assert(homePage.includes('<h2>Where next</h2>'), homePage)
    },
    // The specification's pages, the CLI reference, and the scripts they load
    // with every module those import.
    writesSpecification: () => {
        const [site, code] = run({})
        assertEq(code, 0)
        assert(pageAt(site, ['specification']).includes('<h1 id="spec">Spec</h1>'), pageAt(site, ['specification']))
        const commandLine = pageAt(site, ['specification', 'command-line'])
        assert(commandLine.includes('href="/specification/command-line/output/index.html"'), commandLine)
        assert(pageAt(site, ['specification', 'command-line', 'output']).includes('Output'), 'output')
        assert(pageAt(site, ['specification', 'cli']).includes('data-cli'), 'cli')
        const website = /** @type {Dir} */ (/** @type {Dir} */ (site.fjs).website)
        assert(website['directory-runtime.mjs'] !== undefined, 'the drawer')
        assert(website['cli-runtime.mjs'] !== undefined, 'the CLI runtime')
        assert(entry(/** @type {Dir} */ (entry(/** @type {Dir} */ (website.cli), 'search')), 'module.f.js') !== undefined, 'what it imports')
    },
    // The CLI README, on the Tools page.
    writesTools: () => {
        const [site, code] = run({})
        assertEq(code, 0)
        const tools = pageAt(site, ['tools'])
        assert(tools.includes('<h1 id="fjs">fjs</h1>'), tools)
        assert(!tools.includes('Modules.'), tools)
        assert(tools.includes('<h2>Reference</h2>'), tools)
    },
    // A CLI README the Tools page cannot render fails the build.
    refusedTools: () => {
        const [state, result] = virtualAt({ ...tree, fjs: { ...tree.fjs, 'README.md': file('[out](../../x)\n') } })(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(state.root, outputDirectory), undefined)
    },
    // A specification page that cannot be rendered fails the build.
    refusedSpecification: () => {
        const [state, result] = virtualAt({ ...tree, spec: { 'README.md': file('[out](../../x)\n') } })(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(state.root, outputDirectory), undefined)
    },
    // A specification page that links the repository fails the build: that
    // text belongs in the page's `README.dev.md`.
    refusedSpecificationLink: () => {
        const [state, result] = virtualAt({ ...tree, spec: { 'README.md': file('See [the CLI](../fjs/cli.f.js).\n') } })(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(state.root, outputDirectory), undefined)
    },
    // A home page source that cannot be rendered fails the build.
    refusedHome: () => {
        const fjs = /** @type {Dir} */ (tree.fjs)
        const website = /** @type {Dir} */ (fjs.website)
        const broken = { ...website, 'production-site': { 'home.md': file('[out](../../../../x)\n') } }
        const [state, result] = virtualAt({ ...tree, fjs: { ...fjs, website: broken } })(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(state.root, outputDirectory), undefined)
    },
    // A missing icon fails the build rather than ship a site that links it.
    missingAsset: () => {
        const { 'favicon.ico': _icon, ...withoutIcon } = tree
        const [state, result] = virtualAt(withoutIcon)(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(/** @type {Dir} */ (entry(state.root, outputDirectory)), 'favicon.ico'), undefined)
    },
}
