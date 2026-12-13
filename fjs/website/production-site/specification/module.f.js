/**
 * The production site's Specification section: the language specification,
 * `spec/`, one page per README and per other Markdown document, with a
 * shared panel that lists the chapters and the references beside every page.
 *
 * **The specification's own text and order.** A page is its source rendered
 * as the dev site renders a README. The panel lists a directory's sections in
 * the order its README's lists first link them, then any it does not list, by
 * name, so the reading order the specification sets is the panel's.
 *
 * **What the section leaves out.** `todo/` (features not implemented),
 * `design/` (design notes), `undecided/` (open questions) and `datajs/`
 * (DataJS, which has its own specification and a later task) stay on the dev
 * site; a link to them opens there.
 *
 * **What a page leaves out.** A source is written for the repository's
 * readers too, so it may carry what the site does not show: a leading
 * `**Status:**` line, and the sections {@link internalHeadings} names, such
 * as a design approval. {@link publicBlocks} drops them before the page is
 * rendered; the source, and so the dev site and GitHub, keeps them.
 *
 * **One link rule for the site** ({@link siteHref}): a link to a page of
 * this section opens it here. A link into the repository, which would open
 * on the dev site or on GitHub, is shown as its text: the site links what
 * it publishes, and {@link unlinked} takes the rest out of the page. The
 * source keeps those links, so the dev site and GitHub follow them.
 *
 * @module
 *
 * @import { Element, Node } from '../../../media/html/types.ts'
 * @import { Block, Blocks, Inline } from '../../../media/markdown/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Walked } from '../../page/types.ts'
 * @import { StringMap } from '../../../types/object/types.ts'
 * @import { SpecPage } from './types.ts'
 */

import { parseElement, textContent } from '../../../media/html/module.f.js'
import { tryParseBlocks } from '../../../media/markdown/module.f.js'
import { basename, concat as pathConcat, parent } from '../../../path/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { devOrigin } from '../../origin/module.f.js'
import { catalogueSection, fileHref, pageHref } from '../../page/module.f.js'
import { readmeName, readmeNodes, readmeSection, resolveTarget } from '../../readme/module.f.js'

/**
 * The headings of the sections a page leaves out, each with what follows it
 * up to the next heading of its level or above: records of how a feature was
 * approved and the proofs that back it, for those who maintain the language,
 * and the Overview's roadmap, which points at `todo/` and `design/`.
 *
 * @type {readonly string[]}
 */
export const internalHeadings = ['Approval', 'Design approval', 'Implementation evidence', 'Roadmap']

/**
 * The text of a heading or a label: its text and code spans, in order.
 *
 * @type {(spans: readonly Inline[] | readonly (readonly [string, ...unknown[]])[]) => string}
 */
const spansText = spans => spans
    .map(span => span[0] === 'text' || span[0] === 'code' ? String(span[1]) : '')
    .join('')

/**
 * Whether `block` is a `**Status:**` line: a paragraph that opens with the
 * word in bold.
 *
 * @type {(block: Block) => boolean}
 */
const isStatus = block => {
    if (block[0] !== 'paragraph') { return false }
    const first = block[1][0]
    return first !== undefined && first[0] === 'strong' && spansText(first[1]) === 'Status:'
}

/**
 * `blocks` without the `**Status:**` line and the sections
 * {@link internalHeadings} names. A section ends at the next heading of its
 * own level or above, so its subsections go with it.
 *
 * @type {(blocks: Blocks) => Blocks}
 */
export const publicBlocks = blocks => {
    /** @type {readonly [Blocks, number | null]} */
    const start = [[], null]
    /** @type {(state: readonly [Blocks, number | null], block: Block) => readonly [Blocks, number | null]} */
    const step = ([kept, skipped], block) => {
        if (block[0] === 'heading') {
            const [, level, spans] = block
            if (skipped !== null && level > skipped) { return [kept, skipped] }
            return internalHeadings.includes(spansText(spans)) ? [kept, level] : [[...kept, block], null]
        }
        return skipped !== null || isStatus(block) ? [kept, skipped] : [[...kept, block], null]
    }
    return blocks.reduce(step, start)[0]
}

/** Where the specification is in the repository. @type {string} */
export const specDir = 'spec'

/** The section's route on the site, which the header links. @type {string} */
export const specRoute = 'specification'

/**
 * The directories under `spec/` the section leaves out, wherever they are.
 *
 * @type {readonly string[]}
 */
export const excluded = ['todo', 'design', 'undecided', 'datajs']

/** The compiler's output formats, a document the Reference lists. @type {string} */
export const outputFormats = 'spec/command-line/output.md'

/** The CLI reference's route, under the section. @type {string} */
export const cliRoute = `${specRoute}/cli`

/** The panel's section of chapters. @type {string} */
export const chaptersLabel = 'Specification'

/** The panel's section of references. @type {string} */
export const referenceLabel = 'Reference'

/**
 * The panel's sections, which on a narrow screen are the drawer's buttons.
 *
 * @type {readonly string[]}
 */
