/**
 * A changelog entry's Markdown, as the spans it denotes.
 *
 * The grammar is [`fjs/ebnf/lib/markdown`](../../ebnf/lib/markdown/module.f.js)
 * and the subset it recognises is described there. This module is its two
 * halves of processing: the block layer that decides what one entry's text
 * is, which runs **before** the grammar, and the fold from a match to
 * {@link Inline} spans, which runs after.
 *
 * **The block layer cannot be grammar work.** A release file is a list of
 * `- ` items whose wrapped lines are indented by two spaces, and a code span
 * may open on one line and close on the next — twenty lines in the tree
 * carry an odd number of backticks for that reason. So the lines are joined
 * first, with a single space where the source had a break, and the grammar
 * reads whole entries. A reader that fed it lines would split those spans
 * with no way to rejoin them.
 *
 * **A reference is not resolved here.** A bare `(#1807)` stays inside a
 * `text` span: deriving its link needs a repository the parser has no
 * business knowing, and leaving it as text is what lets the grammar avoid
 * telling a reference from parenthesised prose.
 *
 * @module
 *
 * @import { Utf16 } from '../../ebnf/utf16/types.ts'
 * @import { RewriteSet } from '../../ebnf/ll1/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { Align, Block, Blocks, Bolded, Document, Emphasised, Entry, Image, Inline, Italicised, Label, LinkLabel, ListMarker, Struck } from './types.ts'
 */

import { items } from '../../ebnf/ast/module.f.js'
import { entry as entryRule } from '../../ebnf/lib/markdown/module.f.js'
import { eof } from '../../ebnf/module.f.js'
import { parser } from '../../ebnf/ll1/module.f.js'
import { lexeme, units } from '../../ebnf/utf16/module.f.js'
import { bsearch } from '../../types/function/compare/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { fromBottom, pushAll } from '../../types/stack_walk/module.f.js'
import { charIs, isDigit, isLatinLetter } from '../../text/ascii/module.f.js'

/** @type {RewriteSet<Utf16, never>} */
const nothing = []

/**
 * One whole entry. `eof` is what makes a refusal a refusal: without it a
 * prefix matches and the rest of the entry is dropped in silence.
 */
const parseEntry = parser([entryRule, eof], nothing)


/** Whether a character is a letter or a digit, in any script. @type {(c: string | undefined) => boolean} */
const isWordChar = c => c !== undefined
    && (charIs(isDigit)(c) || charIs(isLatinLetter)(c) || c.toLowerCase() !== c.toUpperCase())

/** The schemes an autolink is read with here. */
const autolinkSchemes = ['https://', 'http://']

/**
 * Whether an `&` at `i` opens an entity: a name or a number and a `;`.
 *
 * @type {(text: string, i: number) => boolean}
 */
const entityAt = (text, i) => {
    if (text[Number(i)] !== '&') { return false }
    // No name holds an `&`, so a scan ends at the next one and the scans of
    // one text do not overlap.
    let end = i + 1
    while (end < text.length && text[Number(end)] !== ';' && text[Number(end)] !== '&') { end += 1 }
    const name = text[Number(end)] === ';' ? text.slice(i + 1, end) : ''
    const body = name.startsWith('#') ? name.slice(1) : name
    return body !== '' && [...body].every(isWordChar)
}

/**
 * Refuse shortcode candidates rather than maintain a copy of GitHub's emoji
 * catalogue. Code spans and link destinations are checked outside prose.
 *
 * @type {(text: string, i: number) => boolean}
 */
const shortcodeAt = (text, i) => {
    if (text[Number(i)] !== ':') { return false }
    const end = text.indexOf(':', i + 1)
    return end > i + 1 && [...text.slice(i + 1, end)].every(c => isWordChar(c) || c === '_' || c === '+' || c === '-')
}

/** Whether a character may stand in an email address's domain. @type {(c: string | undefined) => boolean} */
const isDomainChar = c => c !== undefined && (charIs(isDigit)(c) || charIs(isLatinLetter)(c) || c === '-' || c === '_')

/**
 * Whether an `@` at `i` is the middle of an email address GitHub links: a
 * local part's character before it, and a domain of at least two labels
 * after it.
 *
 * @type {(text: string, i: number) => boolean}
 */
const emailAt = (text, i) => {
    const before = text[Number(i - 1)]
    if (before === undefined || !(isDomainChar(before) || '.+'.includes(before))) { return false }
    let j = i + 1
    while (isDomainChar(text[Number(j)])) { j += 1 }
    return j > i + 1 && text[Number(j)] === '.' && isDomainChar(text[Number(j + 1)])
}

/**
 * The spans gathered so far and a run of text after them, which is no span
 * where it is empty.
 *
 * @type {<T>(spans: Stack<T | readonly ['text', string]>, text: string) => Stack<T | readonly ['text', string]>}
 */
const withText = (spans, text) => text === '' ? spans : { top: ['text', text], rest: spans }

/** What GitHub drops from the end of an extended autolink. */
const urlTrailing = '?!.,:*_~\'"'

/**
 * The `http://` or `https://` URL that opens at `start`, as GitHub's extended
 * autolink reads it: up to the first space or `<`, less the punctuation
 * GitHub leaves after a link — `?!.,:*_~'"`, and a `)` that closes no `(`
 * of the URL's own. `null` where GitHub would read it otherwise: a host with
 * no dot, or a character outside letters, digits, `.`, `-` and `_`, or an
 * end like an entity, `&name;`.
 *
 * @type {(text: string, start: number) => string | null}
 */
const bareUrlAt = (text, start) => {
    let end = start
    while (end < text.length && text[Number(end)] !== ' ' && text[Number(end)] !== '\t' && text[Number(end)] !== '<') { end += 1 }
    const whole = text.slice(start, end)
    /** How many `)` close no `(`, by count, as GitHub counts them. */
    let unopened = whole.split(')').length - whole.split('(').length
    let trimmed = true
    while (trimmed) {
        const last = text[Number(end - 1)]
        const closes = last === ')' && unopened > 0
        trimmed = end > start && (closes || urlTrailing.includes(last))
        if (closes) { unopened -= 1 }
        if (trimmed) { end -= 1 }
    }
    const url = text.slice(start, end)
    if (url.endsWith(';')) { return null }
    const scheme = url.indexOf('://') + 3
    const hostEnd = [...url.slice(scheme)].findIndex(c => c === '/' || c === '?' || c === '#')
    const host = url.slice(scheme, hostEnd === -1 ? url.length : scheme + hostEnd)
    if (!host.includes('.') || [...host].some(c => !(isWordChar(c) || c === '.' || c === '-' || c === '_'))) { return null }
    return url
}

/** The bare URL `text` opens ({@link bareUrlAt}). @type {(text: string) => string | null} */
export const bareUrl = text => bareUrlAt(text, 0)

/**
 * What GitHub reads in a run of prose that the grammar reads as text, found
 * in one scan after recognition — the place {@link hasImage} asks what a
 * rule with one symbol of lookahead cannot.
 *
 * **Each is refused, or read as GitHub reads it; none is passed through as
 * text.** Passed through, each is a document GitHub does not build
 * ([`commonmark-constructs`](../../ebnf/lib/markdown/todo/commonmark-constructs.md)):
 *
 * - `_` opens or closes emphasis there unless a letter or digit stands on
 *   both sides of it, so only `snake_case` is admitted;
 * - a `~` is left as it is: whether tildes are GitHub's strikethrough is
 *   a question of the whole entry, which {@link strikethrough} answers;
 * - `&` before a name or a number and a `;` is an entity, read as the
 *   character it names;
 * - `<` before a letter, `/`, `!` or `?` is raw HTML — unless it opens an
 *   `http` autolink, which is read as the link it is;
 * - a bare `http://` or `https://` URL is a link there too, GitHub's
 *   extended autolink, and is read as one where it stands after a space,
 *   a `(` or nothing and its host has a dot ({@link bareUrl}); a bare
 *   `www.`, and a bare URL anywhere else, is refused.
 *
 * `autolinks` says whether this run may hold an autolink: a link's label is
 * prose too, but a link inside a link is a reading neither side has.
 *
 * @type {(autolinks: boolean) => (text: string) => Result<readonly Inline[], string>}
 */
