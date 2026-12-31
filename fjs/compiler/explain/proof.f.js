/**
 * What a refused module prints, by the module: a table of small sources and
 * the message each is answered, at the position the parser refused.
 *
 * @import { ParseError } from '../parser/types.ts'
 */

import { assertEq, assertError } from '../../asserts/module.f.js'
import { stringToList } from '../../text/utf16/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { parse } from '../source/module.f.js'
import { tokenize } from '../tokenizer/module.f.js'
import { explain, looseEquality } from './module.f.js'

/** @type {(source: string) => string} */
const refused = source => {
    const { message, metadata } = explain(source, toArray(tokenize(stringToList(source))('a')))(assertError(parse('a')(source)))
    return `${metadata?.line}:${metadata?.column} ${message}`
}

/** @type {(cases: readonly (readonly [string, string])[]) => () => void} */
const table = cases => () => {
    for (const [source, message] of cases) { assertEq(refused(source), message, source) }
}

const arrow = '`function` is not supported; write an arrow function, `const f = a => a + 1`'
const noAsync = '`async` is not supported; do asynchronous work in the JavaScript that calls the module'
const noClass = '`class` is not supported; use functions and plain objects'
const annotation = 'TypeScript type annotations are not supported; write types in JSDoc comments'
const assignment = 'a property cannot be assigned, since values cannot be changed; build a new value, `{ ...o, a: 1 }`'
const needsBraces = /** @type {(word: string) => string} */ (word => `the body of \`${word}\` needs braces, \`{ … }\``)
const entry = 'the `entry` helper (specification: property-access/entries)'
const hasEntry = 'the `hasEntry` helper (specification: property-access/entries)'

