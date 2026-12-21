/**
 * Prepared FAST to Rust against the nanvm-lib API. Evaluation regions,
 * bindings, slots, memo lifetimes and transfers are fixed by common passes;
 * this module only spells those instructions and runtime operations.
 *
 * @module
 * @import { Block, Function as PreparedFunction, Memo, Statement, Value, While } from '../../js/ast/prepare/types.ts'
 * @import { BindingId, FunctionTarget, LoopTarget, Entry, Item, Key, Step, Operator } from '../../js/ast/types.ts'
 * @import { Literals, Printed, Printer, StaticLink, Use, Uses } from './types.ts'
 * @import { _BlockMode, _Context, _Tokens, _Descriptor, _Define, _Definition, _Container, _ContainerItem, _ContainerLiteral, _ContainerVisit, _StaticBindings, _StaticValue, _Frame, _Names, _Output, _Record, _Seen, _Task } from './private.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { PersistentMap } from '../../types/map/types.ts'
 */

import { isAllowedCall } from '../../js/prototype/module.f.js'
import { knownStrings } from '../../nanvm/known_strings/module.f.js'
import { asciiBytes, snakeCase, builtInIdentifier, f64Bits, i64Literal, stringLiteral, u64WordItems, utf16Units } from '../../media/rust/module.f.js'
import { indent } from '../../media/rust/item/module.f.js'
import { error, mapOk, ok, okList, okThen, unwrap } from '../../types/result/module.f.js'
import { helperLength, isHelper, isStatic, staticText } from '../../edag/module.f.js'
import { identity } from '../../types/function/module.f.js'
import { chunksText, tagged } from '../../text/marked/module.f.js'
import { lengthOf } from '../../js/ast/module.f.js'
import { _helperText } from '../../js/ast/serializer/intrinsic/module.f.js'
import { _resolve } from '../../js/ast/serializer/names/module.f.js'
import { pushAll, walk } from '../../types/stack_walk/module.f.js'
import { toArray as listToArray } from '../../types/list/alt/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { isUintUpTo } from '../../types/number/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { empty, fromEntries, mapEntries, mapGet, mapHas, mapSet, size } from '../../types/map/module.f.js'
import { fromValues, values as setValues } from '../../types/set/module.f.js'

/** A Rust array with a number literal for each item. @type {(tokens: _Tokens, items: readonly string[]) => string} */
const numbers = (tokens, items) => `[${items.map(tokens.number).join(', ')}]`

/** A Rust slice of such an array. @type {(tokens: _Tokens, items: readonly string[]) => string} */
const slice = (tokens, items) => `&${numbers(tokens, items)}`

/** The static that holds the `length` items a literal points at: its code units, or its words.
 * @type {(tokens: _Tokens, name: string, item: string, length: number, items: string) => string} */
const unitsStatic = (tokens, name, item, length, items) =>
    `${tokens.keyword('static')} ${name}: [${item}; ${tokens.number(`${length}`)}] = ${items};`

/**
 * Text spelling no `nanvm_lib` name of its own.
 *
 * @type {<T>(text: T) => Printed<T>}
 */
const code = text => [text, []]

/** Import metadata is a set, so deep expressions do not copy repeated names. @type {(uses: readonly Use[]) => readonly Use[]} */
const uniqueUses = uses => mapEntries(fromEntries(uses.map(use => [`${use[0]}:${use[1]}`, use]))).map(([, use]) => use)

/**
 * A name of `nanvm_lib`'s `module`, spelled: its text is the name, and it
 * is the name's one use.
 *
 * @type {(module: Use[0]) => (name: string) => Printed<string>}
 */
const named = module => name => [name, [[module, name]]]

/** An item of `nanvm_lib::vm`, spelled. */
const vm = named('vm')

/** A helper of `nanvm_lib::vm::unstable`, spelled. */
const unstable = named('unstable')

/**
 * Pieces of text one after another, with every name any of them spells.
 *
 * @type {(parts: readonly (string | Printed<string>)[]) => Printed<string>}
 */
const cat = parts => {
    const printed = parts.map(p => typeof p === 'string' ? code(p) : p)
    return [printed.map(([text]) => text).join(''), uniqueUses(printed.flatMap(([, uses]) => uses))]
}

/**
 * A call of `vm`'s conversion trait `trait`'s method `method`, as the
 * suffix a receiver takes.
 *
 * @type {(method: string, trait: string) => Printed<string>}
 */
const conversion = (method, trait) => [`.${method}()`, [['vm', trait]]]

const toAny = conversion('to_any', 'ToAny')

const toArray = conversion('to_array', 'ToArray')

const toObject = conversion('to_object', 'ToObject')

/** `undefined`, the value an `args` read past the end answers too. */
const undefinedAny = cat([vm('Nullish'), '::Undefined', toAny])

/** A throw has the same Rust type as any expression, even in an unselected branch. @type {(value: string) => string} */
const throwValue = value => `Any::throw(${value})`

/**
 * The `nanvm-lib` expression each unary operation prints as.
 *
 * @type {{ readonly [k in (Operator<Value>[0] | 'throw')]?: (a: string) => string | Printed<string> }}
 */
export const op1Rust = {
    '+': a => `Any::unary_plus(${a})`,
    '-': a => `<Any as core::ops::Neg>::neg(${a})`,
    '!': a => `core::ops::Not::not(${a})`,
    '~': a => `Any::bitwise_not(${a})`,
    typeof: a => `${a}.typeof_()`,
    Number: a => `Any::number(${a})`,
    BigInt: a => `Any::bigint(${a})`,
    String: a => cat([`${a}.to_string()`, toAny]),
    throw: throwValue,
}

/**
 * The same, for the binary operations.
 *
 * An operator not yet implemented in `nanvm-lib` (such as `=>`) has every one
 * of its cases carry a `rust` reason in the corpus, and the test printer
 * comments the statement out rather than emit it — this entry only has to
 * read as the operation, not compile.
 *
 * Rust has no exponentiation operator, so `**` is printed as a call
 * (`Any::pow`) rather than an infix expression, following the
 * `Any::unary_plus` precedent for an operation with no Rust operator to
 * spell. The comparisons follow the same precedent for a different reason:
 * every operator here returns `Any`, which a
 * `PartialOrd`-derived `<`/`<=`/`>`/`>=` on `Any` would not give back.
 * `&&`/`||`/`??` follow it for a third reason: Rust's own `&&`/`||` take
 * `bool` operands, and `?` is Rust's own try-operator, unrelated to JS `??`
 * — so all three are `Any` methods, named for what they do rather than
 * reusing punctuation Rust already owns. Their right operand arrives here
 * already a thunk, `|| …`, since the three are lazy: the `nanvm-lib`
 * method takes it as an `impl FnOnce() -> Any` and
 * establishes it only when the left decides nothing. `>>>` follows it for
 * a fourth reason: Rust has no unsigned-right-shift operator
 * at all (only `>>`, which is arithmetic on a signed type), so it is
 * `Any::unsigned_right_shift`.
 *
 * An entry that spells a `nanvm_lib` name answers it with its text, and
 * one that spells none answers the text alone.
 *
 * @type {{ readonly [k in (Operator<Value>[0] | 'throw')]?: (a: string, b: string) => string | Printed<string> }}
 */
export const op2Rust = {
    '*': (a, b) => `${a} * ${b}`,
    '/': (a, b) => `${a} / ${b}`,
    '**': (a, b) => `Any::pow(${a}, ${b})`,
    '-': (a, b) => `${a} - ${b}`,
    '+': (a, b) => `${a} + ${b}`,
    '%': (a, b) => `${a} % ${b}`,
    '&': (a, b) => `${a} & ${b}`,
    '|': (a, b) => `${a} | ${b}`,
    '^': (a, b) => `${a} ^ ${b}`,
    '<<': (a, b) => `${a} << ${b}`,
    '>>': (a, b) => `${a} >> ${b}`,
    '>>>': (a, b) => `Any::unsigned_right_shift(${a}, ${b})`,
    '<': (a, b) => `Any::lt(${a}, ${b})`,
    '<=': (a, b) => `Any::le(${a}, ${b})`,
    '>': (a, b) => `Any::gt(${a}, ${b})`,
    '>=': (a, b) => `Any::ge(${a}, ${b})`,
    '&&': (a, b) => `Any::logical_and(${a}, ${b})`,
    '||': (a, b) => `Any::logical_or(${a}, ${b})`,
    '??': (a, b) => `Any::nullish_coalescing(${a}, ${b})`,
    // Rust's `==` and `!=` yield a bool. These helpers turn it into an Any. Both operands arrive borrowed.
    '===': (a, b) => cat([unstable('strict_eq'), `(${a}, ${b})`]),
    '!==': (a, b) => cat([unstable('strict_ne'), `(${a}, ${b})`]),
}

/**
 * The same, for the one ternary operation (`?:`) — another method, for the
 * same reason as `&&`/`||`/`??`: Rust's own `if`/`else` takes a `bool`
 * condition, not an `Any` one, so there is no infix spelling to reuse.
 * Both arms arrive as thunks, `?:` being lazy: `Any::conditional`
 * establishes the one its condition selects.
 *
 * @type {{ readonly [k in (Operator<Value>[0] | 'throw')]?: (a: string, b: string, c: string) => string | Printed<string> }}
 */
export const op3Rust = {
    '?:': (a, b, c) => `Any::conditional(${a}, ${b}, ${c})`,
}

/**
 * Admitted operation tags select their already established target spelling.
 * The serializer consumes prepared compiler IR; it does not readmit its schema.
 *
 * @template {string} K
 * @template T
 * @param {{ readonly [k in K]?: T }} table
 * @returns {(id: K) => Result<Printed<T>, readonly unknown[]>}
 */
const lookup = table => id => {
    const value = /** @type {T | undefined} */ (entry(table, id))
    assert(value !== undefined)
    return ok([value, []])
}

/**
 * A printed value with `f` applied, its names kept.
 *
 * @type {<A, R>(f: (a: A) => R) => (ra: Result<Printed<A>, readonly unknown[]>) => Result<Printed<R>, readonly unknown[]>}
 */
const map1 = f => mapOk(([a, uses]) => [f(a), uses])

/**
 * Combines two printed values with `f`, short-circuiting on the first
 * `error` — the shape every multi-operand node below needs, since a
 * `nanvm-lib` call takes several already-printed pieces at once and any one
 * of them may be the refusal — and keeping the names both spell.
 *
 * @type {<A, B, R>(f: (a: A, b: B) => R) => (ra: Result<Printed<A>, readonly unknown[]>, rb: Result<Printed<B>, readonly unknown[]>) => Result<Printed<R>, readonly unknown[]>}
 */
const map2 = f => (ra, rb) => okThen(([a, ua]) => mapOk(([b, ub]) => /** @type {const} */ ([f(a, b), uniqueUses([...ua, ...ub])]))(rb))(ra)

/** The same, for three. @type {<A, B, C, R>(f: (a: A, b: B, c: C) => R) => (ra: Result<Printed<A>, readonly unknown[]>, rb: Result<Printed<B>, readonly unknown[]>, rc: Result<Printed<C>, readonly unknown[]>) => Result<Printed<R>, readonly unknown[]>} */
const map3 = f => (ra, rb, rc) => map2((a, [b, c]) => f(a, b, c))(ra, map2((b, c) => [b, c])(rb, rc))

/** The same, for four. @type {<A, B, C, D, R>(f: (a: A, b: B, c: C, d: D) => R) => (ra: Result<Printed<A>, readonly unknown[]>, rb: Result<Printed<B>, readonly unknown[]>, rc: Result<Printed<C>, readonly unknown[]>, rd: Result<Printed<D>, readonly unknown[]>) => Result<Printed<R>, readonly unknown[]>} */
const map4 = f => (ra, rb, rc, rd) => map2((a, [b, c, d]) => f(a, b, c, d))(ra, map3((b, c, d) => [b, c, d])(rb, rc, rd))

/**
 * Printed values as one list, with every name any of them spells, or the
 * first refusal.
 *
 * @template T
 * @param {readonly Result<Printed<T>, readonly unknown[]>[]} list
 * @returns {Result<Printed<readonly T[]>, readonly unknown[]>}
 */
const all = list => mapOk((/** @type {readonly Printed<T>[]} */ items) =>
    /** @type {const} */ ([items.map(([v]) => v), uniqueUses(items.flatMap(([, uses]) => uses))]))(okList(list))

/**
 * A printed value whose own value is printed text with names of its own,
 * as that text with both sets of names: what a piece built through
 * {@link cat} over printed operands answers.
 *
 * @type {(r: Result<Printed<string | Printed<string>>, readonly unknown[]>) => Result<Printed<string>, readonly unknown[]>}
 */
const flat = mapOk(([v, uses]) => {
    const [text, own] = typeof v === 'string' ? code(v) : v
    return [text, uniqueUses([...uses, ...own])]
})

/**
 * Printed text, with no name spelled.
 *
 * @type {(text: string) => Result<Printed<string>, readonly unknown[]>}
 */
const plain = text => ok(code(text))

const op1 = lookup(op1Rust)

const op2 = lookup(op2Rust)

const op3 = lookup(op3Rust)

/**
 * A call of the `vm::unstable` helper `name` building the string `v`:
 * `name("…")` over a Rust string literal, or, for a string no `&str` can
 * hold — one with a lone surrogate — `name_utf16(&[…])` over its UTF-16 code
 * units. Every string has a spelling, so none is refused.
 *
 * @type {(s: _Context, name: string, v: string) => Printed<string>}
 */
const stringCall = (s, name, v) => {
    const r = stringLiteral(v)
    return r[0] === 'ok' ? cat([unstable(name), `(${s.tokens.string(r[1])})`]) : cat([unstable(`${name}_utf16`), `(${slice(s.tokens, utf16Units(v))})`])
}

/**
 * Fixed argument `k` of the function being called, read from the `args`
 * parameter of the closure {@link closure} prints: `nanvm-lib`'s
 * `Any::argument` reads one indexed value and returns `undefined` past
 * the end of a short call, as JavaScript binds a missing argument.
 * `Any::view_argument` is the same argument for a reader that only looks
 * at it: it is seen where the call holds it, and no reference is counted.
 *
 * @type {(s: _Context, k: number, lend?: boolean) => Printed<string>}
 */
const argRead = (s, k, lend = false) => cat([`Any::${lend ? 'view_argument' : 'argument'}(_args, `, s.tokens.number(`${k}`), ')'])

/** Slot `k` of the frame of the function being called: read as a value to keep, or lent to a reader that only looks at it.
 * @type {(s: _Context, k: number, lend?: boolean) => string} */
const frameSlot = (s, k, lend = false) => `_frame.item(${s.tokens.number(`${k}`)})${lend ? '' : '.to_any()'}`

/** Argument `k` seen where the call holds it: a `ViewAny`, which counts no reference.
 * @type {(s: _Context, k: number) => Printed<string>} */
const argView = (s, k) => cat(['Any::view_argument(_args, ', s.tokens.number(`${k}`), ')'])

/** Slot `k` of the frame, seen where the frame holds it. @type {(s: _Context, k: number) => Printed<string>} */
const frameView = (s, k) => code(`_frame.item(${s.tokens.number(`${k}`)})`)

/**
 * A bigint through an i64 literal where it fits, or its sign and words.
 *
 * @type {(s: _Context, v: bigint) => Printed<string>}
 */
const bigintExpr = (s, v) => {
    const r = i64Literal(v)
    return r[0] === 'ok' ? cat([unstable('bigint_any'), `(${s.tokens.number(r[1])})`]) : cat([unstable('bigint_any_words'), `(${s.tokens.literal(`${v < 0n}`)}, ${slice(s.tokens, u64WordItems(v))})`])
}

/**
 * A number, as the `Any` `f64_any` builds from its bits.
 *
 * @type {(s: _Context, v: number) => Printed<string>}
 */
const numberExpr = (s, v) => cat([unstable('f64_any'), `(${s.tokens.number(f64Bits(v))})`])

/** @type {(s: _Context, v: string | bigint) => number | undefined} */
const literalId = (s, v) => mapGet(/** @type {Literals} */ (s.literals), v)

/**
 * A string or bigint literal loaded from its constant, `LITERAL_n`: a
 * static the scope declares once, since the constant names no VM.
 *
 * @type {(s: _Context, v: string | bigint) => Printed<string>}
 */
const loadLiteral = (s, v) =>
    cat([vm(typeof v === 'string' ? 'String' : 'BigInt'), '::from_static', `(&LITERAL_${literalId(s, v)})`])