export const proseSpans = autolinks => text => {
    /** @type {Stack<Inline>} */
    let out = null
    let start = 0
    for (let i = 0; i < text.length; i += 1) {
        const c = text[Number(i)]
        if (c === '_' && !(isWordChar(text[Number(i - 1)]) && isWordChar(text[Number(i + 1)]))) {
            return error(`an underscore that GitHub may read as emphasis at ${i}`)
        }
        if (entityAt(text, i)) { return error(`an entity, which GitHub reads as the character it names, at ${i}`) }
        if (shortcodeAt(text, i)) { return error(`an emoji shortcode candidate at ${i}`) }
        if (autolinks && c === '@' && emailAt(text, i)) { return error(`an email address, which GitHub reads as a link, at ${i}`) }
        const www = c === 'w' && text.startsWith('www.', i)
        if (www || (c === 'h' && (text.startsWith('http://', i) || text.startsWith('https://', i)))) {
            if (text[Number(i - 1)] !== '<') {
                const before = text[Number(i - 1)]
                const url = autolinks && !www && (before === undefined || before === ' ' || before === '(') ? bareUrlAt(text, i) : null
                if (url === null) { return error(`a bare URL, which GitHub reads as a link, at ${i}`) }
                out = { top: ['link', [['text', url]], url], rest: withText(out, text.slice(start, i)) }
                start = i + url.length
                i = start - 1
                continue
            }
        }
        if (c === '<') {
            // Only an autolink looks for its `>`: a `<` of prose has none to
            // find, and each would scan the rest of the text.
            const inner = i + 1
            const close = autolinks && autolinkSchemes.some(scheme => text.startsWith(scheme, inner)) ? text.indexOf('>', inner) : -1
            const target = text.slice(inner, close === -1 ? inner : close)
            if (target !== '' && !target.includes(' ') && !target.includes('<')) {
                out = { top: ['link', [['text', target]], target], rest: withText(out, text.slice(start, i)) }
                start = close + 1
                i = close
                continue
            }
            const next = text[Number(i + 1)]
            if (next !== undefined && (charIs(isLatinLetter)(next) || '/!?'.includes(next))) {
                return error(`raw HTML at ${i}`)
            }
        }
    }
    return ok(fromBottom(withText(out, text.slice(start))))
}

/**
 * Whether two code spans stand side by side: that is `a``b` between single
 * backticks, and CommonMark reads the double run as content of one span.
 *
 * @type {(spans: readonly (Inline | Label)[]) => boolean}
 */
const codeSideBySide = spans => spans.some((s, i) => i !== 0 && s[0] === 'code' && spans[Number(i - 1)][0] === 'code')

/**
 * Whether a link's label or an image's alternative text holds two tildes
 * in its text. A label is a scope of its own for GitHub's strikethrough,
 * which this does not read there, so a pair in one is refused; code is no
 * prose, so its tildes are not counted.
 *
 * @type {(spans: readonly (Inline | Label)[]) => boolean}
 */
const proseTildePair = spans => {
    const text = spans.flatMap(s => s[0] === 'text' ? [s[1]] : []).join('')
    const first = text.indexOf('~')
    return first !== -1 && text.indexOf('~', first + 1) !== -1
}

/**
 * A code span's text: its body, a double-backtick one less the two
 * backticks that close it, with one space stripped from each end when both
 * ends have one and the body is not all spaces, as CommonMark strips it.
 * So ``` `` f`x` `` ``` is the code `` f`x` ``, `` ` a ` `` is `a`, and
 * `` `name: ` `` keeps its space.
 *
 * @type {(node: unknown) => string}
 */
const codeText = node => {
    const [kind, body] = items(items(node)[1])
    const text = kind === 'single' ? lexeme(items(body)[0]) : lexeme(items(body)[1]).slice(0, -2)
    return text.startsWith(' ') && text.endsWith(' ') && [...text].some(c => c !== ' ') ? text.slice(1, -1) : text
}

/**
 * A plain link's label as its spans: text and code alternating, the
 * leading run, if any, then each code span and the run after it.
 *
 * @type {(node: unknown) => readonly Label[]}
 */
const labelOf = node => {
    const [lead, pairs] = items(node)
    /** @type {readonly Label[]} */
    const head = items(lead).length === 0 ? [] : [['text', lexeme(lead)]]
    return [...head, ...items(pairs).flatMap(pair => {
        const [code, tail] = items(pair)
        /** @type {readonly Label[]} */
        const after = items(tail).length === 0 ? [] : [['text', lexeme(tail)]]
        return [/** @type {Label} */(['code', codeText(code)]), ...after]
    })]
}

/**
 * A link's target, from the rule's own tuple: its first symbol, which may
 * not open the angle-bracket form, then the rest of it.
 *
 * @type {(link: readonly unknown[]) => string}
 */
const targetOf = l => lexeme([l[3], l[4]])

/** A plain link's label and target. @type {(node: unknown) => readonly [readonly Label[], string]} */
const plainLinkOf = node => {
    const l = items(node)
    return [labelOf(l[1]), targetOf(l)]
}

/**
 * The text before an image's `!`, where `span`, the span before a link,
 * ends with one; `null` where it does not, so the link is no image.
 *
 * @type {(span: Inline | LinkLabel | undefined) => readonly Label[] | null}
 */
const beforeBang = span => {
    if (span === undefined || span[0] !== 'text' || !span[1].endsWith('!')) { return null }
    const rest = span[1].slice(0, -1)
    return rest === '' ? [] : [['text', rest]]
}

/**
 * An image of a plain link: its words, code included, are its alternative
 * text. GitHub reads the label as prose before it drops the markup, so
 * `&amp;` there is `&`, and two code spans side by side are one; the label
 * is read as a link's is, whole and span by span, and what that refuses is
 * refused.
 *
 * @type {(link: readonly [readonly Label[], string]) => Result<Image, string>}
 */
const imageOf = ([label, src]) => {
    if (codeSideBySide(label)) { return error('two code spans side by side, which GitHub reads as one') }
    if (proseTildePair(label)) { return error('a tilde pair in a span body, which GitHub may read as strikethrough') }
    for (const [kind, t] of label) {
        const read = kind === 'text' ? proseSpans(false)(t) : ok([])
        if (read[0] === 'error') { return read }
    }
    return ok(['image', label.map(([, t]) => t).join(''), src])
}

/**
 * A link's label as its spans: text and code, and an image where an `!`
 * comes before a link inside it. Any other link inside a label is refused,
 * as GitHub never nests one link in another.
 *
 * @type {(node: unknown) => Result<readonly LinkLabel[], string>}
 */
const linkLabelOf = node => {
    const [lead, rest] = items(node)
    /** @type {Stack<LinkLabel>} */
    let out = withText(null, lexeme(lead))
    for (const part of items(rest)) {
        const [tag, body] = items(part)
        const [span, tail] = items(body)
        const after = lexeme(tail)
        if (tag === 'code') {
            out = withText({ top: ['code', codeText(span)], rest: out }, after)
            continue
        }
        const before = beforeBang(out?.top)
        if (before === null) { return error('a link inside a link') }
        const image = imageOf(plainLinkOf(span))
        if (image[0] === 'error') { return image }
        // The span before is `before` now, its `!` part of the image.
        out = withText({ top: image[1], rest: pushAll(before, out?.rest ?? null) }, after)
    }
    return ok(fromBottom(out))
}

/**
 * A bold or emphasised body as its spans, by the branch the grammar took:
 * one opening with text, or one opening with a code span or a link. A link
 * right after an `!` would be an image on GitHub, which a body here does
 * not hold, so it is refused.
 *
 * @type {(node: unknown) => Result<readonly Emphasised[], string>}
 */
