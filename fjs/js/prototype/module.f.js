/**
 * The own property names of the built-in prototypes a value can have —
 * one source of truth, as `fjs/js/keywords` is for the keywords.
 *
 * A FunctionalScript value is a primitive, an array, an object or a
 * function, and JavaScript finds a property of it that the value does not
 * own on one of seven prototypes. Every consumer that decides whether a
 * name is such a property — the compiler, which refuses to read one —
 * derives its set from this module instead of asking the engine it runs
 * on, whose prototypes grow with each release: the decision has to be the
 * same on every engine, so that a module means one thing everywhere.
 *
 * The lists are ECMAScript 2025's, Annex B included, string keys only —
 * a symbol key is not a name a module can spell. They are not checked
 * against the running engine, since no engine is the reference: a newer
 * release owns names the standard did not, and Deno deletes
 * `Object.prototype.__proto__` outright.
 *
 * @module
 */

/**
 * [`Object.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-object-prototype-object),
 * which every object and every boxed primitive reaches.
 */
export const objectPrototype = /** @type {const} */ ([
    '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__', '__proto__',
    'constructor', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString',
    'toString', 'valueOf',
])

/** [`Array.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-array-prototype-object). */
export const arrayPrototype = /** @type {const} */ ([
    'at', 'concat', 'constructor', 'copyWithin', 'entries', 'every', 'fill', 'filter', 'find',
    'findIndex', 'findLast', 'findLastIndex', 'flat', 'flatMap', 'forEach', 'includes', 'indexOf',
    'join', 'keys', 'lastIndexOf', 'length', 'map', 'pop', 'push', 'reduce', 'reduceRight',
    'reverse', 'shift', 'slice', 'some', 'sort', 'splice', 'toLocaleString', 'toReversed',
    'toSorted', 'toSpliced', 'toString', 'unshift', 'values', 'with',
])

/** [`String.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-string-prototype-object), the Annex B HTML methods included. */
export const stringPrototype = /** @type {const} */ ([
    'anchor', 'at', 'big', 'blink', 'bold', 'charAt', 'charCodeAt', 'codePointAt', 'concat',
    'constructor', 'endsWith', 'fixed', 'fontcolor', 'fontsize', 'includes', 'indexOf',
    'isWellFormed', 'italics', 'lastIndexOf', 'length', 'link', 'localeCompare', 'match',
    'matchAll', 'normalize', 'padEnd', 'padStart', 'repeat', 'replace', 'replaceAll', 'search',
    'slice', 'small', 'split', 'startsWith', 'strike', 'sub', 'substr', 'substring', 'sup',
    'toLocaleLowerCase', 'toLocaleUpperCase', 'toLowerCase', 'toString', 'toUpperCase',
    'toWellFormed', 'trim', 'trimEnd', 'trimLeft', 'trimRight', 'trimStart', 'valueOf',
])

/** [`Number.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-number-prototype-object). */
export const numberPrototype = /** @type {const} */ ([
    'constructor', 'toExponential', 'toFixed', 'toLocaleString', 'toPrecision', 'toString', 'valueOf',
])

/** [`Boolean.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-boolean-prototype-object). */
export const booleanPrototype = /** @type {const} */ (['constructor', 'toString', 'valueOf'])

/** [`BigInt.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-bigint-prototype-object). */
export const bigintPrototype = /** @type {const} */ (['constructor', 'toLocaleString', 'toString', 'valueOf'])

/** [`Function.prototype`](https://tc39.es/ecma262/#sec-properties-of-the-function-prototype-object), the Annex B `arguments` and `caller` included. */
export const functionPrototype = /** @type {const} */ ([
    'apply', 'arguments', 'bind', 'call', 'caller', 'constructor', 'length', 'name', 'toString',
])

/**
 * The prototype a call on each receiver type looks in, by the name of the
 * type's global as `fjs/js/runtime` keys it, in declaration order. An
 * object's is `Object.prototype`; every other type's is its own, which is
 * where its own member functions are, `toString` among them.
 */
export const prototypes = /** @type {const} */ ({
    Object: objectPrototype,
    Array: arrayPrototype,
    String: stringPrototype,
    Number: numberPrototype,
    Boolean: booleanPrototype,
    BigInt: bigintPrototype,
    Function: functionPrototype,
})

/** The seven lists in declaration order, a name shared by two lists once per list. */
const lists = Object.entries(prototypes).flatMap(([, list]) => list)

/**
 * Every name a built-in prototype gives a value, sorted by code unit — the
 * union of the seven lists above, each name once.
 *
 * Derived from the lists, so a new name is added to its prototype's list
 * alone. The lists share names, `constructor` and `toString` among them,
 * so the sorted union drops each name equal to the one before it.
 *
 * @type {readonly (typeof lists)[number][]}
 */
