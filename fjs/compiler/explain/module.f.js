/**
 * What a refusal of a module says to the person who wrote it: the parser's
 * own reason, `unexpected token` or `const not found`, replaced by the
 * JavaScript the module used and what to write instead.
 *
 * {@link explain} runs only where a module is refused, over the module's
 * text and tokens, so an accepted module costs nothing here. It changes the
 * message alone: what is refused, and where, is the parser's answer.
 *
 * A rule answers `null` wherever it is not sure, and the refusal then only
 * names its token, so that no message blames a construct the source does
 * not have.
 *
 * @module
 *
 * @import { List } from '../../types/list/types.ts'
 * @import { StringMap } from '../../types/object/types.ts'
 * @import { ParseError } from '../parser/types.ts'
 * @import { ModuleToken, ModuleTokenWithMetadata } from '../tokenizer/types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { staticIds } from '../../edag/module.f.js'
import { allowedCalls } from '../../js/prototype/module.f.js'
import { isKeyword, unadmittedGlobals } from '../../js/keywords/module.f.js'
import { _positions } from '../../js/tokenizer/module.f.js'
import { looseEqualityRefusal } from '../../js/ast/sugar/module.f.js'
import { codeUnits } from '../../text/utf16/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

// -- what to write instead ----------------------------------------------------

const entryHelper = 'the `entry` helper (specification: property-access/entries)'

const hasEntryHelper = 'the `hasEntry` helper (specification: property-access/entries)'

const jsDoc = 'write types in JSDoc comments'

const outside = 'do asynchronous work in the JavaScript that calls the module'

const stringMethods = 'use string methods such as `includes`, `split` or `replaceAll`'

const noRegex = `regular expressions are not supported; ${stringMethods}`

const throwValue = 'throw a string or an object, or return the error as a value'

const noAsync = `\`async\` is not supported; ${outside}`

/**
 * The statements and operators the language has no form of, by the word that
 * begins one.
 *
 * @type {StringMap<string>}
 */
const constructs = {
    async: noAsync,
    await: `\`await\` is not supported; ${outside}`,
    class: '`class` is not supported; use functions and plain objects',
    debugger: '`debugger` is not supported; remove it',
    delete: '`delete` is not supported: values cannot be changed; build a new object without the property',
    enum: `TypeScript \`enum\` is not supported; use a plain object, and ${jsDoc}`,
    function: '`function` is not supported; write an arrow function, `const f = a => a + 1`',
    interface: `TypeScript \`interface\` is not supported; ${jsDoc}`,
    try: '`try` is not supported: a module cannot catch an error; return errors as values',
    var: '`var` is not supported; use `const`, or `let` for a variable that changes',
    void: '`void` is not supported; write `undefined`',
    yield: '`yield` is not supported; return an array',
}

/** The reserved words that are no value, where one is read. @type {StringMap<string>} */
const words = {
    ...constructs,
    Array: '`Array` is supported only in `x instanceof Array`',
    arguments: '`arguments` is not supported; use a rest parameter, `(...args) => args.length`',
    eval: '`eval` is not supported; write the code itself',
    import: '`import` is supported only as a statement at the top of the module, `import a from "./a.f.js"`',
    super: '`super` is not supported; use functions and plain objects',
    this: '`this` is not supported; pass the value as a parameter',
}

/** The members of `Number` the parser reads as the numbers they are, beside `staticIds`. @type {readonly string[]} */
const constants = ['MAX_SAFE_INTEGER', 'MIN_SAFE_INTEGER', 'MAX_VALUE', 'MIN_VALUE']

/** The members of a built-in namespace a newcomer reaches for first. @type {StringMap<string>} */
const memberAdvice = {
    'Array.from': 'copy with `[...a]`',
    'Array.isArray': 'write `a instanceof Array`',
    'Array.of': 'write `[a, b]`',
    'Math.random': 'pass random numbers in as arguments',
    'Object.assign': 'write `{ ...a, ...b }`',
    'Object.freeze': 'values never change, so leave it out',
    'Object.hasOwn': `use ${hasEntryHelper}`,
}

const environment = 'a module cannot read its environment; pass the value in as an argument'

const collection = 'use objects and arrays'