const emphasisOf = node => {
    const [tag, body] = items(node)
    const [lead, rest] = tag === 'text' ? items(body) : [undefined, body]
    /** @type {Stack<Emphasised>} */
    let out = lead === undefined ? null : { top: ['text', lexeme(lead)], rest: null }
    for (const part of items(rest)) {
        const [kind, pair] = items(part)
        const [span, tail] = items(pair)
        const after = lexeme(tail)
        if (kind === 'code') {
            out = withText({ top: ['code', codeText(span)], rest: out }, after)
            continue
        }
        if (beforeBang(out?.top) !== null) { return error('an image inside bold or emphasis') }
        out = withText({ top: ['link', ...plainLinkOf(span)], rest: out }, after)
    }
    return ok(fromBottom(out))
}

/**
 * A bold body as its spans, from the rule's own tuple: the run after the two
 * asterisks it opens with, then, while what follows that run is emphasis,
 * the emphasis and the run after it, if any.
 *
 * @type {(node: unknown) => Result<readonly Bolded[], string>}
 */
const strongOf = node => {
    const [, first, rest] = items(node)
    const lead = emphasisOf(first)
    if (lead[0] === 'error') { return lead }
    /** The spans in runs, each run one body's. @type {Stack<readonly Bolded[]>} */
    let out = { top: lead[1], rest: null }
    let next = rest
    while (true) {
        const [kind, body] = items(items(next)[1])
        if (kind === 'end') { return ok(fromBottom(out).flatMap(run => run)) }
        const [em, , after] = items(body)
        const read = emphasisOf(em)
        if (read[0] === 'error') { return read }
        out = { top: [['em', read[1]]], rest: out }
        const [tail, more] = items(after)
        if (tail === 'end') { return ok(fromBottom(out).flatMap(run => run)) }
        const [run, again] = items(more)
        const runRead = emphasisOf(run)
        if (runRead[0] === 'error') { return runRead }
        out = { top: runRead[1], rest: out }
        next = again
    }
}

/** The spans with the words read after them as one text. @type {(spans: Stack<Italicised>, words: Stack<string>) => Stack<Italicised>} */
const flushed = (spans, words) => withText(spans, fromBottom(words).join(''))

/**
 * An emphasised body as its spans, from the grammar's states: words and
 * spaces read together as text, code, links, and bold, each state naming
 * the one after it until the asterisk that closes the body. A link right
 * after an `!` would be an image on GitHub, which a body here does not
 * hold, so it is refused.
 *
 * @type {(node: unknown) => Result<readonly Italicised[], string>}
 */
const emOf = node => {
    /** @type {Stack<Italicised>} */
    let out = null
    /** The words and spaces since the last span. @type {Stack<string>} */
    let words = null
    let state = node
    while (true) {
        const [tag, body] = items(state)
        if (tag === 'close') { return ok(fromBottom(flushed(out, words))) }
        const parts = items(body)
        if (tag === 'word' || tag === 'space') {
            words = { top: lexeme(parts[0]), rest: words }
            state = parts[1]
            continue
        }
        if (tag === 'code') { out = { top: ['code', codeText(parts[0])], rest: flushed(out, words) } }
        else if (tag === 'link') {
            if (words !== null && words.top.endsWith('!')) { return error('an image inside bold or emphasis') }
            out = { top: ['link', ...plainLinkOf(parts[0])], rest: flushed(out, words) }
        }
        else {
            const read = emphasisOf(parts[1])
            if (read[0] === 'error') { return read }
            out = { top: ['strong', read[1]], rest: flushed(out, words) }
            const [after, rest] = items(parts[3])
            if (after === 'close') { return ok(fromBottom(out)) }
            words = { top: lexeme(items(rest)[0]), rest: null }
            state = items(rest)[1]
            continue
        }
        words = null
        state = parts[1]
    }
}

/**
 * One delimited span, by the branch the grammar took. Each case indexes the
 * rule's own tuple: `strong` is the body after the two asterisks it opens
 * with, `em` the body before the one it closes with, and a `link` its label
 * and the two parts of its target.
 *
 * @type {(node: unknown) => Result<Struck, string>}
 */
const spanOf = node => {
    const [tag, body] = items(node)
    if (tag === 'code') { return ok(['code', codeText(body)]) }
    if (tag === 'link') {
        const l = items(body)
        const label = linkLabelOf(l[1])
        if (label[0] === 'error') { return label }
        return ok(['link', label[1], targetOf(l)])
    }
    const [kind, inner] = items(items(body)[1])
    if (kind === 'strong') {
        const read = strongOf(inner)
        return read[0] === 'error' ? read : ok(['strong', read[1]])
    }
    const read = emOf(inner)
    return read[0] === 'error' ? read : ok(['em', read[1]])
}

/**
 * A matched entry as its spans: the leading run of text where there is one,
 * then each span and the run of text after it. Both runs are optional in the
 * rule, so an absent one contributes nothing rather than an empty `text`.
 *
 * **A link after an `!` is an image**, as CommonMark reads `![alt](u)`; the
 * grammar reads the `!` as text, since only a link right after it makes it
 * more, which one symbol of lookahead cannot see. An image of a link that
 * shows an image is refused: its alternative text would be an image's.
 *
 * @type {(node: unknown) => Result<readonly Struck[], string>}
 */
const entryOf = node => {
    const [lead, rest] = items(node)
    /** @type {Stack<Struck>} */
    let out = withText(null, lexeme(lead))
    for (const pair of items(rest)) {
        const [node, tail] = items(pair)
        const after = lexeme(tail)
        const span = spanOf(node)
        if (span[0] === 'error') { return span }
        const s = span[1]
        const before = s[0] === 'link' ? beforeBang(out?.top) : null
        if (s[0] !== 'link' || before === null) {
            out = withText({ top: s, rest: out }, after)
            continue
        }
        if (s[1].some(l => l[0] === 'image')) { return error('an image inside an image') }
        const image = imageOf([/** @type {readonly Label[]} */(s[1]), s[2]])
        if (image[0] === 'error') { return image }
        // The span before is `before` now, its `!` part of the image.
        out = withText({ top: image[1], rest: pushAll(before, out?.rest ?? null) }, after)
    }
    return ok(fromBottom(out))
}

/** Whether an entry shows an image, as itself or in a link's label. @type {(entry: Entry) => boolean} */
const hasImage = entry => entry.some(span => span[0] === 'image' || (span[0] === 'link' && span[1].some(l => l[0] === 'image')))

/**
 * The entries of a release file, as text, with each entry's wrapped lines
 * joined by one space.
 *
 * A `- ` opens an entry; its padding sets the continuation indent. A line
 * with nothing on it closes nothing — the trailing newline every released
 * file ends with is the only such line in the tree.
 *
 * **Any other line is refused, rather than passed over.** A line that is
 * neither — a continuation someone failed to indent, a heading nobody
 * meant — carries words that belong to the release, and dropping it
 * answers with a changelog quietly missing them: the plausible wrong
 * value [`DESIGN.md` §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)
 * refuses. The inline half already refuses what it cannot read — that is
 * what pairing its rule with `eof` buys — and this half now says so too.
 *
 * A continuation before any entry is refused for the same reason: it has
 * words and nothing to attach them to.
 *
 * @type {(text: string) => Result<readonly string[], string>}
 */
