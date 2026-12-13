/**
 * @import { Element } from '../../../media/html/types.ts'
 * @import { Block, Blocks } from '../../../media/markdown/types.ts'
 * @import { Walked } from '../../page/types.ts'
 * @import { SpecPage } from './types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { element } from '../../../media/html/module.f.js'
import { concat } from '../../../types/string/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { devOrigin } from '../../origin/module.f.js'
import { repository } from '../../page/module.f.js'
import { chaptersLabel, cliRoute, excluded, internalHeadings, listLinks, outputFormats, panel, panelSections, publicBlocks, referenceLabel, renderSource, routeOf, sectionsOf, siteHref, sourceFile, specDir, specPages, specRoute, specSources, unlinked } from './module.f.js'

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
    { path: 'spec/a', files: ['README.md'], dirs: ['x'] },
    { path: 'spec/a/x', files: ['README.md'], dirs: [] },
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
    page(outputFormats)('# Output\n'),
]

export const proof = {
    constants: () => {
        assertEq(specDir, 'spec')
        assertEq(specRoute, 'specification')
        assertEq(cliRoute, 'specification/cli')
        assertEq(outputFormats, 'spec/command-line/output.md')
        assertStructurallySame(excluded, ['todo', 'design', 'undecided', 'datajs'])
        assertStructurallySame(panelSections, [chaptersLabel, referenceLabel])
        assertStructurallySame(panelSections, ['Specification', 'Reference'])
    },
    // Each directory with a README and each authored document; nothing left
    // out, generated, or without a README.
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
    publicBlocks: {
        names: () => assertStructurallySame(internalHeadings, ['Approval', 'Design approval', 'Implementation evidence', 'Roadmap']),
        // A bold word that is not "Status:", and a list that opens with one, stay.
        status: () => {
            /** @type {Blocks} */
            const kept = [
                ['paragraph', [['strong', [['text', 'Note:']]], ['text', ' kept']]],
                ['paragraph', [['text', 'Status: plain']]],
                ['paragraph', []],
                ['code', 'js', '**Status:**'],
            ]
            assertStructurallySame(publicBlocks([['paragraph', [['strong', [['text', 'Status:']]], ['text', ' wip']]], ...kept]), kept)
            // Only a span's text counts: a link in the bold word, or code in a heading.
            assertStructurallySame(publicBlocks([
                ['paragraph', [['strong', [['text', 'Status:'], ['link', [['text', 'x']], 'u']]]]],
                ['heading', 2, [['code', 'Approval'], ['em', [['text', '!']]]]],
                ['paragraph', [['text', 'gone']]],
            ]), [])
        },
        // A section ends at the next heading of its level or above.
        sections: () => {
            /** @type {(level: number) => (text: string) => Block} */
            const h = level => text => ['heading', level, [['text', text]]]
            /** @type {Blocks} */
            const input = [
                h(1)('T'),
                h(2)('Approval'),
                ['paragraph', [['text', 'gone']]],
                h(3)('Deeper'),
                ['paragraph', [['text', 'gone']]],
                h(2)('Next'),
                ['paragraph', [['text', 'kept']]],
                h(3)('Design approval'),
                ['paragraph', [['text', 'gone']]],
                h(3)('Sibling'),
            ]
            assertStructurallySame(publicBlocks(input), [
                h(1)('T'),
                h(2)('Next'),
                ['paragraph', [['text', 'kept']]],
                h(3)('Sibling'),
            ])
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
        // A page leaves out its status line and its internal sections, and
        // the links in them; its other sections and its own links stay.
        internal: () => {
            const doc = page('spec/a')([
                '# A',
                '',
                '**Status:** implemented',
                '',
                'Text with a **bold** word.',
                '',
                '## Rules',
                '',
                '- [X](./x/README.md)',
                '',
                '## Design approval',
                '',
                '- [B](../b/README.md)',
                '',
                '### The record',
                '',
                'Approved.',
                '',
                '## Implementation evidence',
                '',
                'Proofs.',
                '',
                '## Reference',
                '',
                '- ECMA-262: none.',
                '',
            ].join('\n'))
            assertStructurallySame(doc.links, ['/specification/a/x/index.html'])
            const text = html(doc.article)
            assert(!text.includes('implemented'), 'status')
            assert(!text.includes('approval') && !text.includes('Approved') && !text.includes('Proofs'), 'sections')
            assert(text.includes('Rules') && text.includes('Reference') && text.includes('bold'), 'kept')
        },
        // A link into the repository, on the dev site or on GitHub, is its
        // text; a link to a page here and to any other site stays a link.
        repository: () => {
            const doc = page('spec/a')([
                '# A',
                '',
                'Here [x](./x/README.md), the [compiler](../../fjs/README.md), the [todo `plan`](../todo/README.md),',
                'the [file](../../fjs/stable.f.js), [a PR](https://github.com/o/r/pull/1),',
                '[the site](https://fjs.dev/spec/design/index.html) and [MDN](https://developer.mozilla.org/).',
                '',
                '- [A `listed` page](./x/README.md)',
                '- [a ![logo](https://example.com/logo.svg) listed repository page](../../fjs/README.md)',
                '',
            ].join('\n'))
            const text = html(doc.article)
            assert(text.includes('<a href="/specification/a/x/index.html">x</a>'), 'page')
            assert(text.includes('<a href="https://developer.mozilla.org/">MDN</a>'), 'other site')
            assert(text.includes('the compiler,'), 'directory')
            assert(text.includes('the todo <code>plan</code>,'), 'formatted')
            assert(text.includes('the file, a PR,'), 'file')
            assert(text.includes('the site and'), 'dev site')
            assert(text.includes('<li>a <img') && text.includes(' listed repository page</li>'), 'image')
            assert(!text.includes('fjs.dev') && !text.includes('github.com'), 'no repository link')
            assertStructurallySame(doc.links, ['/specification/a/x/index.html'])
        },
        unparsed: () => assertStructurallySame(renderSource(href)('spec/a')('```\n'), ['error', 'spec/a/README.md: line 1: a code fence that is never closed']),
        unrendered: () => assertEq(renderSource(href)('spec/a')('[out](../../../x)\n')[0], 'error'),
    },
    unlinked: {
        // A link is its children; other elements keep their tag and attributes.
        elements: () => assertStructurallySame(
            unlinked([['p', { id: 'a' }, 'x ', ['a', { href: 'https://fjs.dev/x' }, ['em', 'y']], ' ', ['a', { href: '/z' }, 'z'], ['br']]]),
            [['p', { id: 'a' }, 'x ', ['em', {}, 'y'], ' ', ['a', { href: '/z' }, 'z'], ['br', {}]]]),
        // An anchor without an address, a name, stays as it is.
        named: () => assertStructurallySame(unlinked([['a', { id: 'n' }, 't']]), [['a', { id: 'n' }, 't']]),
    },
    // Only a link with an address, in a list item, counts.
    listLinks: () => assertStructurallySame(listLinks([['div',
        ['a', { href: '/prose' }, 'prose'],
        ['ul', ['li', ['a', { href: '/one' }, 'one'], ['a', 'none']], ['li', ['p', ['a', { href: '/two' }, 'two']]]]]]),
    ['/one', '/two']),
    // Listed first, in list order; then the rest, in the walk's order; never
    // a document.
    sectionsOf: () => {
        const [root] = pages
        assert(root !== undefined, 'root')
        assertStructurallySame(sectionsOf(pages)(root).map(p => p.path), ['spec/a', 'spec/b', 'spec/c'])
        // Unlisted, they keep the order they came in.
        const unlisted = { ...root, links: [] }
        assertStructurallySame(sectionsOf(pages.toReversed())(unlisted).map(p => p.path), ['spec/c', 'spec/b', 'spec/a'])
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
        noOutputFormats: () => assertStructurallySame(specPages(href)([['spec', '# Spec\n']]), ['error', 'spec/command-line/output.md is missing']),
    },
}