export const panelSections = [chaptersLabel, referenceLabel]

/** @type {(path: string) => boolean} */
const inSpec = path => path === specDir
    || (path.startsWith(`${specDir}/`) && !path.split('/').some(segment => excluded.includes(segment)))

/** Whether a source is a document of its own rather than a directory's README. @type {(path: string) => boolean} */
const isDocument = path => path.endsWith('.md')

/**
 * The section's sources in a walked `tree`: each directory with a README,
 * by the directory's path, and each other Markdown document, by its own
 * path. A generated document, `gen.*`, is the dev site's.
 *
 * @type {(tree: readonly Walked[]) => readonly string[]}
 */
export const specSources = tree => tree
    .filter(walked => inSpec(walked.path))
    .flatMap(walked => [
        ...(walked.files.includes(readmeName) ? [walked.path] : []),
        ...walked.files
            .filter(name => isDocument(name) && name !== readmeName && !name.startsWith('gen.'))
            .map(name => pathConcat(walked.path)(name)),
    ])

/**
 * The file a source is read from: a directory's README, or the document.
 *
 * @type {(path: string) => string}
 */
export const sourceFile = path => isDocument(path) ? path : pathConcat(path)(readmeName)

/**
 * A source's route on the site: its path under `spec/`, without `.md`,
 * under {@link specRoute}.
 *
 * @type {(path: string) => string}
 */
export const routeOf = path => {
    const rest = path === specDir ? '' : path.slice(specDir.length + 1)
    const name = isDocument(rest) ? rest.slice(0, -3) : rest
    return name === '' ? specRoute : `${specRoute}/${name}`
}

/**
 * Where a README's link goes on the production site, from `dir`.
 *
 * - A page of this section ({@link resolveTarget}'s page, `isSpecPage`)
 *   opens here, at its {@link routeOf}.
 * - Any other page or file opens where the dev site opens it — a page, or a
 *   file at the build's commit on GitHub — under {@link devOrigin} where
 *   that is on the dev site.
 * - An absolute link and a fragment stay as written.
 *
 * @type {(commit: string | null) => (isDevPage: (path: string) => boolean) => (isSpecPage: (path: string) => boolean) => (dir: string) => (href: string) => Result<string, string>}
 */
export const siteHref = commit => isDevPage => isSpecPage => {
    const fileUrl = fileHref(commit)('.')
    const targetFrom = resolveTarget(path => isSpecPage(path) || isDevPage(path))
    return dir => {
        const targetOf = targetFrom(dir)
        return href => {
            const [tag, target] = targetOf(href)
            if (tag === 'error') { return error(target) }
            const [kind, path, fragment] = target
            if (kind === 'href') { return ok(path) }
            if (kind === 'page' && isSpecPage(path)) { return ok(`${pageHref(routeOf(path))}${fragment}`) }
            const url = kind === 'page' ? pageHref(path) : fileUrl(path)
            return ok(`${url.startsWith('/') ? devOrigin : ''}${url}${fragment}`)
        }
    }
}

/**
 * Every element under `node`, itself first, in document order, each with
 * whether it is in a list item.
 *
 * @type {(inList: boolean) => (node: Node) => readonly (readonly [Element, string, StringMap<string>, boolean])[]}
 */
const elements = inList => node => {
    if (typeof node === 'string') { return [] }
    const [tag, attributes, children] = parseElement(node)
    const inItem = inList || tag === 'li'
    return [[node, tag, attributes, inItem], ...children.flatMap(elements(inItem))]
}

/**
 * The links an article makes in its lists, in document order: a README
 * lists its sections, so this is the order it gives them. A link in its
 * prose may come earlier, and says nothing about the order.
 *
 * @type {(nodes: readonly Element[]) => readonly string[]}
 */
export const listLinks = nodes => nodes.flatMap(elements(false))
    .flatMap(([, tag, { href }, inItem]) => tag === 'a' && inItem && href !== undefined ? [href] : [])

/**
 * The text of the article's first `h1`, wherever the renderer put it: the
 * README's title, or `null` where it has none.
 *
 * @type {(nodes: readonly Element[]) => string | null}
 */
const titleOf = nodes => {
    const h1 = nodes.flatMap(elements(false)).find(([, tag]) => tag === 'h1')
    return h1 === undefined ? null : textContent(h1[0])
}

/**
 * Whether a link opens on the dev site or on GitHub, the two places the
 * repository is served.
 *
 * @type {(href: string | undefined) => boolean}
 */
const isRepositoryLink = href => href !== undefined
    && (href.startsWith(`${devOrigin}/`) || href.startsWith('https://github.com/'))

/**
 * `e` with each link into the repository, anywhere inside it, replaced by
 * what it labels, so the page shows the text and does not link an
 * unpublished page or file.
 *
 * @type {(e: Element) => Element}
 */
const unlinkElement = e => {
    const [tag, attributes, children] = parseElement(e)
    return [tag, attributes, ...children.flatMap(unlink)]
}

