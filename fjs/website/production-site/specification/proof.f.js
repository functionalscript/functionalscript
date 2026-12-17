/**
 * @import { Element } from '../../../media/html/types.ts'
 * @import { Walked } from '../../page/types.ts'
 * @import { SpecPage } from './types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { element } from '../../../media/html/module.f.js'
import { concat } from '../../../types/string/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { devOrigin } from '../../origin/module.f.js'
import { repository } from '../../page/module.f.js'
import { specDir } from '../../readme/module.f.js'
import { chaptersLabel, cliRoute, excluded, listLinks, outputFormats, panel, panelSections, publicHref, referenceLabel, renderSource, routeOf, sectionsOf, siteHref, sourceFile, specPages, specRoute, specSources } from './module.f.js'

/** A commit, as a build names it. @type {string} */
const commit = '0123456789abcdef0123456789abcdef01234567'

/**
 * A walked specification: the root and two chapters with READMEs, one with a
 * section; a document; a generated one; a directory without a README; and
 * the directories the section leaves out.
 *
 * @type {readonly Walked[]}
 */
const tree = [
    { path: '.', files: ['README.md'], dirs: ['spec'] },
    { path: 'spec', files: ['README.md', 'named.md'], dirs: ['a', 'b', 'empty', 'todo', 'datajs'] },
    { path: 'spec/a', files: ['README.md', 'README.dev.md'], dirs: ['x', 'refused'] },
    { path: 'spec/a/x', files: ['README.md'], dirs: [] },
    { path: 'spec/a/refused', files: ['README.md'], dirs: ['y'] },
    { path: 'spec/a/refused/y', files: ['README.md'], dirs: [] },
    { path: 'spec/b', files: ['README.md', 'gen.table.md', 'demo.f.js'], dirs: [] },
    { path: 'spec/empty', files: ['notes.txt'], dirs: [] },
    { path: 'spec/todo', files: ['README.md'], dirs: [] },
    { path: 'spec/datajs', files: ['README.md'], dirs: [] },
    { path: 'fjs', files: ['README.md'], dirs: [] },
]

/** @type {(path: string) => boolean} */
const isSpecPage = path => specSources(tree).includes(path)

/** @type {(path: string) => boolean} */
const isDevPage = path => path === 'fjs' || path === 'spec/todo'

/** Links resolved as the site resolves them, for a local build. */
const href = siteHref(null)(isDevPage)(isSpecPage)

/** @type {(nodes: readonly Element[]) => string} */
const html = nodes => nodes.map(node => concat(element(node))).join('')

/** @type {(path: string) => (text: string) => SpecPage} */
const page = path => text => {
    const result = renderSource(href)(path)(text)
    assert(result[0] === 'ok', path)
    return result[1]
}

/** The specification as `tree` holds it, with the output formats document. */
const pages = [
    page('spec')('# Spec\n\nSee [b](./b/README.md) first.\n\n- [A](./a/README.md)\n- [B](./b/)\n'),
    page('spec/a')('# Chapter A\n\n- [X](./x/README.md)\n'),
    page('spec/a/x')('# Section X\n'),
    page('spec/b')('# Chapter B\n'),
    page('spec/c')('# Chapter C\n'),
    page('spec/named.md')('# Named\n'),
    page(outputFormats)('# Output\n'),
]

