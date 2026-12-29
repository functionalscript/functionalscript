/**
 * The JavaScript tokenizer: the token grammar
 * [`fjs/ebnf/lib/js`](../../ebnf/lib/js/module.f.js), read one token at a
 * time, and the fold that makes a `JsToken` stream of what it read.
 *
 * ```text
 * code points ==the token grammar, one token at a time==> lexemes
 *             ==fold: trivia merged, words classified, boundaries checked==> JsToken stream
 * ```
 *
 * The grammar is read by the LL(1) backend resumed where the last token
 * ended ([`fjs/ebnf/ll1`](../../ebnf/ll1/README.md), "A token layer resumes
 * the parser"). A token's text is the input between where it began and
 * where it ended, so the grammar is scanned with no tree built, and how a
 * comment or a template chunk ended is read from its text. A stack counts
 * braces inside each substitution, so its matching `}` resumes the chunk
 * grammar and nested templates resume the enclosing substitution after
 * their tail. Each chunk retains its exact source spelling alongside its
 * cooked value.
 *
 * What the grammar leaves to the fold above it: a run of whitespace and
 * newlines is one token, `nl` where the run holds a newline and anchored
 * at the first, `ws` otherwise; a word is a keyword or an identifier; a
 * number is a `number` or a `bigint`; and a number directly followed by a
 * word or a number, no trivia between — `123abc`, `1nabc`, `00` — is the
 * error `invalid number`, at the token that should not be there. An LL(1)
 * grammar cannot refuse those inside the number, and the token stream
 * shows the same fact one layer up.
 *
 * An error is the whole output: the first, in document order, of the
 * boundary above, a block comment the input ends inside (`*​/ expected`,
 * from its `/*` to the end of input), a number cut short (`invalid
 * number`, at the character where digits were expected), and a token the
 * grammar refuses (`invalid token`, from where the token began to the end
 * of input). The grammar stops at the token it refuses, so the fold above
 * it runs over what came before first, and the refused token is reported
 * only where nothing before it was wrong.
 *
 * This stream is what every reader of JavaScript text in the repository
 * shares: [`fjs/compiler/tokenizer`](../../compiler/tokenizer/module.f.js) folds it
 * once more into the compiler's tokens, and a source view or a linter reads
 * it as it is. It replaced a hand-written scanner, whose stream it matched
 * token for token on every input the scanner accepted; where the scanner
 * reported several classified errors and carried on, this reports one and
 * stops, since nothing past a lexical failure is a token.
 *
 * @module
 *
 * @import { ErrorToken, JsToken, JsTokenWithMetadata, TokenMetadata, TokenPosition } from '../../ebnf/lib/js/types.ts'
 * @import { StateScan } from '../../types/function/operator/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { _Cursor, _Failure, _Kind, _Lexed, _Lexeme, _TemplateContext, _Templates, _EscapeDecode, _Trivia } from './private.ts'
 */
import { assertNotNullish } from '../../asserts/module.f.js'
import { scanner } from '../../ebnf/ll1/module.f.js'
import { lineTerminators, mergeTrivia, templateContinuation, token } from '../../ebnf/lib/js/module.f.js'
import { isKeyword } from '../keywords/module.f.js'
import { escapeToCodePoint } from '../string_escape/module.f.js'
import {
    asterisk, cr, graveAccent, lf, one,
    reverseSolidus, solidus, space, tilde,
    hexDigitValue, hexDigitsValue, isDigit,
    latinSmallLetterU,
} from '../../text/ascii/module.f.js'
import { maxCodePoint } from '../../text/code_point/module.f.js'
import { codePointListToString } from '../../text/utf16/module.f.js'
import { mapUnwrap } from '../../types/nullable/module.f.js'
import { concat, empty, fold, stateScan } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

// -- layer 1: the grammar, one token at a time ------------------------------

/** The scanner of one token, built once: the grammar is analysed per module, not per parse. */
const scanToken = scanner(token)
const scanTemplateContinuation = scanner(templateContinuation)

/**
 * Whether a block comment's text reached the `*​/` that closes it before
 * the input ended: the star of `/*​/` is the opening mark's own.
 *
 * @type {(text: readonly number[]) => boolean}
 */