/**
 * A string as an object key: its constant where a scope declares its
 * literals, and the `vm::unstable` call that builds it for a bare
 * expression or binding, which has nowhere to declare a static.
 *
 * @type {(s: _Context, v: string) => Printed<string>}
 */
const stringKey = (s, v) => s.literals === undefined ? stringCall(s, 'string_key', v) : loadLiteral(s, v)

/** A string as a value, as {@link stringKey} is as a key. @type {(s: _Context, v: string) => Printed<string>} */
const stringAny = (s, v) => s.literals === undefined ? stringCall(s, 'string_any', v) : cat([loadLiteral(s, v), toAny])

/** A bigint as a value, as {@link stringAny} is for a string. @type {(s: _Context, v: bigint) => Printed<string>} */
const bigintAny = (s, v) => s.literals === undefined ? bigintExpr(s, v) : cat([loadLiteral(s, v), toAny])

/** @type {(s: _Context, v: null | boolean | number | string | bigint | undefined) => Printed<string>} */
const primitiveExpr = (s, v) => {
    if (v === undefined) { return undefinedAny }
    if (v === null) { return cat([vm('Nullish'), '::Null', toAny]) }
    switch (typeof v) {
        case 'boolean': { return cat([s.tokens.literal(`${v}`), toAny]) }
        case 'number': { return numberExpr(s, v) }
        case 'string': { return stringAny(s, v) }
        case 'bigint': { return bigintAny(s, v) }
        default: { throw ['not a primitive', v] }
    }
}

/** Stable local spelling by identity; underscore permits required unused values. @type {(s: _Context, id: BindingId) => string} */
const binding = (s, id) => /** @type {string} */ (mapGet(/** @type {_Names} */ (s.names).bindings, id))

/** @type {(s: _Context, target: LoopTarget) => string} */
const loopLabel = (s, target) => /** @type {string} */ (mapGet(/** @type {_Names} */ (s.names).loops, target))

/** A Rust block from target statement lines. @type {(parts: readonly string[]) => string} */
export const braced = parts => parts.length === 0 ? '{}' : parts.length === 1 ? `{ ${parts[0]} }` : `{
${parts.flatMap(p => p.split('\n')).map(p => `${indent}${p}`).join('\n')}
}`

/** The truth of a condition seen where it lives. @type {(value: string) => string} */
const truth = value => `${value}.to_boolean()`

/** Map's SameValueZero keys need a separate identity for IEEE negative zero. */
const negativeZero = {}

/** @type {(value: Value) => unknown} */
const valueKey = value => Object.is(value, -0) ? negativeZero : value

/** Read a child completed by the spelling stack. @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const expression = (s, v) => ok(/** @type {Printed<string>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[0], valueKey(v))))

/** @type {(s: _Context, id: BindingId) => BindingId} */
const originalBinding = (s, id) => s.ownership === undefined ? id : mapGet(s.ownership.aliases, id) ?? id

/** A completed child seen where it lives: the `ViewAny` its spelling carries, for a value that has one.
 * @type {(s: _Context, v: Value) => Printed<string> | undefined} */
const seen = (s, v) => /** @type {_Seen | undefined} */ (
    mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[0], valueKey(v)))?.[2]

/** A spelling that also carries the value seen where it lives. @type {(text: Printed<string>, view: Printed<string>) => _Seen} */
const withView = ([text, uses], view) => [text, uses, view]

/** The value a view is a copy of, where one is kept. @type {(view: Printed<string>) => _Seen} */
const kept = view => withView([`${view[0]}.to_any()`, view[1]], view)

/** Peel value-only regions without consuming the host stack. @type {(v: Value) => Value} */
const thunkValue = v => {
    let current = v
    while (current instanceof Array && current[0] === 'block' && current[1].statements.length === 0 && current[1].exit[0] === 'yield' && current[1].exit[1].length === 1) {
        current = current[1].exit[1][0]
    }
    return current
}

/** The local or slot a value is read from: the value itself, or the receiver of a chain of properties each
 * read by itself. @type {(v: Value) => BindingId | undefined} */
const rootOf = v => {
    let current = thunkValue(v)
    while (current instanceof Array && current[0] === '.' && current.length === 3) { current = thunkValue(current[1]) }
    return current instanceof Array && current[0] === 'ref' ? current[1] : undefined
}

/** Whether a value read from `id` is seen where it lives: a slot of the arguments or of the frame, a constant,
 * or a local that is a view or that nothing writes.
 * @type {(bindings: _Context['bindings'], kinds: _Names['kinds'], id: BindingId | undefined) => boolean} */
const seenFrom = (bindings, kinds, id) => {
    if (id === undefined) { return false }
    const supplied = bindings.find(([b]) => b === id)
    return supplied === undefined ? mapHas(kinds, id) : supplied[3] !== undefined
}

/** A local that binds a view and no value of its own.
 * @type {(s: _Context, id: BindingId) => boolean} */
const viewBinding = (s, id) => s.names !== undefined && mapGet(s.names.kinds, id) === 'view'

/** Unary `+` and `-` use function calls. @type {(tag: string, length: number) => boolean} */
const infix = (tag, length) => length === 3 && ['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'].includes(tag)

/** Whether Rust ends a statement at the end of the text: a block, as a constant with its descriptor is
 * spelled, and an `if`. A method call on one is parenthesized. @type {(s: _Context, text: string) => boolean} */
const blockLike = (s, text) => text.startsWith('{') || text.startsWith(`${s.tokens.keyword('if')} `)

/** A value of its own, seen while the operation that reads it runs. An infix operation or a block is
 * parenthesized, so that the view is of all of it: `x + y.view()` sees only the right operand.
 * @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const viewTarget = (s, v) => {
    const value = thunkValue(v)
    const operation = value instanceof Array && infix(value[0], value.length)
    return map1(text => `${operation || blockLike(s, text) ? `(${text})` : text}.view()`)(expression(s, v))
}

/** The slot of the frame or of the arguments a reference reads, seen where it is: nothing writes one while the
 * function runs.
 * @type {(s: _Context, v: Value) => Printed<string> | undefined} */
const lentSlot = (s, v) => v instanceof Array && v[0] === 'ref' ? s.bindings.find(([id]) => id === v[1])?.[2] : undefined

/** The `ViewAny` an operation reads: a slot and a local are seen in place. Other supplied bindings may be
 * arbitrary value expressions.
 * @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const inspectionOperand = (s, v) => {
    const lent = lentSlot(s, v)
    if (lent !== undefined) { return ok(lent) }
    if (v instanceof Array && v[0] === 'ref') {
        if (s.bindings.some(([id]) => id === v[1])) { return viewTarget(s, v) }
        const name = binding(s, originalBinding(s, v[1]))
        return plain(viewBinding(s, v[1]) ? name : `${name}.view()`)
    }
    const view = seen(s, v)
    return view === undefined ? viewTarget(s, v) : ok(view)
}

/** Both kinds of local, an immutable owner and a view, can be read in
 * place. A mutable slot holding an owned value has no entry in kinds.
 * @type {(s: _Context, v: Value) => boolean} */
const inPlace = (s, v) => v instanceof Array && (v[0] === 'ref'
    ? s.names !== undefined && mapHas(s.names.kinds, v[1])
    : seen(s, v) !== undefined)

/** An operand that is computed where it stands: what it runs can write a local slot.
 * @type {(v: unknown) => boolean} */
const computed = v => v instanceof Array && v[0] !== 'ref'

/** A key is a name, an index, or the conversion of a value, and is computed where that value is.
 * @type {(k: Key<Value>) => boolean} */
const computedKey = k => k instanceof Array && computed(k[1])

/** The `ViewAny` of an operand an operation only reads: a call of its callee and of each argument, a member
 * access of its receiver, `===` and `!==` of both operands. A slot of the frame or of the arguments is seen where
 * it is. An immutable local stays in place even before a computed operand. A mutable slot needs a
 * snapshot until it is `settled`, when no later operand of the operation can write it.
 * @type {(s: _Context, v: Value, settled: boolean) => Result<Printed<string>, readonly unknown[]>} */
const borrowedOperand = (s, v, settled) => settled || lentSlot(s, v) !== undefined || inPlace(s, v) ? inspectionOperand(s, v) : viewTarget(s, v)

/** Borrow only where at least one operand is a place. Two computed
 * values can move straight into the owned operation.
 * @type {(s: _Context, v: Value) => boolean} */
const placeOperand = (s, v) => s.native === true && v instanceof Array && (seen(s, v) !== undefined || v[0] === 'ref' && (!s.bindings.some(([id]) => id === v[1]) || lentSlot(s, v) !== undefined))

/** @type {typeof op1Rust} */
const unaryView = {
    '+': a => cat([`${a}.to_number()`, toAny]),
    '-': a => `core::ops::Neg::neg(${a})`,
    '~': a => `${a}.bitwise_not()`,
    Number: a => cat([`${a}.number_value()`, toAny]),
    BigInt: a => `${a}.bigint()`,
    String: a => cat([`${a}.string_value()`, toAny]),
}

/** @type {{readonly [name: string]: string | undefined}} */
const binaryView = {
    '**': 'pow', '>>>': 'unsigned_right_shift', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge',
}

/** A value that is `===` or `!==`. The two only look at their operands.
 * @type {(v: Value) => readonly [string, Value, Value] | undefined} */
const comparison = v => v instanceof Array && (v[0] === '===' || v[0] === '!==') ? v : undefined

/** Both operands of a comparison, seen. The left one is read before the right one is computed.
 * @type {(s: _Context, a: Value, b: Value) => readonly [Result<Printed<string>, readonly unknown[]>, Result<Printed<string>, readonly unknown[]>]} */
const comparedOperands = (s, a, b) => [borrowedOperand(s, a, !computed(b)), borrowedOperand(s, b, true)]

/** The condition of an `if` as a Rust `bool`. A comparison is one already, with no `Any` made of it; any other
 * value is asked for its truth where it is.
 * @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const condition = (s, v) => {
    const test = comparison(thunkValue(v))
    return test === undefined ? map1(truth)(inspectionOperand(s, v))
        : map2((a, b) => `${a}.${test[0] === '===' ? 'strict_eq' : 'strict_ne'}(${b})`)(...comparedOperands(s, test[1], test[2]))
}

/** Source text retained by a callable. @type {(s: _Context, text: string) => Printed<string>} */
const represented = (s, text) => s.native
    ? cat(['Some(', loadLiteral(s, text), ')'])
    : code(`Some(${s.tokens.string(unwrap(stringLiteral(text)))})`)

/** @type {(s: _Context, fn: PreparedFunction) => _StaticBindings | undefined} */
const staticCaptures = (s, fn) => s.moduleInit === true && s.names !== undefined ? mapGet(s.names.staticFunctions, fn) : undefined

/** A peer is supplied by the group on entry, so it occupies no frame slot.
 * @type {(fn: PreparedFunction, value: Value) => number} */
const peerIndex = (fn, value) => value instanceof Array && value[0] === 'ref' ? fn.group?.indexOf(value[1]) ?? -1 : -1

/** @type {(fn: PreparedFunction) => PreparedFunction['captures']} */
const frameCaptures = fn => fn.group === undefined ? fn.captures : fn.captures.filter(c => peerIndex(fn, c.value) < 0)

/** The constructor accepts the representation used for the function text. @type {(s: _Context) => Printed<string>} */
const staticFunction = s => cat([vm('Function'), s.native ? '::function_with_text' : '::static_function'])

/** @type {(mode: _BlockMode) => number} */
const blockKind = mode => mode === 'statement' ? 2 : mode === 'value' ? 3 : 4

/** @type {(property: boolean, member: boolean) => number} */
const stepKind = (property, member) => 5 + (property ? 1 : 0) + (member ? 2 : 0)

/** Block transfers use the targets already selected by preparation. @type {(s: _Context, b: Block | PreparedFunction, mode?: _BlockMode) => Printed<readonly string[]>} */
const completedBlock = (s, b, mode = 'statement') => /** @type {Printed<readonly string[]>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[Number(blockKind(mode))], b))

/** @type {(s: _Context, b: Block, mode?: _BlockMode) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const block = (s, b, mode) => ok(completedBlock(s, b, mode))

/** @type {(s: _Context, ref: _Descriptor) => string} */
const descriptorName = (s, ref) => `${ref.definition.kind.toUpperCase()}_${binding(s, ref.id).slice(2).toUpperCase()}`

/** @type {(s: _Context, ref: _Descriptor) => Printed<string>} */
const descriptorItem = (s, ref) => cat([vm('StaticAny'), `::${ref.definition.kind.toLowerCase()}(&${descriptorName(s, ref)})`])

/** @type {(v: _StaticValue) => v is _Descriptor} */
const isDescriptor = v => typeof v === 'object' && v !== null

/** Load a module constant by its descriptor or literal at the point of use.
 * @type {(s: _Context, v: _StaticValue) => Printed<string>} */
const loadStatic = (s, v) => isDescriptor(v)
    ? cat([vm(v.definition.kind), `::from_static(&${descriptorName(s, v)})`, toAny])
    : primitiveExpr(s, v)

/** The runtime, kept or seen: the module's binding, or the slot of a closure's frame that holds it.
 * @type {(s: _Context, borrow: boolean) => string} */
const runtimeExpr = (s, borrow) => typeof s.runtime === 'number'
    ? frameSlot(s, s.runtime, borrow)
    : `${s.runtime}.${borrow ? 'view' : 'clone'}()`

/** The linked built-in a task reads where it runs: the module's local, or a slot of its function's frame.
 * @type {(task: _Task) => StaticLink | undefined} */
const carriedLink = task => {
    const v = task.kind === 'value' ? task.value : null
    return v instanceof Array && isStatic(v) ? task.context.links?.find(link => link.id === v[0] && !link.direct) : undefined
}

/** Every function around a read of a linked built-in passes it down in its frame.
 * @type {(links: _Names['links'], carriers: readonly number[], link: StaticLink) => _Names['links']} */
const carrying = (links, carriers, link) => carriers.reduce((result, index) => {
    const items = mapGet(result, index) ?? []
    return items.includes(link) ? result : mapSet(result, index, [...items, link])
}, links)

/** The linked built-ins in a function's frame, after its captures and the runtime: those its body reads and
 * those the functions it makes carry. Found in the code that is written, as every other name is.
 * @type {(s: _Context, fn: PreparedFunction) => readonly StaticLink[]} */
const carried = (s, fn) => (s.names === undefined ? undefined : mapGet(s.names.links, fn.target.index)) ?? []

/** @type {(s: _Context, name: string) => string} */
const linkValue = (s, name) => {
    const slot = s.linkSlots?.find(([key]) => key === name)
    return slot === undefined ? `${name}.clone()` : frameSlot(s, slot[1])
}

/** @type {(s: _Context, v: _StaticValue) => Printed<string>} */
const staticItem = (s, v) => {
    if (isDescriptor(v)) { return descriptorItem(s, v) }
    const item = vm('StaticAny')
    if (v === undefined || v === null) {
        return cat([item, '::nullish(', vm('Nullish'), v === null ? '::Null)' : '::Undefined)'])
    }
    if (typeof v === 'boolean') { return cat([item, `::boolean(${s.tokens.literal(`${v}`)})`]) }
    if (typeof v === 'number') { return cat([item, `::number(f64::from_bits(${s.tokens.number(f64Bits(v))}))`]) }
    return cat([item, `::${typeof v === 'string' ? 'string' : 'bigint'}(&LITERAL_${literalId(s, v)})`])
}

/** One callable's explicit invocation environment. @type {(s: _Context, fn: PreparedFunction) => _Context} */
const closureContext = (s, fn) => {
    const captures = staticCaptures(s, fn)
    const slots = frameCaptures(fn)
    const held = s.runtime === null || captures !== undefined ? null : slots.length
    const bindings = [
        ...fn.parameters.map((id, i) => /** @type {const} */ ([id, argRead(s, i), argRead(s, i, true), argView(s, i)])),
        ...slots.map((c, i) => captures === undefined
            ? /** @type {const} */ ([c.binding, code(frameSlot(s, i)), code(frameSlot(s, i, true)), frameView(s, i)])
            : /** @type {const} */ ([c.binding, loadStatic(s, mapGet(captures, c.binding)), undefined,
                cat([vm('ViewAny'), '::constant(', staticItem(s, mapGet(captures, c.binding)), ')'])])),
        ...fn.captures.flatMap(c => {
            const i = peerIndex(fn, c.value)
            if (i < 0) { return [] }
            const value = captures === undefined
                ? cat([`_self.group_member(${s.tokens.number(`${i}`)})`, toAny])
                : loadStatic(s, mapGet(/** @type {_Names} */ (s.names).staticBindings, /** @type {readonly BindingId[]} */ (fn.group)[Number(i)]))
            return [/** @type {const} */ ([c.binding, value])]
        }),
        ...(fn.self === null ? [] : [/** @type {const} */ ([fn.self, cat([...(captures === undefined ? ['_self.keep()'] : [vm('Function'), '::from_static(_descriptor)']), toAny])])]),
    ]
    const linkSlots = carried(s, fn).map(({ local }, i) =>
        /** @type {const} */ ([local, slots.length + (held === null ? 0 : 1) + i]))
    return { ...s, moduleInit: false, runtime: held, bindings, captures, linkSlots, carriers: [...s.carriers ?? [], fn.target.index] }
}

