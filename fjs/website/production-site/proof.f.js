/**
 * @import { Dir, _Entity } from '../../effects/node/virtual/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Build } from '../page/types.ts'
 * @import { Env } from '../../effects/node/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { exitCode } from '../../effects/node/module.f.js'
import { defaultNodeProgramOptions, virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { devLinks, repository, siteDescription } from '../page/module.f.js'
import { stylesheet } from '../style/module.f.js'
import { assets, links, main, outputDirectory, pages, placeholder, productionSite, sections } from './module.f.js'

/** @type {(text: string) => readonly Vec[]} */
const file = text => [utf8(text)]

/** @type {(entity: _Entity | undefined, name: string) => string} */
const textOf = (entity, name) => {
    assert(entity instanceof Array, `expected ${name} to be a file`)
    return entity.map(value => utf8ToString(/** @type {Vec} */ (value))).join('')
}

/**
 * The two icons the shared parts link, as the repository holds them.
 *
 * @type {Dir}
 */
const tree = { 'favicon.ico': file('ico'), fjs: { website: { 'favicon.svg': file('svg') } } }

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
        const written = pages(local)
        assertStructurallySame(written.map(([dir]) => dir), ['.', 'specification', 'tools', 'demos'])
        for (const [, html] of written) {
            assert(html.includes('<header><nav aria-label="Site"><a href="/index.html" data-home="">'), html)
            assert(html.includes('<a href="/specification/index.html">Specification</a><a href="/tools/index.html">Tools</a>'
                + `<a href="/demos/index.html">Demos</a><a href="${repository}">GitHub<span aria-hidden="true"> ↗</span></a>`), html)
            for (const { href } of devLinks.slice(0, -1)) { assert(!html.includes(`href="${href}"`), href) }
            assert(html.includes('<link rel="stylesheet" href="/_main.css">'), html)
            assert(!html.includes('<script'), html)
            // No origin: the small card, and no absolute URL.
            assert(html.includes('<meta name="twitter:card" content="summary">'), html)
            assert(!html.includes('og:url'), html)
        }
        const [[, home], [, specification]] = written
        assert(home.includes(`<title>FunctionalScript</title>`), home)
        assert(home.includes(`<main><h1>FunctionalScript</h1><p>${siteDescription}</p></main>`), home)
        assert(specification.includes('<title>Specification · FunctionalScript</title>'), specification)
        assert(specification.includes(`<main><h1>Specification</h1><p>${placeholder}</p></main>`), specification)
    },
    // A preview's pages name its branch and commit, as the dev site's do.
    preview: () => {
        const [, home] = pages({ commit: null, branch: 'claude/x', funding: [] })[0]
        assert(home.includes(`<p data-build="">Preview: <a href="${repository}/tree/claude/x">claude/x</a></p>`), home)
    },
    // The dev site's footer, with the same funding channels.
    footer: () => {
        const [, home] = pages({ commit: null, branch: null, funding: [{ description: 'Patreon', address: 'https://patreon.com/x' }] })[0]
        assert(home.includes('<footer data-funding="">Support FunctionalScript: <a href="https://patreon.com/x">Patreon'), home)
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
        for (const { dir, title } of sections) { assert(pageAt(site, [dir]).includes(`<h1>${title}</h1>`), dir) }
        assertEq(textOf(site['_main.css'], '_main.css'), stylesheet)
        assertEq(textOf(site['favicon.ico'], 'favicon.ico'), 'ico')
        assertEq(textOf(/** @type {Dir} */ (/** @type {Dir} */ (site.fjs).website)['favicon.svg'], 'favicon.svg'), 'svg')
    },
    // A missing icon fails the build rather than ship a site that links it.
    missingAsset: () => {
        const [state, result] = virtualAt({})(main({ ...defaultNodeProgramOptions, env: {} }))
        assert(exitCode(result) !== 0, 'expected a failure')
        assertEq(entry(/** @type {Dir} */ (entry(state.root, outputDirectory)), 'favicon.ico'), undefined)
    },
}