export const proof = {
    constructs: table([
        ['function f(a) { return a }', `1:1 ${arrow}`],
        ['export default function f(a) { return a }', `1:25 ${arrow}`],
        ['export const f = function (a) { return a }', `1:18 ${arrow}`],
        ['export default [].map(function (a) { return a })', `1:36 ${arrow}`],
        ['export const f = function* () { yield 1 }', `1:29 ${arrow}`],
        ['export const f = async x => x', `1:18 ${noAsync}`],
        ['export const f = async (x) => x', `1:28 ${noAsync}`],
        ['export default { async f() { return 1 } }', `1:24 ${noAsync}`],
        ['class A { }', `1:1 ${noClass}`],
        ['export default class { }', `1:22 ${noClass}`],
        ['export default void 0', '1:21 `void` is not supported; write `undefined`'],
        ['export const f = () => { try { return 1 } catch { return 2 } }', '1:26 `try` is not supported: a module cannot catch an error; return errors as values'],
        ['var a = 1', '1:1 `var` is not supported; use `const`, or `let` for a variable that changes'],
        // read as a call and a block, and refused only after the body
        ['const f = function (a) { return a; }; export default f;', `1:37 ${arrow}`],
        ['const g = () => { const f = function g(a) { return a; }; return f; };', `1:56 ${arrow}`],
        ['const f = function () { return 1; }, g = 2;', `1:36 ${arrow}`],
        ['const f = class { };', `1:20 ${noClass}`],
        // a property may have the name of a construct
        ['export default { a: 1 }.function 2', '1:34 unexpected `2`'],
        ['export default { a: 1 }.void 2', '1:30 unexpected `2`'],
    ]),
    modules: table([
        ['import * as a from "./a.f.js"', '1:8 `import * as` is not supported; import each name, `import { a } from "./a.f.js"`'],
        ['import "./a.f.js"', '1:8 an import must bind a name, `import a from "./a.f.js"`'],
        ['import 1', '1:8 unexpected `1`'],
        ['import type { A } from "./a.f.js"', '1:13 TypeScript `import type` is not supported; use JSDoc `@import`'],
        ['const a = 1; export { a }', '1:21 `export { … }` is not supported; write `export const a = …` where the name is defined'],
        ['export * from "./a.f.js"', '1:8 `export *` is not supported; import each name and export it with `export const`'],
        ['export let a = 1', '1:8 `export let` is not supported; use `export const`'],
        ['export 1', '1:8 unexpected `1`'],
        ['export default 1; export const a = 1', '1:19 `export default` must be the last statement of the module'],
        ['const a = 1\nimport b from "./a.f.js"', '2:1 imports must come before all other statements'],
        ['module.exports = 1', '1:16 `module.exports` is not supported; use `export`'],
    ]),
    typeScript: table([
        ['const a: number = 1', `1:8 ${annotation}`],
        ['export const f = (a: number) => a', `1:20 ${annotation}`],
        ['export const f = (a?: number) => a', `1:21 ${annotation}`],
        ['export const f = ({ a }: A) => a', `1:24 ${annotation}`],
        ['export const f = (a): number => a', `1:21 ${annotation}`],
        ['export default { a: 1: 2 }', '1:22 unexpected `:`'],
        ['type A = number\nexport default 1', '1:1 TypeScript `type` is not supported; write types in JSDoc comments'],
        ['export type A = number', '1:8 TypeScript `type` is not supported; write types in JSDoc comments'],
        ['export default [1 type A]', '1:19 a `,` is missing before `type`'],
        ['export default 1 as number', '1:18 TypeScript `as` is not supported; write a JSDoc cast, `/** @type {T} */ (x)`'],
        ['export const f = <T>(a) => a', '1:18 TypeScript type parameters and JSX are not supported; write types in JSDoc comments'],
        ['export default 1 < < 2', '1:20 unexpected `<`'],
        ['export const f = a => [a!]', '1:25 TypeScript `!` after a value is not supported; remove it'],
    ]),
    statements: table([
        ['export const f = a => { if (a) return 1; return 2 }', `1:32 ${needsBraces('if')}`],
        ['export const f = a => { if (a) { return 1 } else return 2 }', `1:50 ${needsBraces('else')}`],
        ['export const f = a => { switch (a) { case 1: return 1 } return 2 }', '1:46 the body of a `case` needs braces, `case 1: { … }`'],
        ['export const f = a => { switch (a) { default: { return 1 } } }', '1:38 `default` must come last in a `switch`, after a `case`'],
        ['export const f = a => { for (const k in a) { } return a }', '1:38 `for…in` is not supported; write `for (const k of Object.keys(o))`'],
        ['export const f = a => { for (x of a) { } return a }', '1:32 the loop variable must be declared, `for (const x of a)`'],
        ['export const f = () => { a: while (true) { return 1 } }', '1:27 labels are not supported; move the loop into a function and use `return`'],
        ['const a = 1;;', '1:13 an empty statement is not supported; remove the extra `;`'],
        ['const f = x => { if (x) { return 1; }; return 2; };', '1:38 an empty statement is not supported; remove the extra `;`'],
        ['"use strict"', '1:1 `"use strict"` is not supported; remove it, a module is always strict'],
        ['export const f = o => { o.a; return o }', '1:25 this statement has no effect; write a call, an assignment or a declaration'],
        ['export const f = () => { "a".trim(); return 1 }', '1:26 unexpected string'],
        ['if (true) { }', '1:1 `if` is supported only inside a function; use `a ? b : c` here'],
        ['throw 1; export default 2', '1:10 unexpected `export`'],
    ]),
    expressions: table([
        ['export const f = a => { a.b = 1; return a }', `1:29 ${assignment}`],
        ['export const f = a => { a[0] += 1; return a }', `1:30 ${assignment}`],
        ['export default { f() { return 1 } }', '1:19 methods are not supported; write a property, `f: a => a + 1`'],
        ['export default { get a() { return 1 } }', '1:22 `get` accessors are not supported; write a property or a function'],
        ['export default { a b }', '1:20 a `,` or a `:` is missing before `b`'],
        ['export default /a/', '1:16 regular expressions are not supported; use string methods such as `includes`, `split` or `replaceAll`'],
        ['export default .5', '1:16 a number needs a digit before the point, `0.5`'],
        ['export const f = t => t`a`', '1:24 tagged templates are not supported; call the function with arguments'],
        ['export const f = t => t()`a`', '1:26 tagged templates are not supported; call the function with arguments'],
        ['export default 1 `a`', '1:18 unexpected template'],
        ['export default [1 2n]', '1:19 a `,` is missing before `2n`'],
        ['export default )', '1:16 unexpected `)`'],
    ]),
    separators: table([
        ['export default [1 2]', '1:19 a `,` is missing before `2`'],
        ['export default ["a"\n "b"]', '2:2 a `,` is missing before a string'],
        ['export default [`a` `b${1}`]', '1:21 a `,` is missing before a template'],
        ['export default [true null]', '1:22 a `,` is missing before `null`'],
        ['export default { a: 1\n b: 2 }', '2:2 a `,` is missing before `b`'],
        ['export default { a: { b: 1 } ...{} }', '1:30 a `,` is missing before `...`'],
        ['export default { a: 1, b 2 }', '1:26 a `,` or a `:` is missing before `2`'],
        ['export const f = a => { return { a: 1 b: 2 } }', '1:39 a `,` is missing before `b`'],
        ['const f = a => a; export default f(1 2)', '1:38 a `,` is missing before `2`'],
        ['const f = a => a; export default f?.(1 2)', '1:40 a `,` is missing before `2`'],
        ['import { a b } from "./a.f.js"', '1:12 a `,` is missing before `b`'],
        ['const a = 1 const b = 2; export default a', '1:13 a `;` or a new line is missing before `const`'],
        ['export const f = a => { const b = a return b }', '1:37 a `;` or a new line is missing before `return`'],
        ['export const f = a => { switch (a) { case 1: { const b = a return b } } return 1 }', '1:60 a `;` or a new line is missing before `return`'],
        ['export const f = (a)\n => a', '2:2 `=>` must be on the same line as the parameters before it'],
        ['export const f = a => {\n return\n a\n}', '3:2 the value must begin on the same line as `return`'],
        ['export const f = a => {\n return\n { b: a }\n}', '3:2 the value must begin on the same line as `return`'],
        // an index, a group, a condition and a template hold one value
        ['export const f = a => a[1 2]', '1:27 unexpected `2`'],
        ['export default (1 2)', '1:19 unexpected `2`'],
        ['export const f = a => { if (a 2) { return 1 } return 2 }', '1:31 unexpected `2`'],
        ['export default `${1 2}`', '1:21 unexpected `2`'],
        ['export const f = a => { const b = a 1 }', '1:37 unexpected `1`'],
        ['export default [1; 2]', '1:18 unexpected `;`'],
        ['export default [1 const]', '1:19 unexpected `const`'],
        ['export default 1 2', '1:18 unexpected `2`'],
    ]),
    lexical: table([
        ['let i = 0; i++', '1:13 `++` is not supported; write `i += 1`'],
        ['let i = 0; i--', '1:13 `--` is not supported; write `i -= 1`'],
        ['export default 0x', '1:18 invalid number'],
        ['export default 1 /* a', '1:18 a comment is not closed, `*/` is missing'],
        ['export default "a', '1:16 a string is not closed, or holds an escape that is not supported'],
        ['export default `a', '1:16 a template is not closed, or holds an escape that is not supported'],
        ['export default @', '1:16 unexpected character `@`'],
        ['export default \u00a01', '1:16 unexpected character U+00A0'],
        // Every line terminator the tokenizer counts starts a line here too.
        ['const a = 1\rexport default @', '2:16 unexpected character `@`'],
        ['const a = 1\r\nexport default "a', '2:16 a string is not closed, or holds an escape that is not supported'],
        ['const a = 1\r\n@', '2:1 unexpected character `@`'],
        ['const a = "\u2028"; export default @', '2:19 unexpected character `@`'],
    ]),
    end: table([
        ['export const f = () => { return [1]', '1:36 unexpected end: the `{` at 1:24 is not closed'],
        ['export default', '1:15 unexpected end'],
        ['const a = 1', '1:12 the module exports nothing; add `export default` or `export const`'],
    ]),
    names: table([
        ['export default Date.now()', '1:16 `Date` is not supported: a module cannot read the clock; pass the time in as an argument'],
        ['export default b', '1:16 `b` is not defined here; declare or import it before this use'],
        ['const Math = 1; export default 1', '1:7 `Math` is a reserved name; choose another one'],
        ['export default (Error) => 1', '1:17 `Error` is a reserved name; choose another one'],
        ['const { isFinite } = Number; export default 1', '1:9 `isFinite` is a reserved name; choose another one'],
        ['export default Array.isArray([])', '1:16 `Array.isArray` is not supported; write `a instanceof Array`'],
        ['export default String.raw', '1:16 `String.raw` is not supported; `String` supports fromCharCode'],
        ['export default Number.EPSILON', '1:16 `Number.EPSILON` is not supported; `Number` supports isInteger, isSafeInteger, isNaN, isFinite, MAX_SAFE_INTEGER, MIN_SAFE_INTEGER, MAX_VALUE, MIN_VALUE'],
        ['export default Array.x', '1:16 `Array` is supported only in `x instanceof Array`'],
        ['export default Object?.is(1, 1)', '1:16 `Object` cannot be followed by `?.`; write it without the `?`'],
        ['export default [1].map(String)', '1:24 `String` is not a value here; write a function, `x => String(x)`'],
        ['export default Math', '1:16 `Math` is not a value; use its members, `Math.log2(…)`'],
        ['export default this', '1:16 `this` is not supported; pass the value as a parameter'],
        ['export default if', '1:16 `if` is a reserved word'],
        ['export default new Date()', '1:16 `new Date` is not supported: a module cannot read the clock; pass the time in as an argument'],
        ['export default new A()', '1:16 `new A` is not supported; use functions and plain objects'],
        ['export default new (1)()', '1:16 `new` is not supported; use functions and plain objects'],
        ['const a = 1; const a = 2; export default a', '1:20 `a` is already defined'],
        ['export const f = () => { const a = 1; a = 2; return a }', '1:39 `a` cannot be assigned: only a `let` variable or a parameter can'],
        ['export const f = () => { let a = 1; a = 2; return () => a }', '1:57 a function cannot use `a`, a variable that is reassigned; copy it to a `const` first'],
    ]),
    members: table([
        ['export default [1].push(2)', '1:20 the method `push` is not supported; values cannot be changed; write `[...a, x]`'],
        ['export default [1]["push"](2)', '1:20 the method `push` is not supported; values cannot be changed; write `[...a, x]`'],
        ['export default "a".anchor()', '1:20 the method `anchor` is not supported'],
        ['export const f = a => a.name', `1:25 \`name\` cannot be read as a property, since JavaScript defines it on built-in values; rename the property, or read your own property with ${entry}`],
        ['export const f = a => a.at', `1:25 \`at\` cannot be read as a property, since JavaScript defines it on built-in values; call it, \`a.at(…)\`, or read your own property with ${entry}`],
        ['export const f = (a, i) => a[i]', `1:30 a computed key must be \`Number(…)\`: write \`a[Number(i)]\` for an index; for a string key use ${entry}`],
        ['export const f = (a, k) => k in a', `1:30 the left operand of \`in\` must be a string literal; for a computed key use ${hasEntry}`],
        ['export default [1,,2]', '1:19 an array cannot have an empty element; write `undefined`'],
    ]),
    branches: table([
        ['export const f = a => { let x = 0; if (a) { x = 1 } else { throw 1 } return x }', '1:36 `throw` is not supported in an `if` that goes on to the statements after it; put the `throw` in an `if` of its own, before it'],
        ['export const f = a => { let x = 1; let y = 1; if (a) { x = 2; y = 2 } return x + y }', '1:47 an `if` can assign only one outer variable; use a separate `if` or `a ? b : c` for each'],
        ['export const f = a => { let b = 0; while (a) { switch (a) { case 1: { b = 1 } default: { return b } } } return b }', '1:48 a `case` cannot fall through; end it with `return`, `throw`, `break` or `continue`'],
    ]),
    // A reason that says enough, a refusal at no token, and one at a place
    // that is no token's keep the parser's words.
    asItIs: () => {
        assertEq(refused('export default { __proto__: 1 }'), '1:18 __proto__ requires the computed key form')
        /** @type {ParseError} */
        const nowhere = { message: 'unexpected token', metadata: null }
        assertEq(explain('', [])(nowhere), nowhere)
        /** @type {ParseError} */
        const unknown = { message: 'unexpected token', metadata: { path: 'a', line: 9, column: 9 } }
        assertEq(explain('', [])(unknown), unknown)
    },
    looseEquality: () => {
        const at = /** @type {(source: string) => ParseError | null} */ (source => looseEquality(toArray(tokenize(stringToList(source))('a'))))
        assertEq(at('export default 1 === 1'), null)
        assertEq(at('export default 1 == 1')?.message, '`==` is not supported; use `===`')
        assertEq(at('export default 1 != 1')?.message, '`!=` is not supported; use `!==`')
        assertEq(at('export default 1 != 1')?.metadata?.column, 18)
    },
}