/** @type {(s: _Context, st: Statement) => _Descriptor | undefined} */
const namedDescriptor = (s, st) => {
    if (!s.moduleInit || s.names === undefined || st[0] !== 'define') { return undefined }
    const ref = mapGet(s.names.staticBindings, st[1])
    return isDescriptor(ref) && ref.id === st[1] ? ref : undefined
}

/** @type {(s: _Context, fn: PreparedFunction, descriptor?: string) => Printed<string>} */
const functionBody = (s, fn, descriptor) => {
    // A shared prepared body can belong to distinct inline statics. Bind this occurrence's address.
    const self = descriptor === undefined || fn.self === null ? [] : [`${s.tokens.keyword('let')} _descriptor = &${descriptor};`]
    const rest = fn.rest === null ? [] : [`${s.tokens.keyword('let')} ${binding(s, fn.rest)}: Any = Any::rest(_args, ${s.tokens.number(`${fn.parameters.length}`)}).to_any();`]
    const [lines, uses] = completedBlock(s, fn, 'function')
    const dynamicFrame = staticCaptures(s, fn) === undefined && (frameCaptures(fn).length > 0 || s.runtime !== null || carried(s, fn).length > 0)
    const frame = dynamicFrame ? [`${s.tokens.keyword('let')} _frame = _self.frame();`] : []
    return [braced([...frame, ...self, ...rest, ...lines]), uses]
}

/** A local function item can refer to surrounding statics. Dynamic captures arrive in its explicit VM frame.
 * @type {(s: _Context, name: string, body: Printed<string>) => Printed<string>} */
const codePointer = (s, name, body) => cat([
    `{ ${s.tokens.keyword('fn')} ${name}(_self: `, vm('ViewFunction'), "<'_>, _args: ", vm('Values'),
    "<'_>) -> Any ", body, ` ${name} }`,
])

/** @type {(fn: PreparedFunction) => string} */
const codeName = fn => `fjs_${fn.target.index}${fn.target.member === undefined ? '' : `_${fn.target.member}`}`

/** @type {(s: _Context, id: string, expression: readonly (string | Printed<string>)[]) => Printed<string>} */
const nativeCode = (s, id, expression) => codePointer(s, builtInIdentifier(id), cat(['{ ', ...expression, ' }']))

/** @type {(s: _Context, fn: PreparedFunction, name: string) => Printed<string>} */
const functionDeclaration = (s, fn, name) => {
    const id = literalId(s, s.text(fn))
    return cat([`${s.tokens.keyword('static')} ${name}: `, vm('StaticFunction'),
        ' = StaticFunction { code: ', codePointer(s, codeName(fn), functionBody(s, fn, name)),
        `, length: ${s.tokens.number(`${lengthOf(fn)}`)}, text: Some(&LITERAL_${id}) };`])
}

/** @type {(s: _Context, fn: PreparedFunction) => Result<Printed<string>, readonly unknown[]>} */
const closure = (s, fn) => {
    if (staticCaptures(s, fn) !== undefined) {
        return ok(cat(['{ ', functionDeclaration(s, fn, 'VALUE'), ' ', vm('Function'), '::from_static(&VALUE)', toAny, ' }']))
    }
    const captured = fn.captures.map(c => expression(s, c.value))
    const values = [...captured, ...(s.runtime === null ? [] : [plain(runtimeExpr(s, false))]), ...carried(s, fn).map(link => plain(linkValue(s, link.local)))]
    return flat(map2((/** @type {readonly string[]} */ captures, /** @type {string} */ body) => cat([
        staticFunction(s), `(${body}, ${s.tokens.number(`${lengthOf(fn)}`)}, `,
        `[${captures.join(', ')}]`,
        ', ', represented(s, s.text(fn)), ')', toAny,
    ]))(all(values), ok(codePointer(s, codeName(fn), functionBody(s, fn)))))
}

/** Resolve helper presentation symbols without introducing graph inspection. @type {(text: string) => string} */
const helperText = text => chunksText(_resolve([text], [], []))

/** @type {(values: readonly (Value | readonly ['...', Value])[]) => boolean} */
const hasSpread = values => values.some(v => v instanceof Array && v[0] === '...')

/** An array's/call's prepared operands, each retained in its selected region. @type {(s: _Context, values: readonly (Value | readonly ['...', Value])[]) => Result<Printed<string>, readonly unknown[]>} */
const array = (s, values) => {
    if (hasSpread(values)) {
        return flat(map1((/** @type {readonly string[]} */ items) => cat([unstable('spread_array'), `([${items.join(', ')}])`]))(all(values.map(v =>
            v instanceof Array && v[0] === '...'
                ? flat(map1(x => cat([unstable('spread_item'), `(${x})`]))(expression(s, v[1])))
                : flat(map1(x => cat([unstable('value_item'), `(${x})`]))(expression(s, /** @type {Value} */ (v))))))))
    }
    return values.length === 0 ? ok(cat([vm('Array'), '::default()', toAny]))
        : flat(map1((/** @type {readonly string[]} */ items) => cat([`[${items.join(', ')}]`, toArray, toAny]))(all(values.map(v => expression(s, /** @type {Value} */ (v))))))
}

/** A primitive (including undefined) or a named descriptor contributes one static entry.
 * @type {(known: _StaticBindings, value: Item<Value>) => readonly _StaticValue[]} */
const staticEntry = (known, value) => {
    if (!(value instanceof Array)) { return [value] }
    return value[0] === 'ref' && mapHas(known, value[1]) ? [mapGet(known, value[1])] : []
}

/** Analyze immediate entries after any nested literal has been visited.
 * @type {(v: _ContainerLiteral, known: _StaticBindings, containers: _Names['containers'], functions: _Names['staticFunctions']) => _Container | null} */
const containerOf = (v, known, containers, functions) => {
    /** @type {(value: Item<Value>) => readonly _ContainerItem[]} */
    const item = value => {
        if (value instanceof Array && value[0] === 'function' && mapHas(functions, value[1])) {
            return [{ id: null, definition: { kind: 'Function', fn: value[1] } }]
        }
        const nested = mapGet(containers, value)
        return nested === undefined ? staticEntry(known, value) : [{ definition: nested, id: null }]
    }
    if (v[0] === 'array') {
        const items = v[1].flatMap(item)
        return items.length === v[1].length ? { kind: 'Array', items } : null
    }
    const entries = v[1]
    const fields = entries.flatMap(e => {
        if (e[0] !== ':' || typeof e[1] !== 'string') { return [] }
        const key = e[1]
        return item(e[2]).map(value => /** @type {const} */ ([key, value]))
    })
    return fields.length === entries.length ? { kind: 'Object', fields } : null
}

/** Emit a separate local static per inline occurrence. Keeping declarations side by side
 * bounds Rust expression depth even for deeply nested literal trees.
 * @type {(s: _Context, name: string, root: _Container) => Printed<string>} */
const containerDeclaration = (s, name, root) => {
    /** @type {Stack<readonly [string, _Container]>} */
    let pending = { top: [name, root], rest: null }
    /** @type {List<Printed<string>>} */
    let declarations = null
    let initializer = code('')
    let rootType = code('')
    let next = 0
    while (pending !== null) {
        /** @type {NonNullable<Stack<readonly [string, _Container]>>} */
        const { top: [local, container], rest } = pending
        pending = rest
        // Object.fromEntries retains the last value at the first position of each key.
        /** @type {readonly (readonly [string | null, _ContainerItem])[]} */
        const fields = container.kind === 'Array' ? container.items.map(v => /** @type {const} */ ([null, v]))
            : Object.entries(Object.fromEntries(container.fields))
        /** @type {List<Printed<string>>} */
        let items = null
        for (const [key, value] of fields) {
            let item
            if (typeof value === 'object' && value !== null && value.id === null) {
                const child = `ITEM_${next}`
                next += 1
                if (value.definition.kind === 'Function') {
                    declarations = { first: cat([functionDeclaration(s, value.definition.fn, child), ' ']), tail: declarations }
                } else { pending = { top: [child, value.definition], rest: pending } }
                item = cat([vm('StaticAny'), `::${value.definition.kind.toLowerCase()}(&${child})`])
            } else { item = staticItem(s, value) }
            const field = key === null ? item : cat([`(&LITERAL_${literalId(s, key)}, `, item, ')'])
            items = { first: cat([items === null ? '' : ', ', field]), tail: items }
        }
        // A constant holds its items, so its type says how many it has.
        const ty = vm(`Static${container.kind}`)
        const sized = cat([ty, `<${s.tokens.number(`${fields.length}`)}>`])
        const body = cat([ty, '::new([', ...listToArray(items).toReversed(), '])'])
        if (local === name) {
            initializer = body
            rootType = sized
        } else { declarations = { first: cat([`${s.tokens.keyword('static')} ${local}: `, sized, ' = ', body, '; ']), tail: declarations } }
    }
    return cat([`${s.tokens.keyword('static')} ${name}: `, rootType, ' = ',
        ...(declarations === null ? [initializer] : ['{ ', ...listToArray(declarations), initializer, ' }']), ';'])
}

/** @type {(s: _Context, entries: readonly Entry<Value>[]) => Result<Printed<string>, readonly unknown[]>} */
const object = (s, entries) => {
    if (entries.length === 0) { return ok(cat([vm('Object'), '::default()', toAny])) }
    const spread = entries.some(e => e[0] === '...' || typeof e[1] !== 'string')
    const members = entries.map(e => e[0] === '...'
        ? flat(map1(v => cat([unstable('spread_entries'), `(${v})`]))(expression(s, e[1])))
        : typeof e[1] === 'string'
            ? flat(map1(v => cat([spread ? unstable('property_item') : code(''), '(', stringKey(s, /** @type {string} */ (e[1])), `, ${v})`]))(expression(s, e[2])))
            : flat(map2((k, v) => cat([unstable('property_item'), `((${k}).to_string(), ${v})`]))(expression(s, e[1]), expression(s, e[2]))))
    return flat(map1((/** @type {readonly string[]} */ items) => spread
        ? cat([unstable('spread_object'), `([${items.join(', ')}])`])
        : cat([`[${items.join(', ')}]`, toObject, toAny]))(all(members)))
}

/** A scope can name its string constants. A standalone expression still takes an Any key.
 * @type {(s: _Context, method: string) => string} */
const propertyMethod = (s, method) => `${method}_${s.literals === undefined ? 'key' : 'index'}`

/** @type {(s: _Context, name: string) => Printed<string>} */
const propertyName = (s, name) => s.literals === undefined
    ? stringAny(s, name)
    : cat([vm('Index'), `::String(&LITERAL_${literalId(s, name)})`])

/** @type {(s: _Context, name: string) => Printed<string>} */
const runtimeProperty = (s, name) => cat([
    `${runtimeExpr(s, true)}.${propertyMethod(s, 'dot')}(`, propertyName(s, name), ').end()',
])

const isElement = isUintUpTo(0xffff_ffff)

/** Canonicalize only a precomputed property key. Both numeric zeros name
 * element zero. Other numbers outside the element range name a static string.
 * @type {(key: Key<Value>) => Key<Value>} */
const compiledKey = key => {
    const n = key instanceof Array ? thunkValue(key[1]) : key
    if (typeof n !== 'number') { return key }
    if (n === 0) { return 0 }
    return isElement(n) ? n : String(n)
}

/** A computed key runs Number in its own evaluation region, including when
 * an optional step delays that conversion.
 * @type {(s: _Context, operand: Key<Value>) => Result<Printed<string>, readonly unknown[]>} */
const key = (s, operand) => {
    if (s.literals === undefined) { return expression(s, operand) }
    const k = compiledKey(operand)
    if (typeof k === 'string') { return ok(propertyName(s, k)) }
    if (typeof k === 'number') { return ok(cat([vm('Index'), `::Element(${s.tokens.number(`${k}`)})`])) }
    return flat(map1(v => cat([vm('Index'), `::Number(${v}.number_value())`]))(inspectionOperand(s, k[1])))
}

/** A lazy demand reuses its callable. Other operands need a thunk. @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const thunk = (s, v) => {
    const value = thunkValue(v)
    return value instanceof Array && value[0] === 'demand' ? plain(binding(s, value[1])) : map1(text => `|| ${text}`)(expression(s, value))
}

/**
 * Whether a value is printed as a block that declares its static and reads
 * it, `{ static VALUE: …; … }`: a module's literal container, or a function
 * whose captures are static, where the writer names no static for it.
 * @type {(s: _Context, value: Value) => boolean}
 */
const inlineStatic = (s, value) => value instanceof Array && (
    (s.moduleInit === true && s.names !== undefined && mapHas(s.names.containers, value))
    || (value[0] === 'function' && staticCaptures(s, value[1]) !== undefined))

/** Preserve the operand tree under infix operators and method calls, including blocks and conditionals. @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const grouped = (s, v) => {
    const value = thunkValue(v)
    const needsGroup = (value instanceof Array && (value[0] === 'if' || value[0] === 'block' || value[0] === ',' || value[0] === 'Boolean' || value[0] === 'tryFold' || infix(value[0], value.length))) || inlineStatic(s, value)
    return map1(text => needsGroup ? `(${text})` : text)(expression(s, v))
}

/** @type {(s: _Context, k: Key<Value>) => Result<Printed<string>, readonly unknown[]>} */
const keyThunk = (s, k) => map1(text => `|| ${text}`)(key(s, k))

/** @type {(s: _Context, values: readonly (Value | readonly ['...', Value])[]) => Result<Printed<string>, readonly unknown[]>} */
const argumentThunk = (s, values) => map1(text => `|| ${text}`)(array(s, values))