export const entryTexts = text => {
    // A carriage return is a line ending, not content. A file written on
    // Windows carries one at every break, and refusing it would fail a
    // build over the editor a contributor happened to use.
    const lines = text.split('\n').map(line =>
        line.endsWith('\r') ? line.slice(0, -1) : line)
    /** @type {Stack<string>} */
    let out = null
    /** The lines of the entry being read, its own first. @type {Stack<string>} */
    let entry = null
    let blankAt = -1
    let contentIndent = 2
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[Number(i)]
        const lineNumber = i + 1
        const refuse = /** @type {(why: string) => Result<readonly string[], string>} */(
            why => error(`line ${lineNumber}: ${why}`))
        if (line.trim() === '') { blankAt = blankAt === -1 ? i : blankAt }
        else if (blankAt !== -1) {
            // The only blank a released file has is the newline it ends
            // with. A blank anywhere else separates paragraphs inside an
            // entry, or loosens the list between two — either way a
            // structure the entries cannot carry, and joining across it
            // answers with one where the source had two.
            // Named for the blank rather than for the line that followed it:
            // the line here is valid, and the one to delete is the one above.
            return error(
                `line ${blankAt + 1}: a blank line, which only the end of a file may be`)
        }
        else if (line.startsWith('- ')) {
            // **The marker is the dash and the spaces after it.** A second
            // space is indentation, not the first character of the entry:
            // `changelog/0.44.0.md` has one, and keeping it gave that entry
            // a leading `['text', ' ']` span that CommonMark strips and no
            // reader of the page could see.
            const content = line.slice(2)
            // Four more spaces make the rest an indented code block inside
            // the item — CommonMark allows at most four between the marker
            // and the text — and `Entry` has no room for a block of code.
            // Trimming them would answer with prose where GitHub shows code.
            if (content.startsWith('    ') && content.trim() !== '') {
                return refuse('an indented code block opening an entry')
            }
            contentIndent = content.trim() === '' ? 2 : 2 + content.length - content.trimStart().length
            if (entry !== null) { out = { top: fromBottom(entry).join(' '), rest: out } }
            entry = { top: content.trimStart(), rest: null }
        }
        else if (line.startsWith('  ') && entry !== null) {
            // The marker's padding sets this item's layout width. Remove
            // only that width; further spaces may belong to a code span.
            const leading = line.length - line.trimStart().length
            const content = line.slice(Math.min(contentIndent, leading))
            const marker = content.trimStart()
            // An indented marker opens a nested list, which CommonMark
            // reads as a list inside the item and `Entry` cannot hold.
            // Joining it would make one line of prose out of two items.
            if (marker.startsWith('- ') || marker.startsWith('* ') || marker.startsWith('+ ')) {
                return refuse('a nested list item')
            }
            entry = { top: content, rest: entry }
        }
        else { return refuse('neither an entry nor a continuation of one') }
    }
    return ok(fromBottom(entry === null ? out : { top: fromBottom(entry).join(' '), rest: out }))
}

/** Whether a character is ASCII punctuation. @type {(c: string) => boolean} */
const isAsciiPunctuation = c => '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'.includes(c)

/** A span's first character, as the delimiter before it sees it. @type {(span: Inline) => string} */
const firstChar = span => span[0] === 'text' ? span[1][0] : span[0] === 'code' ? '`' : span[0] === 'link' ? '[' : span[0] === 'image' ? '!' : span[0] === 'del' ? '~' : '*'

/**
 * A span's last character, as the delimiter after it sees it: an asterisk
 * for emphasis inside bold or bold inside emphasis, a tilde for
 * strikethrough, and a parenthesis for a link.
 *
 * @type {(span: Inline) => string}
 */
const lastChar = span => span[0] === 'text' ? span[1][Number(span[1].length - 1)] : span[0] === 'code' ? '`' : span[0] === 'em' || span[0] === 'strong' ? '*' : span[0] === 'del' ? '~' : ')'

/**
 * Whether an asterisk run between `outer` and `inner` fails to open or close
 * emphasis on GitHub: punctuation inside it with a word character outside
 * it, as in `a*"b"*`. A character outside ASCII that is no cased letter
 * counts as punctuation inside and as a word character outside, so a run
 * whose reading is unsure is refused.
 *
 * @type {(outer: string | undefined) => (inner: string) => boolean}
 */
const unflanked = outer => inner => !isWordChar(inner) && inner !== ' '
    && outer !== undefined && outer !== ' ' && !isAsciiPunctuation(outer)

/** Whether a link's or an image's address holds an entity. @type {(address: string) => boolean} */
const entityIn = address => [...address].some((_, i) => entityAt(address, i))

/**
 * A character as a delimiter run beside it sees it: a space (the edge of
 * the text counts as one), ASCII punctuation, or a word character; `null`
 * for a character outside ASCII that is no letter, which CommonMark may
 * class as either, so a run beside one is refused.
 *
 * @type {(c: string | undefined) => 'space' | 'punctuation' | 'word' | null}
 */
const delimiterSide = c => c === undefined || c === ' ' || c === '\t' ? 'space'
    : isAsciiPunctuation(c) ? 'punctuation'
    : isWordChar(c) || c.charCodeAt(0) < 0x80 ? 'word'
    : null

/**
 * A span as the characters GitHub's delimiter scan sees, for the tildes
 * among them: text as written, bold and emphasis as their asterisks around
 * their bodies, which the scan shares, and code, a link and an image as
 * their outer brackets around a stand-in, as code is no prose and a link's
 * label is a scope of its own.
 *
 * @type {(span: Struck | Bolded) => string}
 */
const scanned = span => span[0] === 'text' ? span[1]
    : span[0] === 'code' ? '`c`'
    : span[0] === 'strong' ? `**${span[1].map(scanned).join('')}**`
    : span[0] === 'em' ? `*${span[1].map(scanned).join('')}*`
    : span[0] === 'image' ? '![a](u)'
    : '[a](u)'

/**
 * Whether a tilde run at `at`, `length` long, stands in a bare URL, and
 * how: `null` where it does not, `'inside'` where it is part of the link,
 * and `'tail'` where it is in the punctuation GitHub cuts off a link's end.
 *
 * GitHub reads a bare `http://` or `https://` URL as one link, up to a
 * space or `<`, before it looks for delimiters in it, so a tilde inside is
 * the link's own; a tilde it cuts off the end is read again as prose,
 * where whether it pairs is GitHub's choice to make. Where the link ends
 * is {@link bareUrl}'s answer, balanced parentheses and all; a word it
 * reads as no link is refused where its prose is read.
 *
 * @type {(text: string, at: number, length: number) => 'inside' | 'tail' | null}
 */
const inBareUrl = (text, at, length) => {
    let start = at
    while (start > 0 && text[Number(start - 1)] !== ' ' && text[Number(start - 1)] !== '\t' && text[Number(start - 1)] !== '<') { start -= 1 }
    const word = text.slice(start, at)
    const scheme = Math.max(word.lastIndexOf('http://'), word.lastIndexOf('https://'))
    if (scheme === -1) { return null }
    const url = bareUrlAt(text, start + scheme)
    return url === null || at + length <= start + scheme + url.length ? 'inside' : 'tail'
}

/**
 * A run of tildes in {@link scanned} text, as GitHub reads it: where it
 * starts and how long it is, and whether it opens strikethrough, closes
 * it, or is the tildes it is. A run that may do both, three or more
 * tildes, or a run beside a character {@link delimiterSide} cannot class
 * is refused.
 *
 * GitHub's rule for a tilde run is CommonMark's for an asterisk run: it
 * opens when no space follows it and, if punctuation follows, a space or
 * punctuation comes before; it closes the other way round. A run inside a
 * bare URL is the link's own ({@link inBareUrl}), and one at its end is
 * refused.
 *
 * @type {(text: string, at: number, length: number) => Result<'open' | 'close' | 'text', string>}
 */
const tildeRun = (text, at, length) => {
    const url = inBareUrl(text, at, length)
    if (url === 'tail') { return error('a tilde at the end of a bare URL, which GitHub may read otherwise') }
    if (url === 'inside') { return ok('text') }
    const before = delimiterSide(text[Number(at - 1)])
    const after = delimiterSide(text[Number(at + length)])
    if (before === null || after === null) { return error('a tilde beside a character whose kind GitHub may read otherwise') }
    if (length > 2) { return error('a run of three or more tildes, which GitHub may read otherwise') }
    const opens = after !== 'space' && (after !== 'punctuation' || before !== 'word')
    const closes = before !== 'space' && (before !== 'punctuation' || after !== 'word')
    if (opens && closes) { return error('a tilde run that GitHub may read as opening or closing strikethrough') }
    return ok(opens ? 'open' : closes ? 'close' : 'text')
}

