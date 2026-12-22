import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../../asserts/module.f.js'
import { runPure } from '../../effects/module.f.js'
import { htmlToString } from '../html/module.f.js'
import { error, unwrap } from '../../types/result/module.f.js'
import { demo } from './demo.f.js'
import { bareUrl, entryTexts, proseSpans, tryParse, tryParseBlocks, tryParseEntry } from './module.f.js'

const tick = '`'

/** @type {(text: string) => readonly unknown[]} */
const spans = text => unwrap(tryParseEntry(text))

/** @type {(text: string) => readonly unknown[]} */
const blocks = text => unwrap(tryParseBlocks(text))

/** The refusal of a README, or `null` where it is read. @type {(text: string) => string | null} */
const refusal = text => {
    const r = tryParseBlocks(text)
    return r[0] === 'error' ? r[1] : null
}

/** The refusal of a run of prose, or `null` where it is read. @type {(text: string) => string | null} */
const proseRefusal = text => {
    const r = proseSpans(true)(text)
    return r[0] === 'error' ? r[1] : null
}

export const proof = {
    /**
     * The block layer, which runs before the grammar: a `- ` opens an entry,
     * two spaces continue the one before it, and anything else with words on
     * it is refused rather than passed over.
     */
    entryTexts: {
        one: () => assertStructurallySame(unwrap(entryTexts('- a\n')), ['a']),
        several: () => assertStructurallySame(unwrap(entryTexts('- a\n- b\n')), ['a', 'b']),
        // One pass over the lines, however many an entry wraps to.
        joinsMany: () => {
            const many = ' b'.repeat(50_000)
            assertStructurallySame(unwrap(entryTexts(`- a${'\n  b'.repeat(50_000)}\n- c`)), [`a${many}`, 'c'])
        },
        // A wrapped line joins with one space, so the entry reads as the
        // sentence it was written as rather than as its layout.
        joinsWrapped: () => assertStructurallySame(unwrap(entryTexts('- a\n  b\n  c\n')), ['a b c']),
        preservesContinuationContent: () => assertStructurallySame(unwrap(entryTexts(`- ${tick}foo \n   bar${tick}\n`)), [`${tick}foo   bar${tick}`]),
        paddedMarkerContinuation: () => assertStructurallySame(unwrap(entryTexts(`-   ${tick}foo\n    bar${tick}\n`)), [`${tick}foo bar${tick}`]),
        eachItemsIndent: () => assertStructurallySame(unwrap(entryTexts(`-    a\n     b\n- c\n  d\n`)), ['a b', 'c d']),
        emptyMarkerIndent: () => assertStructurallySame(unwrap(entryTexts('-     \n  a\n')), [' a']),
        // The trailing newline every released file ends with closes nothing.
        trailingBlank: () => assertStructurallySame(unwrap(entryTexts('- a\n\n')), ['a']),
        // A line of nothing but the indent carries no words, so it continues
        // nothing and is not refused either — joining it would put a trailing
        // space on the entry above it.
        blankIndented: () => assertStructurallySame(unwrap(entryTexts('- a\n   \n')), ['a']),
        // **The marker is the dash and the spaces after it.** A second
        // space is indentation, not the entry's first character:
        // `changelog/0.44.0.md` has one, and keeping it gave that entry a
        // leading empty-looking `text` span that CommonMark strips.
        twoSpacesAfterTheDash: () => assertStructurallySame(unwrap(entryTexts('-  a\n')), ['a']),
        // Four spaces after the dash is still indentation, the most
        // CommonMark allows before the text.
        fourSpacesAfterTheDash: () => assertStructurallySame(unwrap(entryTexts('-    a\n')), ['a']),
        // A carriage return is a line ending, not content. A file written
        // on Windows carries one at every break.
        crlf: () => assertStructurallySame(unwrap(entryTexts('- a\r\n  b\r\n')), ['a b']),
        empty: () => assertStructurallySame(unwrap(entryTexts('')), []),
        /**
         * **A line that is neither is refused, and says which line it was.**
         * It carries words that belong to the release, so passing over it
         * answers with a changelog quietly missing them — the plausible wrong
         * value `DESIGN.md` §10 refuses. No released file in the tree has such
         * a line; a file being edited can.
         */
        refuses: {
            unindentedContinuation: () => assertEq(entryTexts('- a\nb\n')[0], 'error'),
            heading: () => assertEq(entryTexts('# not a release\n')[0], 'error'),
            // A continuation before any entry has words and nothing to
            // attach them to.
            orphanContinuation: () => assertEq(entryTexts('  orphan\n- a\n')[0], 'error'),
            // An indented marker opens a nested list, which CommonMark
            // reads as a list inside the item and `Entry` cannot hold.
            nestedListItem: () => assertEq(entryTexts('- parent\n  - child\n')[0], 'error'),
            // Five spaces after the dash make the text an indented code
            // block inside the item, which `Entry` cannot hold.
            indentedCodeAfterTheMarker: () => assertEq(entryTexts('-     code\n')[0], 'error'),
            nestedWithAStar: () => assertEq(entryTexts('- parent\n  * child\n')[0], 'error'),
            // A blank line between two lines with words on them is a
            // paragraph break, which an entry has no room for.
            interiorBlank: () => assertEq(entryTexts('- first\n\n  second\n')[0], 'error'),
            // The same refusal covers a blank between two entries and one
            // before the first, so it is named for what it checks rather
            // than for the case that prompted it.
            blankBetweenEntries: () => assertEq(entryTexts('- a\n\n- b\n')[0], 'error'),
            leadingBlank: () => assertEq(entryTexts('\n- a\n')[0], 'error'),
            namesTheBlank: () => assertEq(entryTexts('- a\n\n- b\n')[1],
                'line 2: a blank line, which only the end of a file may be'),
            saysWhichLine: () => assertEq(entryTexts('- a\nb\n')[1], 'line 2: neither an entry nor a continuation of one'),
        },
    },
    /**
     * **A code span may open on one line and close on the next**, which is
     * the whole reason the lines are joined before the grammar reads them.
     * Twenty lines in the tree are unbalanced on their own for this reason,
     * and a reader that parsed line by line would split every one of them.
     */
    codeSpanAcrossALineBreak: () => assertStructurallySame(
        spans(unwrap(entryTexts(`- a ${tick}b\n  c${tick} d\n`))[0]),
        [['text', 'a '], ['code', 'b c'], ['text', ' d']]),
    spans: {
        text: () => assertStructurallySame(spans('plain (#1807)'), [['text', 'plain (#1807)']]),
        code: () => assertStructurallySame(spans(`${tick}a${tick}`), [['code', 'a']]),
        strong: () => assertStructurallySame(spans('**a**'), [['strong', [['text', 'a']]]]),
        // A bold body holds code, opening with it or after text, as a label does.
        strongCode: () => assertStructurallySame(spans(`**${tick}O${tick} is ${tick}r${tick}**`),
            [['strong', [['code', 'O'], ['text', ' is '], ['code', 'r']]]]),
        emCode: () => assertStructurallySame(spans(`*a ${tick}b${tick}*`), [['em', [['text', 'a '], ['code', 'b']]]]),
        // A body holds a link too, opening with it or after text, its label
        // holding text and code.
        strongLink: () => assertStructurallySame(spans(`**see [a ${tick}b${tick}](u)** and *[c](v) ${tick}d${tick}*`), [
            ['strong', [['text', 'see '], ['link', [['text', 'a '], ['code', 'b']], 'u']]],
            ['text', ' and '],
            ['em', [['link', [['text', 'c']], 'v'], ['text', ' '], ['code', 'd']]],
        ]),
        // A plain link's label opens or closes with code, or holds it alone.
        strongLinkLabels: () => assertStructurallySame(spans(`**[${tick}a${tick} b](u) [${tick}c${tick}](v)**`), [
            ['strong', [['link', [['code', 'a'], ['text', ' b']], 'u'], ['text', ' '], ['link', [['code', 'c']], 'v']]],
        ]),
        // Bold holds emphasis between its runs, or right before it closes;
        // the emphasis holds what a body holds.
        strongEm: () => assertStructurallySame(spans('**a *b* c *d* e**'),
            [['strong', [['text', 'a '], ['em', [['text', 'b']]], ['text', ' c '], ['em', [['text', 'd']]], ['text', ' e']]]]),
        strongEmClosing: () => assertStructurallySame(spans('**a *b***'),
            [['strong', [['text', 'a '], ['em', [['text', 'b']]]]]]),
        strongEmSpans: () => assertStructurallySame(spans(`**a *${tick}b${tick} [c](u)* d**`),
            [['strong', [['text', 'a '], ['em', [['code', 'b'], ['text', ' '], ['link', [['text', 'c']], 'u']]], ['text', ' d']]]]),
        // Emphasis inside bold is checked as emphasis is, and against the
        // spans beside it in the bold.
        strongEmRefusals: () => {
            const flanking = 'bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside'
            assertEq(tryParseEntry('**a * b* c**')[1], 'bold or emphasis padded with a space')
            assertEq(tryParseEntry('**a*(b)* c**')[1], flanking)
            assertEq(tryParseEntry('**a *(b)*c**')[1], flanking)
            // The bold's own closing run sees the emphasis's asterisk inside it.
            assertEq(tryParseEntry('**a *b***c')[1], flanking)
            assertEq(tryParseEntry('**a *<https://e.x>* c**')[1], 'an autolink inside bold or emphasis')
            assertEq(tryParseEntry('**a *~b~* c**')[1], 'a single-tilde pair, which GitHub may read as strikethrough')
            // Strikethrough may cross the emphasis.
            assertEq(tryParseEntry('**~a *b* c~**')[1], 'a single-tilde pair, which GitHub may read as strikethrough')
            assertStructurallySame(tryParseEntry('**a *![b](u)* c**'), error('an image inside bold or emphasis'))
            assertStructurallySame(tryParseEntry('**a *b* ![c](u)**'), error('an image inside bold or emphasis'))
            assertStructurallySame(tryParseEntry('**![a](u) *b***'), error('an image inside bold or emphasis'))
            // Bold inside emphasis is no nesting this reads: the grammar
            // matches three emphasis spans side by side, which are refused.
            assertEq(tryParseEntry('*a**b**c*')[1], 'bold or emphasis side by side, which GitHub reads otherwise')
        },
        // Two backticks open a span that may hold one, and the one space
        // each end carries is stripped, as CommonMark strips it.
        doubleCode: () => assertStructurallySame(spans(`a ${tick}${tick} f${tick}x${tick} ${tick}${tick}`),
            [['text', 'a '], ['code', `f${tick}x${tick}`]]),
        doubleCodeUnpadded: () => assertStructurallySame(spans(`${tick}${tick}a${tick}${tick}`), [['code', 'a']]),
        doubleCodeOneSpace: () => assertStructurallySame(spans(`${tick}${tick} ${tick}${tick}`), [['code', ' ']]),
        // A body of spaces only keeps them all, as CommonMark keeps them.
        doubleCodeSpaces: () => assertStructurallySame(spans(`${tick}${tick}  ${tick}${tick}`), [['code', '  ']]),
        doubleCodeInALabel: () => assertStructurallySame(spans(`[${tick}${tick}a${tick}${tick}](u)`), [['link', [['code', 'a']], 'u']]),
        // A single-backtick body keeps a space at one end, and loses one
        // from each end where both have one, as CommonMark strips it.
        codeSpaces: () => {
            assertStructurallySame(spans(`the open ${tick}name: ${tick} write`), [['text', 'the open '], ['code', 'name: '], ['text', ' write']])
            assertStructurallySame(spans(`${tick} a${tick}`), [['code', ' a']])
            assertStructurallySame(spans(`${tick} a ${tick}`), [['code', 'a']])
            assertStructurallySame(spans(`${tick}  a  ${tick}`), [['code', ' a ']])
            // A body of spaces only keeps them all.
            assertStructurallySame(spans(`${tick} ${tick}`), [['code', ' ']])
        },
        // An asterisk with a space inside it is no delimiter on GitHub.
        // An asterisk after a space in emphasis opens bold, so a space
        // before the closing one stops the grammar.
        spaceFlanked: () => assertEq(tryParseEntry('a * b * c')[1], 'entry: unexpected symbol at 7'),
        paddedStrong: () => assertEq(tryParseEntry('** a**')[1], 'bold or emphasis padded with a space'),
        paddedEm: () => assertEq(tryParseEntry(`*a ${tick}b${tick} *`)[1], 'entry: unexpected symbol at 8'),
        paddedAfterCode: () => assertEq(tryParseEntry(`*${tick}b${tick} *`)[1], 'entry: unexpected symbol at 6'),
        leadingSpaceInEm: () => assertEq(tryParseEntry('* a*')[1], 'bold or emphasis padded with a space'),
        // Emphasis holds bold, between its words or right before it closes,
        // and the bold holds what a body holds.
        emStrong: () => {
            assertStructurallySame(spans('*a **b** c*'), [['em', [['text', 'a '], ['strong', [['text', 'b']]], ['text', ' c']]]])
            assertStructurallySame(spans('*a **b***'), [['em', [['text', 'a '], ['strong', [['text', 'b']]]]]])
            assertStructurallySame(spans(`*${tick}a${tick} [b](u) **${tick}c${tick} d** e*`), [['em', [
                ['code', 'a'], ['text', ' '], ['link', [['text', 'b']], 'u'], ['text', ' '],
                ['strong', [['code', 'c'], ['text', ' d']]], ['text', ' e'],
            ]]])
        },
        // A word may follow a code span or a link directly.
        emWordAfterASpan: () => assertStructurallySame(spans(`*(an ${tick}exp${tick}) [b](u)s*`),
            [['em', [['text', '(an '], ['code', 'exp'], ['text', ') '], ['link', [['text', 'b']], 'u'], ['text', 's']]]]),
        // Bold inside emphasis is checked as bold is.
        emStrongRefusals: () => {
            assertEq(tryParseEntry('*a ** b** c*')[1], 'bold or emphasis padded with a space')
            assertEq(tryParseEntry('*a **b** (c)*d')[1], 'bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside')
            // Bold right after a word is no bold the grammar reads there:
            // it matches emphasis side by side, which is refused.
            assertEq(tryParseEntry('*a**b** c*')[1], 'bold or emphasis side by side, which GitHub reads otherwise')
            // The emphasis's closing run sees the bold's asterisk inside it.
            assertEq(tryParseEntry('*a **b***c')[1], 'bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside')
            assertStructurallySame(tryParseEntry('*a **![b](u)** c*'), error('an image inside bold or emphasis'))
            assertStructurallySame(tryParseEntry('*a ![b](u) c*'), error('an image inside bold or emphasis'))
        },
        em: () => assertStructurallySame(spans('*a*'), [['em', [['text', 'a']]]]),
        link: () => assertStructurallySame(spans('[a](b)'), [['link', [['text', 'a']], 'b']]),
        // A target is folded from two parts; the address is both, whole.
        linkTarget: () => assertStructurallySame(
            spans('[#1](https://example.com/p<1>)'), [['link', [['text', '#1']], 'https://example.com/p<1>']]),
        angleBracketedTarget: () => assertEq(tryParseEntry('[x](<https://example.com>)')[0], 'error'),
        // Runs of text and spans alternate, and an absent run contributes
        // nothing rather than an empty `text`.
        alternating: () => assertStructurallySame(
            spans(`a ${tick}b${tick} **c**`),
            [['text', 'a '], ['code', 'b'], ['text', ' '], ['strong', [['text', 'c']]]]),
        // The grammar reads two spans; CommonMark reads the double run as
        // content of one, so the entry is refused.
        adjacentSpans: () => assertEq(tryParseEntry(`${tick}a${tick}${tick}b${tick}`)[1], 'two code spans side by side, which GitHub reads as one'),
    },
    /**
     * **Code binds tightest.** The symbols that open every other span are
     * ordinary inside one, which is what keeps the six entries holding an
     * operator and the forty-three holding an array type readable.
     */
    codeBindsTightest: {
        asterisk: () => assertStructurallySame(spans(`${tick}*${tick}`), [['code', '*']]),
        bracket: () => assertStructurallySame(
            spans(`${tick}readonly T[]${tick}`), [['code', 'readonly T[]']]),
    },
    /** A reference stays text: its link is derived later, from a repository this does not know. */
    referenceIsText: () => assertStructurallySame(
        spans('a (#1807, #1813)'), [['text', 'a (#1807, #1813)']]),
    /** A document is its entries, in the order written. */
    document: () => assertStructurallySame(
        unwrap(tryParse(`- ${tick}a${tick}: one\n  more\n- **b:** two\n`)),
        [
            [['code', 'a'], ['text', ': one more']],
            [['strong', [['text', 'b:']]], ['text', ' two']],
        ]),
    /**
     * The demo's initial text is chosen to carry every property the parser
     * has, so a reader meets them before changing anything. Two of them are
     * invisible in a rendering and show only in the spans.
     */
    demo: {
        codeLabels: () => {
            const html = htmlToString(demo.view('- [a `code` label](page.html)'))
            assert(html.includes('<a href="page.html">a <code>code</code> label</a>'), html)
        },
        // A code span opens on one line of the first entry and closes on the
        // next. It reaches the spans whole, which is what the block layer is
        // for, and the joined text is what a reader wrote rather than how it
        // wrapped.
        joinsACodeSpanAcrossALineBreak: () => {
            const entries = unwrap(tryParse(demo.init))
            assert(entries[0].some(s2 => s2[0] === 'code' && s2[1] === 'own property'))
        },
        // The second entry holds both symbols that only stay readable because
        // code is recognised first, and holds a real emphasis beside the
        // asterisk it would otherwise have opened.
        codeBindsTightest: () => {
            const entry = unwrap(tryParse(demo.init))[1]
            assert(entry.some(s2 => s2[0] === 'code' && s2[1] === 'readonly T[]'))
            assert(entry.some(s2 => s2[0] === 'code' && s2[1] === '*'))
            assert(entry.some(s2 => s2[0] === 'em' && s2[1][0][1] === 'always'))
        },
        // Every kind the grammar has, and a reference left as text.
        everyKind: () => {
            const kinds = unwrap(tryParse(demo.init)).flat().map(s2 => s2[0])
            assert(kinds.includes('text'))
            assert(kinds.includes('code'))
            assert(kinds.includes('strong'))
            assert(kinds.includes('em'))
            assert(kinds.includes('link'))
            assert(unwrap(tryParse(demo.init))[0].some(
                s2 => s2[0] === 'text' && s2[1].includes('(#1421)')))
        },
        // A file that does not parse is said so, not swallowed, and draws no list.
        error: () => {
            const html = htmlToString(demo.view('- ' + tick + 'unclosed'))
            assert(html.includes('Refused:</p><pre data-result="error">'), html)
            assert(!html.includes('<ol>'), html)
        },
        view: () => assert(htmlToString(demo.view(demo.init)).includes('name="changelog"')),
        // Typing replaces the text; every other event leaves it alone.
        update: () => {
            /** @type {(event: { readonly kind: 'input', readonly name: string, readonly value: string } | { readonly kind: 'start' }) => (state: string) => string} */
            const step = event => state => unwrap(assertNotNullish(
                runPure(demo.update(state)(event))[0],
                'expected the demo to reach a value without asking for an operation'))
            assertEq(step({ kind: 'input', name: 'changelog', value: '- a' })(''), '- a')
            assertEq(step({ kind: 'start' })('kept'), 'kept')
        },
    },
    /** An unclosed delimiter is refused, and the refusal names which entry. */
    refuses: {
        // A document is refused for either half: a line the block layer
        // cannot place, as well as a delimiter the grammar cannot close.
        blockLine: () => {
            const r = tryParse('- fine\nb\n')
            assertEq(r[0], 'error')
            assertEq(/** @type {string} */(r[1]).startsWith('line 2:'), true)
        },
        entry: () => assertEq(tryParseEntry(`${tick}unclosed`)[0], 'error'),
        /**
         * **An image is refused after recognition, not by a rule.** The
         * grammar reads `!` as ordinary text, and correctly — an entry
         * ending "it throws!" is prose. It is an image only when a link
         * follows immediately, which one symbol of lookahead cannot see.
         */
        image: () => assertEq(tryParseEntry('![alt](https://example.com/i.png)')[1], 'an image, which an entry does not hold'),
        imageInsideAnEntry: () => assertEq(
            tryParseEntry('a ![x](https://example.com/y.png) b')[0], 'error'),
        badgeInsideAnEntry: () => assertEq(
            tryParseEntry('[![x](https://e.x/y.svg)](https://e.x)')[1], 'an image, which an entry does not hold'),
        // Prose ending in an exclamation mark is prose.
        exclamationIsText: () => assertEq(tryParseEntry('and it throws!')[0], 'ok'),
        exclamationBeforeALink: () => assertEq(
            tryParseEntry('done! [#1](https://example.com/pull/1)')[0], 'ok'),
        document: () => {
            const r = tryParse(`- fine\n- ${tick}unclosed\n`)
            assertEq(r[0], 'error')
            assertEq(/** @type {string} */(r[1]).startsWith('entry 1:'), true)
        },
    },
    /**
     * **A run of prose is read as GitHub reads it, or refused.** What the
     * grammar takes as text and GitHub does not is found here, after
     * recognition.
     */
    proseSpans: {
        // Each link starts its scan where it stands, not at the text's start.
        many: () => assertEq(unwrap(proseSpans(true)('https://e.x & < '.repeat(10_000))).length, 20_000),
        plain: () => assertStructurallySame(unwrap(proseSpans(true)('a b')), [['text', 'a b']]),
        empty: () => assertStructurallySame(unwrap(proseSpans(true)('')), []),
        // The one autolink form read, as the link it is on GitHub.
        autolink: () => assertStructurallySame(
            unwrap(proseSpans(true)('see <https://example.com> now')),
            [['text', 'see '], ['link', [['text', 'https://example.com']], 'https://example.com'], ['text', ' now']]),
        autolinkAlone: () => assertStructurallySame(
            unwrap(proseSpans(true)('<http://e.x>')),
            [['link', [['text', 'http://e.x']], 'http://e.x']]),
        // A link inside a link is a reading neither side has.
        noAutolinkInALabel: () => assertEq(proseSpans(false)('<https://e.x>')[0], 'error'),
        // A bare URL is GitHub's extended autolink, less the punctuation after it.
        bareUrl: () => assertStructurallySame(unwrap(proseSpans(true)('see https://e.x/a_(b)_c?d=1.')),
            [['text', 'see '], ['link', [['text', 'https://e.x/a_(b)_c?d=1']], 'https://e.x/a_(b)_c?d=1'], ['text', '.']]),
        bareUrlInParens: () => assertStructurallySame(unwrap(proseSpans(true)('(http://e.x)')),
            [['text', '('], ['link', [['text', 'http://e.x']], 'http://e.x'], ['text', ')']]),
        bareUrlHost: () => assertEq(bareUrl('https://a_b.c-d.e/f g'), 'https://a_b.c-d.e/f'),
        // A bare URL that opens the prose has no text before it.
        bareUrlFirst: () => assertStructurallySame(unwrap(proseSpans(true)('https://e.x b')),
            [['link', [['text', 'https://e.x']], 'https://e.x'], ['text', ' b']]),
        snakeCase: () => assertEq(proseRefusal('a_b and 9_x_é'), null),
        oneTilde: () => assertEq(proseRefusal('about ~100'), null),
        // Whether tildes are strikethrough is the whole entry's question.
        tildes: () => assertEq(proseRefusal('~~a~~'), null),
        colons: () => assertEq(proseRefusal('label: and :: and :two words:'), null),
        ampersand: () => assertEq(proseRefusal('a & b, a&; and &x y;'), null),
        ampersandAlone: () => assertEq(proseRefusal('a & b'), null),
        lessThan: () => assertEq(proseRefusal('a < b, a <1 and <'), null),
        refuses: {
            underscore: () => assertEq(proseRefusal('_a_'), 'an underscore that GitHub may read as emphasis at 0'),
            trailingUnderscore: () => assertEq(proseRefusal('a_'), 'an underscore that GitHub may read as emphasis at 1'),
            shortcode: () => assertEq(proseRefusal(':shipit:'), 'an emoji shortcode candidate at 0'),
            shortcodeAliases: () => {
                for (const name of ['+1', '-1', 'non-potable_water', '100']) {
                    assertEq(proseRefusal(`:${name}:`), 'an emoji shortcode candidate at 0')
                }
            },
            entity: () => assertEq(proseRefusal('&amp;'), 'an entity, which GitHub reads as the character it names, at 0'),
            numericEntity: () => assertEq(proseRefusal('&#38;')?.startsWith('an entity'), true),
            // `www.` has no scheme to link with, and a URL after a letter is not GitHub's link.
            bareWww: () => assertEq(proseRefusal('www.e.x')?.startsWith('a bare URL'), true),
            bareAfterLetter: () => assertEq(proseRefusal('xhttps://e.x'), 'a bare URL, which GitHub reads as a link, at 1'),
            bareNoDot: () => assertEq(proseRefusal('see https://localhost/a'), 'a bare URL, which GitHub reads as a link, at 4'),
            bareEntityEnd: () => assertEq(proseRefusal('https://e.x/a&amp;')?.startsWith('a bare URL'), true),
            bareInLabel: () => assertEq(proseSpans(false)('https://e.x')[0], 'error'),
            html: () => assertEq(proseRefusal('a <b>'), 'raw HTML at 2'),
            closingTag: () => assertEq(proseRefusal('</b>'), 'raw HTML at 0'),
            // A target with a space is no autolink, and GitHub reads the tag.
            notAnAutolink: () => assertEq(proseRefusal('<https://e.x y>'), 'raw HTML at 0'),
            nestedAngle: () => assertEq(proseRefusal('<https://e<x>')?.startsWith('raw HTML'), true),
            unclosedAngle: () => assertEq(proseRefusal('<https://e.x'), 'raw HTML at 0'),
        },
        // Every prose run of an entry goes through it: text, bold and a label.
        inAnEntry: {
            text: () => assertEq(tryParseEntry('_a_')[0], 'error'),
            strong: () => assertEq(tryParseEntry('**a_**')[0], 'error'),
            label: () => assertEq(tryParseEntry('[_a_](u)')[0], 'error'),
            // A link inside bold is read as any link is.
            labelInsideStrong: () => assertEq(tryParseEntry('**[_a_](u)**')[0], 'error'),
            targetInsideStrong: () => assertStructurallySame(tryParseEntry('**[a](&amp;)**'), error('an entity in a link target')),
            // After an `!`, GitHub reads an image, which bold does not hold here.
            imageInsideStrong: () => assertStructurallySame(tryParseEntry('**a ![b](u)**'), error('an image inside bold or emphasis')),
            imageInsideEm: () => assertStructurallySame(tryParseEntry('*a ![b](u)*'), error('an image inside bold or emphasis')),
            labelWithCode: () => assertStructurallySame(
                spans(`[the ${tick}a${tick} file](u)`),
                [['link', [['text', 'the '], ['code', 'a'], ['text', ' file']], 'u']]),
            codeOnlyLabel: () => assertStructurallySame(
                spans(`[${tick}a${tick}](u)`), [['link', [['code', 'a']], 'u']]),
            emptyLabel: () => assertEq(tryParseEntry('[](u)')[1], 'a link with an empty label'),
            codeIsNotProse: () => assertStructurallySame(spans(`${tick}_a_${tick}`), [['code', '_a_']]),
            shortcodeInCode: () => assertEq(tryParseEntry(`${tick}:shipit:${tick}`)[0], 'ok'),
            shortcodeInLabel: () => assertEq(tryParseEntry('[:shipit:](u)')[0], 'error'),
            shortcodeInEmphasis: () => assertEq(tryParseEntry('*:shipit:*')[0], 'error'),
            spacedCode: () => assertEq(tryParseEntry(`${tick}a${tick} ${tick}b${tick}`)[0], 'ok'),
            adjacentCodeInALabel: () => assertEq(tryParseEntry(`[${tick}a${tick}${tick}b${tick}](u)`)[1], 'two code spans side by side, which GitHub reads as one'),
            adjacentCodeInBold: () => assertEq(tryParseEntry(`**${tick}a${tick}${tick}b${tick}**`)[1], 'two code spans side by side, which GitHub reads as one'),
        },
        // An asterisk with a letter on one side and punctuation on the other
        // opens or closes nothing on GitHub.
        flanking: {
            opener: () => assertEq(tryParseEntry('a*"b"*')[1], 'bold or emphasis that GitHub does not read as one, with punctuation inside and a letter outside'),
            closer: () => assertEq(tryParseEntry('**"b"**c')[0], 'error'),
            spaced: () => assertEq(tryParseEntry('a *"b"* c')[0], 'ok'),
            punctuation: () => assertEq(tryParseEntry('(*"b"*)')[0], 'ok'),
            letters: () => assertEq(tryParseEntry('a*b*c')[0], 'ok'),
            code: () => assertEq(tryParseEntry(`${tick}x${tick}*"b"*${tick}y${tick}`)[0], 'ok'),
            link: () => assertEq(tryParseEntry('[x](u)*"b"*[y](v)')[0], 'ok'),
            emphasis: () => assertEq(tryParseEntry('*a* *"b"* *c*')[0], 'ok'),
        },
        sideBySide: {
            em: () => assertEq(tryParseEntry('*foo**bar*')[1], 'bold or emphasis side by side, which GitHub reads otherwise'),
            strong: () => assertEq(tryParseEntry('**a*b*')[0], 'error'),
            emAfterStrong: () => assertEq(tryParseEntry('**a***b*')[0], 'error'),
        },
        // GitHub's strikethrough, read where both its runs are the entry's
        // own text; every other tilde is text or refused.
        strikethrough: {
            read: () => assertStructurallySame(spans('a ~~b~~ c'), [['text', 'a '], ['del', [['text', 'b']]], ['text', ' c']]),
            spans: () => assertStructurallySame(spans(`~~**b** ${tick}c${tick} [d](u)~~ e`), [
                ['del', [['strong', [['text', 'b']]], ['text', ' '], ['code', 'c'], ['text', ' '], ['link', [['text', 'd']], 'u']]],
                ['text', ' e'],
            ]),
            // Its runs may stand in two text runs, with spans between.
            acrossTextRuns: () => assertStructurallySame(spans(`~~a ${tick}b${tick} c~~`),
                [['del', [['text', 'a '], ['code', 'b'], ['text', ' c']]]]),
            twice: () => assertStructurallySame(spans('~~a~~ and ~~b~~'),
                [['del', [['text', 'a']]], ['text', ' and '], ['del', [['text', 'b']]]]),
            // A run that opens nothing, closes nothing or is closed by
            // nothing is the tilde it is.
            about: () => assertStructurallySame(spans('about ~0.2 s and ~1.6 s'), [['text', 'about ~0.2 s and ~1.6 s']]),
            unopened: () => assertStructurallySame(spans('a~ b'), [['text', 'a~ b']]),
            spaced: () => assertStructurallySame(spans('a ~ b'), [['text', 'a ~ b']]),
            unclosed: () => assertStructurallySame(spans('~~a'), [['text', '~~a']]),
            // GitHub reads a bare URL as one link before its tildes.
            inBareUrl: () => {
                assertStructurallySame(spans('see https://e.x/~~a~~/b'), [['text', 'see '], ['link', [['text', 'https://e.x/~~a~~/b']], 'https://e.x/~~a~~/b']])
                assertStructurallySame(spans('https://e.x/~a b'), [['link', [['text', 'https://e.x/~a']], 'https://e.x/~a'], ['text', ' b']])
                // Its balanced parentheses are the link's, as `bareUrl` reads them.
                assertStructurallySame(spans('https://e.x/(a~)'), [['link', [['text', 'https://e.x/(a~)']], 'https://e.x/(a~)']])
                // A word GitHub reads as no link is refused as such.
                assertEq(tryParseEntry('https://ex/~~a~~')[1], 'a bare URL, which GitHub reads as a link, at 0')
                // A word with no scheme is no URL.
                assertStructurallySame(spans('e.x/~~a~~'), [['text', 'e.x/'], ['del', [['text', 'a']]]])
            },
            // Bold beside it sees a tilde, which is punctuation.
            besideBold: () => {
                assertStructurallySame(spans('**a**~~b~~'), [['strong', [['text', 'a']]], ['del', [['text', 'b']]]])
                assertStructurallySame(spans('~~a~~**b**'), [['del', [['text', 'a']]], ['strong', [['text', 'b']]]])
            },
            refuses: {
                body: () => assertEq(tryParseEntry('~~a _b_~~')[1], 'an underscore that GitHub may read as emphasis at 2'),
                unknownNeighbour: () => assertEq(tryParseEntry('~~a~~\u2014')[1], 'a tilde beside a character whose kind GitHub may read otherwise'),
                threeTildes: () => assertEq(tryParseEntry('~~~a~~~')[1], 'a run of three or more tildes, which GitHub may read otherwise'),
                bothWays: () => assertEq(tryParseEntry('a~~b~~c')[1], 'a tilde run that GitHub may read as opening or closing strikethrough'),
                twoLengths: () => assertEq(tryParseEntry('~~a~ b')[1], 'tilde runs of two lengths, which GitHub may pair otherwise'),
                single: () => assertEq(tryParseEntry('~a~')[1], 'a single-tilde pair, which GitHub may read as strikethrough'),
                insideBold: () => assertEq(tryParseEntry('**~~a~~**')[1], 'strikethrough inside or across bold or emphasis'),
                acrossBold: () => assertEq(tryParseEntry('~~a **b~~ c**')[1], 'strikethrough inside or across bold or emphasis'),
                nested: () => assertEq(tryParseEntry('~~a ~~b~~ c~~')[1], 'strikethrough inside strikethrough'),
                // GitHub cuts a tilde off a URL's end and reads it again.
                bareUrlTail: () => {
                    assertEq(tryParseEntry('~~see https://e.x~~')[1], 'a tilde at the end of a bare URL, which GitHub may read otherwise')
                    assertEq(tryParseEntry('https://e.x/a~.')[1], 'a tilde at the end of a bare URL, which GitHub may read otherwise')
                    assertEq(tryParseEntry('(https://e.x/a~)')[1], 'a tilde at the end of a bare URL, which GitHub may read otherwise')
                },
            },
        },
        tildeAcrossSpans: {
            emphasis: () => assertEq(tryParseEntry('~*foo*~')[0], 'error'),
            strong: () => assertEq(tryParseEntry('~**foo**~')[0], 'error'),
            link: () => assertEq(tryParseEntry('~[foo](u)~')[0], 'error'),
            code: () => assertEq(tryParseEntry(`~${tick}foo${tick}~`)[0], 'error'),
            double: () => assertStructurallySame(spans('~~*foo*~~'), [['del', [['em', [['text', 'foo']]]]]]),
            label: () => assertEq(tryParseEntry(`[~${tick}foo${tick}~](u)`)[0], 'error'),
            insideStrong: () => assertEq(tryParseEntry(`**~${tick}x${tick}~**`)[0], 'error'),
            insideEmphasis: () => assertEq(tryParseEntry(`*~${tick}x${tick}~*`)[0], 'error'),
            strongCodeContents: () => assertEq(tryParseEntry(`**${tick}~x~${tick}**`)[0], 'ok'),
            emphasisCodeContents: () => assertEq(tryParseEntry(`*${tick}~x~${tick}*`)[0], 'ok'),
            codeContents: () => assertEq(tryParseEntry(`${tick}~~foo~~${tick}`)[0], 'ok'),
            destination: () => assertEq(tryParseEntry('[foo](~u~)')[0], 'ok'),
            separateScopes: () => assertEq(tryParseEntry('~[~foo](u)')[0], 'ok'),
        },
        // GitHub reads an address or an autolink in bold as a link too.
        autolinkInEmphasis: {
            email: () => assertEq(tryParseEntry('**foo@example.com**')[1], 'an email address, which GitHub reads as a link, at 3'),
            angle: () => assertEq(tryParseEntry('*<https://e.x>*')[1], 'an autolink inside bold or emphasis'),
            label: () => assertEq(tryParseEntry('[foo@example.com](u)')[0], 'ok'),
        },
    },
    /**
     * A README's blocks: headings, paragraphs, code fences and flat lists,
     * and a refusal naming the line of anything GitHub reads otherwise.
     */
    tryParseBlocks: {
        // A README shows images: alone, beside text, and as a link's label.
        images: () => assertStructurallySame(blocks('a ![b `c`](https://e.x/d.png)! [![e](https://e.x/f.svg) g](h) **i**![j](k)\n'), [['paragraph', [
            ['text', 'a '], ['image', 'b c', 'https://e.x/d.png'], ['text', '! '],
            ['link', [['image', 'e', 'https://e.x/f.svg'], ['text', ' g']], 'h'], ['text', ' '],
            ['strong', [['text', 'i']]], ['image', 'j', 'k'],
        ]]]),
        imageAlone: () => assertStructurallySame(blocks('![a](b)\n'), [['paragraph', [['image', 'a', 'b']]]]),
        badgeAfterText: () => assertStructurallySame(blocks('[x![a](b)](c)\n'), [['paragraph', [['link', [['text', 'x'], ['image', 'a', 'b']], 'c']]]]),
        // A Wikipedia address keeps its parentheses.
        parenthesesInATarget: () => assertStructurallySame(blocks('[a](https://e.x/b_(c))\n'), [['paragraph', [['link', [['text', 'a']], 'https://e.x/b_(c)']]]]),
        heading: () => assertStructurallySame(blocks('# A\n\n### *b*\n'),
            [['heading', 1, [['text', 'A']]], ['heading', 3, [['em', [['text', 'b']]]]]]),
        // A quote's lines, each without its `>` and one space, are blocks
        // of their own: a `>` alone is a blank line between two of them.
        quote: () => assertStructurallySame(blocks('> a\n> b\n>\n> - c\n>   d\n>\n> ```js\n> x\n> ```\n'), [['quote', [
            ['paragraph', [['text', 'a b']]],
            ['list', false, [[['paragraph', [['text', 'c d']]]]]],
            ['code', 'js', 'x\n'],
        ]]]),
        // Three or more of one of `-`, `*` and `_`, spaced or not, are a
        // rule wherever a block starts; `- - -` is one, not a list.
        thematicBreaks: () => assertStructurallySame(blocks('---\n\n***\n___ _\n* * *\n- - -\n# a\n---\n'),
            [['rule'], ['rule'], ['rule'], ['rule'], ['rule'], ['heading', 1, [['text', 'a']]], ['rule']]),
        // `***` and `___` end a paragraph; `---` there is refused below.
        thematicBreakAfterAParagraph: () => assertStructurallySame(blocks('a\n***\nb\n_ _ _\n'),
            [['paragraph', [['text', 'a']]], ['rule'], ['paragraph', [['text', 'b']]], ['rule']]),
        // Text after the marks makes a list or a paragraph of the line.
        notAThematicBreak: () => assertStructurallySame(blocks('- - a\n'), [['list', false, [[['list', false, [[['paragraph', [['text', 'a']]]]]]]]]]),
        quoteWithoutASpace: () => assertStructurallySame(blocks('>a\n'), [['quote', [['paragraph', [['text', 'a']]]]]]),
        emptyQuote: () => assertStructurallySame(blocks('>\n'), [['quote', []]]),
        nestedQuote: () => assertStructurallySame(blocks('>> a\n> > b\n'), [['quote', [['quote', [['paragraph', [['text', 'a b']]]]]]]]),
        // A quote ends a paragraph, and a blank line ends a quote.
        quoteAfterAParagraph: () => assertStructurallySame(blocks('a\n> b\n\n> c\n'),
            [['paragraph', [['text', 'a']]], ['quote', [['paragraph', [['text', 'b']]]]], ['quote', [['paragraph', [['text', 'c']]]]]]),
        quoteInAnItem: () => assertStructurallySame(blocks('- a\n\n  > b\n'),
            [['list', true, [[['paragraph', [['text', 'a']]], ['quote', [['paragraph', [['text', 'b']]]]]]]]]),
        // A numbered list starts at its first number; its items are a list's.
        olist: () => assertStructurallySame(blocks('3. a\n4. b\n   - c\n'),
            [['olist', 3, false, [[['paragraph', [['text', 'a']]]], [['paragraph', [['text', 'b']]], ['list', false, [[['paragraph', [['text', 'c']]]]]]]]]]),
        // A numbered list that starts at 1 ends the paragraph before it, as
        // CommonMark reads it, and so in an item's text too.
        olistAfterAParagraph: () => assertStructurallySame(blocks('Remaining:\n1. a\n2. b\n'),
            [['paragraph', [['text', 'Remaining:']]], ['olist', 1, false, [[['paragraph', [['text', 'a']]]], [['paragraph', [['text', 'b']]]]]]]),
        olistInAnItemsText: () => assertStructurallySame(blocks('- On POSIX:\n  1) a\n     b\n'),
            [['list', false, [[['paragraph', [['text', 'On POSIX:']]], ['olist', 1, false, [[['paragraph', [['text', 'a b']]]]]]]]]]),
        olistParen: () => assertStructurallySame(blocks('1) a\n\n1) b\n'),
            [['olist', 1, true, [[['paragraph', [['text', 'a']]]], [['paragraph', [['text', 'b']]]]]]]),
        // Another delimiter ends the list, as GitHub starts another.
        olistDelimiters: () => assertStructurallySame(blocks('1. a\n\n1) b\n'),
            [['olist', 1, false, [[['paragraph', [['text', 'a']]]]]], ['olist', 1, false, [[['paragraph', [['text', 'b']]]]]]]),
        // An escaped pipe is a cell's `|`, in a code span too.
        tableEscapedPipe: () => assertStructurallySame(blocks('|a|\n|-|\n|b\\|c `\\|\\|`|\n'),
            [['table', [null], [[['text', 'a']]], [[[['text', 'b|c '], ['code', '||']]]]]]),
        paragraph: () => assertStructurallySame(blocks('a\n  b\r\nc\n\nd\n'),
            [['paragraph', [['text', 'a   b c']]], ['paragraph', [['text', 'd']]]]),
        multilineCodeSpaces: () => assertStructurallySame(blocks(`${tick}foo \n bar${tick}`),
            [['paragraph', [['code', 'foo   bar']]]]),
        multilineListCodeSpaces: () => assertStructurallySame(blocks(`- ${tick}foo \n   bar${tick}`),
            [['list', false, [[['paragraph', [['code', 'foo   bar']]]]]]]),
        paddedListCode: () => assertEq(refusal(`-   ${tick}foo\n    bar${tick}`), 'line 1: a list item whose text does not follow its marker'),
        // A heading, a fence or a list item ends a paragraph without a blank line.
        paragraphEnds: () => assertStructurallySame(blocks('a\n# h\nb\n```\nc\n```\nd\n- e\n'),
            [['paragraph', [['text', 'a']]], ['heading', 1, [['text', 'h']]], ['paragraph', [['text', 'b']]],
                ['code', '', 'c\n'], ['paragraph', [['text', 'd']]], ['list', false, [[['paragraph', [['text', 'e']]]]]]]),
        fence: () => assertStructurallySame(blocks('```js\nconst a = 1\n\nb\n```\n'), [['code', 'js', 'const a = 1\n\nb\n']]),
        emptyFence: () => assertStructurallySame(blocks('```\n```'), [['code', '', '']]),
        blankFence: () => assertStructurallySame(blocks('```\n\n```'), [['code', '', '\n']]),
        indentedFenceClose: () => assertStructurallySame(blocks('```\na\n   ```\nprose\n```\nb\n```'),
            [['code', '', 'a\n'], ['paragraph', [['text', 'prose']]], ['code', '', 'b\n']]),
        longerFenceClose: () => assertStructurallySame(blocks('```\na\n ````` \t'), [['code', '', 'a\n']]),
        fenceContent: () => assertStructurallySame(blocks('```\n    ```\n``\n```x\n```\u00a0\n```'), [['code', '', '    ```\n``\n```x\n```\u00a0\n']]),
        list: () => assertStructurallySame(blocks('- a\n  b\n- *c*\n\nd\n'),
            [['list', false, [[['paragraph', [['text', 'a b']]]], [['paragraph', [['em', [['text', 'c']]]]]]]], ['paragraph', [['text', 'd']]]]),
        // A blank line between items, or between two blocks of one item,
        // makes a list loose.
        looseItems: () => assertStructurallySame(blocks('- a\n\n- b\n'),
            [['list', true, [[['paragraph', [['text', 'a']]]], [['paragraph', [['text', 'b']]]]]]]),
        looseItem: () => assertStructurallySame(blocks('- a\n\n  b\n- c\n'),
            [['list', true, [[['paragraph', [['text', 'a']]], ['paragraph', [['text', 'b']]]], [['paragraph', [['text', 'c']]]]]]]),
        // An item holds a fence and a nested list, indented by two spaces; a
        // blank inside the fence or the nested list leaves the outer one tight.
        itemBlocks: () => assertStructurallySame(blocks('- a\n  ```js\n  x\n\n  y\n  ```\n  - b\n\n  - c\n'),
            [['list', false, [[['paragraph', [['text', 'a']]], ['code', 'js', 'x\n\ny\n'],
                ['list', true, [[['paragraph', [['text', 'b']]]], [['paragraph', [['text', 'c']]]]]]]]]]),
        // A checkbox opens a task item, in a numbered list too, and `[X]` is
        // checked; a link opening an item is the item's text.
        task: () => assertStructurallySame(blocks('- [ ] a\n- [x] b\n  c\n- [X] d\n'),
            [['list', false, [[['task', false], ['paragraph', [['text', 'a']]]], [['task', true], ['paragraph', [['text', 'b c']]]],
                [['task', true], ['paragraph', [['text', 'd']]]]]]]),
        olistTask: () => assertStructurallySame(blocks('1. [ ] a\n2. b\n'),
            [['olist', 1, false, [[['task', false], ['paragraph', [['text', 'a']]]], [['paragraph', [['text', 'b']]]]]]]),
        notTask: () => assertStructurallySame(blocks('- [x](u) a\n'), [['list', false, [[['paragraph', [['link', [['text', 'x']], 'u'], ['text', ' a']]]]]]]),
        notTaskLabel: () => assertStructurallySame(blocks('- [ab](u)\n'), [['list', false, [[['paragraph', [['link', [['text', 'ab']], 'u']]]]]]]),
        // Another letter in the box is not a checkbox, and its brackets are refused as text.
        notTaskBox: () => assertEq(refusal('- [y] a\n'), 'line 1: entry: unexpected symbol at 3'),
        emptyTask: () => assertEq(refusal('- [ ] \n'), 'line 1: a task item whose text does not follow its checkbox'),
        paddedTask: () => assertEq(refusal('- [x]  a\n'), 'line 1: a task item whose text does not follow its checkbox'),
        fenceTask: () => assertEq(refusal('- [x] ```\n  a\n  ```\n'), 'line 1: a task item whose text is not a paragraph'),
        // A blank line the list does not continue after ends it.
        listEnds: () => assertStructurallySame(blocks('- a\n\nb\n'),
            [['list', false, [[['paragraph', [['text', 'a']]]]]], ['paragraph', [['text', 'b']]]]),
        table: () => assertStructurallySame(blocks('| a | `b` |\n|:-|:-:|\n| c ||\n|d|-:|\n\ne\n'),
            [['table', ['left', 'center'], [[['text', 'a']], [['code', 'b']]], [[[['text', 'c']], []], [[['text', 'd']], [['text', '-:']]]]],
                ['paragraph', [['text', 'e']]]]),
        // A closing pipe is optional, and a lone pipe is one empty cell.
        tableOpenRows: () => assertStructurallySame(blocks('|\n|-|\n|a\n'), [['table', [null], [[]], [[[['text', 'a']]]]]]),
        tableAlignments: () => assertStructurallySame(blocks('|a|b|c|\n|---|--:|-|\n'),
            [['table', [null, 'right', null], [[['text', 'a']], [['text', 'b']], [['text', 'c']]], []]]),
        wrappedItemRefusal: () => assertEq(refusal('# Heading\n\n- ok\n  continued\n- _bad_'), 'line 5: an underscore that GitHub may read as emphasis at 0'),
        empty: () => assertStructurallySame(blocks(''), []),
        // A line that opens with an autolink is a paragraph, as on GitHub.
        autolinkLine: () => assertStructurallySame(blocks('<https://e.x>.\n'),
            [['paragraph', [['link', [['text', 'https://e.x']], 'https://e.x'], ['text', '.']]]]),
        // Seven `#`s, or one with no space after it, is prose.
        tabHeading: () => assertStructurallySame(blocks('#\tA\n'), [['heading', 1, [['text', 'A']]]]),
        notAHeading: () => assertStructurallySame(blocks('#a\n\n####### b\n'),
            [['paragraph', [['text', '#a']]], ['paragraph', [['text', '####### b']]]]),
        refuses: {
            tabDash: () => assertEq(refusal('-\titem'), 'line 1: a tab-delimited list item'),
            tabDashAfterParagraph: () => assertEq(refusal('text\n-\titem'), 'line 2: a tab-delimited list item'),
            tabDashInItem: () => assertEq(refusal('- item\n  -\tnested'), 'line 2: a tab-delimited list item'),
            fenceInfo: () => assertEq(refusal('```js x\n```\n'), 'line 1: a code fence whose info string is not one word'),
            fenceInfoEscape: () => assertEq(refusal('```foo\\+bar\n```'), 'line 1: a code fence whose info string contains a backslash escape'),
            fenceInfoEntity: () => {
                for (const entity of ['&amp;', '&#38;', '&#x26;']) {
                    assertEq(refusal('```foo' + entity + 'bar\n```'), 'line 1: an entity in a code fence info string')
                }
            },
            fenceInfoAmpersand: () => assertStructurallySame(blocks('```a&b\n```'), [['code', 'a&b', '']]),
            // GitHub trims a tab around the info string as it does a space.
            fenceInfoTab: () => assertEq(refusal('```\tjs\n```\n'), 'line 1: a code fence whose info string is not one word'),
            fenceBacktick: () => assertEq(refusal('```a`\n```\n')?.startsWith('line 1: a code fence'), true),
            unclosedFence: () => assertEq(refusal('a\n\n```\nb\n'), 'line 3: a code fence that is never closed'),
            emptyHeading: () => assertEq(refusal('# \n'), 'line 1: a heading that is empty or closed by `#`'),
            // A marker that ends the line is an empty heading on GitHub, not prose.
            markerOnlyHeading: () => assertEq(refusal('a\n\n###\n'), 'line 3: a heading that is empty or closed by `#`'),
            closedHeading: () => assertEq(refusal('## a ##\n')?.startsWith('line 1: a heading'), true),
            headingSpans: () => assertEq(refusal('\n# _a_\n')?.startsWith('line 2: an underscore'), true),
            tableRowWithoutAPipe: () => assertEq(refusal('|a|\n|-|\nb\n'), 'line 3: a table row that does not open with a pipe'),
            tableRowCells: () => assertEq(refusal('|a|\n|-|\n|b|c|\n'), 'line 3: a table row whose cells do not match its header'),
            tableEscapedBackslash: () => assertEq(refusal('|a|\n|-|\n|b\\\\|c|\n'), 'line 3: a backslash before an escaped pipe in a table'),
            tableSpans: () => assertEq(refusal('|a|\n|-|\n|_b_|\n')?.startsWith('line 3: an underscore'), true),
            tableHeaderCells: () => assertEq(refusal('|a|b|\n|-|\n'), 'line 1: a table'),
            tableDelimiter: () => assertEq(refusal('|a|\n|:|\n'), 'line 1: a table'),
            tableDelimiterWithoutAPipe: () => assertEq(refusal('|a|\n-\n'), 'line 1: a table'),
            emptyItem: () => assertEq(refusal('- \n'), 'line 1: a list item whose text does not follow its marker'),
            itemIndentedPastItsMarker: () => assertEq(refusal('-  a\n'), 'line 1: a list item whose text does not follow its marker'),
            // A refusal inside a quote in an item names the line in the file.
            nestedRefusal: () => assertEq(refusal('- a\n\n  - b\n    > c\n    >\n    > _d_\n'), 'line 6: an underscore that GitHub may read as emphasis at 0'),
            email: () => assertEq(refusal('mail a.b+c@x-y.example.org\n'), 'line 1: an email address, which GitHub reads as a link, at 10'),
            linkTargetEntity: () => assertEq(refusal('[x](https://e.test/?a=1&amp;b=2)\n'), 'line 1: an entity in a link target'),
            imageSourceEntity: () => assertEq(refusal('![x](https://e.test/?a=1&amp;b=2)\n'), 'line 1: an entity in an image source'),
            badgeSourceEntity: () => assertEq(refusal('[![x](https://e.test/&amp;)](u)\n'), 'line 1: an entity in an image source'),
            // GitHub never nests a link in a link; only an image goes inside one.
            linkInALink: () => assertEq(refusal('[a [b](c)](d)\n'), 'line 1: a link inside a link'),
            linkInALinkAfterCode: () => assertEq(refusal('[`a`[b](c)](d)\n'), 'line 1: a link inside a link'),
            linkInALinkInAParagraph: () => assertEq(refusal('x [[b](c)](d)\n'), 'line 1: a link inside a link'),
            // Alternative text is read as GitHub reads it, or refused.
            imageAltEntity: () => assertEq(refusal('![a &amp; b](u)\n'), 'line 1: an entity, which GitHub reads as the character it names, at 2'),
            badgeAltEntity: () => assertEq(refusal('[![a &amp; b](u)](v)\n'), 'line 1: an entity, which GitHub reads as the character it names, at 2'),
            // An image's label is checked whole, as a link's is.
            imageAltCodeSideBySide: () => assertEq(refusal('![`a``b`](u)\n'), 'line 1: two code spans side by side, which GitHub reads as one'),
            imageAltTildePair: () => assertEq(refusal('![~`a`~](u)\n'), 'line 1: a tilde pair in a span body, which GitHub may read as strikethrough'),
            imageOfABadge: () => assertEq(refusal('![x![a](b)](c)\n'), 'line 1: an image inside an image'),
            // Neither a handle nor a lone `@` is an address.
            notAnEmail: () => assertEq(refusal('@codex, a @ b, x@y, x@.y, [a@b.c](u) and a&b\n'), null),
            lazyContinuation: () => assertEq(refusal('- a\nb\n'), 'line 2: a line that GitHub reads as part of the list item above it'),
            headingInAnItem: () => assertEq(refusal('- # a\n'), 'line 1: a heading inside a list item'),
            nestedList: () => assertEq(refusal('- a\n  * b\n'), 'line 2: a list marked other than with `- `'),
            itemIndentedCode: () => assertEq(refusal('-     a\n')?.startsWith('line 1:'), true),
            // An empty marker is refused before the code under it is read.
            codeAfterEmptyMarker: () => assertEq(refusal('- \n      code'), 'line 1: a list item whose text does not follow its marker'),
            tabAfterEmptyMarker: () => assertEq(refusal('- \n  \t  code'), 'line 1: a list item whose text does not follow its marker'),
            tabAfterMarker: () => assertEq(refusal('-   \tcode'), 'line 1: a list item whose text does not follow its marker'),
            tabAfterLaterMarker: () => assertEq(refusal('- ok\n- \tcode'), 'line 2: a tab in an indent'),
            tabAfterNonemptyMarker: () => assertEq(refusal('- text\n  \tcontinued'), 'line 2: a tab in an indent'),
            codeAfterLaterEmptyMarker: () => assertEq(refusal('- ok\n- \n       code'), 'line 2: a list item whose text does not follow its marker'),
            textAfterEmptyMarker: () => assertEq(refusal('- \n  text'), 'line 1: a list item whose text does not follow its marker'),
            indentedParagraphContinuation: () => assertStructurallySame(blocks('- text\n      continued'), [['list', false, [[['paragraph', [['text', 'text     continued']]]]]]]),
            itemSpans: () => assertEq(refusal('- a\n- _b_\n'), 'line 2: an underscore that GitHub may read as emphasis at 0'),
            paragraphSpans: () => assertEq(refusal('a\n_b_\n')?.startsWith('line 1: an underscore'), true),
            indentedCode: () => assertEq(refusal('    a\n'), 'line 1: an indented code block'),
            // A tab reaches the fourth column, so the line is code on GitHub.
            tabIndent: () => assertEq(refusal('\ta\n'), 'line 1: a tab in an indent'),
            // GitHub continues a quote's paragraph on the line after it.
            lazyQuote: () => assertEq(refusal('> a\nb\n'), 'line 2: a line right after a block quote, which GitHub may read as part of it'),
            indentedQuote: () => assertEq(refusal(' > a\n'), 'line 1: an indented block quote'),
            headingInAQuote: () => assertEq(refusal('> a\n>\n> # b\n'), 'line 3: a heading inside a block quote'),
            quoteTab: () => assertEq(refusal('> a\n>\tb\n'), 'line 2: a tab after a block quote marker'),
            // GitHub draws an alert as a box, not a quote.
            alert: () => assertEq(refusal('> [!NOTE]\n> a\n')?.startsWith('line 1: entry: unexpected symbol'), true),
            table: () => assertEq(refusal('| a |\n'), 'line 1: a table'),
            tableUnderAHeader: () => assertEq(refusal('a | b\n--- | ---\n'), 'line 2: a table'),
            html: () => assertEq(refusal('<div>\n'), 'line 1: raw HTML'),
            tildeFence: () => assertEq(refusal('~~~\n'), 'line 1: a tilde code fence'),
            starList: () => assertEq(refusal('* a\n'), 'line 1: a list marked other than with `- `'),
            plusList: () => assertEq(refusal('+ a\n'), 'line 1: a list marked other than with `- `'),
            // A marker alone, or with a tab after it, opens an item too.
            plusAlone: () => assertEq(refusal('+\n'), 'line 1: a list marked other than with `- `'),
            plusTab: () => assertEq(refusal('+\ta\n'), 'line 1: a list marked other than with `- `'),
            plusWord: () => assertEq(refusal('+a\n'), null),
            // A numbered item continuing a paragraph, which GitHub reads only from 1.
            numbered: () => assertEq(refusal('a\n2. b\n'), 'line 2: a numbered list'),
            // An item with no text cannot interrupt a paragraph either.
            numberedEmptyAfterParagraph: () => assertEq(refusal('a\n1. \n'), 'line 2: a numbered list'),
            numberedParen: () => assertEq(refusal('12)\n'), 'line 1: a numbered list'),
            numberedIndent: () => assertEq(refusal('1. a\nb\n'), 'line 2: a line that GitHub reads as part of the list item above it'),
            numberedTab: () => assertEq(refusal('1.\titem'), 'line 1: a numbered list'),
            numberedParenTab: () => assertEq(refusal('12)\titem'), 'line 1: a numbered list'),
            numberedTabAfterParagraph: () => assertEq(refusal('text\n1.\titem'), 'line 2: a numbered list'),
            numberIsProse: () => assertEq(refusal('1.5 is a number\n\n2024 a\n\n12\n'), null),
            // Under a paragraph's line, `---` underlines a heading on GitHub.
            setextDashes: () => assertEq(refusal('a\n---\n'), 'line 2: a thematic break or a heading underline'),
            indentedThematicBreak: () => assertEq(refusal(' ---\n'), 'line 1: a thematic break or a heading underline'),
            twoDashes: () => assertEq(refusal('--\n'), 'line 1: a thematic break or a heading underline'),
            setextUnderline: () => assertEq(refusal('a\n===\n'), 'line 2: a thematic break or a heading underline'),
            hardBreak: () => assertEq(refusal('a  \nb\n'), 'line 1: a hard line break'),
            hardBreakInAnItem: () => assertEq(refusal('- first  \n  second\n'), 'line 1: a hard line break'),
            indentedItem: () => assertEq(refusal('  - a\n'), 'line 1: an indented list item'),
            indentedItemAfterAParagraph: () => assertEq(refusal('a\n  - b\n'), 'line 2: an indented list item'),
            indentedHeading: () => assertEq(refusal('a\n # b\n'), 'line 2: an indented heading'),
            indentedFence: () => assertEq(refusal('  ```\n'), 'line 1: an indented code fence'),
        },
    },
}