/** Member/call continuation spelling follows its already resolved chain scope. @type {(s: _Context, step: Step<Value> | undefined, property: boolean, member: boolean) => Result<Printed<string>, readonly unknown[]>} */
const steps = (s, step, property, member) => ok(/** @type {Printed<string>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[Number(stepKind(property, member))], step)))

/** @typedef {Exclude<Step<Value>, readonly ['|.', ...unknown[]]>} _MemberCall */
/** @param {unknown} key
 * @param {Step<Value> | undefined} step
 * @returns {step is _MemberCall}
 */
const knownCall = (key, step) => step !== undefined && step[0] !== '|.' && isAllowedCall(key)

/** @type {(key: string) => Printed<string>} */
const descriptor = key => cat(['&', vm('member_functions'), `::${snakeCase(key).toUpperCase()}`])

/** @type {(s: _Context, method: string, receiver: Value, key: string) => Result<Printed<string>, readonly unknown[]>} */
const knownReceiver = (s, method, receiver, key) =>
    map2((v, d) => `${v}.${method}(${d})`)(borrowedOperand(s, receiver, method === 'known_member_present'), ok(descriptor(key)))

/** Keep temporary owners in the closure until the member returns. A later
 * computation can overwrite a slot, so use the same snapshots as a direct call.
 * @type {(s: _Context, method: string, items: readonly Item<Value>[], known: boolean, prefix: string) => Result<Printed<string>, readonly unknown[]>} */
const memberCall = (s, method, items, known, prefix) => {
    const spread = hasSpread(items)
    const values = /** @type {readonly Value[]} */ (items)
    if (s.native && !spread) {
        const last = values.findLastIndex(computed)
        const args = all(values.map((v, i) => borrowedOperand(s, v, i >= last)))
        return flat(map1((/** @type {readonly string[]} */ args) => cat([`.${method}_with(${prefix}|call| call(`, vm('Values'), `::new(&[${args.join(', ')}])))`]))(args))
    }
    const thunk = known && !spread
        ? map1((/** @type {readonly string[]} */ args) => `|| [${args.join(', ')}]`)(all(values.map(v => expression(s, v))))
        : argumentThunk(s, items)
    return map1(args => `.${method}(${prefix}${args})`)(thunk)
}

/** @type {(s: _Context, step: _MemberCall, property: boolean) => Result<Printed<string>, readonly unknown[]>} */
const knownStep = (s, step, property) => {
    const terminal = step[0] === '|!()' || step[0] === '|()' && property
    const method = terminal ? 'end_call' : step[0] === '|()' ? 'call' : 'option_call'
    return map2((call, rest) => call + rest)(memberCall(s, method, step[1], true, ''), terminal ? plain('') : steps(s, step[2], false, false))
}

/** An immutable object's own literal key wins before runtime member dispatch.
 * @type {(s: _Context, n: Operator<Value>) => readonly Item<Value>[] | undefined} */
const ownCallArgs = (s, n) => {
    if (s.captures === undefined || n[0] !== '.' || typeof n[2] !== 'string') { return undefined }
    const step = /** @type {Step<Value> | undefined} */ (n[3])
    if (step?.length !== 2 || (step[0] !== '|()' && step[0] !== '|!()')) { return undefined }
    const [ref] = staticEntry(s.captures, n[1])
    return isDescriptor(ref) && ref.definition.kind === 'Object' && ref.definition.fields.some(([key]) => key === n[2]) ? step[1] : undefined
}

/** The target's runtime operation spelling; no placement or graph walk occurs here. @type {(s: _Context, n: Operator<Value>) => Result<_Seen, readonly unknown[]>} */
const operation = (s, n) => {
    const tag = n[0]
    if (isStatic([tag])) {
        const link = s.links?.find(link => link.id === tag)
        if (link !== undefined) {
            return ok(code(link.direct ? `${link.local}()` : linkValue(s, link.local)))
        }
        if (s.runtime !== null) {
            const read = s.native
                ? cat([unstable('static_read_keys'), `(${runtimeExpr(s, true)}, `, stringKey(s, 'static'), ', ', stringKey(s, tag), ')'])
                : cat([unstable('static_read'), `(${runtimeExpr(s, true)}, ${s.tokens.string(unwrap(stringLiteral(tag)))})`])
            return ok(read)
        }
        if (tag !== 'Object.entries' && tag !== 'String.fromCharCode' && tag !== 'Math.trunc' && tag !== 'Math.floor' && tag !== 'Math.abs' && tag !== 'Math.sqrt' && tag !== 'Math.ceil' && tag !== 'Math.imul' && tag !== 'Math.max' && tag !== 'Math.min' && tag !== 'Math.clz32') { return error(['a static function read with no runtime in scope; the core may not use what it defines', tag]) }
        if (tag === 'String.fromCharCode') {
            return ok(cat([staticFunction(s), '(', nativeCode(s, tag, [vm('String'), '::from_char_code(_args).to_any()']), ', 1, [], ', represented(s, staticText(tag)), ')', toAny]))
        }
        if (tag === 'Math.trunc' || tag === 'Math.floor' || tag === 'Math.abs' || tag === 'Math.sqrt' || tag === 'Math.ceil' || tag === 'Math.clz32') {
            const method = tag.slice(5)
            return ok(cat([staticFunction(s), '(', nativeCode(s, tag, [argView(s, 0), `.to_number().${method}().to_any()`]), ', 1, [], ', represented(s, staticText(tag)), ')', toAny]))
        }
        if (tag === 'Math.imul') {
            return ok(cat([staticFunction(s), '(', nativeCode(s, tag, [argView(s, 0), '.to_number().imul(', argView(s, 1), '.to_number()).to_any()']), ', 2, [], ', represented(s, staticText(tag)), ')', toAny]))
        }
        if (tag === 'Math.max' || tag === 'Math.min') {
            const method = tag.slice(5)
            const initial = tag === 'Math.min' ? 'INFINITY' : 'NEG_INFINITY'
            return ok(cat([staticFunction(s), '(', nativeCode(s, tag, ['_args.iter().fold(', vm('Number'), `::from(f64::${initial}), |current, value| current.${method}(value.to_number())).to_any()`]), ', 2, [], ', represented(s, staticText(tag)), ')', toAny]))
        }
        return ok(cat([staticFunction(s), '(', nativeCode(s, tag, ['Any::entries(', argRead(s, 0), ')']), ', ', s.tokens.number('1'), ', [], ', represented(s, staticText('Object.entries')), ')', toAny]))
    }
    if (isHelper([tag])) {
        // the arity and the text are the helper table's; only the native
        // body is this writer's own
        const id = /** @type {import('../../edag/types.ts').HelperId} */ (tag)
        // the empty reference map is NaNVM's own, a new map wherever
        // the node is established, under the text the writer gives it
        if (id === 'refMap') {
            return ok(cat([unstable(s.native ? 'ref_map_with_text' : 'ref_map'), '(', represented(s, helperText(_helperText(id)('helper'))), ')']))
        }
        if (id === 'structEq') {
            if (s.runtime === null) { return error(['structEq requires the common runtime', tag]) }
            // Each helper has its own identity and source text, and captures the shared body.
            return ok(cat([
                staticFunction(s), '(', nativeCode(s, id, ['_self.frame().view(0).call_args(_args)']),
                ', ', s.tokens.number('2'), ', [', runtimeProperty(s, id), ']',
                ', ', represented(s, helperText(_helperText(id)('helper'))), ')', toAny,
            ]))
        }
        const length = helperLength(id)
        const args = generate(length - 1, k => argView(s, k + 1))
        const native = id === 'entry' ? [argView(s, 0), '.entry(', argView(s, 1), ').to_any()']
            : id === 'hasEntry' ? [argView(s, 0), '.has_entry(', argView(s, 1), ').to_any()']
            : [argView(s, 0), '.known_dot(', descriptor(id), ').end_call_with(|call| call(', vm('Values'), '::new(&[', ...args.flatMap((x, k) => k === 0 ? [x] : [', ', x]), '])))']
        return ok(cat([staticFunction(s), '(', nativeCode(s, id, native), ', ', s.tokens.number(`${length}`), ', [], ', represented(s, helperText(_helperText(id)('helper'))), ')', toAny]))
    }
    switch (tag) {
        case 'array': { return array(s, n[1]) }
        case 'object': { return object(s, n[1]) }
        case '()': {
            // A later expression can reassign a local slot. Snapshot the callee and earlier
            // arguments before evaluating it so each reference observes the original value.
            const lastExpression = n[2].findLastIndex(computed)
            const callee = borrowedOperand(s, n[1], lastExpression < 0)
            if (!hasSpread(n[2])) {
                const args = all(n[2].map((v, i) => borrowedOperand(s, /** @type {Value} */ (v), i >= lastExpression)))
                return flat(map2((fn, /** @type {readonly string[]} */ items) => cat([`${fn}.call_args(`, vm('Values'), `::new(&[${items.join(', ')}]))`]))(callee, args))
            }
            return map2((fn, args) => `${fn}.call(${args})`)(callee, array(s, n[2]))
        }
        case 'memberPresent': {
            if (isAllowedCall(n[2])) {
                return knownReceiver(s, 'known_member_present', n[1], n[2])
            }
            if (s.runtime === null) { return error(['a member presence query with no runtime in scope; the core may not use what it defines', n]) }
            return map2((v, k) => `${v}.${propertyMethod(s, 'member_present')}(${k}, ${runtimeExpr(s, true)})`)(borrowedOperand(s, n[1], !computedKey(n[2])), key(s, n[2]))
        }
        case '.': case '?.': case '?.()': {
            const step = /** @type {Step<Value> | undefined} */ (n[3])
            if (tag !== '?.()' && step !== undefined && knownCall(n[2], step)) {
                const open = knownReceiver(s, tag === '.' ? 'known_dot' : 'option_known_dot', n[1], /** @type {string} */ (n[2]))
                return map2((start, rest) => `${start}${rest}`)(open, knownStep(s, step, tag === '.'))
            }
            // A property read by itself of a value seen where it lives is seen there too.
            const view = tag === '.' && step === undefined && s.literals !== undefined ? seen(s, n[1]) : undefined
            if (view !== undefined) {
                return mapOk(kept)(map2((v, k) => `${v}.dot(${k})`)(ok(view), key(s, /** @type {Key<Value>} */ (n[2]))))
            }
            // The chain holds its receiver until it ends. A local is read in place where nothing the
            // chain runs can write it: a key that is at hand, and no step after the read.
            const receiver = borrowedOperand(s, n[1], step === undefined && tag !== '?.()' && !computedKey(n[2]))
            const open = tag === '.' ? map2((v, k) => `${v}.${propertyMethod(s, 'dot')}(${k})`)(receiver, key(s, /** @type {Key<Value>} */ (n[2])))
                : tag === '?.' ? map2((v, k) => `${v}.${propertyMethod(s, 'option_dot')}(${k})`)(receiver, keyThunk(s, /** @type {Key<Value>} */ (n[2])))
                : map2((v, args) => `Any::option_call(${v}, ${args})`)(expression(s, n[1]), argumentThunk(s, /** @type {readonly (Value | readonly ['...', Value])[]} */ (n[2])))
            const args = ownCallArgs(s, n)
            if (args !== undefined) {
                return map2((start, call) => start + call)(open, memberCall(s, 'end_call_native', args, false, ''))
            }
            return map2((start, rest) => `${start}${rest}`)(open, steps(s, step, tag === '.', tag !== '?.()'))
        }
        case 'instanceof': { return flat(map1(v => cat([`${v}.instanceof_(`, vm('Constructor'), `::${n[2]})`]))(inspectionOperand(s, n[1]))) }
        case 'tryFold': {
            if (s.runtime === null) { return error(['a tryFold operator with no runtime in scope', n]) }
            const [, step, complete, source, initial] = n
            return flat(map1(args => cat([
                '{ ', s.tokens.keyword('let'), ' (fold_args, fold_body) = (', args,
                ', ', runtimeProperty(s, 'tryFold'), '); ',
                'fold_body.view().call(fold_args) }',
            ]))(array(s, [step, complete, source, initial])))
        }
        case 'in': {
            return flat(map1(v => cat([`${v}.in_(&`, stringKey(s, n[1]), ')']))(borrowedOperand(s, n[2], true)))
        }
        // Boolean is the shared `!!value` body. The tuple evaluates its
        // operand before lookup, with both outside the new bindings' scope.
        case 'Boolean': {
            if (s.runtime === null) { return error(['a Boolean operator with no runtime in scope; the core may not use what it defines', n]) }
            return flat(map1(v => cat(['{ ', s.tokens.keyword('let'), ' (boolean_value, boolean_body) = (', v,
                ', ', runtimeProperty(s, 'Boolean'), '); ',
                'boolean_body.view().call([boolean_value]', toArray, toAny, ') }']))(expression(s, n[1])))
        }
        case ',': {
            const values = n[1]
            return values.length === 0 ? ok(undefinedAny)
                : map2((/** @type {readonly string[]} */ before, /** @type {string} */ last) => `{ ${before.map(text => `${s.tokens.keyword('let')} _: Any = ${text}; `).join('')}${last} }`)(all(values.slice(0, -1).map(v => expression(s, v))), expression(s, values[Number(values.length - 1)]))
        }
        default: {
            const lazy = tag === '&&' || tag === '||' || tag === '??' || tag === '?:'
            const unary = entry(unaryView, tag)
            if (n.length === 2 && unary !== undefined && placeOperand(s, n[1])) {
                return flat(map1(unary)(inspectionOperand(s, n[1])))
            }
            const method = entry(binaryView, tag)
            if (n.length === 3 && (infix(tag, 3) || method !== undefined) && (placeOperand(s, n[1]) || placeOperand(s, n[2]))) {
                const [left, right] = comparedOperands(s, n[1], n[2])
                return method === undefined
                    ? flat(map3((fn, a, b) => fn(a, b))(op2(tag), left, right))
                    : map2((a, b) => `${a}.${method}(${b})`)(left, right)
            }
            const group = infix(tag, n.length) || tag === 'String'
            const eager = (/** @type {Value} */ v) => group ? grouped(s, v) : expression(s, v)
            const rest = (/** @type {Value} */ v) => lazy ? thunk(s, v) : eager(v)
            return flat(n.length === 2 ? map2((fn, v) => fn(v))(op1(tag), tag === 'typeof' || tag === '!' ? inspectionOperand(s, n[1]) : eager(n[1]))
                : n.length === 3 ? map3((fn, a, b) => fn(a, b))(op2(tag), ...(comparison(n) === undefined ? /** @type {const} */ ([eager(n[1]), rest(n[2])]) : comparedOperands(s, n[1], n[2])))
                    : map4((fn, a, b, c) => fn(a, b, c))(op3(tag), expression(s, n[1]), rest(n[2]), rest(n[3])))
        }
    }
}

/** Immediate value spelling reads only its already completed children. @type {(s: _Context, v: Value) => Result<_Seen, readonly unknown[]>} */
const expressionReady = (s, v) => {
    if (!(v instanceof Array)) { return ok(primitiveExpr(s, v)) }
    const container = s.moduleInit ? mapGet(/** @type {_Names} */ (s.names).containers, v) : undefined
    if (container !== undefined) {
        return ok(cat(['{ ', containerDeclaration(s, 'VALUE', container), ' ', vm(container.kind), '::from_static(&VALUE)', toAny, ' }']))
    }
    switch (v[0]) {
        case 'ref': {
            const found = s.bindings.find(([id]) => id === v[1])
            if (found !== undefined) { return ok(found[3] === undefined ? found[1] : withView(found[1], found[3])) }
            const id = originalBinding(s, v[1])
            const name = binding(s, id)
            if (viewBinding(s, v[1])) { return ok(kept(code(name))) }
            const move = s.moveLocal === id || s.takes !== undefined && mapHas(s.takes, id)
                || s.owner !== undefined && s.ownership !== undefined && mapGet(s.ownership.moves, id) === s.owner
            const text = code(`${name}${move ? '' : '.clone()'}`)
            return ok(s.names !== undefined && mapGet(s.names.kinds, v[1]) === 'place' ? withView(text, code(`${name}.view()`)) : text)
        }
        case 'demand': { return plain(`${binding(s, v[1])}()`) }
        case 'function': { return closure(s, v[1]) }
        case 'block': {
            const b = v[1]
            if (b.statements.length === 0 && b.exit[0] === 'throw') {
                return map1(throwValue)(expression(s, b.exit[1]))
            }
            return b.statements.length === 0 && b.exit[0] === 'yield' && b.exit[1].length === 1
                ? expression(s, b.exit[1][0])
                : map1(parts => braced(parts))(block(s, b, 'value'))
        }
        case 'if': {
            return flat(map3((/** @type {string} */ test, /** @type {readonly string[]} */ yes, /** @type {readonly string[]} */ no) =>
                `${s.tokens.keyword('if')} ${test} ${braced(yes)} ${s.tokens.keyword('else')} ${braced(no)}`)(
                condition(s, v[1]), block(s, v[2], 'value'), block(s, v[3], 'value')))
        }
        default: { return operation(s, v) }
    }
}

/** @type {(s: _Context, step: Step<Value> | undefined, property: boolean, member: boolean) => Result<Printed<string>, readonly unknown[]>} */
const stepsReady = (s, step, property, member) => {
    if (step === undefined) { return plain('.end()') }
    if (step[0] === '|.') {
        if (knownCall(step[1], step[2])) {
            return flat(map1(rest => cat(['.known_dot(', descriptor(/** @type {string} */ (step[1])), ')', rest]))(knownStep(s, step[2], false)))
        }
        return map2((k, rest) => `.${propertyMethod(s, 'dot')}(${k})${rest}`)(keyThunk(s, step[1]), steps(s, step[2], false, true))
    }
    if (member && s.runtime === null) { return error(['a member call with no runtime in scope; the core may not use what it defines', step]) }
    const terminal = step[0] === '|!()' || (step[0] === '|()' && property)
    const method = terminal ? 'end_call' : step[0] === '|()' ? 'call' : 'option_call'
    const call = member ? memberCall(s, method, step[1], false, `${runtimeExpr(s, true)}, `)
        : map1(args => `.${method}(${args})`)(argumentThunk(s, step[1]))
    return map2((call, rest) => call + rest)(call, terminal ? plain('') : steps(s, step[2], false, false))
}

/** Borrowed trait objects keep memo dependency diamonds out of closure types. @type {(s: _Context, m: Memo) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const memo = (s, m) => map1((/** @type {readonly string[]} */ body) => [
    `${s.tokens.keyword('let')} ${binding(s, m.valueSlot)} = std::cell::RefCell::new(None::<Any>);`,
    `${s.tokens.keyword('let')} ${binding(s, m.binding)}: &${s.tokens.keyword('dyn')} Fn() -> Any = &|| -> Any ${braced([
        `${s.tokens.keyword('if')} ${s.tokens.keyword('let')} Some(value) = ${binding(s, m.valueSlot)}.borrow().as_ref() { ${s.tokens.keyword('return')} value.clone(); }`,
        `${s.tokens.keyword('let')} value: Any = ${braced(body)};`,
        `*${binding(s, m.valueSlot)}.borrow_mut() = Some(value.clone());`,
        'value',
    ])};`,
])(block(s, m.initializer, 'value'))

