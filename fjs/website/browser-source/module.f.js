/**
 * Static reading of authored source text: whether a module exports `proof`,
 * and which modules a browser would have to link to load it.
 *
 * The website generator classifies modules without importing them — that is
 * the point of reading them as text — and TypeScript 7 exposes no compiler API,
 * so both questions are answered here by reading the source as tokens, with
 * their own proofs, rather than by patterns over lines: whether a declaration
 * fits on one line, and how it is spaced, are not part of the syntax.
 *
 * @module
 *
 * @import { List } from '../../types/list/types.ts'
 */

import { specifierKind } from '../../path/import/module.f.js'
import { isIdentifierPart } from '../../js/identifier/module.f.js'
import { charIs } from '../../text/ascii/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'

/** A one-character string that may continue a JavaScript identifier. */
const isNamePart = charIs(isIdentifierPart)

/**
 * The characters a name is spelled with: those that continue a JavaScript
 * identifier, as `fjs/js/identifier` states them. A name outside this set — a Unicode
 * identifier, a quoted export name — reads as punctuation and so never matches
 * `proof`, `from` or `import`, the only names looked for here.
 *
 * The end of the source is not a name character, which is what `undefined`
 * means here: a name runs to the end of the file as often as it runs into a
 * space, so the scan asks this question past the last character too.
 *
 * @type {(char: string | undefined) => boolean}
 */
const nameChar = char => char !== undefined && isNamePart(char)

/** @type {(char: string) => boolean} */
const space = char => char === ' ' || char === '\t' || char === '\n' || char === '\r'

/** A token of the source. @typedef {{ readonly kind: 'name' | 'string' | 'punctuation', readonly text: string }} Token */

/**
 * The source as tokens: names, the text of string literals, and single
 * characters of punctuation. A comment produces nothing, so what is written in
 * one is never read as code. A template produces a backtick and nothing else —
 * it can hold an entire embedded module, and it is never a module specifier.
 *
 * An escape inside a string becomes a space: escapes belong to prose, and a
 * module specifier — the only string this module reads — has none.
 *
 * The scan is a single pass over a whole file: tokens are pushed on a list,
 * newest first, and read back once at the end, so nothing collected is
 * copied again.
 *
 * @type {(source: string) => readonly Token[]}
 */
const read = source => {
    /** @type {List<Token>} */
    let out = null
    let index = 0
    // The end of the source is read as a value — `undefined` — rather than
    // tested for as a length. Each is the same loop, and the first has no
    // unreachable half: a bound and an index that can also be out of bounds
    // say the same thing twice, and a proof can only ever exercise one of the
    // two answers.
    while (true) {
        const char = source[Number(index)]
        if (char === undefined) { break }
        const next = source[Number(index + 1)]
        if (char === '/' && next === '/') {
            while (index < source.length && source[Number(index)] !== '\n') { index += 1 }
            continue
        }
        if (char === '/' && next === '*') {
            index += 2
            while (index < source.length
                && !(source[Number(index)] === '*' && source[Number(index + 1)] === '/')) { index += 1 }
            index += 2
            continue
        }
        if (char === '\'' || char === '"' || char === '`') {
            index += 1
            // the runs between escapes, newest first, each escape a space
            /** @type {List<string>} */
            let runs = null
            let from = index
            while (index < source.length && source[Number(index)] !== char) {
                if (source[Number(index)] === '\\') {
                    runs = { first: ' ', tail: { first: source.slice(from, index), tail: runs } }
                    index += 2
                    from = index
                    continue
                }
                index += 1
            }
            const last = source.slice(from, index)
            const text = runs === null ? last : toArray({ first: last, tail: runs }).toReversed().join('')
            index += 1
            out = { first: char === '`' ? { kind: 'punctuation', text: '`' } : { kind: 'string', text }, tail: out }
            continue
        }
        if (nameChar(char)) {
            const from = index
            while (nameChar(source[Number(index)])) { index += 1 }
            out = { first: { kind: 'name', text: source.slice(from, index) }, tail: out }
            continue
        }
        if (!space(char)) { out = { first: { kind: 'punctuation', text: char }, tail: out } }
        index += 1
    }
    return toArray(out).toReversed()
}

/**
 * The tokens as bare words, every string literal standing in as a quote: a
 * declaration is read by its names, and no string can pass for one.
 *
 * @type {(tokens: ReturnType<typeof read>) => readonly string[]}
 */
const words = tokens => tokens.map(token => token.kind === 'string' ? '\'' : token.text)

/** The keywords that can introduce an `export <keyword> proof` declaration. */
const declarations = ['const', 'let', 'var', 'function', 'class']