const closed = text => {
    const { length } = text
    return length >= 4 && text[Number(length - 1)] === solidus && text[Number(length - 2)] === asterisk
}

/**
 * Whether a template chunk ended with a backtick rather than `${`. An
 * escaped backtick never ends a chunk.
 *
 * @type {(text: readonly number[]) => boolean}
 */
const templateClosed = text => text[Number(text.length - 1)] === graveAccent

/**
 * The kind of a token from the grammar's tag and its text, and whether it
 * closed — which is a question only for a block comment, `true` for every
 * other token. The `token` variant's tag is the kind but for `slash`, whose
 * second symbol says which of its four it was, and a template, whose last
 * symbol says whether a substitution follows.
 *
 * @type {(tag: string | null, text: readonly number[]) => readonly [_Kind, boolean]}
 */
const kindOf = (tag, text) => {
    if (tag === 'template') { return [templateClosed(text) ? 'noSubstitutionTemplate' : 'templateHead', true] }
    if (tag !== 'slash') { return [/** @type {_Kind} */ (tag), true] }
    switch (text[1]) {
        case solidus: { return ['comment', true] }
        case asterisk: { return ['comment', closed(text)] }
        default: { return ['operator', true] }
    }
}

/** The code points of ECMAScript's four line terminators. */
const lineTerminatorCodePoints = lineTerminators.map(one)

/** Whether `cp` is one of them: none is a printable ASCII character, which most symbols are. @type {(cp: number) => boolean} */
const isLineTerminator = cp => (cp < space || cp > tilde) && lineTerminatorCodePoints.includes(cp)

/**
 * The position past `cp`, read from `metadata`, `previous` the code point
 * before `cp` — a CRLF may be split across two tokens. A line starts after
 * each of ECMAScript's `LineTerminatorSequence`s, so at every line
 * terminator but the LF of a CRLF, which takes no column: its CR has already
 * started the line.
 *
 * @type {(metadata: TokenMetadata) => (previous: number | undefined) => (cp: readonly number[]) => TokenMetadata}
 */
const advance = ({ path, line: startLine, column: startColumn }) => previous => cp => {
    let line = startLine
    let column = startColumn
    let before = previous
    for (const c of cp) {
        if (isLineTerminator(c)) {
            if (c !== lf || before !== cr) {
                line += 1
                column = 1
            }
        } else {
            column += 1
        }
        before = c
    }
    return { path, line, column }
}

/**
 * The position of each code point of the input, and the position past the
 * last one: `cp.length + 1` positions, by the fold that positions the tokens.
 * A reader that needs the offset of a token it was given a position of asks
 * this, so it counts lines as the tokenizer does and not as it assumes to.
 * Exported for linkage, as the other `_` exports are.
 *
 * @type {(path: string) => (cp: readonly number[]) => readonly TokenMetadata[]}
 */
export const _positions = path => cp => {
    const start = { path, line: 1, column: 1 }
    /** @type {StateScan<number, _Cursor, TokenMetadata>} */
    const step = (c, [metadata, previous]) => [metadata, [advance(metadata)(previous)([c]), c]]
    return [...toArray(stateScan(step)(/** @type {_Cursor} */ ([start, undefined]))(cp)), advance(start)(undefined)(cp)]
}

/** The innermost open substitution, if any. @type {(templates: _Templates) => _TemplateContext | undefined} */
const innermost = templates => templates === null ? undefined : templates.first

/**
 * Reads the whole input one token at a time, the scan resumed where the
 * last token ended, until a token the grammar refuses. A token's text is
 * the input it spans, and its position is carried along rather than
 * attached to every code point.
 *
 * @type {(path: string) => (cp: readonly number[]) => _Lexed}
 */