/** A group member is always introduced by a required definition.
 * @type {(st: Statement) => PreparedFunction | null} */
const definedMember = st => st[0] === 'define' && st[2] instanceof Array && st[2][0] === 'function' && st[2][1].group !== undefined
    ? st[2][1] : null

/** The local a statement stores whole, where the statements before it in the list declare that local.
 * @type {(statements: readonly Statement[], i: number) => BindingId | undefined} */
const stored = (statements, i) => {
    const st = statements[Number(i)]
    const value = st[0] === 'define' || st[0] === 'slot' || st[0] === 'write' ? st[2] : st[0] === 'while' ? st[1].initial : undefined
    return value instanceof Array && value[0] === 'ref'
        && statements.slice(0, i).some(d => (d[0] === 'define' || d[0] === 'slot') && d[1] === value[1]) ? value[1] : undefined
}

/** A statement takes the local it stores when nothing else reads that local:
 * the two share one statement list, so no loop repeats the read without the
 * declaration. Module locals have `moduleOwnership`.
 * @type {(s: _Context, statements: readonly Statement[], i: number) => _Context} */
const taking = (s, statements, i) => {
    if (s.names === undefined || s.moduleInit) { return s }
    const local = stored(statements, i)
    return local !== undefined && mapGet(s.names.reads, local) === 1 ? { ...s, moveLocal: local } : s
}

/** @type {(s: _Context, statements: readonly Statement[]) => readonly _Task[]} */
const statementTasks = (s, statements) => statements.map((statement, i) => {
    const context = taking(s, statements, i)
    const member = definedMember(statement)
    const ids = member?.group
    if (ids === undefined || statement[1] !== ids[0]) { return { kind: 'statement', context, statement } }
    const members = statements.slice(i, i + ids.length).map(st => /** @type {PreparedFunction} */ (definedMember(st)))
    return { kind: 'statement', context, statement, members }
})

/** One allocation carries every entry and its shared capture frame.
 * @type {(s: _Context, groupName: string, members: readonly PreparedFunction[]) => Result<Printed<string>, readonly unknown[]>} */
const groupDeclaration = (s, groupName, members) => {
    const frame = frameCaptures(members[0]).map(c => expression(s, c.value))
    const held = [...frame, ...(s.runtime === null ? [] : [plain(runtimeExpr(s, false))]), ...carried(s, members[0]).map(link => plain(linkValue(s, link.local)))]
    const entries = members.map(fn => cat([vm('GroupEntry'), ' { code: ', codePointer(s, codeName(fn), functionBody(s, fn)),
        `, length: ${s.tokens.number(`${lengthOf(fn)}`)}, text: Some(${s.tokens.string(unwrap(stringLiteral(s.text(fn))))}) }`]))
    return flat(map1((/** @type {readonly string[]} */ slots) => cat([
        `${s.tokens.keyword('let')} ${groupName} = `, vm('Function'), '::function_group(',
        `[${slots.join(', ')}]`,
        ', [', ...entries.flatMap((item, i) => [i === 0 ? '' : ', ', item]), ']);',
    ]))(all(held)))
}

/** Fold a straight-line read/compute/write of the private loop slot. An eager
 * operator can read the old value twice before the assignment. Operands with
 * their own evaluation regions keep the ordinary snapshot spelling.
 * @type {(w: While, native?: boolean) => Value | undefined} */
const loopUpdate = (w, native) => {
    const { statements, exit } = w.body
    const [read, compute, write] = statements
    if (statements.length !== 3 || exit[0] !== 'yield' || exit[1].length !== 0
        || read?.[0] !== 'define' || compute?.[0] !== 'define' || write?.[0] !== 'write') { return undefined }
    const source = read[2]
    const value = compute[2]
    const result = write[2]
    if (!(source instanceof Array) || source[0] !== 'ref' || source[1] !== w.slot
        || !(result instanceof Array) || result[0] !== 'ref' || result[1] !== compute[1]
        || write[1] !== w.slot || !(value instanceof Array)) { return undefined }
    /** @type {(v: Value) => boolean} */
    const snapshot = v => v instanceof Array && v[0] === 'ref' && v[1] === read[1]
    switch (value[0]) {
        case '()': {
            return snapshot(value[1]) && value[2].every(arg => !(arg instanceof Array))
                ? ['()', source, value[2]] : undefined
        }
        case '+': case '-': case '*': case '/': case '%': case '&': case '|': case '^': case '<<': case '>>': {
            if (value.length === 2) { return snapshot(value[1]) ? [value[0], source] : undefined }
            if (native && snapshot(value[1]) && snapshot(value[2])) { return [value[0], source, source] }
            if (snapshot(value[1]) && !(value[2] instanceof Array)) { return [value[0], source, value[2]] }
            return snapshot(value[2]) && !(value[1] instanceof Array) ? [value[0], value[1], source] : undefined
        }
        default: { return undefined }
    }
}

/** A prepared instruction has exactly one Rust spelling. @type {(s: _Context, st: Statement) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const statement = (s, st) => ok(/** @type {Printed<readonly string[]>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[1], st)))

/** A statement loop and a terminal loop share their lexical target and body. @type {(s: _Context, loop: readonly ['loop', LoopTarget, Block]) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const loopText = (s, loop) => map1(parts => [`'${loopLabel(s, loop[1])}: ${s.tokens.keyword('loop')} ${braced(parts)}`])(block(s, loop[2]))

/** One binding spelling for compiler temporaries and corpus-supplied names. @type {(tokens: _Tokens, name: string, mutable: boolean, value: Result<Printed<string>, readonly unknown[]>) => Result<Printed<string>, readonly unknown[]>} */
const declaration = (tokens, name, mutable, value) => map1(text => `${tokens.keyword('let')} ${mutable ? `${tokens.keyword('mut')} ` : ''}${name}: Any = ${text};`)(value)

/** The view of a value the names pass found to be seen where it lives. @type {(s: _Context, v: Value) => Printed<string>} */
const viewOf = (s, v) => {
    const view = seen(s, v)
    assert(view !== undefined)
    return view
}

/** Recognize only `isArray(a) ? a : [...a]` with three reads of the same binding.
 * @type {(value: Value) => BindingId | undefined} */
const destructureSource = value => {
    if (!(value instanceof Array) || value[0] !== 'if') { return undefined }
    const test = value[1]
    if (!(test instanceof Array) || test[0] !== 'instanceof' || test[2] !== 'Array') { return undefined }
    const input = test[1]
    if (!(input instanceof Array) || input[0] !== 'ref') { return undefined }
    const yes = thunkValue(['block', value[2]])
    const no = thunkValue(['block', value[3]])
    const item = no instanceof Array && no[0] === 'array' && no[1].length === 1 ? no[1][0] : undefined
    return yes instanceof Array && yes[0] === 'ref' && yes[1] === input[1]
        && item instanceof Array && item[0] === '...' && item[1] instanceof Array && item[1][0] === 'ref' && item[1][1] === input[1]
        ? input[1] : undefined
}

/** A local that is a view of `value`. @type {(s: _Context, id: BindingId, mutable: boolean, value: Value) => Printed<readonly string[]>} */
const viewDeclaration = (s, id, mutable, value) => {
    const input = destructureSource(value)
    if (input !== undefined) {
        const source = s.bindings.find(([b]) => b === input)?.[3] ?? unwrap(inspectionOperand(s, ['ref', input]))
        const name = binding(s, id)
        const [text, uses] = cat([`${s.tokens.keyword('let')} ${name} = `, unstable('destructure'), '(', source, ');'])
        return [[text, `${s.tokens.keyword('let')} ${name} = ${name}.view();`], uses]
    }
    const source = value instanceof Array && value[0] === 'ref' && seen(s, value) === undefined
        ? code(`${binding(s, value[1])}.view()`) : viewOf(s, value)
    const [text, uses] = cat([`${s.tokens.keyword('let')} ${mutable ? `${s.tokens.keyword('mut')} ` : ''}${binding(s, id)}: `, vm('ViewAny'), "<'_> = ", source, ';'])
    return [[text], uses]
}

/** @type {(s: _Context, st: Statement, dependencies: readonly _Task[], members?: readonly PreparedFunction[]) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const statementReady = (s, st, dependencies, members) => {
    if (st[0] === 'define' && s.ownership !== undefined && mapHas(s.ownership.aliases, st[1])) { return ok(code([])) }
    const ref = namedDescriptor(s, st)
    if (ref !== undefined) {
        const name = descriptorName(s, ref)
        const decl = ref.definition.kind === 'Function' ? functionDeclaration(s, ref.definition.fn, name) : containerDeclaration(s, name, ref.definition)
        return map2((item, local) => [item, local])(ok(decl),
            declaration(s.tokens, binding(s, ref.id), false, ok(loadStatic(s, ref))))
    }
    const member = definedMember(st)
    if (member?.group !== undefined && st[0] === 'define') {
        const name = `_group${binding(s, member.group[0])}`
        const index = member.group.indexOf(st[1])
        const local = declaration(s.tokens, binding(s, st[1]), false, ok(cat([`${name}.group_member(${s.tokens.number(`${index}`)})`, toAny])))
        return members === undefined ? map1(value => [value])(local)
            : map2((decl, value) => [decl, value])(groupDeclaration(s, name, members), local)
    }
    switch (st[0]) {
        case 'define': case 'slot': {
            const mutable = st[0] === 'slot' && st[3]
            return viewBinding(s, st[1]) ? ok(viewDeclaration(s, st[1], mutable, st[2]))
                : map1(text => [text])(declaration(s.tokens, binding(s, st[1]), mutable, expression(s, st[2])))
        }
        case 'write': {
            if (viewBinding(s, st[1])) {
                const [view, uses] = viewOf(s, st[2])
                return ok([[`${binding(s, st[1])} = ${view};`], uses])
            }
            return map1(text => [`${binding(s, st[1])} = ${text};`])(expression(s, st[2]))
        }
        case 'memo': { return memo(s, st[1]) }
        case 'block': { return map1(parts => [braced(parts)])(block(s, st[1])) }
        case 'if': { return map3((test, yes, no) => [`${s.tokens.keyword('if')} ${test} ${braced(yes)}${no.length === 0 ? '' : ` ${s.tokens.keyword('else')} ${braced(no)}`}`])(condition(s, st[1]), block(s, st[2]), block(s, st[3])) }
        case 'loop': { return loopText(s, st) }
        // `'while'`, the one statement left: `children` refuses any other
        default: {
            const w = /** @type {While} */ (st[1])
            const [, guard, update] = dependencies
            assert(guard.kind === 'value')
            // A slot that is a view is one for the whole loop, and so is what the loop leaves in it.
            if (viewBinding(s, w.slot)) {
                const [first, firstUses] = viewDeclaration(s, w.slot, w.mutable, w.initial)
                const [last, lastUses] = cat([`${s.tokens.keyword('let')} ${binding(s, w.result)}: `, vm('ViewAny'), `<'_> = ${binding(s, w.slot)};`])
                return map3((_, condition, body) => [
                    ...first,
                    `'${loopLabel(s, w.target)}: ${s.tokens.keyword('while')} ${truth(condition)} ${braced(body)}`,
                    last,
                ])(ok(/** @type {Printed<string>} */ (['', [...firstUses, ...lastUses]])), inspectionOperand(s, guard.value), block(s, w.body))
            }
            return map3((initial, condition, body) => [
                `${s.tokens.keyword('let')} ${w.mutable ? `${s.tokens.keyword('mut')} ` : ''}${binding(s, w.slot)}: Any = ${initial};`,
                `'${loopLabel(s, w.target)}: ${s.tokens.keyword('while')} ${truth(condition)} ${braced(body)}`,
                `${s.tokens.keyword('let')} ${binding(s, w.result)}: Any = ${binding(s, w.slot)};`,
            ])(expression(s, w.initial), inspectionOperand(s, guard.value), update.kind === 'value'
                ? map1(value => [`${binding(s, w.slot)} = ${value};`])(expression(s, update.value))
                : block(s, w.body))
        }
    }
}

/** Final value regions share one lexical Rust block; resolved names need no nested braces. @type {(b: Block) => Block} */
const flattened = b => {
    let current = b
    /** @type {FunctionTarget | null} */
    let target = null
    /** @type {List<readonly Statement[]>} */
    let groups = null
    while (true) {
        groups = { first: current.statements, tail: groups }
        const exit = current.exit
        if (exit[0] === 'return') { target = exit[1] }
        const value = exit[0] === 'return' ? exit[2] : exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : undefined
        if (value instanceof Array && value[0] === 'block') {
            current = value[1]
            continue
        }
        return {
            statements: listToArray(groups).toReversed().flat(),
            exit: target !== null && exit[0] === 'yield' && exit[1].length === 1 ? ['return', target, exit[1][0]] : exit,
        }
    }
}

/** A comparison or typeof guard may inspect the slot in place when its snapshot is the only
 * declaration and the comparison's other operand is a literal string.
 * @type {(condition: Value) => Value} */
const loopCondition = condition => {
    if (!(condition instanceof Array) || condition[0] !== 'block') { return condition }
    const { statements, exit } = flattened(condition[1])
    const read = statements[0]
    const test = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : undefined
    if (statements.length !== 1 || read?.[0] !== 'define' || !(read[2] instanceof Array) || read[2][0] !== 'ref'
        || !(test instanceof Array)) { return condition }
    switch (test[0]) {
        case '===': case '!==': case '<': case '<=': case '>': case '>=': {
            if (test[1] instanceof Array && test[1][0] === 'ref' && test[1][1] === read[1] && !(test[2] instanceof Array)) {
                return [test[0], read[2], test[2]]
            }
            break
        }
        default: { return condition }
    }
    if ((test[0] !== '===' && test[0] !== '!==') || typeof test[2] !== 'string') { return condition }
    const operand = test[1]
    return operand instanceof Array && operand[0] === 'typeof' && operand[1] instanceof Array
        && operand[1][0] === 'ref' && operand[1][1] === read[1] ? [test[0], ['typeof', read[2]], test[2]] : condition
}

/** One value spelling request in a selected invocation context. @type {(context: _Context, value: Value) => _Task} */
const valueTask = (context, value) => ({ kind: 'value', context, value })

/** What the condition of an `if` reads: the operands of a comparison, or the value it asks for its truth.
 * @type {(s: _Context, v: Value) => readonly _Task[]} */
const conditionTasks = (s, v) => {
    const test = comparison(thunkValue(v))
    return test === undefined ? [valueTask(s, v)] : [valueTask(s, test[1]), valueTask(s, test[2])]
}

/** Name collection visits every key. Once a scope has its literal table, only
 * the operand of a computed key needs a value expression.
 * @type {(s: _Context, k: Key<Value>) => readonly _Task[]} */
const keyTasks = (s, operand) => {
    const k = s.native ? compiledKey(operand) : operand
    if (s.literals === undefined) { return [valueTask(s, k)] }
    return k instanceof Array ? [valueTask(s, k[1])] : []
}

/** One region spelling request, retaining its transfer context. @type {(context: _Context, b: Block, mode?: _BlockMode) => _Task} */
const blockTask = (context, b, mode = 'statement') => ({ kind: 'block', context, block: b, mode })

/** @type {(context: _Context, loop: readonly ['loop', LoopTarget, Block]) => readonly _Task[]} */
const loopTasks = (context, loop) => [blockTask({ ...context, moduleInit: false }, loop[2])]

/** @type {(context: _Context, step: Step<Value> | undefined, property: boolean, member: boolean) => _Task} */
const stepTask = (context, step, property, member) => ({ kind: 'steps', context, step, property, member })

/** @type {(context: _Context, values: readonly (Value | readonly ['...', Value])[]) => readonly _Task[]} */
const itemTasks = (context, values) => values.map(v => valueTask(context, v instanceof Array && v[0] === '...' ? v[1] : /** @type {Value} */ (v)))

/** A demanded memo already supplies a callable, rather than a thunk body. @type {(context: _Context, v: Value) => readonly _Task[]} */
const thunkTasks = (context, v) => {
    const value = thunkValue(v)
    return value instanceof Array && value[0] === 'demand' ? [] : [valueTask(context, value)]
}