/** The globals of JavaScript and its hosts a module does not have. @type {StringMap<string>} */
const globals = {
    Date: 'a module cannot read the clock; pass the time in as an argument',
    Error: throwValue,
    JSON: 'exchange data with the caller as values, or compile the module to `.json`',
    Map: collection,
    Promise: outside,
    RangeError: throwValue,
    RegExp: stringMethods,
    Set: collection,
    TypeError: throwValue,
    console: 'a module cannot print; return the value',
    document: environment,
    fetch: outside,
    globalThis: environment,
    isFinite: 'use `Number.isFinite(x)`',
    isNaN: 'use `Number.isNaN(x)`',
    module: 'use `export`',
    parseFloat: 'use `Number(x)`',
    parseInt: 'use `Number(x)`',
    process: environment,
    require: 'use `import`',
    setInterval: outside,
    setTimeout: outside,
    window: environment,
}

/** The built-in names called to convert a value. @type {readonly string[]} */
const conversions = ['BigInt', 'Boolean', 'Number', 'String']

const immutable = 'values cannot be changed; '

/** The member functions a module may not call that have a near spelling. @type {StringMap<string>} */
const methods = {
    apply: 'write `f(...args)`',
    bind: 'write an arrow function',
    call: 'write `f(a)`',
    entries: 'use `Object.entries(a)`',
    fill: `${immutable}write \`a.map(() => x)\``,
    forEach: 'use `map`, `reduce` or a `for (const x of a)` loop',
    hasOwnProperty: `use ${hasEntryHelper}`,
    keys: 'use `Object.keys(a)`',
    localeCompare: 'compare with `<` and `>`',
    match: stringMethods,
    matchAll: stringMethods,
    pop: `${immutable}write \`a.slice(0, -1)\``,
    push: `${immutable}write \`[...a, x]\``,
    reverse: `${immutable}use \`toReversed\``,
    search: stringMethods,
    shift: `${immutable}write \`a.slice(1)\``,
    sort: `${immutable}use \`toSorted\``,
    splice: `${immutable}use \`toSpliced\``,
    substr: 'use `slice`',
    toLocaleLowerCase: 'use `toLowerCase`',
    toLocaleString: 'use `toString`',
    toLocaleUpperCase: 'use `toUpperCase`',
    trimLeft: 'use `trimStart`',
    trimRight: 'use `trimEnd`',
    unshift: `${immutable}write \`[x, ...a]\``,
    values: 'use `Object.values(a)`',
}

// -- reading the tokens -------------------------------------------------------

/** @typedef {readonly ModuleTokenWithMetadata[]} _Tokens */

/** The token at `i`, or `undefined` past either end. @type {(tokens: _Tokens, i: number) => ModuleToken | undefined} */
const tokenAt = (tokens, i) => tokens[Number(i)]?.token

/**
 * What the token at `i` is to a rule: a name's word, and any other token's
 * kind, or `''` past either end.
 *
 * @type {(tokens: _Tokens, i: number) => string}
 */
const wordAt = (tokens, i) => {
    const token = tokenAt(tokens, i)
    return token === undefined ? '' : token.kind === 'id' ? token.value : token.kind
}

/** @type {(tokens: _Tokens, i: number) => boolean} */
const isName = (tokens, i) => tokenAt(tokens, i)?.kind === 'id'

/** A token as a message quotes it. @type {(token: ModuleToken) => string} */
const quoted = token => {
    switch (token.kind) {
        case 'id': case 'number': { return `\`${token.value}\`` }
        case 'bigint': { return `\`${token.value}n\`` }
        case 'string': { return 'string' }
        case 'noSubstitutionTemplate': case 'templateHead': case 'templateMiddle': case 'templateTail': { return 'template' }
        default: { return `\`${token.kind}\`` }
    }
}

/** @type {readonly string[]} */
const openers = ['(', '[', '{', 'templateHead']

/** @type {readonly string[]} */
const closers = [')', ']', '}', 'templateTail']

/** The brackets open before the token at `end`, the innermost first. @type {(tokens: _Tokens, end: number) => List<number>} */
const openBefore = (tokens, end) => {
    /** @type {{ readonly first: number, readonly tail: List<number> } | null} */
    let open = null
    for (let i = 0; i < end; i += 1) {
        const kind = tokens[Number(i)].token.kind
        if (openers.includes(kind)) {
            open = { first: i, tail: open }
        } else if (closers.includes(kind)) {
            // the parser read every token before `end`, so its brackets match
            open = /** @type {typeof open} */ (assertNotNullish(open).tail)
        }
    }
    return open
}