/**
 * An entry's strikethrough read, `~~text~~`, as GitHub's own strikethrough,
 * and every other tilde kept as text or refused.
 *
 * **The tildes are paired as GitHub pairs them**: across the entry's text
 * and the bodies of its bold and emphasis, as one scan, each closing run
 * with the opening run before it, which must be as long. A run that opens
 * or closes nothing is a tilde, the "about" of `~0.2 s`.
 *
 * **Only a pair of two-tilde runs in the entry's own text is read**,
 * wrapping the spans between them. A pair of single tildes, which GitHub
 * may read as strikethrough too, is refused; so is a pair inside bold or
 * emphasis or across one, a pair inside another, and an opening run
 * closed by a run of another length.
 *
 * @type {(entry: readonly Struck[]) => Result<Entry, string>}
 */
const strikethrough = entry => {
    const texts = entry.map(scanned)
    const text = texts.join('')
    if (!text.includes('~')) { return ok(entry) }
    /** @type {Stack<number>} */
    let begins = null
    let length = 0
    for (const t of texts) {
        begins = { top: length, rest: begins }
        length += t.length
    }
    /** The start of each span in `text`. */
    const starts = fromBottom(begins)
    /** The entry's own text span a position is in, or `-1`. @type {(at: number) => number} */
    const spanAt = at => {
        const k = bsearch(starts.length)(mid =>
            at < starts[Number(mid)] ? -1 : mid + 1 < starts.length && starts[Number(mid + 1)] <= at ? 1 : 0)
        return entry[Number(k)][0] === 'text' ? k : -1
    }
    /** The runs open here, the innermost on top. @type {Stack<readonly [number, number]>} */
    let open = null
    /** Each pair's two runs, as `[at, length]`, the last closed on top. @type {Stack<readonly [readonly [number, number], readonly [number, number]]>} */
    let closed = null
    let i = 0
    while (i < text.length) {
        if (text[Number(i)] !== '~') { i = i + 1; continue }
        let end = i
        while (text[Number(end)] === '~') { end = end + 1 }
        const run = /** @type {const} */ ([i, end - i])
        i = end
        const [tag, kind] = tildeRun(text, ...run)
        if (tag === 'error') { return error(kind) }
        if (kind === 'open') { open = { top: run, rest: open }; continue }
        if (kind === 'text' || open === null) { continue }
        const opener = open.top
        if (opener[1] !== run[1]) { return error('tilde runs of two lengths, which GitHub may pair otherwise') }
        open = open.rest
        closed = { top: [opener, run], rest: closed }
    }
    /**
     * The pairs in the order they closed, each with whether one stands around
     * it: runs pair as brackets do, so such a pair closes later and opens
     * earlier.
     *
     * @type {Stack<readonly [readonly [number, number], readonly [number, number], boolean]>}
     */
    let pairs = null
    let earliest = text.length
    for (let rest = closed; rest !== null; rest = rest.rest) {
        const [opener, closer] = rest.top
        pairs = { top: [opener, closer, earliest < opener[0]], rest: pairs }
        earliest = Math.min(earliest, opener[0])
    }
    /** @type {Stack<readonly [readonly [number, number], 'open' | 'close']>} */
    let ends = null
    for (let rest = pairs; rest !== null; rest = rest.rest) {
        const [opener, closer, nested] = rest.top
        if (opener[1] === 1) { return error('a single-tilde pair, which GitHub may read as strikethrough') }
        if (spanAt(opener[0]) === -1 || spanAt(closer[0]) === -1) { return error('strikethrough inside or across bold or emphasis') }
        if (nested) { return error('strikethrough inside strikethrough') }
        ends = pushAll([[opener, 'open'], [closer, 'close']], ends)
    }
    /** Each pair's runs, as `[[at, length], end]`, in the order they stand. */
    const cuts = fromBottom(ends).toSorted(([[a]], [[b]]) => a - b)
    /**
     * The entry's spans, each text span cut at the runs in it, and the
     * ends of each strikethrough where its runs stood.
     *
     * @type {Stack<Struck | 'open' | 'close'>}
     */
    let pieces = null
    let next = 0
    for (let k = 0; k < entry.length; k += 1) {
        const span = entry[Number(k)]
        if (span[0] !== 'text') {
            pieces = { top: span, rest: pieces }
            continue
        }
        const start = starts[Number(k)]
        let from = 0
        while (next < cuts.length && cuts[Number(next)][0][0] < start + span[1].length) {
            const [[at, size], end] = cuts[Number(next)]
            pieces = { top: end, rest: withText(pieces, span[1].slice(from, at - start)) }
            from = at - start + size
            next += 1
        }
        pieces = withText(pieces, span[1].slice(from))
    }
    /** @type {Stack<Inline>} */
    let out = null
    /** The body of the strikethrough open here, if one is. @type {Stack<Struck>} */
    let struck = null
    let inside = false
    for (const piece of fromBottom(pieces)) {
        if (piece === 'open') { inside = true }
        else if (piece === 'close') {
            out = { top: ['del', fromBottom(struck)], rest: out }
            struck = null
            inside = false
        }
        else if (inside) { struck = { top: piece, rest: struck } }
        else { out = { top: piece, rest: out } }
    }
    return ok(fromBottom(out))
}

/**
 * An entry's spans with every prose run read by {@link proseSpans}: a text
 * run may become text and autolinks, a bold, emphasised or label run is
 * checked and kept. A link with an empty label is refused here, the one
 * place the grammar's alternation cannot.
 *
 * @type {(entry: Entry) => Result<Entry, string>}
 */
const readProse = entry => {
    /**
     * Each emphasis inside a bold body, or bold inside an emphasised one,
     * checked as {@link readProse} checks it on its own, and against the spans
     * beside it in the body: its asterisks must open and close it on GitHub as
     * they would outside. The grammar never lets one open the other's body, so
     * a span stands before each one.
     *
     * @type {(body: readonly (Bolded | Italicised)[]) => Result<void, string>}
     */
    const nestedEmphasis = body => {
        for (let i = 0; i < body.length; i += 1) {
            const b = body[Number(i)]
            if (b[0] !== 'em' && b[0] !== 'strong') { continue }
            if (unflanked(lastChar(body[Number(i - 1)]))(firstChar(b[1][0]))
                || unflanked(i === body.length - 1 ? undefined : firstChar(body[Number(i + 1)]))(lastChar(b[1][Number(b[1].length - 1)]))) {
                return error('bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside')
            }
            const read = readProse([b])
            if (read[0] === 'error') { return read }
        }
        return ok(undefined)
    }

    /** @type {Stack<Inline>} */
    let out = null
    if (codeSideBySide(entry)) { return error('two code spans side by side, which GitHub reads as one') }
    for (let i = 0; i < entry.length; i += 1) {
        const span = entry[Number(i)]
        if (span[0] === 'code') { out = { top: span, rest: out }; continue }
        // A strikethrough body is checked as an entry is.
        if (span[0] === 'del') {
            const read = readProse(span[1])
            if (read[0] === 'error') { return read }
            out = { top: ['del', /** @type {readonly Struck[]} */ (read[1])], rest: out }
            continue
        }
        // `*a**b*` is one emphasis holding `**` in CommonMark, not two.
        if ((span[0] === 'strong' || span[0] === 'em') && i !== 0 && (entry[Number(i - 1)][0] === 'strong' || entry[Number(i - 1)][0] === 'em')) {
            return error('bold or emphasis side by side, which GitHub reads otherwise')
        }
        if ((span[0] === 'strong' || span[0] === 'em')
            && (unflanked(i === 0 ? undefined : lastChar(entry[Number(i - 1)]))(firstChar(span[1][0]))
                || unflanked(i === entry.length - 1 ? undefined : firstChar(entry[Number(i + 1)]))(lastChar(span[1][Number(span[1].length - 1)])))) {
            return error('bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside')
        }
        if (span[0] === 'text') {
            const read = proseSpans(true)(span[1])
            if (read[0] === 'error') { return read }
            // The run's first span is pushed first, and its last ends on top.
            out = pushAll(read[1].toReversed(), out)
            continue
        }
        // CommonMark reads an entity in a source as the character it names.
        if (span[0] === 'image') {
            if (entityIn(span[2])) { return error('an entity in an image source') }
            out = { top: span, rest: out }
            continue
        }
        const texts = span[1].flatMap(l => l[0] === 'text' ? [l[1]] : [])
        if (span[0] === 'link' && span[1].length === 0) { return error('a link with an empty label') }
        // CommonMark reads an asterisk with a space inside it as no
        // delimiter at all, so `a * b * c` is prose there and a body
        // padded with a space is refused here, not read as emphasis.
        const first = span[1][0]
        const last = span[1][Number(span[1].length - 1)]
        if (span[0] !== 'link' && ((first[0] === 'text' && first[1].startsWith(' ')) || (last[0] === 'text' && last[1].endsWith(' ')))) {
            return error('bold or emphasis padded with a space')
        }
        // A link inside bold or emphasis is checked as any link is.
        for (const l of span[0] === 'link' ? [] : span[1]) {
            const read = l[0] === 'link' ? readProse([l]) : ok([])
            if (read[0] === 'error') { return read }
        }
        // Emphasis inside bold, and bold inside emphasis, is checked as it
        // is on its own, against the spans beside it.
        if (span[0] === 'strong' || span[0] === 'em') {
            const nested = nestedEmphasis(span[1])
            if (nested[0] === 'error') { return nested }
        }
        // A label's code spans side by side are one span in CommonMark too.
        if (codeSideBySide(span[1])) { return error('two code spans side by side, which GitHub reads as one') }
        // A link's label is a scope of its own for strikethrough, which
        // `strikethrough` has read everywhere else.
        if (span[0] === 'link' && proseTildePair(span[1])) {
            return error('a tilde pair in a span body, which GitHub may read as strikethrough')
        }
        // CommonMark reads an entity in a destination as the character it
        // names, and the page would keep it as written.
        if (span[0] === 'link' && entityIn(span[2])) { return error('an entity in a link target') }
        if (span[0] === 'link' && span[1].some(l => l[0] === 'image' && entityIn(l[2]))) { return error('an entity in an image source') }
        // A link's label holds no link; bold and emphasis may, and an
        // autolink there is a link the kept span would drop.
        for (const t of texts) {
            const read = proseSpans(span[0] !== 'link')(t)
            if (read[0] === 'error') { return error(read[1]) }
            if (read[1].some(s => s[0] === 'link')) { return error('an autolink inside bold or emphasis') }
        }
        out = { top: span, rest: out }
    }
    return ok(fromBottom(out))
}