/** @type {(s: _Context, step: _MemberCall, property: boolean) => readonly _Task[]} */
const knownTasks = (s, step, property) => {
    return [...itemTasks(s, step[1]), ...(step[0] === '|!()' || step[0] === '|()' && property ? [] : [stepTask(s, step[2], false, false)])]
}

/** Immediate requests keep continuations on the explicit work stack. @type {(context: _Context, n: Operator<Value>) => readonly _Task[]} */
const operationTasks = (context, n) => {
    if (n.length === 1) { return [] }
    switch (n[0]) {
        case 'array': { return itemTasks(context, n[1]) }
        case 'object': { return n[1].flatMap(e => e[0] === '...' ? [valueTask(context, e[1])] : [valueTask(context, e[1]), valueTask(context, e[2])]) }
        case '()': { return [valueTask(context, n[1]), ...itemTasks(context, n[2])] }
        case 'memberPresent': { return [valueTask(context, n[1]), ...(isAllowedCall(n[2]) ? [] : keyTasks(context, n[2]))] }
        case '.': case '?.': {
            const step = /** @type {Step<Value> | undefined} */ (n[3])
            if (step !== undefined && knownCall(n[2], step)) { return [valueTask(context, n[1]), ...knownTasks(context, step, n[0] === '.')] }
            const args = ownCallArgs(context, n)
            return [valueTask(context, n[1]), ...keyTasks(context, n[2]), ...(args === undefined
                ? [stepTask(context, /** @type {Step<Value> | undefined} */ (n[3]), n[0] === '.', true)] : itemTasks(context, args))]
        }
        case '?.()': { return [valueTask(context, n[1]), ...itemTasks(context, n[2]), stepTask(context, /** @type {Step<Value> | undefined} */ (n[3]), false, false)] }
        case 'instanceof': { return [valueTask(context, n[1])] }
        case 'in': { return [valueTask(context, n[2])] }
        case 'tryFold': { return [valueTask(context, n[1]), valueTask(context, n[2]), valueTask(context, n[3]), valueTask(context, n[4])] }
        case ',': { return n[1].map(v => valueTask(context, v)) }
        case '&&': case '||': case '??': { return [valueTask(context, n[1]), ...thunkTasks(context, n[2])] }
        case '?:': { return [valueTask(context, n[1]), ...thunkTasks(context, n[2]), ...thunkTasks(context, n[3])] }
        default: { return n.length === 2 ? [valueTask(context, n[1])] : [valueTask(context, n[1]), valueTask(context, n[2])] }
    }
}

/** The same block may use different argument or capture slots in two functions.
 * @type {(s: _Context, fn: PreparedFunction) => _Task} */
const functionTask = (s, fn) => ({ kind: 'block', context: closureContext(s, fn), block: fn.body, callable: fn, mode: 'function' })

/** Compile only the bodies owned by this literal. A named reference already has its declaration.
 * @type {(s: _Context, root: _Definition) => readonly _Task[]} */
const definitionTasks = (s, root) => {
    /** @type {List<_Task>} */
    let tasks = null
    /** @type {Stack<_Definition>} */
    let pending = { top: root, rest: null }
    while (pending !== null) {
        /** @type {NonNullable<Stack<_Definition>>} */
        const { top, rest } = pending
        pending = rest
        if (top.kind === 'Function') {
            const fn = top.fn
            tasks = { first: functionTask(s, fn), tail: tasks }
        } else {
            const items = top.kind === 'Array' ? top.items : top.fields.map(([, value]) => value)
            for (const value of items) {
                if (typeof value === 'object' && value !== null && value.id === null) {
                    pending = { top: value.definition, rest: pending }
                }
            }
        }
    }
    return listToArray(tasks)
}

/** Every dependency is target spelling, with no binding or placement decisions. @type {(task: _Task) => readonly _Task[]} */
const children = task => {
    const s = task.context
    switch (task.kind) {
        case 'value': {
            const v = task.value
            if (!(v instanceof Array)) { return [] }
            const container = s.moduleInit && s.names !== undefined ? mapGet(s.names.containers, v) : undefined
            if (container !== undefined) { return definitionTasks(s, container) }
            switch (v[0]) {
                case 'ref': case 'demand': { return [] }
                case 'function': { return [...v[1].captures.map(c => valueTask(s, c.value)), functionTask(s, v[1])] }
                case 'block': {
                    const b = v[1]
                    if (b.statements.length === 0 && b.exit[0] === 'throw') { return [valueTask(s, b.exit[1])] }
                    return b.statements.length === 0 && b.exit[0] === 'yield' && b.exit[1].length === 1
                        ? [valueTask(s, b.exit[1][0])] : [blockTask(s, b, 'value')]
                }
                case 'if': { return [...conditionTasks(s, v[1]), blockTask(s, v[2], 'value'), blockTask(s, v[3], 'value')] }
                default: { return operationTasks(s, v) }
            }
        }
        case 'block': {
            const region = flattened(task.block)
            const last = region.statements.at(-1)
            const local = last?.[0] === 'while' ? last[1].result : last?.[0] === 'define' ? last[1] : undefined
            /** What a block declares lives as long as the block, one level inside what declares the block. @type {_Context} */
            const inner = { ...s, depth: (s.depth ?? 0) + 1 }
            const final = local === undefined ? inner : { ...inner, moveLocal: local }
            const exit = region.exit
            const end = exit[0] === 'yield' ? task.block === s.tupleRoot ? exit[1].map(v => valueTask(inner, v)) : exit[1].length === 0 ? [] : [valueTask(exit[1][0] instanceof Array && exit[1][0][0] === 'ref' ? final : inner, exit[1][0])]
                : exit[0] === 'return' ? [valueTask(exit[2] instanceof Array && exit[2][0] === 'ref' ? final : inner, exit[2])]
                    : exit[0] === 'throw' ? [valueTask(inner, exit[1])] : exit[0] === 'loop' ? loopTasks(inner, exit) : []
            return [...statementTasks(inner, region.statements), ...end]
        }
        case 'statement': {
            const st = task.statement
            const ref = namedDescriptor(s, st)
            if (ref !== undefined) { return definitionTasks(s, ref.definition) }
            if (definedMember(st) !== null) {
                if (task.members === undefined) { return [] }
                return [...frameCaptures(task.members[0]).map(c => valueTask(s, c.value)), ...task.members.map(fn => functionTask(s, fn))]
            }
            switch (st[0]) {
                case 'define': case 'slot': case 'write': { return [valueTask({ ...s, owner: st }, st[2])] }
                case 'memo': { return [blockTask({ ...s, moduleInit: false }, st[1].initializer, 'value')] }
                case 'block': { return [blockTask(s, st[1])] }
                case 'if': { return [...conditionTasks(s, st[1]), blockTask(s, st[2]), blockTask(s, st[3])] }
                case 'loop': { return loopTasks(s, st) }
                case 'while': {
                    const repeated = { ...s, moduleInit: false }
                    const update = loopUpdate(st[1], s.native)
                    return [valueTask(repeated, st[1].initial), valueTask(repeated, loopCondition(st[1].condition)), update === undefined
                        ? blockTask(repeated, st[1].body) : valueTask({ ...repeated, moveLocal: st[1].slot }, update)]
                }
                default: { throw ['not a statement', st] }
            }
        }
        // `'steps'`, the one kind left: every task is built in this module
        default: {
            const step = task.step
            if (step === undefined) { return [] }
            if (step[0] === '|.') {
                return step[2] !== undefined && knownCall(step[1], step[2]) ? knownTasks(s, step[2], false) : [...keyTasks(s, step[1]), stepTask(s, step[2], false, true)]
            }
            if (task.member && s.runtime === null) { return [] }
            const terminal = step[0] === '|!()' || (step[0] === '|()' && task.property)
            return [...itemTasks(s, step[1]), ...(terminal ? [] : [stepTask(s, step[2], false, false)])]
        }
    }
}

/** How many locals one part of a module initializer declares at most. @type {number} */
const partSize = 64

/**
 * One part: the items its `define`s declare, and a call of `module_part` with the closure that declares
 * their locals. A `define` spells its local last; what it spells before that is the static of a named
 * descriptor, an item, which is in scope for the whole initializer wherever it is written, the closure
 * included. The closure returns the locals no statement of the part takes, and the initializer declares
 * them again from that. The last local is always one of them, so the tuple is never empty.
 *
 * @type {(s: _Context, part: readonly _Define[]) => Printed<readonly string[]>}
 */
const partOf = (s, part) => {
    const texts = part.map(([, text]) => text)
    if (part.length < 2) { return code(texts.flat()) }
    const { moves } = assertNotNullish(s.ownership)
    const kept = `(${part.flatMap(([[, id]]) => part.some(([st]) => st === mapGet(moves, id)) ? [] : [binding(s, id)]).join(', ')},)`
    const [call, uses] = cat([`${s.tokens.keyword('let')} ${kept} = `, unstable('module_part'),
        `(|| ${braced([...texts.map(text => assertNotNullish(text.at(-1))), kept])});`])
    return [[...texts.flatMap(text => text.slice(0, -1)), call], uses]
}

/**
 * Whether a statement spells a `return`: a throw that ends a block of statements leaves the scope the Rust
 * way. In a closure it would leave the closure instead, and with a value that is not the closure's. The
 * body of a function is a function of its own and is not looked into.
 *
 * @type {(s: _Context, st: Statement) => boolean}
 */
const leaves = (s, st) => {
    /** @type {Stack<_Task>} */
    let pending = { top: { kind: 'statement', context: s, statement: st }, rest: null }
    while (pending !== null) {
        /** @type {NonNullable<Stack<_Task>>} */
        const { top, rest } = pending
        if (top.kind === 'block' && top.mode === 'statement' && flattened(top.block).exit[0] === 'throw') { return true }
        pending = pushAll(top.kind === 'block' && top.callable !== undefined ? [] : children(top), rest)
    }
    return false
}

/**
 * The statements of a module initializer, cut into parts.
 *
 * Every module-level local lives to the end of the initializer. As one function it grows with the program,
 * and the Rust compiler's time for a function grows faster than the function: the compiler compiled by
 * itself has 5,281 such locals, and most of its build went into that one function. A part is a closure
 * that `module_part` runs as a function of its own. It declares its locals as before, captures what it
 * reads of earlier ones, and hands back what later statements read.
 *
 * Only a `define` goes into a part. A group, a slot, a memo or a control statement stays in the
 * initializer and ends the part before it, and so does a `define` that {@link leaves}. A statement that
 * spells nothing, an alias, is in no part.
 *
 * @type {(s: _Context, statements: readonly Statement[], texts: readonly (readonly string[])[]) => Printed<readonly string[]>}
 */
const parted = (s, statements, texts) => {
    const spelled = statements.flatMap((st, i) => texts[Number(i)].length === 0 ? [] : [/** @type {const} */ ([st, texts[Number(i)]])])
    /** @type {List<Printed<readonly string[]>>} */
    let result = null
    let start = 0
    for (let i = 0; i <= spelled.length; i += 1) {
        const st = spelled.at(i)?.[0]
        const open = st !== undefined && st[0] === 'define' && definedMember(st) === null && !leaves(s, st)
        if (open && i - start < partSize) { continue }
        // Every statement from `start` on was open.
        result = { first: partOf(s, /** @type {readonly _Define[]} */ (spelled.slice(start, i))), tail: result }
        if (!open && st !== undefined) { result = { first: code(spelled[Number(i)][1]), tail: result } }
        start = open ? i : i + 1
    }
    const printed = listToArray(result).toReversed()
    return [printed.flatMap(([lines]) => lines), uniqueUses(printed.flatMap(([, uses]) => uses))]
}

/** @type {(s: _Context, b: Block, mode: _BlockMode) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const blockReady = (s, b, mode) => {
    const region = flattened(b)
    const exit = region.exit
    /** @type {Result<Printed<readonly string[]>, readonly unknown[]>} */
    const end = exit[0] === 'yield'
        ? b === s.tupleRoot ? map1(parts => [`(${parts.join(', ')},)`])(all(exit[1].map(v => expression(s, v))))
            : exit[1].length === 0 ? ok(code([])) : map1(text => [text])(expression(s, exit[1][0]))
        : exit[0] === 'loop' ? loopText(s, exit)
            : exit[0] === 'continue' || exit[0] === 'break' ? ok(code([`${s.tokens.keyword(exit[0])} '${loopLabel(s, exit[1])};`]))
                : exit[0] === 'throw' ? map1(text => [mode === 'statement' ? `${s.tokens.keyword('return')} ${throwValue(text)};` : throwValue(text)])(expression(s, exit[1]))
                    : map1(text => [mode === 'function' ? text : `${s.tokens.keyword('return')} ${text};`])(expression(s, exit[2]))
    const statements = all(region.statements.map(st => statement(s, st)))
    const split = b === s.parts && region.statements.length > partSize
    /** @type {Result<Printed<readonly string[]>, readonly unknown[]>} */
    const lines = split ? mapOk((/** @type {Printed<readonly (readonly string[])[]>} */ [texts, uses]) => {
        const [parts, own] = parted(s, region.statements, texts)
        return /** @type {const} */ ([parts, uniqueUses([...uses, ...own])])
    })(statements) : map1((/** @type {readonly (readonly string[])[]} */ texts) => texts.flat())(statements)
    return map2((/** @type {readonly string[]} */ parts, /** @type {readonly string[]} */ last) => [...parts, ...last])(lines, end)
}

/** A small fixed cache separates the spelling modes for the same child identity. @type {(task: _Task) => number} */
const taskKind = task => task.kind === 'value' ? 0 : task.kind === 'statement' ? 1
    : task.kind === 'block' ? blockKind(task.mode) : stepKind(task.property, task.member)

/** @type {(task: _Task) => unknown} */
const taskInput = task => task.kind === 'value' ? valueKey(task.value) : task.kind === 'block' ? task.callable ?? task.block : task.kind === 'statement' ? task.statement : task.step

/** Render one completed frame using only local child lookups. @type {(task: _Task, dependencies: readonly _Task[], values: readonly _Output[]) => Result<_Output, readonly unknown[]>} */
const completed = (task, dependencies, values) => {
    const ready = generate(9, kind => fromEntries(dependencies.flatMap((child, i) => taskKind(child) === kind ? [/** @type {const} */ ([taskInput(child), values[Number(i)]])] : [])))
    const s = { ...task.context, ready }
    switch (task.kind) {
        case 'value': { return expressionReady(s, task.value) }
        case 'block': { return blockReady(s, task.block, task.mode) }
        case 'statement': { return statementReady(s, task.statement, dependencies, task.members) }
        // `'steps'`, the one kind left: every task is built in this module
        default: { return stepsReady(s, task.step, task.property, task.member) }
    }
}

/** @type {(fn: PreparedFunction) => readonly BindingId[]} */
const invocationBindings = fn => [...fn.parameters, ...[fn.rest, fn.self].flatMap(id => id === null ? [] : [id]), ...fn.captures.map(c => c.binding)]

/** Identities in one instruction, including hidden storage and invocation names. @type {(task: _Task) => readonly BindingId[]} */
const instructionBindings = task => {
    if (task.kind === 'value') {
        const value = task.value
        if (!(value instanceof Array)) { return [] }
        if (value[0] === 'ref' || value[0] === 'demand') { return [value[1]] }
        return value[0] === 'function' ? invocationBindings(value[1]) : []
    }
    if (task.kind !== 'statement') { return [] }
    const st = task.statement
    if (task.members !== undefined) {
        return [.../** @type {readonly BindingId[]} */ (task.members[0].group), ...task.members.flatMap(invocationBindings)]
    }
    switch (st[0]) {
        case 'define': case 'slot': case 'write': { return [st[1]] }
        case 'memo': { return [st[1].binding, st[1].valueSlot, st[1].doneSlot] }
        case 'while': { return [st[1].slot, st[1].result] }
        default: { return [] }
    }
}

/** @type {(task: _Task) => readonly LoopTarget[]} */
const instructionLoops = task => {
    if (task.kind === 'statement') {
        const st = task.statement
        return st[0] === 'loop' ? [st[1]] : st[0] === 'while' ? [st[1].target] : []
    }
    if (task.kind !== 'block') { return [] }
    const exit = flattened(task.block).exit
    return exit[0] === 'continue' || exit[0] === 'break' || exit[0] === 'loop' ? [exit[1]] : []
}