const lex = path => cp => {
    // the tokens read, the last first
    /** @type {List<_Lexeme>} */
    let lexemes = empty
    let pos = 0
    /** @type {TokenMetadata} */
    let metadata = { path, line: 1, column: 1 }
    // the open substitutions, innermost first
    /** @type {_Templates} */
    let templates = null
    while (pos < cp.length) {
        const active = innermost(templates)
        const continuation = active !== undefined && active.braces === 0 && cp[Number(pos)] === one('}')
        const match = continuation ? scanTemplateContinuation(cp, pos) : scanToken(cp, pos)
        const previous = pos === 0 ? undefined : cp[Number(pos - 1)]
        if (match[0] === 'error') {
            /** @type {_Failure} */
            const failure = {
                number: isDigit(cp[Number(pos)]),
                start: metadata,
                at: advance(metadata)(previous)(cp.slice(pos, match[1])),
            }
            return { lexemes: toArray(lexemes).toReversed(), failure, final: advance(metadata)(previous)(cp.slice(pos)) }
        }
        const [tag, end] = match[1]
        const text = cp.slice(pos, end)
        const [kind, ok] = continuation
            ? /** @type {const} */ ([templateClosed(text) ? 'templateTail' : 'templateMiddle', true])
            : kindOf(tag, text)
        if (kind === 'templateHead') {
            templates = { first: { braces: 0, start: metadata }, tail: templates }
        } else if (kind === 'templateTail' && templates !== null) {
            templates = templates.tail
        } else if (active !== undefined && templates !== null && kind === 'operator') {
            if (text[0] === one('{')) {
                templates = { first: { ...active, braces: active.braces + 1 }, tail: templates.tail }
            } else if (text[0] === one('}')) {
                templates = { first: { ...active, braces: active.braces - 1 }, tail: templates.tail }
            }
        }
        lexemes = { first: { kind, text, start: metadata, closed: ok }, tail: lexemes }
        metadata = advance(metadata)(previous)(text)
        pos = end
    }
    if (templates !== null) {
        const active = templates.first
        return { lexemes: toArray(lexemes).toReversed(), failure: { number: false, start: active.start, at: metadata }, final: metadata }
    }
    return { lexemes: toArray(lexemes).toReversed(), failure: null, final: metadata }
}

// -- layer 2: the JsToken stream --------------------------------------------

const unwrapHexDigitsValue = mapUnwrap(hexDigitsValue)

/**
 * The code unit or code point a fixed-width escape's digits spell: four
 * after `\u`, at most `0xffff`, or two after `\x`, at most `0xff`, so the
 * `bigint` always converts to a `number` exactly. The grammar has accepted
 * the run before it reaches the decoders, so a non-hex code point here is a
 * tokenizer bug rather than bad input: assert instead of decoding it to a
 * garbage value.
 *
 * @type {(digits: readonly number[]) => number}
 */
const fixedHexValue = digits => Number(unwrapHexDigitsValue(digits))

/**
 * One digit of a braced `\u{…}` escape, which the grammar has accepted as a
 * hex digit, asserted as {@link fixedHexValue} asserts its run. The braced
 * run alone is read a digit at a time: it may be any length, so its decoder
 * stops growing the value once it leaves Unicode's range, where reading the
 * whole run as one number would take time quadratic in its length.
 */
const unwrapHexDigitValue = mapUnwrap(hexDigitValue)

/** @type {(cp: number) => (decode: _EscapeDecode) => _EscapeDecode} */
const escapeNormal = cp => decode => {
    if (cp === reverseSolidus) {
        return { ...decode, state: { kind: 'escape' }, previous: cp }
    }
    return {
        ...decode,
        state: { kind: 'normal' },
        value: cp === lf && decode.previous === cr ? decode.value : concat(decode.value)([cp === cr ? lf : cp]),
        previous: cp,
    }
}

/**
 * Decode the grammar's quoted-string and template escapes. Raw CR
 * and CRLF cook to LF; escaped line terminators cook to nothing. The grammar
 * supplies complete hex escapes, while the decoder validates the code point
 * limit and the digit boundary after `\0`.
 *
 * @type {(cp: number) => (decode: _EscapeDecode) => _EscapeDecode}
 */