export const proof = {
    constants: () => {
        assertEq(specDir, 'spec')
        assertEq(specRoute, 'specification')
        assertEq(cliRoute, 'specification/cli')
        assertEq(outputFormats, 'spec/command-line/output')
        assertStructurallySame(excluded, ['todo', 'design', 'undecided', 'refused', 'datajs'])
        assertStructurallySame(panelSections, [chaptersLabel, referenceLabel])
        assertStructurallySame(panelSections, ['Specification', 'Reference'])
    },
    // Each directory with a README and each authored document; nothing left
    // out, generated, or without a README.
    // A `README.dev.md` is the dev site's, not a page.
    specSources: () => assertStructurallySame(specSources(tree), ['spec', 'spec/named.md', 'spec/a', 'spec/a/x', 'spec/b']),
    sourceFile: () => {
        assertEq(sourceFile('spec/a'), 'spec/a/README.md')
        assertEq(sourceFile('spec/named.md'), 'spec/named.md')
    },
    routeOf: () => {
        assertEq(routeOf('spec'), 'specification')
        assertEq(routeOf('spec/a/x'), 'specification/a/x')
        assertEq(routeOf('spec/command-line/output.md'), 'specification/command-line/output')
    },
    siteHref: {
        // A page of the section opens here, by directory, README or document.
        section: () => {
            assertStructurallySame(href('spec')('./a/README.md#y'), ok('/specification/a/index.html#y'))
            assertStructurallySame(href('spec/a')('x'), ok('/specification/a/x/index.html'))
            assertStructurallySame(href('spec')('named.md'), ok('/specification/named/index.html'))
        },
        // What the section leaves out opens on the dev site.
        devPage: () => {
            assertStructurallySame(href('spec')('./todo/README.md'), ok(`${devOrigin}/spec/todo/index.html`))
            assertStructurallySame(href('spec')('../fjs/'), ok(`${devOrigin}/fjs/index.html`))
        },
        // A file opens on GitHub at the build's commit, or raw on the dev site.
        file: () => {
            assertStructurallySame(siteHref(commit)(isDevPage)(isSpecPage)('spec/b')('demo.f.js'), ok(`${repository}/blob/${commit}/spec/b/demo.f.js`))
            assertStructurallySame(href('spec/b')('demo.f.js#L1'), ok(`${devOrigin}/spec/b/demo.f.js#L1`))
        },
        kept: () => {
            assertStructurallySame(href('spec')('#x'), ok('#x'))
            assertStructurallySame(href('spec')('https://e.x/'), ok('https://e.x/'))
        },
        refused: () => assertEq(href('spec')('../../x')[0], 'error'),
    },
    // What a public page links: its section, its own fragments and an outside
    // address; nothing in the repository, and nothing on the dev site or GitHub.
    publicHref: {
        section: () => {
            const pub = publicHref(isSpecPage)
            assertStructurallySame(pub('spec')('./a/README.md#y'), ok('/specification/a/index.html#y'))
            assertStructurallySame(pub('spec/a')('x'), ok('/specification/a/x/index.html'))
            assertStructurallySame(pub('spec')('named.md'), ok('/specification/named/index.html'))
            assertStructurallySame(pub('spec')('#x'), ok('#x'))
        },
        outside: () => {
            const pub = publicHref(isSpecPage)('spec')
            assertStructurallySame(pub('https://tc39.es/ecma262/#sec-x'), ok('https://tc39.es/ecma262/#sec-x'))
            assertStructurallySame(pub('https://tc39.es'), ok('https://tc39.es'))
            assertStructurallySame(pub('mailto:dev@github.com'), ok('mailto:dev@github.com'))
            // A name that only ends the same is another host.
            assertStructurallySame(pub('https://notgithub.com/x'), ok('https://notgithub.com/x'))
        },
        // A file, a page left out of the section, and what is not a page.
        repository: () => {
            const pub = publicHref(isSpecPage)('spec')
            assertEq(pub('./b/demo.f.js')[0], 'error')
            assertEq(pub('./todo/README.md')[0], 'error')
            assertEq(pub('../fjs/')[0], 'error')
            assertStructurallySame(pub('../fjs/'), ['error', 'a link outside the section, which a public page does not hold: ../fjs/'])
            assertEq(pub('../../x')[0], 'error')
        },
        // The dev site and GitHub, however the host is spelled.
        maintainers: () => {
            const pub = publicHref(isSpecPage)('spec')
            assertStructurallySame(pub(`${devOrigin}/fjs/`), ['error', `a link to the dev site or GitHub, which a public page does not hold: ${devOrigin}/fjs/`])
            assertEq(pub('https://github.com/functionalscript/functionalscript')[0], 'error')
            assertEq(pub('https://github.com')[0], 'error')
            assertEq(pub('http://GitHub.com/x?y')[0], 'error')
            assertEq(pub('https://docs.github.com/x#y')[0], 'error')
            assertEq(pub('https://user@github.com/x')[0], 'error')
            assertEq(pub('https://github.com:443/x')[0], 'error')
            assertEq(pub('https://FJS.dev#x')[0], 'error')
        },
    },
    renderSource: {
        // The title wherever the renderer put it, and the lists' links in order.
        page: () => {
            const root = pages[0]
            assertEq(root?.title, 'Spec')
            assertEq(root?.route, 'specification')
            assertStructurallySame(root?.links, ['/specification/a/index.html', '/specification/b/index.html'])
            assert(html(root?.article ?? []).startsWith('<article data-readme="">'), 'article')
        },
        // A document resolves its links from its own directory.
        document: () => {
            const doc = page('spec/named.md')('- [A](./a/README.md)\n')
            assertStructurallySame(doc.links, ['/specification/a/index.html'])
            // No `#` title: its name.
            assertEq(doc.title, 'named.md')
        },
        unparsed: () => assertStructurallySame(renderSource(href)('spec/a')('```\n'), ['error', 'spec/a/README.md: line 1: a code fence that is never closed']),
        unrendered: () => assertEq(renderSource(href)('spec/a')('[out](../../../x)\n')[0], 'error'),
    },
    // Only a link with an address, in a list item, counts.
    listLinks: () => assertStructurallySame(listLinks([['div',
        ['a', { href: '/prose' }, 'prose'],
        ['ul', ['li', ['a', { href: '/one' }, 'one'], ['a', 'none']], ['li', ['p', ['a', { href: '/two' }, 'two']]]]]]),
    ['/one', '/two']),
    // Listed first, in list order; then the rest, in the walk's order, a
    // directory's documents among them.
    sectionsOf: () => {
        const [root] = pages
        assert(root !== undefined, 'root')
        assertStructurallySame(sectionsOf(pages)(root).map(p => p.path), ['spec/a', 'spec/b', 'spec/c', 'spec/named.md'])
        // Unlisted, they keep the order they came in.
        const unlisted = { ...root, links: [] }
        assertStructurallySame(sectionsOf(pages.toReversed())(unlisted).map(p => p.path), ['spec/named.md', 'spec/c', 'spec/b', 'spec/a'])
    },
    panel: {
        // The chapter the page is in is open to its sections, and the page is marked.
        inAChapter: () => {
            const text = html(/** @type {readonly Element[]} */ (panel(pages)('specification/a/x')))
            assert(text.includes('<summary><h2>Specification</h2></summary>'), text)
            assert(text.includes('<li><a href="/specification/index.html">Overview</a></li>'), text)
            assert(text.includes('<a href="/specification/a/index.html">Chapter A</a><ul><li><a href="/specification/a/x/index.html" aria-current="page">Section X</a></li></ul>'), text)
            assert(text.includes('<li><a href="/specification/b/index.html">Chapter B</a></li>'), text)
            assert(text.includes('<summary><h2>Reference</h2></summary>'), text)
            assert(text.includes('<a href="/specification/cli/index.html">CLI Reference</a>'), text)
            assert(text.includes('<a href="/specification/command-line/output/index.html">Output formats</a>'), text)
        },
        // A document is a section of its directory, like a subdirectory's page.
        asDocument: () => {
            const text = html(/** @type {readonly Element[]} */ (panel(pages)('specification/named')))
            assert(text.includes('<li><a href="/specification/named/index.html" aria-current="page">Named</a></li>'), text)
        },
        // On the CLI reference, it is the one marked, and no chapter is open.
        onTheReference: () => {
            const text = html(/** @type {readonly Element[]} */ (panel(pages)(cliRoute)))
            assert(text.includes('<a href="/specification/cli/index.html" aria-current="page">CLI Reference</a>'), text)
            assert(!text.includes('Section X'), text)
        },
        // Without the root README, the Overview alone.
        noRoot: () => {
            const text = html(/** @type {readonly Element[]} */ (panel(pages.slice(1))(specRoute)))
            assert(text.includes('<a href="/specification/index.html" aria-current="page">Overview</a></li></ul>'), text)
        },
    },
    specPages: {
        ok: () => {
            const result = specPages(href)([['spec', '# Spec\n'], [outputFormats, '# Output\n']])
            assert(result[0] === 'ok', 'ok')
            assertStructurallySame(result[1].map(p => p.route), ['specification', 'specification/command-line/output'])
        },
        refused: () => assertStructurallySame(specPages(href)([['spec', '```\n'], [outputFormats, '# Output\n']]), ['error', 'spec/README.md: line 1: a code fence that is never closed']),
        sharedRoute: () => assertStructurallySame(specPages(href)([['spec/cli', '# CLI\n'], [outputFormats, '# Output\n']]), ['error', 'two pages at specification/cli']),
        noOutputFormats: () => assertStructurallySame(specPages(href)([['spec', '# Spec\n']]), ['error', 'spec/command-line/output is missing']),
    },
}