/** Debug indices keep familiar spellings; targets of equal index never alias. A binding is its own index. @type {<T>(ids: readonly T[], prefix: string, indexOf: (id: T) => number) => PersistentMap<T, string>} */
const identityNames = (ids, prefix, indexOf) => {
    const first = fromEntries(ids.toReversed().map(id => [indexOf(id), id]))
    return fromEntries(ids.map((id, ordinal) => {
        const index = indexOf(id)
        const safe = Number.isSafeInteger(index) && index >= 0
        const base = safe ? `${prefix}${index}` : `${prefix}v${ordinal}`
        return [id, safe && mapGet(first, index) !== id ? `${base}_${ordinal}` : base]
    }))
}

/** @type {(id: BindingId) => number} */
const bindingIndex = id => id

/** @type {(target: LoopTarget) => number} */
const targetIndex = ({ index }) => index

/**
 * VM literals one instruction loads from a constant, including names
 * introduced by the Rust backend. In a scope a callable's text and a static's
 * name are constants; a value printed outside one passes them as `&str`.
 *
 * @type {(task: _Task) => readonly (string | bigint)[]}
 */
const instructionLiterals = task => {
    if (task.kind !== 'value') { return [] }
    const v = task.value
    if (typeof v === 'string' || typeof v === 'bigint') { return [v] }
    if (!(v instanceof Array)) { return [] }
    const tag = v[0]
    const { native, runtime, text } = task.context
    if (tag === 'function') { return native ? [text(v[1])] : [] }
    if (isStatic(v)) { return task.context.links !== undefined || !native ? [] : runtime === null ? [staticText(v[0])] : ['static', tag] }
    if (isHelper(v)) {
        const represented = native ? [helperText(_helperText(v[0])('helper'))] : []
        return tag === 'structEq' ? [tag, ...represented] : represented
    }
    if (tag === 'Boolean' || tag === 'tryFold') { return [tag] }
    return tag === 'in' ? [v[1]] : []
}

/** A function reads the runtime or a linked built-in from its frame, and a nested function may need its
 * enclosing function to pass either on to it.
 * @type {(s: _Context, fn: PreparedFunction) => boolean} */
const bodyNeedsRuntime = (s, fn) => {
    /** @type {Stack<_Task>} */
    let pending = { top: blockTask(s, fn.body), rest: null }
    while (pending !== null) {
        /** @type {NonNullable<Stack<_Task>>} */
        const { top, rest } = pending
        if (carriedLink(top) !== undefined) { return true }
        if (s.runtime !== null) {
            if (top.kind === 'steps' && top.member && top.step !== undefined && top.step[0] !== '|.') { return true }
            if (top.kind === 'value' && top.value instanceof Array) {
                const v = top.value
                if ((s.links === undefined && isStatic(v)) || v[0] === 'structEq' || v[0] === 'Boolean' || v[0] === 'memberPresent' && !isAllowedCall(v[2]) || v[0] === 'tryFold') { return true }
            }
        }
        pending = pushAll(children(top), rest)
    }
    return false
}

/** Every captured slot must be expressible as static data, and the body may not
 * depend on a runtime argument supplied at module initialization.
 * @type {(s: _Context, known: _StaticBindings, fn: PreparedFunction) => _StaticBindings | null} */
const constantCaptures = (s, known, fn) => {
    const slots = frameCaptures(fn)
    const captures = fromEntries(slots.flatMap(({ binding, value }) =>
        staticEntry(known, value).map(item => /** @type {const} */ ([binding, item]))))
    return size(captures) === slots.length && !bodyNeedsRuntime({ ...s, captures }, fn) ? captures : null
}

/** List reads consumed by a call or calculation, including calls inside
 * a larger expression. A nested statement can write a slot, so give up
 * on the whole expression there. Only an operation that consumes its
 * inputs may count them: a property read can carry the borrow onward.
 * @type {(s: _Context, value: Value) => readonly BindingId[] | undefined} */
const consumedReads = (s, value) => {
    /** @type {Stack<_Task>} */
    let pending = { top: valueTask(s, value), rest: null }
    /** @type {List<BindingId>} */
    let reads = null
    while (pending !== null) {
        /** @type {NonNullable<Stack<_Task>>} */
        const { top, rest } = pending
        if (top.kind === 'block' && (top.block.statements.length !== 0 || top.block.exit[0] === 'loop')) { return undefined }
        if (top.kind === 'block' && top.callable !== undefined) { pending = rest; continue }
        const inputs = children(top)
        if (top.kind === 'value' && top.value instanceof Array) {
            const v = top.value
            if (comparison(v) !== undefined || v[0] === '()' && !hasSpread(v[2]) || infix(v[0], v.length) || entry(binaryView, v[0]) !== undefined || v.length === 2 && entry(unaryView, v[0]) !== undefined) {
                for (const input of inputs) {
                    if (input.kind === 'value' && input.value instanceof Array && input.value[0] === 'ref') {
                        reads = { first: input.value[1], tail: reads }
                    }
                }
            }
        }
        pending = pushAll(inputs, rest)
    }
    return listToArray(reads)
}

/** Only follow positions that store the value itself. Stop at computations,
 * branches and callable bodies, which can borrow or repeat their inputs.
 * @type {(value: Value, remaining: _Names['reads']) => PersistentMap<BindingId, boolean>} */
const lastUses = (value, remaining) => {
    /** @type {Stack<Value>} */
    let pending = { top: value, rest: null }
    /** @type {PersistentMap<BindingId, boolean>} */
    let takes = empty
    while (pending !== null) {
        /** @type {NonNullable<Stack<Value>>} */
        const { top, rest } = pending
        pending = rest
        if (!(top instanceof Array)) { continue }
        switch (top[0]) {
            case 'ref': {
                if (mapGet(remaining, top[1]) === 1) { takes = mapSet(takes, top[1], true) }
                break
            }
            case 'array': { pending = pushAll(top[1].map(item => item instanceof Array && item[0] === '...' ? item[1] : /** @type {Value} */ (item)), rest); break }
            case 'object': { pending = pushAll(top[1].map(e => e[0] === '...' ? e[1] : e[2]), rest); break }
            case 'function': { pending = pushAll(frameCaptures(top[1]).map(c => c.value), rest); break }
            default: { break }
        }
    }
    return takes
}

/** A move must share a statement list with the declaration. Start with all
 * reads, even in nested regions. Discount only earlier reads consumed by
 * completed operations. A saved view or a second use in the same expression
 * therefore keeps the owner alive. A rest parameter is owned by its function.
 * @type {(task: _Task) => readonly _Task[]} */
const spellingChildren = task => {
    const tasks = children(task)
    const s = task.context
    if (task.kind !== 'block' || s.moduleInit || !s.native) { return tasks }
    const { reads, kinds } = assertNotNullish(s.names)
    const rest = task.callable?.rest
    /** @type {_Names['reads']} */
    let remaining = rest === null || rest === undefined ? empty : mapSet(empty, rest, mapGet(reads, rest) ?? 0)
    /** @type {List<_Task>} */
    let result = null
    for (const child of tasks) {
        const st = child.kind === 'statement' ? child.statement : undefined
        const value = st?.[0] === 'define' ? st[2] : child.kind === 'value' ? child.value : undefined
        if (value === undefined) { result = { first: child, tail: result }; continue }
        const takes = lastUses(value, remaining)
        if (st?.[0] === 'define') {
            for (const id of consumedReads(s, value) ?? []) {
                const count = mapGet(remaining, id)
                if (count !== undefined) { remaining = mapSet(remaining, id, count - 1) }
            }
            if (mapGet(kinds, st[1]) === 'place') { remaining = mapSet(remaining, st[1], mapGet(reads, st[1]) ?? 0) }
        }
        result = { first: { ...child, context: { ...child.context, takes } }, tail: result }
    }
    return listToArray(result).toReversed()
}

/** The walk owns depth; each suspended frame holds only its immediate children. @type {(task: _Task) => Result<_Output, readonly unknown[]>} */
const spellingWalk = walk({
    enter: (/** @type {_Task} */ task) => {
        const dependencies = spellingChildren(task)
        return dependencies.length === 0 ? completed(task, [], []) : ['push', { task, children: dependencies, index: 0, values: null }, dependencies[0]]
    },
    resume: (/** @type {_Frame} */ frame, /** @type {_Output} */ value) => {
        const tail = entry(frame, 'values')
        assert(tail !== undefined)
        const values = /** @type {const} */ ({ first: value, tail })
        const index = frame.index + 1
        return index === frame.children.length
            ? completed(frame.task, frame.children, listToArray(values).toReversed())
            : ['push', { ...frame, index, values }, frame.children[Number(index)]]
    },
})

/** The destructured view can escape the read that created it. If the only write
 * ends this iteration, even derived views are dead before the slot changes.
 * Follow only branches, never a nested loop or function.
 * @type {(statements: readonly Statement[], i: number, id: BindingId, slot: BindingId) => boolean} */
const destructuredBeforeContinue = (statements, i, id, slot) => {
    const next = statements.at(i + 1)
    const last = statements.at(-1)
    if (next?.[0] !== 'define' || destructureSource(next[2]) !== id || last?.[0] !== 'if') { return false }
    /** @type {Stack<Block>} */
    let paths = pushAll([last[2], last[3]], null)
    while (paths !== null) {
        /** @type {NonNullable<Stack<Block>>} */
        const { top, rest } = paths
        const end = top.statements.at(-1)
        if (end?.[0] === 'write' && end[1] === slot && top.exit[0] === 'continue') { return true }
        paths = end?.[0] === 'if' ? pushAll([end[2], end[3]], rest) : rest
    }
    return false
}

/** Follow each arm up to its first write or nested control transfer.
 * Do not resume after the join. Comparing the count with all reads
 * rejects uses after a write, outside these paths or through an alias.
 * @type {(s: _Context, statements: readonly Statement[], i: number, id: BindingId) => number} */
const snapshotReads = (s, statements, i, id) => {
    /** @type {Stack<readonly Statement[]>} */
    let paths = { top: statements.slice(i + 1), rest: null }
    let count = 0
    while (paths !== null) {
        /** @type {NonNullable<Stack<readonly Statement[]>>} */
        const { top, rest } = paths
        paths = rest
        for (const st of top) {
            if (st[0] !== 'define' && st[0] !== 'if') { break }
            const reads = consumedReads(s, st[0] === 'if' ? st[1] : st[2])
            if (reads === undefined) { break }
            count += reads.filter(read => read === id).length
            if (st[0] === 'if') {
                paths = pushAll([st[2].statements, st[3].statements], paths)
                break
            }
        }
    }
    return count
}

/**
 * Which locals are views. A `define` is one where its value is seen where it lives. A mutable slot is one
 * where every value stored in it is, and is rooted in what outlives the slot: a slot of the arguments or of
 * the frame, a constant, a local declared no deeper than the slot, the slot itself, or another such slot. A
 * value rooted in what one round of a loop declares dies with the round, and the slot keeps a copy.
 *
 * @type {(records: readonly _Record[], moved: PersistentMap<BindingId, boolean>, snapshots: PersistentMap<BindingId, readonly [readonly Statement[], number]>, reads: _Names['reads']) => _Names['kinds']}
 */
const kindsOf = (records, moved, snapshots, reads) => {
    /** @type {PersistentMap<BindingId, Exclude<_Record, readonly ['write', ...unknown[]]>>} */
    let declared = empty
    /** @type {PersistentMap<BindingId, List<readonly [_Context, Value]>>} */
    let stores = empty
    for (const r of records) {
        if (r[0] !== 'write') { declared = mapSet(declared, r[1], r) }
        const store = r[0] === 'write' ? /** @type {const} */ ([r[2], r[3]]) : r[0] === 'slot' ? /** @type {const} */ ([r[3], r[4]]) : undefined
        if (store !== undefined) { stores = mapSet(stores, r[1], { first: store, tail: mapGet(stores, r[1]) ?? null }) }
    }
    const all = declared
    /** What a stored value is rooted in: `true` for what outlives the slot, `false` for what does not or is
     * no view, and a slot for a view of that slot. A `define` one round declares is followed to its value.
     * @type {(slot: BindingId, depth: number, context: _Context, value: Value) => BindingId | boolean} */
    const rooted = (slot, depth, context, value) => {
        let c = context
        let v = value
        while (true) {
            const id = rootOf(v)
            if (id === undefined) { return false }
            const supplied = c.bindings.find(([b]) => b === id)
            if (supplied !== undefined) { return supplied[3] !== undefined }
            // A function reads no local but the ones it declares.
            const r = mapGet(all, id)
            assert(r !== undefined)
            if (r[0] === 'slot') { return id === slot || r[2] <= depth ? id : false }
            if (r[2] <= depth) { return true }
            if (r[0] !== 'define' || mapHas(moved, id)) { return false }
            c = r[3]
            v = r[4]
        }
    }
    /** @type {PersistentMap<BindingId, readonly BindingId[]>} */
    let needs = empty
    /** Slots with an initializer and exactly one write. @type {PersistentMap<BindingId, boolean>} */
    let singleWrite = empty
    for (const [slot, values] of mapEntries(stores)) {
        const r = mapGet(all, slot)
        if (r === undefined || r[0] !== 'slot') { continue }
        const roots = listToArray(values).map(([c, v]) => rooted(slot, r[2], c, v))
        if (roots.length === 2) { singleWrite = mapSet(singleWrite, slot, true) }
        if (!roots.includes(false)) { needs = mapSet(needs, slot, roots.flatMap(root => typeof root === 'number' ? [root] : [])) }
    }
    // A slot that is a view of a slot that keeps its own values keeps its own too.
    while (true) {
        const current = needs
        const lost = mapEntries(current).filter(([, slots]) => slots.some(id => !mapHas(current, id)))
        if (lost.length === 0) { break }
        needs = fromEntries(mapEntries(current).filter(([, slots]) => slots.every(id => mapHas(current, id))))
    }
    /** @type {_Names['kinds']} */
    let kinds = empty
    for (const r of records) {
        switch (r[0]) {
            case 'place': { kinds = mapSet(kinds, r[1], 'place'); break }
            case 'slot': { if (mapHas(needs, r[1])) { kinds = mapSet(kinds, r[1], 'view') } break }
            case 'result': { kinds = mapSet(kinds, r[1], mapHas(needs, r[3]) ? 'view' : 'place'); break }
            case 'define': {
                const source = rootOf(r[4])
                const site = mapGet(snapshots, r[1])
                const snapshot = site !== undefined && source !== undefined && mapGet(all, source)?.[0] === 'slot'
                    && (mapGet(reads, r[1]) === snapshotReads(r[3], site[0], site[1], r[1])
                        || (mapHas(singleWrite, source) && destructuredBeforeContinue(site[0], site[1], r[1], source)))
                const view = mapGet(kinds, r[1]) !== 'place' && !mapHas(moved, r[1]) && (snapshot
                    || seenFrom(r[3].bindings, kinds, source) || seenFrom(r[3].bindings, kinds, destructureSource(r[4])))
                kinds = mapSet(kinds, r[1], view ? 'view' : 'place')
                break
            }
            default: { break }
        }
    }
    return kinds
}