/** @type {(node: Node) => readonly Node[]} */
const unlink = node => {
    if (typeof node === 'string') { return [node] }
    const [tag, attributes, children] = parseElement(node)
    return tag === 'a' && isRepositoryLink(attributes.href) ? children.flatMap(unlink) : [unlinkElement(node)]
}

/**
 * `nodes` without their links into the repository, each kept as its text.
 *
 * @type {(nodes: readonly Element[]) => readonly Element[]}
 */
export const unlinked = nodes => nodes.map(unlinkElement)

/**
 * A source rendered with its links resolved by `href`, or why it cannot be.
 *
 * @type {(href: (dir: string) => (href: string) => Result<string, string>) => (path: string) => (text: string) => Result<SpecPage, string>}
 */
export const renderSource = href => path => text => {
    const blocks = tryParseBlocks(text)
    if (blocks[0] === 'error') { return error(`${sourceFile(path)}: ${blocks[1]}`) }
    const nodes = readmeNodes(href(isDocument(path) ? parent(path) : path))(publicBlocks(blocks[1]))
    if (nodes[0] === 'error') { return error(`${sourceFile(path)}: ${nodes[1]}`) }
    const article = readmeSection(readmeName)(ok(unlinked(nodes[1])))
    return ok({
        path,
        route: routeOf(path),
        title: titleOf(article) ?? basename(path),
        article,
        links: listLinks(article),
    })
}

/**
 * The sections of the directory `page` is, in the order `page` lists them,
 * then any it does not list, in the order of `pages`: the walk's, by name.
 *
 * @type {(pages: readonly SpecPage[]) => (page: SpecPage) => readonly SpecPage[]}
 */
export const sectionsOf = pages => page => {
    /** @type {(child: SpecPage) => number} */
    const rank = child => {
        const at = page.links.findIndex(link => link.split('#')[0] === pageHref(child.route))
        return at === -1 ? page.links.length : at
    }
    return pages
        .filter(child => !isDocument(child.path) && child.path !== page.path && parent(child.path) === page.path)
        .toSorted((a, b) => rank(a) - rank(b))
}

/** @type {(route: string) => (current: string) => (text: string) => Element} */
const link = route => current => text =>
    ['a', { href: pageHref(route), 'aria-current': route === current ? 'page' : undefined }, text]

/**
 * The panel beside every page of the section, for the page at `current`:
 * the chapters under Specification, after the Overview, with the chapter
 * the page is in open to its sections, and the CLI reference and the output
 * formats under Reference.
 *
 * @type {(pages: readonly SpecPage[]) => (current: string) => readonly Node[]}
 */
export const panel = pages => current => {
    const sections = sectionsOf(pages)
    /** @type {(page: SpecPage) => Element} */
    const item = page => {
        const open = current === page.route || current.startsWith(`${page.route}/`)
        const children = open ? sections(page) : []
        return ['li', link(page.route)(current)(page.title),
            ...(children.length === 0 ? [] : [/** @type {Element} */ (['ul', ...children.map(item)])])]
    }
    const root = pages.find(page => page.path === specDir)
    return [
        ...catalogueSection(chaptersLabel)(true)([
            ['li', link(specRoute)(current)('Overview')],
            ...(root === undefined ? [] : sections(root).map(item)),
        ]),
        ...catalogueSection(referenceLabel)(true)([
            ['li', link(cliRoute)(current)('CLI Reference')],
            ['li', link(routeOf(outputFormats))(current)('Output formats')],
        ]),
    ]
}

/**
 * The section's pages from its `sources`, each read as `[path, text]`, with
 * links resolved by `href`; or the first reason a page cannot be.
 *
 * **Refused rather than published wrong.** A source the reader refuses, two
 * sources that would share a route, and a missing output-formats document,
 * which the Reference links, each fail the build: the dev site shows a
 * refused README as a note on its page, but here the page is the reference.
 *
 * @type {(href: (dir: string) => (href: string) => Result<string, string>) => (sources: readonly (readonly [string, string])[]) => Result<readonly SpecPage[], string>}
 */
export const specPages = href => sources => {
    /** @type {(rendered: Result<readonly SpecPage[], string>, source: readonly [string, string]) => Result<readonly SpecPage[], string>} */
    const add = (rendered, [path, text]) => {
        if (rendered[0] === 'error') { return rendered }
        const page = renderSource(href)(path)(text)
        return page[0] === 'error' ? page : ok([...rendered[1], page[1]])
    }
    const rendered = sources.reduce(add, /** @type {Result<readonly SpecPage[], string>} */ (ok([])))
    if (rendered[0] === 'error') { return rendered }
    const pages = rendered[1]
    const routes = [...pages.map(page => page.route), cliRoute]
    const shared = routes.find((route, i) => routes.indexOf(route) !== i)
    if (shared !== undefined) { return error(`two pages at ${shared}`) }
    if (!pages.some(page => page.path === outputFormats)) { return error(`${outputFormats} is missing`) }
    return ok(pages)
}