/** The innermost bracket open before the token at `i`, or `-1`. @type {(tokens: _Tokens, i: number) => number} */
const enclosing = (tokens, i) => {
    const open = /** @type {{ readonly first: number } | null} */ (openBefore(tokens, i))
    return open === null ? -1 : open.first
}

/**
 * The place before a parenthesized group that ends just before `i`, or
 * before `i` itself where no group does: the `if` of `if (a) b` at `b`.
 *
 * @type {(tokens: _Tokens, i: number) => number}
 */
const beforeGroup = (tokens, i) => wordAt(tokens, i - 1) === ')' ? enclosing(tokens, i - 1) - 1 : i - 1

/** Whether a statement may begin at `i`. @type {(tokens: _Tokens, i: number) => boolean} */
const startsStatement = (tokens, i) =>
    ['', ';', '{', '}'].includes(wordAt(tokens, i - 1)) || tokens[Number(i)].newline

/** Whether the word at `i` is a property's name, `a.function`. @type {(tokens: _Tokens, i: number) => boolean} */
const isMember = (tokens, i) => ['.', '?.'].includes(wordAt(tokens, i - 1))

// -- the rules of `unexpected token` ------------------------------------------

/**
 * A construct whose word the grammar read as a name before it met the token
 * at `i`: `function f(`, `function (a) {`, `async (a) =>`, `void 0`.
 *
 * @type {(tokens: _Tokens, i: number) => string | undefined}
 */
const headed = (tokens, i) => {
    // an operator written as a word, met at its operand: `void 0`
    const operator = wordAt(tokens, i - 1)
    if (['await', 'delete', 'void', 'yield'].includes(operator) && !isMember(tokens, i - 1) && tokens[Number(i)].token.kind !== ':') { return entry(constructs, operator) }
    // the empty parameter list of `function* ()` is met at its `)`
    const group = beforeGroup(tokens, wordAt(tokens, i) === ')' && operator === '(' ? i - 1 : i)
    const named = [group, group - 1, group - 2].find(j =>
        ['function', 'async', 'class'].includes(wordAt(tokens, j)) && isName(tokens, j) && !isMember(tokens, j))
    // only a name and a `*` may stand between the word and what follows it
    const between = named === undefined ? [] : tokens.slice(named + 1, group + 1)
    return named !== undefined && between.every(({ token }) => token.kind === 'id' || token.kind === '*')
        ? entry(constructs, wordAt(tokens, named))
        : undefined
}

/**
 * The construct whose body closed just before `i`: the grammar reads
 * `const f = function (a) { … }` as a call and a block, and only refuses
 * the `;` after it, which is not the mistake.
 *
 * @type {(tokens: _Tokens, i: number) => string | undefined}
 */
const closed = (tokens, i) => wordAt(tokens, i - 1) === '}' ? headed(tokens, enclosing(tokens, i - 1)) : undefined

/** After `import` and `export`. @type {(tokens: _Tokens, i: number, word: string) => string | null} */
const moduleItem = (tokens, i, word) => {
    const previous = wordAt(tokens, i - 1)
    if (previous === 'import') {
        if (word === '*') { return '`import * as` is not supported; import each name, `import { a } from "./a.f.js"`' }
        return word === 'string' ? 'an import must bind a name, `import a from "./a.f.js"`' : null
    }
    if (previous === 'export') {
        if (word === '{') { return '`export { … }` is not supported; write `export const a = …` where the name is defined' }
        if (word === '*') { return '`export *` is not supported; import each name and export it with `export const`' }
        return word === 'let' ? '`export let` is not supported; use `export const`' : null
    }
    return previous === 'type' && ['import', '{', ','].includes(wordAt(tokens, i - 2))
        ? `TypeScript \`import type\` is not supported; use JSDoc \`@import\``
        : null
}