/** Target naming walks the prepared instructions, never the source graph. @type {(root: _Task) => _Names} */
const namesOf = root => {
    /** @type {Stack<_Task | _ContainerVisit>} */
    let pending = { top: root, rest: null }
    /** @type {List<readonly BindingId[]>} */
    let bindings = null
    /** @type {List<readonly LoopTarget[]>} */
    let loops = null
    /** @type {Literals} */
    let literals = root.context.known ?? empty
    /** @type {PersistentMap<PreparedFunction, _StaticBindings>} */
    let staticFunctions = empty
    /** @type {_StaticBindings} */
    let staticBindings = empty
    /** @type {_Names['containers']} */
    let containers = empty
    /** @type {_Names['links']} */
    let links = empty
    /** @type {_Names['reads']} */
    let reads = empty
    /** Every local a function declares and every write of one, last first. @type {List<_Record>} */
    let records = null
    /** Each `define` that stores a local of its own statement list whole, with that local. @type {List<readonly [BindingId, BindingId]>} */
    let heirs = null
    /** Scan a copied local's uses only once we know it reads a mutable slot.
     * @type {PersistentMap<BindingId, readonly [readonly Statement[], number]>} */
    let snapshots = empty
    while (pending !== null) {
        /** @type {NonNullable<Stack<_Task | _ContainerVisit>>} */
        const { top, rest } = pending
        if (top.kind === 'container') {
            const container = containerOf(top.value, staticBindings, containers, staticFunctions)
            if (container !== null) {
                containers = mapSet(containers, top.value, container)
                if (top.id !== null) { staticBindings = mapSet(staticBindings, top.id, { definition: container, id: top.id }) }
            }
            pending = rest
            continue
        }
        let tail = rest
        if (root.context.native) {
            const context = top.context
            const depth = context.depth ?? 0
            if (top.kind === 'statement') {
                const st = top.statement
                /** @type {readonly _Record[]} */
                let found = []
                if (st[0] === 'define') { found = [context.moduleInit ? ['place', st[1], depth] : ['define', st[1], depth, context, st[2]]] }
                if (st[0] === 'slot') { found = st[3] ? context.moduleInit ? [] : [['slot', st[1], depth, context, st[2]]] : [['place', st[1], depth]] }
                if (st[0] === 'write') { found = [['write', st[1], context, st[2]]] }
                if (st[0] === 'while') {
                    const w = st[1]
                    found = [
                        ...(w.mutable ? context.moduleInit ? [] : [/** @type {const} */ (['slot', w.slot, depth, context, w.initial])] : [/** @type {const} */ (['place', w.slot, depth])]),
                        // A folded update computes the slot from itself: a value of its own.
                        ...(loopUpdate(w, context.native) === undefined ? [] : [/** @type {const} */ (['write', w.slot, context, 0])]),
                        ['result', w.result, depth, w.slot],
                    ]
                }
                for (const record of found) { records = { first: record, tail: records } }
            }
            if (top.kind === 'block') {
                if (top.callable !== undefined && top.callable.rest !== null) { records = { first: ['place', top.callable.rest, depth + 1], tail: records } }
                const { statements } = flattened(top.block)
                for (let i = 0; i < statements.length; i += 1) {
                    const st = statements[Number(i)]
                    if (st[0] === 'define' && st[2] instanceof Array && st[2][0] === 'ref') {
                        snapshots = mapSet(snapshots, st[1], [statements, i])
                    }
                    const local = stored(statements, i)
                    if (st[0] === 'define' && local !== undefined) { heirs = { first: [st[1], local], tail: heirs } }
                }
            }
        }
        if (root.context.native) {
            if (top.context.moduleInit && top.kind === 'statement' && top.statement[0] === 'define') {
                if (top.members !== undefined) {
                    const members = top.members
                    const known = staticBindings
                    const captures = members.map(fn => constantCaptures(top.context, known, fn))
                    if (captures.every(member => member !== null)) {
                        const ids = /** @type {readonly BindingId[]} */ (members[0].group)
                        for (let i = 0; i < members.length; i += 1) {
                            const fn = members[Number(i)]
                            const id = ids[Number(i)]
                            staticFunctions = mapSet(staticFunctions, fn, /** @type {_StaticBindings} */ (captures[Number(i)]))
                            staticBindings = mapSet(staticBindings, id, { id, definition: { kind: 'Function', fn } })
                            const text = top.context.text(fn)
                            if (!mapHas(literals, text)) { literals = mapSet(literals, text, size(literals)) }
                        }
                    }
                }
                const [, id, value] = top.statement
                for (const item of staticEntry(staticBindings, value)) {
                    staticBindings = mapSet(staticBindings, id, item)
                }
            }
            const v = top.kind === 'value' ? top.value : null
            if (top.context.moduleInit && v instanceof Array) {
                const owner = top.context.owner
                const def = owner?.[0] === 'define' && owner[2] === v ? owner[1] : null
                if (v[0] === 'function') {
                    const captures = constantCaptures(top.context, staticBindings, v[1])
                    if (captures !== null) {
                        staticFunctions = mapSet(staticFunctions, v[1], captures)
                        if (def !== null) { staticBindings = mapSet(staticBindings, def, { id: def, definition: { kind: 'Function', fn: v[1] } }) }
                    }
                } else if (v[0] === 'array' || v[0] === 'object') {
                    tail = { top: { kind: 'container', value: v, id: def }, rest }
                }
            }
        }
        for (const value of instructionLiterals(top)) {
            if (!mapHas(literals, value)) { literals = mapSet(literals, value, size(literals)) }
        }
        const link = carriedLink(top)
        if (link !== undefined) { links = carrying(links, top.context.carriers ?? [], link) }
        if (top.kind === 'value' && top.value instanceof Array && top.value[0] === 'ref') {
            reads = mapSet(reads, top.value[1], (mapGet(reads, top.value[1]) ?? 0) + 1)
        }
        bindings = { first: instructionBindings(top), tail: bindings }
        loops = { first: instructionLoops(top), tail: loops }
        pending = pushAll(children(top), tail)
    }
    // A `define` that takes the one read of a local is that value moved, which is cheaper than a view of it.
    const currentReads = reads
    const moved = fromValues(listToArray(heirs).flatMap(([id, local]) => mapGet(currentReads, local) === 1 ? [id] : []))
    const kinds = kindsOf(listToArray(records).toReversed(), moved, snapshots, reads)
    return {
        literals, staticFunctions, staticBindings, containers, links, reads, kinds,
        bindings: identityNames(setValues(fromValues(listToArray(bindings).toReversed().flat())), '_b', bindingIndex),
        loops: identityNames(setValues(fromValues(listToArray(loops).toReversed().flat())), '_loop', targetIndex),
    }
}

/** Allocate target names once, then render through the explicit spelling stack. @type {(root: _Task) => Result<_Output, readonly unknown[]>} */
const run = root => spellingWalk({ ...root, context: { ...root.context, names: namesOf(root) } })

/** Names used by the generated Rust text. @type {(uses: readonly Use[]) => Uses} */
export const usesOf = uses => ({
    vm: setValues(fromValues(uses.filter(([m]) => m === 'vm').map(([, n]) => n))).toSorted(),
    unstable: setValues(fromValues(uses.filter(([m]) => m === 'unstable').map(([, n]) => n))).toSorted(),
})

/** Immutable module locals can share a name. Transfer ownership at a final,
 * unconditional capture, array item or call operand. Reads in other regions still count
 * against earlier moves. A module-level memo may keep a borrow alive.
 * @type {(root: _Task) => NonNullable<_Context['ownership']>} */
const moduleOwnership = root => {
    /** @type {PersistentMap<BindingId, BindingId>} */
    let aliases = empty
    /** @type {PersistentMap<BindingId, Statement | null>} */
    let moves = empty
    let borrowed = false
    for (const child of children(root)) {
        const st = child.kind === 'statement' ? child.statement : null
        const def = st !== null && st[0] === 'define' ? st : null
        const value = def?.[2]
        if (def !== null && value instanceof Array && value[0] === 'ref' && mapHas(moves, mapGet(aliases, value[1]) ?? value[1])) {
            aliases = mapSet(aliases, def[1], mapGet(aliases, value[1]) ?? value[1])
            continue
        }
        if (st?.[0] === 'memo') { borrowed = true }
        const operands = value instanceof Array && value[0] === 'function' ? value[1].captures.map(c => c.value)
            : value instanceof Array && value[0] === 'array' ? value[1]
                : value instanceof Array && value[0] === '()' ? [value[1], ...value[2]] : []
        const currentAliases = aliases
        const direct = fromValues(operands.flatMap(v => v instanceof Array && v[0] === 'ref' ? [mapGet(currentAliases, v[1]) ?? v[1]] : []))
        /** @type {PersistentMap<BindingId, boolean>} */
        let seen = empty
        /** @type {Stack<_Task>} */
        let pending = { top: child, rest: null }
        while (pending !== null) {
            /** @type {NonNullable<Stack<_Task>>} */
            const { top, rest } = pending
            const v = top.kind === 'value' ? top.value : undefined
            if (v instanceof Array && v[0] === 'ref') {
                const id = mapGet(aliases, v[1]) ?? v[1]
                if (mapHas(moves, id)) {
                    moves = mapSet(moves, id, !borrowed && mapHas(direct, id) && !mapHas(seen, id) ? def : null)
                    seen = mapSet(seen, id, true)
                }
            }
            // A function reads the outer locals only while constructing its frame.
            /** @type {readonly _Task[]} */
            const next = v instanceof Array && v[0] === 'function'
                ? v[1].captures.map(c => valueTask(top.context, c.value)) : children(top)
            pending = pushAll(next, rest)
        }
        if (def !== null) { moves = mapSet(moves, def[1], null) }
    }
    return { aliases, moves }
}

/** A prepared body and the imports used by its spelling. @type {(tokens: _Tokens) => Printer['scope']} */
const renderScope = tokens => (b, options, external = []) => {
    const output = b.exit[0] === 'yield' ? b.exit[1][0] : undefined
    // The linker supplies an array literal purely to carry several graph roots
    // through analysis together. Return those values as Rust locals.
    if (options.tuple) {
        assert(output instanceof Array && output[0] === 'array')
        b = { ...b, exit: ['yield', /** @type {readonly Value[]} */ (output[1])] }
    }
    const task = blockTask({ ...options, tupleRoot: options.tuple ? b : undefined, parts: b, tokens, native: true, moduleInit: true, bindings: external.map(e => [e.binding, [e.text, e.uses ?? []]]) }, b, 'value')
    const ids = namesOf(task)
    const known = size(options.known ?? empty)
    // A literal points at its code units or its words, which a static of
    // their own holds: that address is the literal's identity, and two
    // literals of a program are one value exactly when they are one static.
    const declarations = mapEntries(ids.literals).filter(([, id]) => id >= known).map(([value, id]) => {
        const prefix = `${tokens.keyword('static')} LITERAL_${id}: `
        if (typeof value === 'string') {
            const shared = entry(knownStrings, value)
            if (shared !== undefined) {
                return code(`${tokens.keyword('use')} nanvm_lib::vm::known_strings::${shared} ${tokens.keyword('as')} LITERAL_${id};`)
            }
            const [tag, text] = asciiBytes(value)
            const [item, units, made] = tag === 'ok'
                ? /** @type {const} */ (['u8', `*${tokens.string(text)}`, 'ascii'])
                : /** @type {const} */ (['u16', numbers(tokens, utf16Units(value)), 'utf16'])
            return cat([prefix, vm('StaticString'), ' = { ', unitsStatic(tokens, 'UNITS', item, value.length, units), ' ', vm(made), '(&UNITS) };'])
        }
        const words = u64WordItems(value)
        return cat([prefix, vm('StaticBigInt'), ' = { ', unitsStatic(tokens, 'WORDS', 'u64', words.length, numbers(tokens, words)), ' ', vm('bigint'), `(Sign::${value < 0n ? 'Negative' : 'Positive'}, &WORDS) };`])
    })
    const rendered = /** @type {Result<Printed<readonly string[]>, readonly unknown[]>} */ (
        spellingWalk({ ...task, context: { ...task.context, names: ids, literals: ids.literals, ownership: moduleOwnership(task) } }))
    return mapOk((/** @type {Printed<readonly string[]>} */ [parts, uses]) => ({
        statics: declarations.map(([text]) => text),
        lines: parts.flatMap(p => p.split('\n')),
        uses: usesOf([...uses, ...declarations.flatMap(([, imports]) => imports)]),
        literals: ids.literals,
    }))(rendered)
}

/** A prepared value over externally established immutable bindings. @type {(tokens: _Tokens) => Printer['value']} */
const renderValue = tokens => (v, options, external = []) => /** @type {Result<Printed<string>, readonly unknown[]>} */ (
    run(valueTask({ ...options, tokens, bindings: external.map(e => [e.binding, [e.text, e.uses ?? []]]) }, v)))

/** rustfmt's default `max_width`, the column a line may not pass. */
const maxWidth = 100

/**
 * The width rustfmt keeps a braced `use` on one line within: two short of
 * {@link maxWidth}, since it budgets the list against the width less its
 * `};`, and a continuation line one short, which `cargo fmt --check` on
 * generated modules at the boundary showed — a 99-column `use` wrapped, a
 * 98-column one kept, a 100-column continuation line wrapped, a 99-column
 * one kept. A list fitting one continuation line is the exception: its final comma is the
 * trailing one, which rustfmt adds after it has fitted the name, so the
 * last line may reach the width — a 100-column last line kept.
 */
const oneLineUseWidth = maxWidth - 2

/**
 * The lines of a wrapped `use` list of `count` names with one more name:
 * on the last line where it still fits the width, and on a line of its own
 * otherwise.
 *
 * @type {(count: number) => (rows: readonly string[], name: string, index: number) => readonly string[]}
 */
const filled = count => (rows, name, index) => {
    const last = rows.at(-1)
    const joined = `${last} ${name},`
    const width = rows.length === 1 && index === count - 1 ? maxWidth : maxWidth - 1
    return last !== undefined && joined.length <= width ? [...rows.slice(0, -1), joined] : [...rows, `    ${name},`]
}

/**
 * One `use` of `names` from `path`, as rustfmt lays it out at its default
 * width: one name bare, and several braced — on the one line where it
 * fits, and otherwise one name per comma on lines of their own, filled to
 * the width and indented one level, between the `{` and the `};`. A module
 * is generated for a workspace whose `cargo fmt --check` reads it, and a
 * generated function opts out with `#[rustfmt::skip]`, which a `use`
 * cannot.
 *
 * @type {(tokens: _Tokens, path: string, names: readonly string[]) => readonly string[]}
 */
const useLine = (tokens, path, names) => {
    if (names.length === 1) { return [`${tokens.keyword('use')} ${path}::${names[0]};`] }
    const line = `use ${path}::{${names.join(', ')}};`
    return line.length <= oneLineUseWidth ? [`${tokens.keyword('use')}${line.slice(3)}`] : [`${tokens.keyword('use')} ${path}::{`, ...names.reduce(filled(names.length), /** @type {readonly string[]} */ ([])), '};']
}

/**
 * The functions of `nanvm_lib::vm` that make a literal's constant, each
 * with the parameters, type and arguments of the wrapper a generated file
 * declares for it. They are `unsafe`: two constants of one value compare
 * as different values, and only the program that declares each literal
 * once can promise there is no second. A file states that once, in a
 * wrapper of the same name, and its declarations call the wrapper.
 *
 * @type {readonly (readonly [name: string, parameters: (lifetime: string) => string, type: string, call: string])[]}
 */
const makers = [
    ['bigint', lifetime => `sign: Sign, words: &'${lifetime} [u64]`, 'StaticBigInt', 'sign, words'],
    ['utf16', lifetime => `units: &'${lifetime} [u16]`, 'StaticString', 'units'],
]

/** The prepared Rust body, literals, imports and declarations use the same token spelling.
 * @type {(mark: Printer['mark']) => Printer} */
const printer = mark => {
    /** @type {_Tokens} */
    const tokens = { keyword: mark('keyword'), literal: mark('literal'), string: mark('string'), number: mark('number') }
    const value = renderValue(tokens)
    /** @type {Printer['imports']} */
    const imports = ({ vm, unstable }) => {
        const made = makers.filter(([name]) => vm.includes(name))
        const named = setValues(fromValues(vm.filter(name => !made.some(([m]) => m === name)))).toSorted()
        return [
            ...(made.some(([name]) => name === 'bigint') ? [`${tokens.keyword('use')} nanvm_lib::sign::Sign;`] : []),
            ...(unstable.length === 0 ? [] : useLine(tokens, 'nanvm_lib::vm::unstable', unstable)),
            ...(named.length === 0 ? [] : useLine(tokens, 'nanvm_lib::vm', named)),
            ...made.flatMap(([name, parameters, type, call]) => [
                '',
                `${tokens.keyword('const')} ${tokens.keyword('fn')} ${name}(${parameters(tokens.keyword('static'))}) -> ${type} {`,
                `${indent}${mark('comment')('// SAFETY: this generated program declares one constant for each literal value.')}`,
                `${indent}${tokens.keyword('unsafe')} { nanvm_lib::vm::${name}(${call}) }`,
                '}',
            ]),
        ]
    }
    return {
        mark,
        scope: renderScope(tokens),
        value,
        binding: (name, v, options, external = []) => declaration(tokens, name, false, value(v, options, external)),
        useLines: uses => imports({ vm: ['Any', ...uses.vm], unstable: uses.unstable }),
        imports,
    }
}

/** Emits Rust source with ordinary token text. */
export const plainPrinter = printer(() => identity)

/** Emits Rust source with token kinds for a marked display. */
export const taggedPrinter = printer(tagged)

/** A prepared module/function body with its import metadata. */
export const scope = plainPrinter.scope

/** A prepared body with tagged keywords and literals. */
export const scopeTagged = taggedPrinter.scope

/** A prepared value with tagged tokens. */
export const valueTagged = taggedPrinter.value

/** A tagged binding under a caller-supplied target name. */
export const bindingTagged = taggedPrinter.binding

/** Import lines for the VM names reported by the serializer. */
export const useLines = plainPrinter.useLines

/** Import lines with tagged keywords. */
export const useLinesTagged = taggedPrinter.useLines