/**
 * One run of inline text as its spans, or where it stopped: a release
 * entry's, or a README block's, which alone may show images.
 *
 * @type {(images: boolean) => (text: string) => Result<Entry, string>}
 */
const parseInline = images => text => {
    const match = parseEntry(units(text))
    if (match[0] === 'error') { return error(`entry: unexpected symbol at ${match[1]}`) }
    const entry = entryOf(items(items(match[1])[0])[0])
    if (entry[0] === 'error') { return entry }
    if (!images && hasImage(entry[1])) { return error('an image, which an entry does not hold') }
    const struck = strikethrough(entry[1])
    return struck[0] === 'error' ? struck : readProse(struck[1])
}

/**
 * One release entry's joined text as its spans, or the position it stopped
 * at. An entry holds no image.
 *
 * @type {(text: string) => Result<Entry, string>}
 */
export const tryParseEntry = parseInline(false)

/**
 * A release file as its entries, or the first that does not parse. The
 * version is the file name and never appears inside the file, so it is no
 * part of what this reads.
 *
 * @type {(text: string) => Result<Document, string>}
 */
export const tryParse = text => {
    const texts = entryTexts(text)
    if (texts[0] === 'error') { return texts }
    /** @type {Stack<Entry>} */
    let out = null
    for (let i = 0; i < texts[1].length; i += 1) {
        const t = texts[1][Number(i)]
        const one = tryParseEntry(t)
        if (one[0] === 'error') { return error(`entry ${i}: ${one[1]}`) }
        out = { top: one[1], rest: out }
    }
    return ok(fromBottom(out))
}

/**
 * The level of an ATX heading, `# ` through `###### `, or `0` for a line that
 * opens none: a `#` run with a word after it is prose in CommonMark, and
 * seven of them are too; a space or a tab after it opens the heading. A
 * run that ends the line is an empty heading there, so it opens one here
 * too, for the reader to refuse.
 *
 * @type {(line: string) => number}
 */
const headingLevel = line => {
    let level = 0
    while (line[Number(level)] === '#') { level += 1 }
    return level >= 1 && level <= 6 && (line[Number(level)] === ' ' || line[Number(level)] === '\t' || line.length === level) ? level : 0
}

/**
 * Whether a line is a thematic break: three or more of one of `-`, `*` and
 * `_`, unindented, with spaces between them and nothing else. A `- - -` is
 * one, not a list, as GitHub reads it.
 *
 * @type {(line: string) => boolean}
 */
const isThematicBreak = line => {
    const mark = line[0]
    if (mark !== '-' && mark !== '*' && mark !== '_') { return false }
    const marks = [...line].filter(c => c !== ' ')
    return marks.length >= 3 && marks.every(c => c === mark)
}

/** Whether a line opens a fenced code block. @type {(line: string) => boolean} */
const isFence = line => line.startsWith('```')

/** A closing fence permits up to three leading spaces and trailing whitespace. @type {(line: string) => boolean} */
const isClosingFence = line => {
    let indent = 0
    while (line[Number(indent)] === ' ') { indent += 1 }
    let end = line.length
    while (line[Number(end - 1)] === ' ' || line[Number(end - 1)] === '\t') { end -= 1 }
    const fence = line.slice(indent, end)
    return indent <= 3 && fence.length >= 3 && [...fence].every(c => c === '`')
}

/**
 * What GitHub reads a line as when it starts a block this reader has no
 * room for, or `null` for a line it reads as these do.
 *
 * **Each is refused, not read as prose.** An indented block quote, a table row, raw
 * HTML, a numbered list that does not end a paragraph (one starting at 1
 * with text does, {@link opensNumberedList}), another bullet, an indented code block, a
 * fence, heading, list item or thematic break indented by up to three
 * spaces, and a heading's underline, a `---` or `===` right under a
 * paragraph's line, are each a structure on GitHub, and prose here would
 * be the README GitHub does not show. An unindented thematic break where a
 * block starts is read as a `rule` before this is asked; a run of `-` or
 * `=` too short for one is refused here with the underlines.
 *
 * @type {(line: string) => string | null}
 */
const foreignBlock = line => {
    const trimmed = line.trim()
    if (line.startsWith('    ')) { return 'an indented code block' }
    // A tab stops at the next fourth column, so where its block starts
    // depends on columns this reader does not count.
    if (line.slice(0, line.length - line.trimStart().length).includes('\t')) { return 'a tab in an indent' }
    if (trimmed.startsWith('>')) { return 'an indented block quote' }
    if (trimmed.startsWith('|')) { return 'a table' }
    // A table's delimiter row: its header row need not open with a pipe, so
    // the row under it is where a table is told from a paragraph.
    if (trimmed.includes('|') && trimmed.includes('-') && [...trimmed].every(c => '-:| '.includes(c))) {
        return 'a table'
    }
    // An autolink opens a paragraph on GitHub, not an HTML block: its
    // scheme's `:` is no tag name's character.
    if (trimmed.startsWith('<') && !autolinkSchemes.some(scheme => trimmed.startsWith(`<${scheme}`))) { return 'raw HTML' }
    if (trimmed.startsWith('~~~')) { return 'a tilde code fence' }
    // Indented by up to three spaces, each of these is still the block it
    // opens on GitHub; unindented, the reader reads it before asking here.
    if (trimmed.startsWith('```')) { return 'an indented code fence' }
    if (headingLevel(trimmed) !== 0) { return 'an indented heading' }
    if (trimmed.startsWith('- ')) { return 'an indented list item' }
    if (trimmed.startsWith('-\t')) { return 'a tab-delimited list item' }
    // A marker that ends its line opens an empty item.
    if ((trimmed[0] === '*' || trimmed[0] === '+') && (trimmed.length === 1 || trimmed[1] === ' ' || trimmed[1] === '\t')) {
        return 'a list marked other than with `- `'
    }
    let digits = 0
    while (charIs(isDigit)(trimmed[Number(digits)] ?? '')) { digits += 1 }
    if (digits !== 0 && (trimmed[Number(digits)] === '.' || trimmed[Number(digits)] === ')')
        && (trimmed[Number(digits + 1)] === ' ' || trimmed[Number(digits + 1)] === '\t' || trimmed.length === digits + 1)) { return 'a numbered list' }
    if (trimmed.length !== 0 && '-=*_'.includes(trimmed[0])
        && [...trimmed].every(c => c === trimmed[0] || c === ' ')) {
        return 'a thematic break or a heading underline'
    }
    if (line.endsWith('  ')) { return 'a hard line break' }
    return null
}