/** TypeScript's syntax at `i`. @type {(tokens: _Tokens, i: number, word: string) => string | null} */
const typeScript = (tokens, i, word) => {
    const before = wordAt(tokens, i - 1)
    switch (word) {
        case ':': {
            const declared = isName(tokens, i - 1) && ['const', 'let'].includes(wordAt(tokens, i - 2))
            const parameter = (isName(tokens, i - 1) || ['?', '}', ']'].includes(before)) && wordAt(tokens, enclosing(tokens, i)) === '('
            return declared || parameter || before === ')' ? `TypeScript type annotations are not supported; ${jsDoc}` : null
        }
        case 'type': case 'declare': case 'namespace': case 'abstract': {
            return isName(tokens, i + 1) && (startsStatement(tokens, i) || before === 'export')
                ? `TypeScript \`${word}\` is not supported; ${jsDoc}`
                : null
        }
        case 'as': case 'satisfies': {
            return `TypeScript \`${word}\` is not supported; write a JSDoc cast, \`/** @type {T} */ (x)\``
        }
        case '<': {
            return isName(tokens, i + 1) ? `TypeScript type parameters and JSX are not supported; ${jsDoc}` : null
        }
        case '!': { return 'TypeScript `!` after a value is not supported; remove it' }
        default: { return null }
    }
}

/** A statement in a shape the language does not take. @type {(tokens: _Tokens, i: number, word: string) => string | null} */
const statement = (tokens, i, word) => {
    const before = wordAt(tokens, i - 1)
    const group = before === ')' ? wordAt(tokens, beforeGroup(tokens, i)) : before
    if (word !== '{' && (before === ')' && ['if', 'while', 'for'].includes(group) || before === 'else' || before === 'do')) {
        return `the body of \`${group}\` needs braces, \`{ … }\``
    }
    const open = enclosing(tokens, i)
    if (before === ':' && wordAt(tokens, open) === '{' && wordAt(tokens, beforeGroup(tokens, open)) === 'switch') {
        return 'the body of a `case` needs braces, `case 1: { … }`'
    }
    if (word === 'default' && before === '{' && wordAt(tokens, beforeGroup(tokens, open)) === 'switch') {
        return '`default` must come last in a `switch`, after a `case`'
    }
    if (word === 'in' && wordAt(tokens, open - 1) === 'for') {
        return '`for…in` is not supported; write `for (const k of Object.keys(o))`'
    }
    if (word === 'of' && wordAt(tokens, open - 1) === 'for') {
        return 'the loop variable must be declared, `for (const x of a)`'
    }
    if (word === ':' && isName(tokens, i - 1) && startsStatement(tokens, i - 1) && ['for', 'while', 'do', 'switch'].includes(wordAt(tokens, i + 1))) {
        return 'labels are not supported; move the loop into a function and use `return`'
    }
    if (!startsStatement(tokens, i)) { return null }
    if (word === ';' && before !== '{') { return 'an empty statement is not supported; remove the extra `;`' }
    const token = tokenAt(tokens, i)
    if (token?.kind === 'string' && token.value === 'use strict') { return '`"use strict"` is not supported; remove it, a module is always strict' }
    if (token?.kind === 'id' && !isKeyword(word) && ['{', ';'].includes(before)) {
        return 'this statement has no effect; write a call, an assignment or a declaration'
    }
    if (open !== -1) { return null }
    if (tokens.slice(0, i).some((_, j) => wordAt(tokens, j) === 'default' && wordAt(tokens, j - 1) === 'export')) {
        return '`export default` must be the last statement of the module'
    }
    if (word === 'import') { return 'imports must come before all other statements' }
    return ['if', 'switch'].includes(word) ? `\`${word}\` is supported only inside a function; use \`a ? b : c\` here` : null
}