export const prototypeNames = lists.toSorted().filter((name, i, sorted) => i === 0 || sorted.at(i - 1) !== name)

/**
 * The names of {@link prototypeNames} a module may not *call* as a member
 * function either, `a.x(...)`: the mutators, the prototype and coercion
 * protocol, everything that reads the host's locale, `normalize`, which
 * reads its Unicode version where the case conversions pin one,
 * the regular-expression methods, the `this`-passing function methods,
 * the iterator factories, `forEach`, Annex B's legacy methods, and the
 * five data properties a read refuses, which are no functions. Each name's
 * reason is in [`README.md`](./README.md), one row per name.
 *
 * Every prototype name but `length` is refused as a property *read*, `a.x`
 * — a detached built-in is a function that only fails, and the language
 * has no prototype to find it on — so the read rule is
 * {@link prototypeNames} but `length`, and the call rule is this list: a
 * name here is refused as a call too, and a name in {@link allowedCalls} is
 * a member function the VM answers by the receiver's type. `length` is on
 * neither list: a value owns it, so it is read, and called, as whatever
 * the value holds there — a function on an object, a number and so a
 * `TypeError` on an array, a string or a function, as in JavaScript. The
 * two lists and `length` partition {@link prototypeNames}, which the proof
 * and `./types.ts` pin.
 */
export const prohibitedCalls = /** @type {const} */ ([
    '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__', '__proto__',
    'anchor', 'apply', 'arguments', 'big', 'bind', 'blink', 'bold', 'call', 'caller', 'constructor',
    'copyWithin', 'entries', 'fill', 'fixed', 'fontcolor', 'fontsize', 'forEach', 'hasOwnProperty',
    'isPrototypeOf', 'italics', 'keys', 'link', 'localeCompare', 'match', 'matchAll',
    'name', 'normalize', 'pop', 'propertyIsEnumerable', 'push', 'reverse', 'search', 'shift',
    'small', 'sort', 'splice', 'strike', 'sub', 'substr', 'sup', 'toLocaleLowerCase',
    'toLocaleString', 'toLocaleUpperCase', 'trimLeft', 'trimRight', 'unshift', 'valueOf', 'values',
])

/**
 * The member functions a module may call, `a.x(...)`: every name of
 * {@link prototypeNames} not in {@link prohibitedCalls}, `length` aside,
 * which is no function — pure, specified
 * exactly, and the same on every engine. On a receiver whose type has no
 * such built-in the call throws the `TypeError` JavaScript throws, and an
 * own property of the name on an object shadows the built-in, as in
 * JavaScript; the reads stay refused, since a detached built-in is a
 * function that only fails. What answers each is a body in
 * `fjs/js/runtime`, whose keys its `types.ts` pins inside these names on
 * each type's prototype, or a VM's native implementation until the body
 * is written.
 */
export const allowedCalls = /** @type {const} */ ([
    'at', 'charAt', 'charCodeAt', 'codePointAt', 'concat', 'endsWith', 'every', 'filter', 'find',
    'findIndex', 'findLast', 'findLastIndex', 'flat', 'flatMap', 'includes', 'indexOf',
    'isWellFormed', 'join', 'lastIndexOf', 'map', 'padEnd', 'padStart', 'reduce', 'reduceRight',
    'repeat', 'replace', 'replaceAll', 'slice', 'some', 'split', 'startsWith', 'substring',
    'toExponential', 'toFixed', 'toLowerCase', 'toPrecision', 'toReversed', 'toSorted', 'toSpliced',
    'toString', 'toUpperCase', 'toWellFormed', 'trim', 'trimEnd', 'trimStart', 'with',
])

/** @param {unknown} key
 * @returns {key is typeof allowedCalls[number]}
 */
export const isAllowedCall = key => allowedCalls.some(name => name === key)


/**
 * Why an access of the name is refused, or `null` when it is allowed: a
 * member function a module may not call where the access is a method
 * call's callee, `method` ({@link prohibitedCalls}), and a name of the
 * prototype chain where it is read ({@link prototypeNames} but `length`,
 * which a value owns).
 *
 * The rule is the language's, so it has one owner: the parser refuses the
 * accesses, and the source writer refuses to write one the parser would
 * not read back, each consumer wrapping the answer in its own error.
 *
 * @type {(method: boolean) => (name: string) => 'member function' | 'property name' | null}
 */
export const prohibitedAccess = method => name =>
    method
        ? (/** @type {readonly string[]} */ (prohibitedCalls).includes(name) ? 'member function' : null)
        : (name !== 'length' && /** @type {readonly string[]} */ (prototypeNames).includes(name) ? 'property name' : null)
