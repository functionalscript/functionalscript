/**
 * @import { Dir, _Entity } from '../../effects/node/virtual/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Build } from '../page/types.ts'
 * @import { Env } from '../../effects/node/types.ts'
 * @import { Element } from '../../media/html/types.ts'
 * @import { SpecPage } from './specification/types.ts'
 * @import { Walked } from '../page/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { exitCode } from '../../effects/node/module.f.js'
import { defaultNodeProgramOptions, virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { devLinks, repository } from '../page/module.f.js'
import { stylesheet } from '../style/module.f.js'
import { assets, docHref, drawerRuntime, homeBlocks, homeContent, homeSections, links, main, next, outputDirectory, pages, placeholder, productionSite, scripts, sections, specSite, treeHref } from './module.f.js'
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
 * A root README in the shape of the repository's: an introduction, a
 * section the home page shows with a subsection, and one it leaves out.
 *
 * @type {string}
 */
const readme = '# FunctionalScript\n\nSee [the spec](./spec/README.md).\n\n## Getting Started\n\nInstall it.\n\n### Compiling a module\n\nRun [it](spec/command-line/output.md).\n\n## License\n\nMIT.\n'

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
        website: {
            'favicon.svg': file('svg'),
            'directory-runtime.mjs': file('export const startDirectoryDrawer = () => {}\n'),
            'cli-runtime.mjs': file("import { matches } from './cli/search/module.f.js'\n"),
            cli: { search: { 'module.f.js': file('export const matches = 0\n') } },
        },
    },
    spec: {
        'README.md': file('# Spec\n\n- [Command line](./command-line/README.md)\n'),
        'command-line': { 'README.md': file('# Command Line\n\nSee [the CLI](../../fjs/cli.f.js).\n'), 'output.md': file('# Output\n') },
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

/**
 * The walked tree of the proof's repository, as `treeHref` takes it.
 *
 * @type {readonly Walked[]}
 */
const walked = [
    { path: '.', files: ['README.md'], dirs: ['fjs', 'spec'] },
    { path: 'fjs', files: ['cli.f.js'], dirs: [] },
    { path: 'spec', files: ['README.md'], dirs: ['command-line'] },
    { path: 'spec/command-line', files: ['README.md', 'output.md'], dirs: [] },
]

/**
 * The Specification section's pages, rendered from the proof's sources.
 *
 * @type {readonly SpecPage[]}
 */
const spec = [['spec', '# Spec\n\n- [Command line](./command-line/README.md)\n'], ['spec/command-line', '# Command Line\n'], ['spec/command-line/output.md', '# Output\n']]
    .flatMap(([path, text]) => {
        const page = renderSource(siteHref(null)(() => false)(p => ['spec', 'spec/command-line', 'spec/command-line/output.md'].includes(p)))(path)(text)
        return page[0] === 'ok' ? [page[1]] : []
    })

/** The CLI reference's documentation links, as a local build makes them. */
const docs = docHref(null)(walked)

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
        const written = pages(local)(home)(spec)(docs)
        assertStructurallySame(written.map(([dir]) => dir), ['.', 'specification', 'specification/command-line', 'specification/command-line/output', 'specification/cli', 'tools', 'demos'])
        for (const [dir, html] of written) {
            assert(html.includes('<header><nav aria-label="Site"><a href="/index.html" data-home="">'), html)
            assert(html.includes('<a href="/specification/index.html">Specification</a><a href="/tools/index.html">Tools</a>'
                + `<a href="/demos/index.html">Demos</a><a href="${repository}">GitHub<span aria-hidden="true"> ↗</span></a>`), html)
            for (const { href } of devLinks.slice(0, -1)) { assert(!html.includes(`href="${href}"`), href) }
            assert(html.includes('<link rel="stylesheet" href="/_main.css">'), html)
            // Only the Specification section loads a script: the drawer.
            assertEq(html.includes(`import { startDirectoryDrawer } from '${drawerRuntime}'`), dir.startsWith('specification'))
            // No origin: the small card, and no absolute URL.
            assert(html.includes('<meta name="twitter:card" content="summary">'), html)
            assert(!html.includes('og:url'), html)
        }
        const [[, homePage], [, specification], , [, output], [, cli], [, tools]] = written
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
        // Its documentation links leave the site, which does not serve the
        // repository: none is root-relative.
        assert(cli?.includes(`<a href="${devOrigin}/fjs/`), cli)
        assert(!cli?.includes('<a href="/fjs/'), cli)
        assert(tools?.includes(`<main><h1>Tools</h1><p>${placeholder}</p></main>`), tools)
    },
    // A preview's pages name its branch and commit, as the dev site's do.
    preview: () => {
        const [, homePage] = pages({ commit: null, branch: 'claude/x', funding: [] })(home)(spec)(docs)[0]
        assert(homePage.includes(`<p data-build="">Preview: <a href="${repository}/tree/claude/x">claude/x</a></p>`), homePage)
    },
    // The dev site's footer, with the same funding channels.
    footer: () => {
        const [, homePage] = pages({ commit: null, branch: null, funding: [{ description: 'Patreon', address: 'https://patreon.com/x' }] })(home)(spec)(docs)[0]
        assert(homePage.includes('<footer data-funding="">Support FunctionalScript: <a href="https://patreon.com/x">Patreon'), homePage)
    },
    site: () => {
        assertEq(productionSite.origin('main'), null)
        assertStructurallySame(assets, ['favicon.ico', 'fjs/website/favicon.svg'])
    },
    // Every page, the stylesheet and both icons, under the output directory
    // and nowhere else.
    writes: () => {
        const [site, code] = run({ WORKERS_CI_BRANCH: 'claude/x' }, {
            'funding.json': file('{"funding":{"channels":[{"address":"https://patreon.com/x","description":"Patreon"}]}}'),
        })
        assertEq(code, 0)
        assert(pageAt(site, []).includes('Preview: '), pageAt(site, []))
        assert(pageAt(site, []).includes('Patreon'), pageAt(site, []))
        for (const { dir, title } of sections.slice(1)) { assert(pageAt(site, [dir]).includes(`<h1>${title}</h1>`), dir) }
        assertEq(textOf(site['_main.css'], '_main.css'), stylesheet)
        assertEq(textOf(site['favicon.ico'], 'favicon.ico'), 'ico')
        assertEq(textOf(/** @type {Dir} */ (/** @type {Dir} */ (site.fjs).website)['favicon.svg'], 'favicon.svg'), 'svg')
    },
    // The introduction and Getting Started, by anchor: a subsection stays
    // with its section, and the next section is left out.
    homeBlocks: () => {
        assertStructurallySame(homeSections, ['getting-started'])
        const blocks = tryParseBlocks(readme)
        assert(blocks[0] === 'ok', 'parsed')
        assertStructurallySame(homeBlocks(blocks[1]), blocks[1].slice(0, 6))
        assertEq(blocks[1].length, 8)
    },
    // A link into the specification opens it here; any other, on the dev site.
    treeHref: () => {
        const href = treeHref(null)(walked)('.')
        assertStructurallySame(href('./spec/README.md'), ok('/specification/index.html'))
        assertStructurallySame(href('spec/command-line/output.md'), ok('/specification/command-line/output/index.html'))
        assertStructurallySame(href('fjs/'), ok(`${devOrigin}/fjs/index.html`))
        assertStructurallySame(treeHref(commit)(walked)('.')('fjs/cli.f.js'), ok(`${repository}/blob/${commit}/fjs/cli.f.js`))
    },
    // A command's documentation, as every link of the site goes: a
    // directory's README to its dev page, any other file to GitHub at the
    // commit, or to the dev site without one.
    docHref: () => {
        assertEq(docs('spec/README.md'), '/specification/index.html')
        assertEq(docs('fjs/README.md'), `${devOrigin}/fjs/index.html`)
        assertEq(docs('fjs/cli.f.js'), `${devOrigin}/fjs/cli.f.js`)
        assertEq(docHref(commit)(walked)('fjs/cli.f.js'), `${repository}/blob/${commit}/fjs/cli.f.js`)
    },
    throw: {
        // A command table naming no file in the repository fails the build.
        docHrefOutside: () => docs('../outside.md'),
    },
    // The Specification section loads the drawer; the scripts the site
    // serves are the drawer's and the CLI reference's.
    scripts: () => {
        assertStructurallySame(scripts, ['fjs/website/directory-runtime.mjs', 'fjs/website/cli-runtime.mjs'])
        assertStructurallySame(specSite.links, productionSite.links)
        assertEq(specSite.scripts.length, 1)
    },
    homeContent: {
        // Rendered as the dev site renders a README, inside its article.
        rendered: () => {
            const content = homeContent(null)(walked)(readme)
            assert(content[0] === 'ok', 'rendered')
            const text = content[1].map(e => concat(element(e))).join('')
            assert(text.startsWith('<article data-readme="">'), text)
            assert(text.includes('href="/specification/index.html"'), text)
            assert(text.includes('Compiling a module'), text)
            assert(!text.includes('License'), text)
        },
        // A README the parser refuses, and one whose link the page cannot place.
        refusedText: () => assertEq(homeContent(null)([])('```\n')[0], 'error'),
        refusedLink: () => assertEq(homeContent(null)([])('[out](../x)\n')[0], 'error'),
    },
    // The README on the home page, then where to go next.
    writesHome: () => {
        const [site, code] = run({})
        assertEq(code, 0)
        const homePage = pageAt(site, [])
        assert(homePage.includes('<article data-readme="">'), homePage)
        assert(homePage.includes('href="/specification/index.html"'), homePage)
        assert(!homePage.includes('MIT.'), homePage)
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
        assert(commandLine.includes(`href="${devOrigin}/fjs/cli.f.js"`), commandLine)
        assert(pageAt(site, ['specification', 'command-line', 'output']).includes('Output'), 'output')
        assert(pageAt(site, ['specification', 'cli']).includes('data-cli'), 'cli')
        const website = /** @type {Dir} */ (/** @type {Dir} */ (site.fjs).website)
        assert(website['directory-runtime.mjs'] !== undefined, 'the drawer')
        assert(website['cli-runtime.mjs'] !== undefined, 'the CLI runtime')
        assert(entry(/** @type {Dir} */ (entry(/** @type {Dir} */ (website.cli), 'search')), 'module.f.js') !== undefined, 'what it imports')
    },
    // A specification page that cannot be rendered fails the build.
    refusedSpecification: () => {
        const [state, result] = virtualAt({ ...tree, spec: { 'README.md': file('[out](../../x)\n') } })(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(state.root, outputDirectory), undefined)
    },
    // A README the home page cannot render fails the build.
    refusedReadme: () => {
        const [state, result] = virtualAt({ ...tree, 'README.md': file('[out](../x)\n') })(main({ ...defaultNodeProgramOptions, env: {} }))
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