const escapeDecodeStep = cp => decode => {
    const { state } = decode
    switch (state.kind) {
        case 'normal': { return escapeNormal(cp)(decode) }
        case 'zero': {
            return escapeNormal(cp)({ ...decode, valid: decode.valid && !isDigit(cp) })
        }
        case 'escape': {
            if (cp === latinSmallLetterU) {
                return { ...decode, state: { kind: 'unicodeStart' }, previous: cp }
            }
            if (cp === one('x')) {
                return { ...decode, state: { kind: 'hex', digits: [] }, previous: cp }
            }
            if (lineTerminatorCodePoints.includes(cp)) {
                return { ...decode, state: { kind: 'normal' }, previous: cp }
            }
            const simple = escapeToCodePoint(cp)
            const value = simple !== null ? simple : cp === one('v') ? 0xb : cp === one('0') ? 0 : cp
            return {
                ...decode,
                state: { kind: cp === one('0') ? 'zero' : 'normal' },
                value: concat(decode.value)([value]),
                previous: cp,
            }
        }
        case 'unicodeStart': {
            return cp === one('{')
                ? { ...decode, state: { kind: 'codePoint', acc: 0 }, previous: cp }
                : { ...decode, state: { kind: 'unicode', digits: [cp] }, previous: cp }
        }
        case 'unicode':
        case 'hex': {
            const digits = [...state.digits, cp]
            return digits.length === (state.kind === 'hex' ? 2 : 4)
                ? { ...decode, state: { kind: 'normal' }, value: concat(decode.value)([fixedHexValue(digits)]), previous: cp }
                : { ...decode, state: { ...state, digits }, previous: cp }
        }
        // `'codePoint'`, the one state left: every state is built in this module
        default: {
            if (cp === one('}')) {
                return {
                    ...decode,
                    state: { kind: 'normal' },
                    value: state.acc <= maxCodePoint ? concat(decode.value)([state.acc]) : decode.value,
                    valid: decode.valid && state.acc <= maxCodePoint,
                    previous: cp,
                }
            }
            return {
                ...decode,
                state: { kind: 'codePoint', acc: state.acc > maxCodePoint ? state.acc : state.acc * 16 + unwrapHexDigitValue(cp) },
                previous: cp,
            }
        }
    }
}

/**
 * The string that a quoted text spells, `null` where an escape in it is not
 * valid. Most hold no escape and no CR, and spell themselves.
 *
 * @type {(source: readonly number[]) => string | null}
 */
const cooked = source => {
    if (!source.includes(reverseSolidus) && !source.includes(cr)) { return codePointListToString(source) }
    /** @type {_EscapeDecode} */
    const start = { state: { kind: 'normal' }, value: empty, valid: true, previous: undefined }
    const { valid, value } = fold(escapeDecodeStep)(start)(source)
    return valid ? codePointListToString(value) : null
}

/**
 * The token that is its own spelling: a word a keyword or an identifier, a
 * number a `number` or a `bigint` by its suffix, a comment its text between
 * the marks, an operator as it is written.
 *
 * @type {(kind: _Kind, text: readonly number[]) => JsToken}
 */
const spelledToken = (kind, text) => {
    const value = codePointListToString(text)
    switch (kind) {
        case 'id': { return isKeyword(value) ? /** @type {JsToken} */ ({ kind: value }) : { kind: 'id', value } }
        case 'number': {
            return value.endsWith('n') ? { kind: 'bigint', value: BigInt(value.slice(0, -1).replaceAll('_', '')) } : { kind: 'number', value }
        }
        case 'comment': {
            return text[1] === asterisk
                ? { kind: '/*', value: value.slice(2, -2) }
                : { kind: '//', value: value.slice(2) }
        }
        default: { return /** @type {JsToken} */ ({ kind: value }) }
    }
}

/**
 * The token a lexeme is: a string or a template chunk decoded, any other
 * what it spells.
 *
 * @type {(lexeme: _Lexeme) => JsToken}
 */
const toJsToken = ({ kind, text }) => {
    switch (kind) {
        case 'string': {
            const value = cooked(text.slice(1, -1))
            return value === null ? { kind: 'error', message: 'invalid token' } : { kind: 'string', value }
        }
        case 'noSubstitutionTemplate':
        case 'templateHead':
        case 'templateMiddle':
        case 'templateTail': {
            const source = text.slice(1, kind === 'templateHead' || kind === 'templateMiddle' ? -2 : -1)
            const value = cooked(source)
            return value === null ? { kind: 'error', message: 'invalid token' }
                : { kind, value, source: codePointListToString(source) }
        }
        default: { return spelledToken(kind, text) }
    }
}