/**
 * One block's inline text as its spans, refused with the line it began on.
 *
 * @type {(line: number, text: string) => Result<Entry, string>}
 */
const inlineAt = (line, text) => {
    const spans = parseInline(true)(text)
    return spans[0] === 'error' ? error(`line ${line}: ${spans[1]}`) : spans
}

/**
 * A table row's cells as their text: the row without the pipes that open
 * and close it, split at every pipe between. A pipe inside a code span
 * splits it too, as it does on GitHub, which is why a cell's text is read
 * only once it is a cell. An escaped pipe, `\|`, splits nothing and is a
 * `|` of the cell's text, in a code span too, as GitHub reads it.
 *
 * @type {(row: string) => readonly string[]}
 */
const cells = row => {
    const t = row.trim()
    const inner = t.slice(1, t.endsWith('|') && !t.endsWith('\\|') && t.length > 1 ? -1 : t.length)
    /** @type {Stack<string>} */
    let out = null
    /** The cell's text up to `from`, cut at each backslash an escape drops. @type {Stack<string>} */
    let cell = null
    let from = 0
    for (let k = 0; k < inner.length; k += 1) {
        const escaped = inner[Number(k)] === '\\' && inner[Number(k + 1)] === '|'
        if (!escaped && inner[Number(k)] !== '|') { continue }
        cell = { top: inner.slice(from, k), rest: cell }
        from = k + 1
        if (escaped) { k += 1 }
        else {
            out = { top: fromBottom(cell).join('').trim(), rest: out }
            cell = null
        }
    }
    const last = fromBottom({ top: inner.slice(from), rest: cell }).join('').trim()
    return fromBottom({ top: last, rest: out })
}

/**
 * A delimiter cell's alignment, or `undefined` for a cell that is not one:
 * a run of `-` with an optional `:` at either end.
 *
 * @type {(cell: string) => Align | undefined}
 */
const alignOf = cell => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':') && cell.length > 1
    const dashes = cell.slice(left ? 1 : 0, right ? -1 : cell.length)
    if (dashes === '' || [...dashes].some(c => c !== '-')) { return undefined }
    return left && right ? 'center' : left ? 'left' : right ? 'right' : null
}

/**
 * The column alignments a header row and the line under it open a table
 * with, or `null` where GitHub reads no table: the row must open with a
 * pipe, and the line under it be a delimiter row with as many cells.
 *
 * @type {(header: string, delimiter: string | undefined) => readonly Align[] | null}
 */
const tableAligns = (header, delimiter) => {
    if (!header.startsWith('|') || delimiter === undefined || !delimiter.startsWith('|')) { return null }
    const aligns = cells(delimiter).map(alignOf)
    if (aligns.some(a => a === undefined) || aligns.length !== cells(header).length) { return null }
    return /** @type {readonly Align[]} */(aligns)
}

/**
 * The marker a list item opens `line` with: `- `, or a number of one to
 * nine digits, its `.` or `)` and a space, GitHub's ordered list item. Its
 * delimiter, which a list's items share; the number, for an ordered item;
 * and the columns it takes, where the item's other lines are indented.
 *
 * @type {(line: string) => ListMarker | null}
 */
const listMarker = line => {
    if (line.startsWith('- ')) { return { delimiter: '-', start: null, width: 2 } }
    let digits = 0
    while (digits < 10 && charIs(isDigit)(line[Number(digits)] ?? '')) { digits += 1 }
    const delimiter = line[Number(digits)]
    if (digits === 0 || digits > 9 || (delimiter !== '.' && delimiter !== ')') || line[Number(digits + 1)] !== ' ') { return null }
    return { delimiter, start: Number(line.slice(0, digits)), width: digits + 2 }
}

/**
 * Whether a line opens a numbered list that ends the paragraph before it.
 * CommonMark lets a list interrupt a paragraph only where its first item
 * has text and, if numbered, starts at 1, so `Remaining work:` then
 * `1. a` is a paragraph and a list on GitHub, while `2. a` there is more of
 * the paragraph's text, which the paragraph refuses.
 *
 * @type {(line: string) => boolean}
 */
const opensNumberedList = line => {
    const marker = listMarker(line)
    return marker !== null && marker.start === 1 && line.slice(marker.width).trim() !== ''
}

/**
 * A task item's checkbox, `[ ]` or `[x]` and the space after it, opening a
 * list item's text: whether it is checked, or `null` where the text opens
 * with something else. GitHub reads `[X]` as checked too.
 *
 * @type {(text: string) => boolean | null}
 */
const taskMarker = text =>
    text[0] !== '[' || text[2] !== ']' || text[3] !== ' ' ? null
    : text[1] === ' ' ? false
    : text[1] === 'x' || text[1] === 'X' ? true
    : null

/**
 * A run of lines as its blocks, each with the indexes of its first and last
 * line, or the first line GitHub reads as something these blocks cannot
 * hold. `base` is the source line the run starts after, so that a refusal
 * inside a list item or a block quote names the line in the file;
 * `container` names what holds the run, `a list item` or `a block quote`,
 * where a heading is refused, or is `null` for the README's own blocks.
 *
 * @type {(base: number, container: string | null) => (lines: readonly string[]) => Result<readonly (readonly [Block, number, number])[], string>}
 */