/** @type {readonly string[]} */
const assignments = ['=', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=', '&=', '^=', '|=', '&&=', '||=', '??=']

/** The words that are a value, though JavaScript reserves them. @type {readonly string[]} */
const literals = ['true', 'false', 'null']

/** Whether the token at `i` is a name or a literal. @type {(tokens: _Tokens, i: number) => boolean} */
const isOperand = (tokens, i) => {
    const token = tokenAt(tokens, i)
    if (token === undefined) { return false }
    const word = wordAt(tokens, i)
    return ['number', 'bigint', 'string'].includes(token.kind) || literals.includes(word) || token.kind === 'id' && !isKeyword(word)
}

/** Whether the token at `i` can end a value. @type {(tokens: _Tokens, i: number) => boolean} */
const endsValue = (tokens, i) =>
    isOperand(tokens, i) || [')', ']', '}', 'noSubstitutionTemplate', 'templateTail'].includes(wordAt(tokens, i))

/** Whether the token at `i` can only begin a value where one has ended. @type {(tokens: _Tokens, i: number) => boolean} */
const beginsValue = (tokens, i) =>
    isOperand(tokens, i) || ['{', '...', 'noSubstitutionTemplate', 'templateHead'].includes(wordAt(tokens, i))

/** Whether the `{` at `open` begins a block and not an object or a pattern. @type {(tokens: _Tokens, open: number) => boolean} */
const isBlock = (tokens, open) => {
    const before = wordAt(tokens, open - 1)
    // `case 1: {`, whose `:` stands in the braces of a `switch`
    return ['', ';', '{', '}', ')', '=>', 'else', 'do'].includes(before)
        || before === ':' && wordAt(tokens, beforeGroup(tokens, enclosing(tokens, open))) === 'switch'
}

/** Whether the bracket at `open` holds items a `,` separates. @type {(tokens: _Tokens, open: number) => boolean} */
const isSeparated = (tokens, open) => {
    const before = wordAt(tokens, open - 1)
    const afterValue = endsValue(tokens, open - 1)
    switch (wordAt(tokens, open)) {
        case '{': { return !isBlock(tokens, open) }
        // an index holds one value, and so does a group
        case '[': { return !afterValue }
        case '(': { return afterValue || before === '?.' }
        default: { return false }
    }
}

/** The words that begin a statement. @type {readonly string[]} */
const statementWords = ['break', 'const', 'continue', 'export', 'for', 'if', 'import', 'let', 'return', 'switch', 'throw', 'while']

/** A `,`, a `:` or a `;` left out before the token at `i`, or a line that ends too early. @type {(tokens: _Tokens, i: number, word: string) => string | null} */
const separator = (tokens, i, word) => {
    if (word === '=>' && tokens[Number(i)].newline) { return '`=>` must be on the same line as the parameters before it' }
    if (wordAt(tokens, i - 1) === 'return' && tokens[Number(i)].newline) { return 'the value must begin on the same line as `return`' }
    if (!endsValue(tokens, i - 1)) { return null }
    const open = enclosing(tokens, i)
    const name = quoted(tokens[Number(i)].token)
    const next = ['string', 'template'].includes(name) ? `a ${name}` : name
    if (statementWords.includes(word) && (open === -1 || wordAt(tokens, open) === '{' && isBlock(tokens, open))) {
        return `a \`;\` or a new line is missing before ${next}`
    }
    if (!beginsValue(tokens, i) || !isSeparated(tokens, open)) { return null }
    // the key of an object has no value yet
    const key = wordAt(tokens, open) === '{' && wordAt(tokens, open - 1) !== 'import' && ['{', ','].includes(wordAt(tokens, i - 2)) && isOperand(tokens, i - 1)
    return `a \`,\`${key ? ' or a `:`' : ''} is missing before ${next}`
}

/** A value in a shape the language does not take. @type {(tokens: _Tokens, i: number, word: string) => string | null} */
const expression = (tokens, i, word) => {
    const before = wordAt(tokens, i - 1)
    if (assignments.includes(word) && (before === ']' || isMember(tokens, i - 1))) {
        return wordAt(tokens, i - 3) === 'module' && before === 'exports'
            ? '`module.exports` is not supported; use `export`'
            : 'a property cannot be assigned, since values cannot be changed; build a new value, `{ ...o, a: 1 }`'
    }
    // a member of an object literal
    if (['{', ','].includes(wordAt(tokens, i - 2)) && isName(tokens, i - 1) && wordAt(tokens, enclosing(tokens, i)) === '{') {
        if (word === '(') { return 'methods are not supported; write a property, `f: a => a + 1`' }
        if (['get', 'set'].includes(before) && tokenAt(tokens, i + 1)?.kind === '(') { return `\`${before}\` accessors are not supported; write a property or a function` }
    }
    if (word === '/') { return noRegex }
    if (word === '.' && wordAt(tokens, i + 1) === 'number') { return 'a number needs a digit before the point, `0.5`' }
    return ['noSubstitutionTemplate', 'templateHead'].includes(word) && (isName(tokens, i - 1) || before === ')')
        ? 'tagged templates are not supported; call the function with arguments'
        : null
}

/** The first character of `text`, as a message quotes it. @type {(text: string) => string} */
const character = text => {
    const code = Number(text.codePointAt(0))
    return code > 0x20 && code < 0x7f ? `character \`${text[0]}\`` : `character U+${code.toString(16).toUpperCase().padStart(4, '0')}`
}

/** What the tokenizer could not read, from where it stopped. @type {(rest: string, message: string) => string} */
const lexical = (rest, message) => {
    if (rest.startsWith('/*')) { return 'a comment is not closed, `*/` is missing' }
    if (message === 'invalid number') { return message }
    if (rest.startsWith('++')) { return '`++` is not supported; write `i += 1`' }
    if (rest.startsWith('--')) { return '`--` is not supported; write `i -= 1`' }
    switch (rest[0]) {
        case '"': case "'": { return 'a string is not closed, or holds an escape that is not supported' }
        case '`': case '}': { return 'a template is not closed, or holds an escape that is not supported' }
        default: { return `unexpected ${character(rest)}` }
    }
}

/**
 * The source from the token's first character. The tokenizer's own positions
 * find it, so a line ends here where it ends there. The LF of a CRLF has the
 * position of the character after it, which the last match is.
 *
 * @type {(text: string, token: ModuleTokenWithMetadata) => string}
 */
const sourceAt = (text, { metadata: { path, line, column } }) =>
    text.slice(_positions(path)(codeUnits(text)).findLastIndex(at => at.line === line && at.column === column))

/** @type {(text: string, tokens: _Tokens, i: number) => string} */
const unexpectedToken = (text, tokens, i) => {
    const at = tokens[Number(i)]
    const { token } = at
    if (token.kind === 'error') { return lexical(sourceAt(text, at), token.message) }
    const word = wordAt(tokens, i)
    return headed(tokens, i)
        ?? closed(tokens, i)
        ?? moduleItem(tokens, i, word)
        ?? statement(tokens, i, word)
        ?? typeScript(tokens, i, word)
        ?? expression(tokens, i, word)
        ?? separator(tokens, i, word)
        ?? (token.kind === 'id' ? entry(constructs, word) : undefined)
        ?? `unexpected ${quoted(token)}`
}

/** @type {(tokens: _Tokens) => string} */
const unexpectedEnd = tokens => {
    const open = enclosing(tokens, tokens.length)
    if (open !== -1) {
        const { token, metadata: { line, column } } = tokens[Number(open)]
        return `unexpected end: the ${quoted(token)} at ${line}:${column} is not closed`
    }
    return tokens.some((_, i) => wordAt(tokens, i) === 'export')
        ? 'unexpected end'
        : 'the module exports nothing; add `export default` or `export const`'
}

// -- the rules of a name ------------------------------------------------------

/** @type {(tokens: _Tokens, i: number) => string} */
const notFound = (tokens, i) => {
    const name = wordAt(tokens, i)
    if (name === 'async' && isName(tokens, i + 1)) { return noAsync }
    const instead = entry(globals, name)
    return instead === undefined
        ? `\`${name}\` is not defined here; declare or import it before this use`
        : `\`${name}\` is not supported: ${instead}`
}

/** The members the language has of the built-in `name`. @type {(name: string) => readonly string[]} */
const admittedMembers = name => [
    ...staticIds.filter(id => id.startsWith(`${name}.`)).map(id => id.slice(name.length + 1)),
    ...name === 'Number' ? constants : [],
]

/** @type {(tokens: _Tokens, i: number) => string} */
const reservedWord = (tokens, i) => {
    const name = wordAt(tokens, i)
    // a global the language does not admit is refused only where it is bound
    const unadmitted = /** @type {readonly string[]} */ (unadmittedGlobals).includes(name)
    if (unadmitted || ['const', 'let'].includes(wordAt(tokens, i - 1))) { return `\`${name}\` is a reserved name; choose another one` }
    if (wordAt(tokens, i + 1) === '.' && isName(tokens, i + 2)) {
        const member = `${name}.${wordAt(tokens, i + 2)}`
        const instead = entry(memberAdvice, member)
        if (instead !== undefined) { return `\`${member}\` is not supported; ${instead}` }
        const admitted = admittedMembers(name)
        if (admitted.length !== 0) { return `\`${member}\` is not supported; \`${name}\` supports ${admitted.join(', ')}` }
    }
    if (wordAt(tokens, i + 1) === '?.') { return `\`${name}\` cannot be followed by \`?.\`; write it without the \`?\`` }
    return entry(words, name)
        ?? (isKeyword(name) ? `\`${name}\` is a reserved word`
            : conversions.includes(name) ? `\`${name}\` is not a value here; write a function, \`x => ${name}(x)\``
            : `\`${name}\` is not a value; use its members, \`${name}.${admittedMembers(name)[0]}(…)\``)
}

/** @type {(tokens: _Tokens, i: number) => string} */
const construction = (tokens, i) => {
    const name = wordAt(tokens, i + 1)
    const instead = entry(globals, name)
    return `\`new${isName(tokens, i + 1) ? ` ${name}` : ''}\` is not supported${instead === undefined ? '; use functions and plain objects' : `: ${instead}`}`
}

/** The name an access's key spells. @type {(tokens: _Tokens, i: number) => string} */
const keyAt = (tokens, i) => {
    const token = tokenAt(tokens, i)
    return token?.kind === 'string' ? token.value : wordAt(tokens, i)
}

/** @type {(tokens: _Tokens, i: number) => string} */
const memberFunction = (tokens, i) => {
    const name = keyAt(tokens, i)
    const instead = entry(methods, name)
    return `the method \`${name}\` is not supported${instead === undefined ? '' : `; ${instead}`}`
}

/** @type {(tokens: _Tokens, i: number) => string} */
const propertyName = (tokens, i) => {
    const name = keyAt(tokens, i)
    const instead = /** @type {readonly string[]} */ (allowedCalls).includes(name) ? `call it, \`a.${name}(…)\`` : 'rename the property'
    return `\`${name}\` cannot be read as a property, since JavaScript defines it on built-in values; ${instead}, or read your own property with ${entryHelper}`
}

// -- the refusals -------------------------------------------------------------

/**
 * The explanation of each reason the parser gives, by the reason: a reason
 * not listed says enough on its own.
 *
 * @type {StringMap<(tokens: _Tokens, i: number, text: string) => string>}
 */
const explanations = {
    'array hole': () => 'an array cannot have an empty element; write `undefined`',
    'assignment to const': (tokens, i) => `\`${wordAt(tokens, i)}\` cannot be assigned: only a \`let\` variable or a parameter can`,
    'computed key is not Number(...)': () => `a computed key must be \`Number(…)\`: write \`a[Number(i)]\` for an index; for a string key use ${entryHelper}`,
    'const not found': notFound,
    'duplicate id': (tokens, i) => `\`${wordAt(tokens, i)}\` is already defined`,
    'new is not admitted': construction,
    'ordinary conditional arms do not admit explicit throw': () => '`throw` is not supported in an `if` that goes on to the statements after it; put the `throw` in an `if` of its own, before it',
    'ordinary conditional joins at most one outer binding': () => 'an `if` can assign only one outer variable; use a separate `if` or `a ? b : c` for each',
    'prohibited member function': memberFunction,
    'prohibited property name': propertyName,
    'reassigned variable captured': (tokens, i) => `a function cannot use \`${wordAt(tokens, i)}\`, a variable that is reassigned; copy it to a \`const\` first`,
    'reserved word': reservedWord,
    'switch case does not terminate': () => 'a `case` cannot fall through; end it with `return`, `throw`, `break` or `continue`',
    'the left operand of in must be a string literal': () => `the left operand of \`in\` must be a string literal; for a computed key use ${hasEntryHelper}`,
    'unexpected end': unexpectedEnd,
    'unexpected token': (tokens, i, text) => unexpectedToken(text, tokens, i),
}

/**
 * The refusal with a message for the person who wrote `text`, whose tokens
 * are `tokens`. A refusal at no token, or for a reason that already says
 * enough, is answered as it is.
 *
 * @type {(text: string, tokens: _Tokens) => (refusal: ParseError) => ParseError}
 */
export const explain = (text, tokens) => refusal => {
    const { message, metadata } = refusal
    const explanation = entry(explanations, message)
    if (metadata === null || explanation === undefined) { return refusal }
    const i = tokens.findIndex(({ metadata: { line, column } }) => line === metadata.line && column === metadata.column)
    return i === -1 ? refusal : { ...refusal, message: explanation(tokens, i, text) }
}

/**
 * The refusal of the first `==` or `!=` among `tokens`, where it stands, or
 * `null` where there is none. Lowering refuses every module that holds one,
 * over a tree without positions, so the place is found here.
 *
 * @type {(tokens: _Tokens) => ParseError | null}
 */
export const looseEquality = tokens => {
    const found = tokens.find(({ token: { kind } }) => kind === '==' || kind === '!=')
    return found === undefined ? null : { message: looseEqualityRefusal(found.token.kind), metadata: found.metadata }
}