/**
 * Where the declared name sits relative to its keyword. `function*` declares a
 * generator, so the name follows the star.
 *
 * @type {(list: readonly string[], at: number) => number}
 */
const declaredName = (list, at) =>
    list[Number(at)] === 'function' && list[Number(at + 1)] === '*' ? at + 2 : at + 1

/**
 * Whether a bracketed group starting at `at` binds `name`. A named export list
 * and a binding pattern name what they bind the same way — the last name of an
 * entry — so `{ implementation as proof }` and `{ value: proof }` both bind
 * `proof`, while `{ proof as implementation }` and `{ proof: alias }` bind the
 * other name. An unclosed group is incomplete syntax and binds nothing.
 *
 * @type {(name: string) => (list: readonly string[], at: number, close: string) => boolean}
 */
const groupBinds = name => (list, at, close) => {
    const end = list.indexOf(close, at + 1)
    if (end === -1) { return false }
    return list.slice(at + 1, end)
        .join(' ')
        .split(',')
        .some(item => {
            const names = item.split(' ').filter(word => word !== '')
            return names[Number(names.length - 1)] === name
        })
}

/**
 * Whether the words following an `export` bind `name`: a declaration —
 * `async`, `function*` and binding patterns included — a namespace re-export,
 * or a named list.
 *
 * @type {(name: string) => (list: readonly string[], at: number) => boolean}
 */
const bindsName = name => (list, at) => {
    const head = list[Number(at)]
    if (head === undefined) { return false }
    // `async` modifies the declaration that follows it and binds nothing itself.
    if (head === 'async') { return bindsName(name)(list, at + 1) }
    if (declarations.includes(head)) {
        // A declaration binds one name, or a pattern of them: the repository
        // exports through one already — `export const { merge, get } = map`.
        const declared = declaredName(list, at)
        const bound = list[Number(declared)]
        if (bound === '{') { return groupBinds(name)(list, declared, '}') }
        if (bound === '[') { return groupBinds(name)(list, declared, ']') }
        return bound === name
    }
    if (head === '*') { return list[Number(at + 1)] === 'as' && list[Number(at + 2)] === name }
    return head === '{' && groupBinds(name)(list, at, '}')
}

/**
 * Whether `source` exports a binding of this name. A mention inside a comment,
 * a string, or a template is not one — a module that emits source of its own
 * would otherwise answer for the text it writes — because none of them reaches
 * the words below.
 *
 * It is a function of the name because two conventions now ask the same
 * question of a module: a proof module is one that exports `proof`, and a demo
 * module one that exports `demo`. Discovery is by export in both, which is
 * what lets either live in its own file or beside the implementation.
 *
 * @type {(name: string) => (source: string) => boolean}
 */
export const exportsBinding = name => source => {
    const list = words(read(source))
    return list.some((word, index) => word === 'export' && bindsName(name)(list, index + 1))
}

/**
 * Whether `source` exports a binding named `proof`.
 *
 * @type {(source: string) => boolean}
 */
export const exportsProof = exportsBinding('proof')

/**
 * Whether `source` exports a binding named `demo`.
 *
 * @type {(source: string) => boolean}
 */
export const exportsDemo = exportsBinding('demo')

/**
 * Every static module specifier in `source`: the string literal following the
 * `from` of a declaration, or an `import` naming its module directly.
 *
 * A dynamic `import(...)` is left out, and left out structurally — its string
 * follows a `(`, not the keyword. That is the reading a page wants: a dynamic
 * import fails inside the test that reaches it rather than while the page
 * links. A `from` written in prose or inside a string is left out for the
 * same reason: neither is a sequence of tokens.
 *
 * @type {(source: string) => readonly string[]}
 */
export const specifiers = source => {
    const tokens = read(source)
    return tokens.flatMap((token, index) => {
        if (token.kind !== 'string') { return [] }
        const previous = tokens[Number(index - 1)]
        return previous?.kind === 'name'
            && (previous.text === 'from' || previous.text === 'import')
            ? [token.text]
            : []
    })
}

/**
 * Whether a specifier names a module in the graph the generator scans: one
 * {@link specifierKind} calls `'relative'`.
 *
 * **A rooted specifier is not local, by choice.** The graph is keyed by
 * repository-relative paths, and `/dep.mjs` names a location under the
 * browser's origin that the scan cannot map to a file. Following it would
 * point an edge at a path the graph never reads — a silent omission — where
 * leaving it out keeps it a listed blocker.
 *
 * @type {(specifier: string) => boolean}
 */
export const local = specifier => specifierKind(specifier) === 'relative'
