/**
 * The JavaScript keywords — one source of truth.
 *
 * FunctionalScript is a strict subset of JavaScript: any FunctionalScript
 * program must run the same on JavaScript. Every consumer that decides
 * whether a name is a keyword — the JavaScript and module tokenizers, the
 * parser, printers that emit identifiers — asks {@link isKeyword} or derives
 * its set from this module instead of keeping a copy, so the answers cannot
 * drift apart.
 *
 * @module
 */

/**
 * The ECMAScript `ReservedWord` production
 * ([ECMA-262 §12.7.2](https://tc39.es/ecma262/#prod-ReservedWord)) — never
 * usable as identifiers.
 */
export const reservedWords = /** @type {const} */ ([
    'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export',
    'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in',
    'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this',
    'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with',
    'yield',
])

/**
 * Reserved only in strict-mode code — and every module is strict-mode code,
 * so FunctionalScript treats them exactly like {@link reservedWords}.
 */
export const strictModeReservedWords = /** @type {const} */ ([
    'implements', 'interface', 'let', 'package', 'private', 'protected',
    'public', 'static',
])

/**
 * Not reserved words, but strict-mode code cannot bind, assign, or shadow
 * them.
 */
export const restrictedNames = /** @type {const} */ (['arguments', 'eval'])

/**
 * Ordinary globals in JavaScript that FunctionalScript keeps as literal
 * keywords: a module may not bind, assign or shadow them, so that each
 * name denotes its value wherever it appears — `undefined` the value, `NaN`
 * and `Infinity` the numbers JSON cannot spell, which DataJS has as leaves.
 */
export const literalGlobals = /** @type {const} */ (['Infinity', 'NaN', 'undefined'])

/**
 * The words that *denote* a value rather than name one: JavaScript's three
 * literals, which the {@link reservedWords} hold, and the three
 * {@link literalGlobals}.
 *
 * A tokenizer gives each of these a token kind of its own rather than `id`,
 * and every other keyword an `id` carrying the word, which is why a grammar
 * over that alphabet owes them a rule wherever a *name* may stand — a
 * property's or a binding's — as `identifierName` in `fjs/compiler/parser/grammar`
 * does. Where a **value** may stand they are the value, which is the line
 * this list draws and the reason it exists.
 */
export const literalWords = /** @type {const} */ ([
    'Infinity', 'NaN', 'false', 'null', 'true', 'undefined',
])

/**
 * The ECMAScript globals FunctionalScript reserves without making them
 * keywords: a module may not bind, assign or shadow one. Each is spelled only where the language admits
 * it: `Array` as the right operand of `instanceof`
 * ([spec: instanceof](../../../spec/operators/instanceof/README.md)), `Number` as
 * the callee of the conversion `Number(exp)`
 * ([spec: number conversion](../../../spec/conversions/number/README.md)),
 * `Object`, `Number`, `String` and `Math` as the namespaces of the static functions
 * [`../static`](../static/module.f.js) admits, and `Object` as the `entry` helper's
 * `Object.getOwnPropertyDescriptor`
 * ([spec: built-in static functions](../../../spec/built-ins/static-functions/README.md)),
 * `String` as the callee of the conversion `String(exp)`
 * ([spec: string conversion](../../../spec/conversions/string/README.md)), and
 * `Boolean` as the callee of `Boolean(exp)`
 * ([spec: boolean conversion](../../../spec/conversions/boolean/README.md)),
 * and `encodeURIComponent` as a function value supplied by the common runtime.
 * The first names under
 * [global-names](../../../spec/todo/2365-global-names.md)' rule.
 *
 * Not among the {@link keywords}, on purpose: none is a keyword in
 * JavaScript, so a JavaScript tokenizer keeps each an `id`, and the module
 * parser asks {@link isReservedGlobal} beside {@link isKeyword} where a
 * name is bound or referenced.
 */
export const reservedGlobals = /** @type {const} */ (['Array', 'BigInt', 'Boolean', 'Math', 'Number', 'Object', 'String', 'encodeURIComponent'])

/**
 * The other names JavaScript defines globally, none of which the language
 * admits yet: a module may not bind one, so that a reader who knows
 * JavaScript is never misled by the word. Reading one is an unbound name, as
 * reading any name nothing binds is.
 *
 * The list is the global object's names in ECMAScript 2026 (ECMA-262 §19) and
 * the four finished for ECMAScript 2027 (`AsyncDisposableStack`,
 * `DisposableStack`, `SuppressedError` and `Temporal`), with `Intl` and
 * `WebAssembly`, which
 * [built-ins](../../../spec/todo/2360-built-in.md) lists. Annex B's `escape` and
 * `unescape` are left to modules, and so is what a host adds, `console` or
 * `process`.
 *
 * The list is closed for 1.x: a name added here refuses a module that binds
 * it. A global of a later edition is admitted as JavaScript has it, the
 * module's own binding shadowing it.
 */
export const unadmittedGlobals = /** @type {const} */ ([
    'AggregateError', 'ArrayBuffer', 'AsyncDisposableStack', 'Atomics', 'BigInt64Array',
    'BigUint64Array', 'DataView', 'Date', 'DisposableStack', 'Error', 'EvalError',
    'FinalizationRegistry', 'Float16Array', 'Float32Array', 'Float64Array', 'Function',
    'Int16Array', 'Int32Array', 'Int8Array', 'Intl', 'Iterator', 'JSON', 'Map', 'Promise', 'Proxy',
    'RangeError', 'ReferenceError', 'Reflect', 'RegExp', 'Set', 'SharedArrayBuffer',
    'SuppressedError', 'Symbol', 'SyntaxError', 'Temporal', 'TypeError', 'URIError', 'Uint16Array',
    'Uint32Array', 'Uint8Array', 'Uint8ClampedArray', 'WeakMap', 'WeakRef', 'WeakSet',
    'WebAssembly', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'globalThis', 'isFinite',
    'isNaN', 'parseFloat', 'parseInt',
])

/** The four groups in declaration order, each name once. */
const groups = [...reservedWords, ...strictModeReservedWords, ...restrictedNames, ...literalGlobals]

/**
 * Every name FunctionalScript treats as a keyword, sorted by code unit —
 * the capitalized globals first: the {@link reservedWords}, the
 * {@link strictModeReservedWords}, the {@link restrictedNames}, and the
 * {@link literalGlobals}.
 *
 * Derived from the groups, so a new keyword is added to its group alone.
 *
 * @type {readonly (typeof groups)[number][]}
 */
export const keywords = groups.toSorted()

/**
 * Whether a word is one of the {@link keywords} — the one membership test
 * every tokenizer and parser asks, so none keeps a set of its own.
 *
 * @type {(word: string) => boolean}
 */
export const isKeyword = word => /** @type {readonly string[]} */ (keywords).includes(word)

/**
 * Whether a word is one of the {@link reservedGlobals}: never a keyword,
 * so the two tests never both hold.
 *
 * @type {(word: string) => boolean}
 */
export const isReservedGlobal = word => /** @type {readonly string[]} */ (reservedGlobals).includes(word)

/**
 * Whether a module may bind the word: no keyword, and no name JavaScript
 * defines globally, admitted ({@link reservedGlobals}) or not
 * ({@link unadmittedGlobals}).
 *
 * @type {(word: string) => boolean}
 */
export const isBindable = word =>
    !isKeyword(word) && !isReservedGlobal(word) && !(/** @type {readonly string[]} */ (unadmittedGlobals)).includes(word)