const readBlocks = (base, container) => lines => {
    /** @type {Stack<readonly [Block, number, number]>} */
    let out = null
    let i = 0
    /** @type {(at: number, why: string) => Result<readonly (readonly [Block, number, number])[], string>} */
    const refuseAt = (at, why) => error(`line ${base + at + 1}: ${why}`)
    while (i < lines.length) {
        const line = lines[Number(i)]
        const at = base + i + 1
        if (line.trim() === '') { i += 1; continue }
        if (isFence(line)) {
            const info = line.slice(3)
            if (info.includes('`') || info.includes(' ') || info.includes('\t')) { return refuseAt(i, 'a code fence whose info string is not one word') }
            if (info.includes('\\')) { return refuseAt(i, 'a code fence whose info string contains a backslash escape') }
            if ([...info].some((_, index) => entityAt(info, index))) { return refuseAt(i, 'an entity in a code fence info string') }
            const start = i
            let close = start + 1
            while (close < lines.length && !isClosingFence(lines[Number(close)])) { close += 1 }
            if (close === lines.length) { return refuseAt(i, 'a code fence that is never closed') }
            out = { top: [['code', info, close === i + 1 ? '' : lines.slice(i + 1, close).join('\n') + '\n'], i, close], rest: out }
            i = close + 1
            continue
        }
        const level = headingLevel(line)
        if (level !== 0) {
            // A heading inside an item or a quote has no anchor GitHub
            // would give it the same way, so it is not read as one.
            if (container !== null) { return refuseAt(i, `a heading inside ${container}`) }
            const content = line.slice(level + 1).trim()
            if (content === '' || content.endsWith('#')) { return refuseAt(i, 'a heading that is empty or closed by `#`') }
            const spans = inlineAt(at, content)
            if (spans[0] === 'error') { return spans }
            out = { top: [['heading', level, spans[1]], i, i], rest: out }
            i += 1
            continue
        }
        if (line.startsWith('>')) {
            // Each line drops its `>` and the one space after it, as
            // GitHub's quote reads it; the rest are the quote's own lines.
            let end = i
            /** @type {Stack<string>} */
            let body = null
            while (end < lines.length && lines[Number(end)].startsWith('>')) {
                const rest = lines[Number(end)].slice(1)
                // A tab after the marker counts columns this reader does not.
                if (rest.startsWith('\t')) { return refuseAt(end, 'a tab after a block quote marker') }
                body = { top: rest.startsWith(' ') ? rest.slice(1) : rest, rest: body }
                end += 1
            }
            // GitHub continues a quote's paragraph on a line with no `>`.
            if (end < lines.length && lines[Number(end)].trim() !== '') {
                return refuseAt(end, 'a line right after a block quote, which GitHub may read as part of it')
            }
            const read = readBlocks(base + i, 'a block quote')(fromBottom(body))
            if (read[0] === 'error') { return read }
            out = { top: [['quote', read[1].map(p => p[0])], i, end - 1], rest: out }
            i = end
            continue
        }
        // Under a paragraph's line, a `---` is that paragraph's heading
        // underline, which the paragraph refuses; here, a block starts.
        if (isThematicBreak(line)) {
            out = { top: [['rule'], i, i], rest: out }
            i += 1
            continue
        }
        const marker = listMarker(line)
        if (marker !== null) {
            /** @type {(l: string) => ListMarker | null} */
            const sameList = l => {
                const m = listMarker(l)
                return m !== null && m.delimiter === marker.delimiter ? m : null
            }
            /** @type {Stack<Blocks>} */
            let items = null
            let loose = false
            let j = i
            let more = true
            while (more) {
                const start = j
                const width = /** @type {ListMarker} */ (sameList(lines[Number(j)])).width
                const indent = ' '.repeat(width)
                const marked = lines[Number(j)].slice(width)
                // A marker with nothing after it, or with more than one
                // space, sets the item's text at a column its other lines
                // would have to match; every item here is written `- text`.
                if (marked.trim() === '' || marked.startsWith(' ')) {
                    return refuseAt(j, 'a list item whose text does not follow its marker')
                }
                const checked = taskMarker(marked)
                const first = checked === null ? marked : marked.slice(4)
                if (checked !== null && (first.trim() === '' || first.startsWith(' '))) {
                    return refuseAt(j, 'a task item whose text does not follow its checkbox')
                }
                /** The item's lines, `start` to `j`. @type {Stack<string>} */
                let body = { top: first, rest: null }
                j += 1
                while (j < lines.length && sameList(lines[Number(j)]) === null) {
                    const l = lines[Number(j)]
                    if (l.slice(0, l.length - l.trimStart().length).includes('\t')) { return refuseAt(j, 'a tab in an indent') }
                    if (l.trim() === '') {
                        // A blank line stays in the item when an indented
                        // line follows it, and ends the list otherwise.
                        let k = j
                        while (k < lines.length && lines[Number(k)].trim() === '') { k += 1 }
                        if (k === lines.length || !lines[Number(k)].startsWith(indent)) { break }
                        body = pushAll(lines.slice(j, k).map(() => ''), body)
                        j = k
                        continue
                    }
                    if (!l.startsWith(indent)) {
                        return refuseAt(j, 'a line that GitHub reads as part of the list item above it')
                    }
                    body = { top: l.slice(width), rest: body }
                    j += 1
                }
                const read = readBlocks(base + start, 'a list item')(fromBottom(body))
                if (read[0] === 'error') { return read }
                const placed = read[1]
                // The checkbox sits in the item's first paragraph on GitHub;
                // a fence or a table after it would be text there.
                if (checked !== null && placed[0][0][0] !== 'paragraph') {
                    return refuseAt(start, 'a task item whose text is not a paragraph')
                }
                // A blank line between two blocks of one item loosens it.
                loose = loose || placed.some((p, k) => k !== 0 && p[1] > placed[Number(k - 1)][2] + 1)
                /** @type {Blocks} */
                const task = checked === null ? [] : [['task', checked]]
                items = { top: [...task, ...placed.map(p => p[0])], rest: items }
                let k = j
                while (k < lines.length && lines[Number(k)].trim() === '') { k += 1 }
                more = k < lines.length && sameList(lines[Number(k)]) !== null
                // So does one between two items.
                loose = loose || (more && k !== j)
                if (more) { j = k }
            }
            /** @type {Block} */
            const list = marker.start === null ? ['list', loose, fromBottom(items)] : ['olist', marker.start, loose, fromBottom(items)]
            out = { top: [list, i, j - 1], rest: out }
            i = j
            continue
        }
        const aligns = tableAligns(line, lines[Number(i + 1)])
        if (aligns !== null) {
            let end = i + 2
            while (end < lines.length && lines[Number(end)].trim() !== '') { end += 1 }
            const rows = lines.slice(i, end)
            /** @type {Stack<readonly Entry[]>} */
            let read = null
            for (let r = 0; r < rows.length; r += 1) {
                const row = rows[Number(r)]
                if (r === 1) { continue }
                // A backslash before an escaped pipe leaves which of the
                // two the escape is to GitHub's reading of backslashes.
                if (row.includes('\\\\|')) { return refuseAt(i + r, 'a backslash before an escaped pipe in a table') }
                if (!row.startsWith('|')) { return refuseAt(i + r, 'a table row that does not open with a pipe') }
                const texts = cells(row)
                if (texts.length !== aligns.length) { return refuseAt(i + r, 'a table row whose cells do not match its header') }
                /** @type {Stack<Entry>} */
                let entries = null
                for (const t of texts) {
                    const spans = inlineAt(at + r, t)
                    if (spans[0] === 'error') { return spans }
                    entries = { top: spans[1], rest: entries }
                }
                read = { top: fromBottom(entries), rest: read }
            }
            const [header, ...body] = fromBottom(read)
            out = { top: [['table', aligns, header, body], i, end - 1], rest: out }
            i = end
            continue
        }
        const foreign = foreignBlock(line)
        if (foreign !== null) { return refuseAt(i, foreign) }
        let end = i + 1
        while (end < lines.length && lines[Number(end)].trim() !== ''
            && headingLevel(lines[Number(end)]) === 0 && !isFence(lines[Number(end)]) && !lines[Number(end)].startsWith('- ')
            && !opensNumberedList(lines[Number(end)])
            // A quote ends a paragraph, as GitHub reads it, and so does a
            // thematic break but `---`, which underlines the paragraph.
            && !lines[Number(end)].startsWith('>') && !(isThematicBreak(lines[Number(end)]) && lines[Number(end)][0] !== '-')) {
            const continued = foreignBlock(lines[Number(end)].trimStart())
            if (continued !== null) { return refuseAt(end, continued) }
            end += 1
        }
        // A line ending becomes one space even inside code; surrounding
        // spaces are content there, so trimming each line would change it.
        const spans = inlineAt(at, lines.slice(i, end).join(' '))
        if (spans[0] === 'error') { return spans }
        out = { top: [['paragraph', spans[1]], i, end - 1], rest: out }
        i = end
    }
    return ok(fromBottom(out))
}

/**
 * A README as its blocks, or the first line GitHub reads as something these
 * blocks cannot hold
 * ([`render-readme`](../../website/todo/render-readme.md)).
 *
 * The blocks are the ones a README is written in: an ATX heading, a
 * paragraph, a code fence opened by three backticks, a list of `- ` items,
 * each holding blocks of its own indented by two spaces and opening with a
 * GitHub task checkbox or not, a table whose rows open with a pipe, a
 * block quote, its lines opening with `>`, holding blocks of its own, and a
 * thematic break, `---`.
 *
 * **What GitHub reads differently is refused, not approximated.** A line
 * after a list item with no blank before it and no indentation continues
 * GitHub's item lazily; a heading closed by `#`s loses them there. Each
 * would be a different page here, so each is the refusal that keeps the
 * README a link to GitHub instead. So is a line right after a quote with no
 * `>` and no blank before it, which GitHub may read as the quote's.
 *
 * @type {(text: string) => Result<Blocks, string>}
 */
export const tryParseBlocks = text => {
    const read = readBlocks(0, null)(text.split('\n').map(line => line.endsWith('\r') ? line.slice(0, -1) : line))
    return read[0] === 'error' ? read : ok(read[1].map(p => p[0]))
}