/**
 * The position half of a `TokenMetadata` — the path is stated once, on the
 * start, because a token does not straddle files.
 *
 * @type {(metadata: TokenMetadata) => TokenPosition}
 */
const position = ({ line, column }) => ({ line, column })

/** @type {(token: JsToken, metadata: TokenMetadata) => JsTokenWithMetadata} */
const at = (token, metadata) => ({ token, metadata })

/**
 * The error the whole output becomes: a lexical failure is reported alone,
 * as the tokenizer has always reported it, with its span where it has one.
 *
 * @type {(message: ErrorToken['message'], metadata: TokenMetadata, end?: TokenMetadata) => readonly JsTokenWithMetadata[]}
 */
const failed = (message, metadata, end) => [at(end === undefined ? { kind: 'error', message } : { kind: 'error', message, end: position(end) }, metadata)]

/**
 * The token stream of a text: the tokens the grammar read, folded — a run
 * of trivia into one token, a block comment holding a newline followed by
 * an `nl` — and checked at the one boundary the grammar cannot see, a
 * number against the token after it. The whole output is the first error
 * where there is one.
 *
 * @type {(input: List<number>) => (path: string) => List<JsTokenWithMetadata>}
 */
export const tokenize = input => path => {
    const { lexemes, failure, final } = lex(path)(toArray(input))
    // the tokens folded, the last first
    /** @type {List<JsTokenWithMetadata>} */
    let out = empty
    /** @type {_Trivia} */
    let trivia = null
    /** @type {_Kind | null} */
    let previous = null
    for (const lexeme of lexemes) {
        const { kind, start } = lexeme
        if (kind === 'ws' || kind === 'newLine') {
            // A run of trivia is one token, and its kind is decided by the
            // run — the grammar's one rule, `mergeTrivia`: a newline anywhere
            // makes it `nl`, anchored at that newline, which is why the
            // pending token restarts under the incoming kind when that kind
            // is not the one it already has.
            const incoming = kind === 'ws' ? 'ws' : 'nl'
            trivia = trivia !== null && mergeTrivia(trivia.kind, incoming) === trivia.kind
                ? trivia
                : { kind: incoming, metadata: start }
            previous = null
            continue
        }
        if (trivia !== null) {
            out = { first: at({ kind: trivia.kind }, trivia.metadata), tail: out }
            trivia = null
        }
        if (kind === 'comment' && !lexeme.closed) {
            // from the `/*` that was never closed to where the input ran out
            return failed('*/ expected', start, final)
        }
        if (previous === 'number' && (kind === 'id' || kind === 'number')) {
            // ECMAScript disallows a numeric literal immediately followed by
            // an identifier start or a digit — `123abc`, `1nabc`, `00`. The
            // anchor is the token that should not be there, not the number's
            // start, and there is no end for the same reason: the span a
            // reader would want runs backwards from the anchor.
            return failed('invalid number', start)
        }
        const jsToken = toJsToken(lexeme)
        if (jsToken.kind === 'error') {
            return failed(jsToken.message, start, final)
        }
        out = { first: at(jsToken, start), tail: out }
        if (jsToken.kind === '/*' && (jsToken.value.includes('\n') || jsToken.value.includes('\r'))) {
            out = { first: at({ kind: 'nl' }, start), tail: out }
        }
        previous = kind
    }
    if (failure !== null) {
        // The token the grammar refused comes after every token it read,
        // so an error among those — the fold above has just looked — is
        // reported first, and this one only where nothing came before it.
        // A number that stands directly against the number before it is
        // that boundary error, wherever it then failed: `01.` is refused at
        // the `1`. A number cut short — `1.`, `0e` — fails where its digits
        // were expected, and that character is the one to point at, with
        // no end, since what is wrong runs backwards from there. Any other
        // token is refused whole, from where it began to the end of input:
        // nothing past a lexical failure is tokenized.
        return failure.number
            ? failed('invalid number', previous === 'number' ? failure.start : assertNotNullish(entry(failure, 'at')))
            : failed('invalid token', failure.start, final)
    }
    if (trivia !== null) {
        out = { first: at({ kind: trivia.kind }, trivia.metadata), tail: out }
    }
    return toArray({ first: at({ kind: 'eof' }, final), tail: out }).toReversed()
}
