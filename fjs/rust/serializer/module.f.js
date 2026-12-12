/**
 * Prepared FAST to Rust against the nanvm-lib API. Evaluation regions,
 * bindings, slots, memo lifetimes and transfers are fixed by common passes;
 * this module only spells those instructions and runtime operations.
 *
 * @module
 * @import { Block, Function as PreparedFunction, Memo, Statement, Value, While } from '../../js/ast/prepare/types.ts'
 * @import { BindingId, FunctionTarget, LoopTarget, Entry, Item, Key, Step, Operator } from '../../js/ast/types.ts'
 * @import { Literals, Printed, Printer, StaticLink, Use, Uses } from './types.ts'
 * @import { _Context, _Tokens, _Descriptor, _Definition, _Container, _ContainerItem, _ContainerLiteral, _ContainerVisit, _StaticBindings, _StaticValue, _Frame, _Names, _Output, _Task } from './private.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { Stack } from '../../types/stack_walk/types.ts'
 * @import { PersistentMap } from '../../types/map/types.ts'
 */

import { isAllowedCall } from '../../js/prototype/module.f.js'
import { knownStrings } from '../../nanvm/known_strings/module.f.js'
import { asciiLiteral, snakeCase, builtInIdentifier, f64Bits, i64Literal, stringLiteral, u64WordItems, utf16Units } from '../../media/rust/module.f.js'
import { indent } from '../../media/rust/item/module.f.js'
import { error, mapOk, ok, okList, okThen, unwrap } from '../../types/result/module.f.js'
import { helperLength, isHelper, isStatic, staticText } from '../../edag/module.f.js'
import { identity } from '../../types/function/module.f.js'
import { chunksText, tagged } from '../../text/marked/module.f.js'
import { _helperText } from '../../js/ast/serializer/intrinsic/module.f.js'
import { _resolve } from '../../js/ast/serializer/names/module.f.js'
import { pushAll, walk } from '../../types/stack_walk/module.f.js'
import { toArray as listToArray } from '../../types/list/alt/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { isUintUpTo } from '../../types/number/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { assert } from '../../asserts/module.f.js'
import { empty, fromEntries, mapEntries, mapGet, mapHas, mapSet, size } from '../../types/map/module.f.js'
import { fromValues, values as setValues } from '../../types/set/module.f.js'

/** A Rust slice with a number literal for each item. @type {(tokens: _Tokens, items: readonly string[]) => string} */
const slice = (tokens, items) => `&[${items.map(tokens.number).join(', ')}]`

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

/**
 * The `nanvm-lib` expression each unary operation prints as.
 *
 * @type {{ readonly [k in (Operator<Value>[0] | 'throw')]?: (a: string) => string | Printed<string> }}
 */
export const op1Rust = {
    '+': a => `Any::unary_plus(${a})`,
    '-': a => `<Any as core::ops::Neg>::neg(${a})`,
    '!': a => `<&Any as core::ops::Not>::not(&${a})`,
    '~': a => `Any::bitwise_not(${a})`,
    typeof: a => `Any::typeof_(&${a})`,
    Number: a => `Any::number(${a})`,
    BigInt: a => `Any::bigint(${a})`,
    String: a => cat([`${a}.to_string().map(|v| v`, toAny, ')']),
    // The `Result` every operation answers, its `Err` arm: the thrown value
    // is the operand, and the enclosing `?` or function carries it out.
    throw: a => `Err(${a})`,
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
 * every operator here returns `Result<Any, Any>`, which a
 * `PartialOrd`-derived `<`/`<=`/`>`/`>=` on `Any` would not give back.
 * `&&`/`||`/`??` follow it for a third reason: Rust's own `&&`/`||` take
 * `bool` operands, and `?` is Rust's own try-operator, unrelated to JS `??`
 * — so all three are `Any` methods, named for what they do rather than
 * reusing punctuation Rust already owns. Their right operand arrives here
 * already a thunk, `|| …`, since the three are lazy: the `nanvm-lib`
 * method takes it as an `impl FnOnce() -> Result<Any, Any>` and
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
    // `==` on `Any` *is* JavaScript's `===`, but it yields a `bool` and so
    // pins neither operand's `A`; `nanvm_lib::vm::unstable`'s `strict_eq`
    // and `strict_ne` lift the answer into the `Result` every other
    // operator returns.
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
 * `Any::lend_argument` is the same argument for a reader that only looks
 * at it: the call lends it, and no reference is counted.
 *
 * @type {(s: _Context, k: number, lend?: boolean) => Printed<string>}
 */
const argRead = (s, k, lend = false) => cat([`Any::${lend ? 'lend_argument' : 'argument'}(_args, `, s.tokens.number(`${k}`), ')'])

/** Slot `k` of the frame of the function being called: read as a value to keep, or lent to a reader that only looks at it.
 * @type {(s: _Context, k: number, lend?: boolean) => string} */
const frameSlot = (s, k, lend = false) => `_frame.${lend ? 'lend' : 'item'}(${s.tokens.number(`${k}`)})`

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
 * A string or bigint literal loaded from its descriptor, `LITERAL_n`: a
 * static the scope declares once, since the descriptor names no VM.
 *
 * @type {(s: _Context, v: string | bigint) => Printed<string>}
 */
const loadLiteral = (s, v) =>
    cat([vm(typeof v === 'string' ? 'String' : 'BigInt'), '::from_static', `(&LITERAL_${literalId(s, v)})`])

/**
 * A string as an object key: its descriptor where a scope declares its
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

/** A target expression as a Result only where the parent needs one. @type {(result: boolean) => (v: string) => string} */
const pure = result => v => result ? `Ok(${v})` : v

/** An operation as its Result or the Any that successful evaluation supplies. @type {(result: boolean) => (v: string) => string} */
const fallible = result => v => result ? v : `(${v})?`

/** Pin the VM parameter even when a condition is only a primitive literal. @type {(value: string) => string} */
const truth = value => `Any::to_boolean(&${value})`

/** Map's SameValueZero keys need a separate identity for IEEE negative zero. */
const negativeZero = {}

/** @type {(value: Value) => unknown} */
const valueKey = value => Object.is(value, -0) ? negativeZero : value

/** Read a child completed by the spelling stack. @type {(s: _Context, v: Value, result: boolean) => Result<Printed<string>, readonly unknown[]>} */
const expression = (s, v, result) => ok(/** @type {Printed<string>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[Number(result ? 1 : 0)], valueKey(v))))

/** @type {(s: _Context, id: BindingId) => BindingId} */
const originalBinding = (s, id) => s.ownership === undefined ? id : mapGet(s.ownership.aliases, id) ?? id

/** A local can be inspected in place. Supplied bindings may be arbitrary value expressions.
 * @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const inspectionOperand = (s, v) => v instanceof Array && v[0] === 'ref' && !s.bindings.some(([id]) => id === v[1])
    ? plain(binding(s, originalBinding(s, v[1])))
    : expression(s, v, false)

/** An operand that is computed where it stands: what it runs can write a local slot.
 * @type {(v: unknown) => boolean} */
const computed = v => v instanceof Array && v[0] !== 'ref'

/** A key is a name, an index, or the conversion of a value, and is computed where that value is.
 * @type {(k: Key<Value>) => boolean} */
const computedKey = k => k instanceof Array && computed(k[1])

/** What an operation borrows for an operand it only reads: a call for its callee and each argument, a member
 * access for its receiver. A slot of the frame or of the arguments is lent: nothing writes one while the
 * function runs. A local is read in place once it is `settled`, that is, once no later operand of the operation
 * can write it; before that it is a copy, as is every other value.
 * @type {(s: _Context, v: Value, settled: boolean) => Result<Printed<string>, readonly unknown[]>} */
const borrowedOperand = (s, v, settled) => {
    const lent = v instanceof Array && v[0] === 'ref' ? s.bindings.find(([id]) => id === v[1])?.[2] : undefined
    return map1(text => `&${text}`)(lent !== undefined ? ok(lent) : settled ? inspectionOperand(s, v) : expression(s, v, false))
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

/** Block transfers use the targets already selected by preparation. @type {(s: _Context, b: Block | PreparedFunction, result: boolean, functionBody?: boolean, valueBlock?: boolean) => Printed<readonly string[]>} */
const completedBlock = (s, b, result, functionBody = false, valueBlock = false) => /** @type {Printed<readonly string[]>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[Number(2 + (result ? 1 : 0) + (functionBody ? 2 : 0) + (valueBlock ? 4 : 0))], b))

/** @type {(s: _Context, b: Block, result: boolean, functionBody?: boolean, valueBlock?: boolean) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const block = (s, b, result, functionBody, valueBlock) => ok(completedBlock(s, b, result, functionBody, valueBlock))

/** @type {(s: _Context, ref: _Descriptor) => string} */
const descriptorName = (s, ref) => `${ref.definition.kind.toUpperCase()}_${binding(s, ref.id).slice(2).toUpperCase()}`

/** @type {(s: _Context, ref: _Descriptor) => Printed<string>} */
const descriptorItem = (s, ref) => cat([vm('StaticAny'), `::${ref.definition.kind}(&${descriptorName(s, ref)})`])

/** @type {(v: _StaticValue) => v is _Descriptor} */
const isDescriptor = v => typeof v === 'object' && v !== null

/** Load a module constant by its descriptor or literal at the point of use.
 * @type {(s: _Context, v: _StaticValue) => Printed<string>} */
const loadStatic = (s, v) => isDescriptor(v)
    ? cat([vm(v.definition.kind), `::from_static(&${descriptorName(s, v)})`, toAny])
    : primitiveExpr(s, v)

/** The module lends its runtime binding, and a closure the slot of its frame that holds it.
 * @type {(s: _Context, borrow: boolean) => string} */
const runtimeExpr = (s, borrow) => typeof s.runtime === 'number'
    ? `${borrow ? '&' : ''}${frameSlot(s, s.runtime, borrow)}`
    : borrow ? `&${s.runtime}` : `${s.runtime}.clone()`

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

/** One callable's explicit invocation environment. @type {(s: _Context, fn: PreparedFunction) => _Context} */
const closureContext = (s, fn) => {
    const captures = staticCaptures(s, fn)
    const slots = frameCaptures(fn)
    const held = s.runtime === null || captures !== undefined ? null : slots.length
    const bindings = [
        ...fn.parameters.map((id, i) => /** @type {const} */ ([id, argRead(s, i), argRead(s, i, true)])),
        ...slots.map((c, i) => captures === undefined
            ? /** @type {const} */ ([c.binding, code(frameSlot(s, i)), code(frameSlot(s, i, true))])
            : /** @type {const} */ ([c.binding, loadStatic(s, mapGet(captures, c.binding))])),
        ...fn.captures.flatMap(c => {
            const i = peerIndex(fn, c.value)
            if (i < 0) { return [] }
            const value = captures === undefined
                ? cat([vm('Function'), `::group_member(_self, ${s.tokens.number(`${i}`)})`, toAny])
                : loadStatic(s, mapGet(/** @type {_Names} */ (s.names).staticBindings, /** @type {readonly BindingId[]} */ (fn.group)[Number(i)]))
            return [/** @type {const} */ ([c.binding, value])]
        }),
        ...(fn.self === null ? [] : [/** @type {const} */ ([fn.self, cat([...(captures === undefined ? ['_self.clone()'] : [vm('Function'), '::from_static(_descriptor)']), toAny])])]),
    ]
    const linkSlots = carried(s, fn).map(({ local }, i) =>
        /** @type {const} */ ([local, slots.length + (held === null ? 0 : 1) + i]))
    return { ...s, moduleInit: false, runtime: held, bindings, captures, linkSlots, carriers: [...s.carriers ?? [], fn.target.index] }
}

/** @type {(s: _Context, v: _StaticValue) => Printed<string>} */
const staticItem = (s, v) => {
    if (isDescriptor(v)) { return descriptorItem(s, v) }
    const item = vm('StaticAny')
    if (v === undefined || v === null) {
        return cat([item, '::Nullish(', vm('Nullish'), v === null ? '::Null)' : '::Undefined)'])
    }
    if (typeof v === 'boolean') { return cat([item, `::Boolean(${s.tokens.literal(`${v}`)})`]) }
    if (typeof v === 'number') { return cat([item, `::Number(f64::from_bits(${s.tokens.number(f64Bits(v))}))`]) }
    return cat([item, `::${typeof v === 'string' ? 'String' : 'BigInt'}(&LITERAL_${literalId(s, v)})`])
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
    const [lines, uses] = completedBlock(s, fn, true, true)
    const dynamicFrame = staticCaptures(s, fn) === undefined && (frameCaptures(fn).length > 0 || s.runtime !== null || carried(s, fn).length > 0)
    const frame = dynamicFrame ? [`${s.tokens.keyword('let')} _frame = Function::frame(_self);`] : []
    return [braced([...frame, ...self, ...rest, ...lines]), uses]
}

/** A local function item can refer to surrounding statics. Dynamic captures arrive in its explicit VM frame.
 * @type {(s: _Context, name: string, body: Printed<string>) => Printed<string>} */
const codePointer = (s, name, body) => cat([
    `{ ${s.tokens.keyword('fn')} ${name}(_self: &`, vm('Function'), ', _args: ', vm('Values'),
    "<'_>) -> Result<Any, Any> ", body, ` ${name} }`,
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
        `, length: ${s.tokens.number(`${fn.parameters.length}`)}, text: Some(&LITERAL_${id}) };`])
}

/** @type {(s: _Context, fn: PreparedFunction) => Result<Printed<string>, readonly unknown[]>} */
const closure = (s, fn) => {
    if (staticCaptures(s, fn) !== undefined) {
        return ok(cat(['{ ', functionDeclaration(s, fn, 'VALUE'), ' ', vm('Function'), '::from_static(&VALUE)', toAny, ' }']))
    }
    const captured = fn.captures.map(c => expression(s, c.value, false))
    const values = [...captured, ...(s.runtime === null ? [] : [plain(runtimeExpr(s, false))]), ...carried(s, fn).map(link => plain(linkValue(s, link.local)))]
    return flat(map2((/** @type {readonly string[]} */ captures, /** @type {string} */ body) => cat([
        staticFunction(s), `(${body}, ${s.tokens.number(`${fn.parameters.length}`)}, `,
        `[${captures.join(', ')}]`,
        ', ', represented(s, s.text(fn)), ')', toAny,
    ]))(all(values), ok(codePointer(s, codeName(fn), functionBody(s, fn)))))
}

/** Resolve helper presentation symbols without introducing graph inspection. @type {(text: string) => string} */
const helperText = text => chunksText(_resolve([text], [], []))

/** @type {(values: readonly (Value | readonly ['...', Value])[]) => boolean} */
const hasSpread = values => values.some(v => v instanceof Array && v[0] === '...')

/** An array's/call's prepared operands, each retained in its selected region. @type {(s: _Context, values: readonly (Value | readonly ['...', Value])[], result?: boolean) => Result<Printed<string>, readonly unknown[]>} */
const array = (s, values, result = false) => {
    if (hasSpread(values)) {
        return flat(map1((/** @type {readonly string[]} */ items) => cat([fallible(result)(`${unstable('spread_array')[0]}([${items.join(', ')}])`), ['', unstable('spread_array')[1]]]))(all(values.map(v =>
            v instanceof Array && v[0] === '...'
                ? flat(map1(x => cat([unstable('spread_item'), `(${x})?`]))(expression(s, v[1], false)))
                : flat(map1(x => cat([unstable('value_item'), `(${x})`]))(expression(s, /** @type {Value} */ (v), false)))))))
    }
    return map1(pure(result))(values.length === 0 ? ok(cat([vm('Array'), '::default()', toAny]))
        : flat(map1((/** @type {readonly string[]} */ items) => cat([`[${items.join(', ')}]`, toArray, toAny]))(all(values.map(v => expression(s, /** @type {Value} */ (v), false))))))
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
                item = cat([vm('StaticAny'), `::${value.definition.kind}(&${child})`])
            } else { item = staticItem(s, value) }
            const field = key === null ? item : cat([`(&LITERAL_${literalId(s, key)}, `, item, ')'])
            items = { first: cat([items === null ? '' : ', ', field]), tail: items }
        }
        const ty = vm(`Static${container.kind}`)
        const body = cat([ty, '(&[', ...listToArray(items).toReversed(), '])'])
        if (local === name) { initializer = body }
        else { declarations = { first: cat([`${s.tokens.keyword('static')} ${local}: `, ty, ' = ', body, '; ']), tail: declarations } }
    }
    return cat([`${s.tokens.keyword('static')} ${name}: `, vm(`Static${root.kind}`), ' = ',
        ...(declarations === null ? [initializer] : ['{ ', ...listToArray(declarations), initializer, ' }']), ';'])
}

/** @type {(s: _Context, entries: readonly Entry<Value>[]) => Result<Printed<string>, readonly unknown[]>} */
const object = (s, entries) => {
    if (entries.length === 0) { return ok(cat([vm('Object'), '::default()', toAny])) }
    const spread = entries.some(e => e[0] === '...' || typeof e[1] !== 'string')
    const members = entries.map(e => e[0] === '...'
        ? flat(map1(v => cat([unstable('spread_entries'), `(${v})`]))(expression(s, e[1], false)))
        : typeof e[1] === 'string'
            ? flat(map1(v => cat([spread ? unstable('property_item') : code(''), '(', stringKey(s, /** @type {string} */ (e[1])), `, ${v})`]))(expression(s, e[2], false)))
            : flat(map2((k, v) => cat([unstable('property_item'), `((${k}).to_string()?, ${v})`]))(expression(s, e[1], false), expression(s, e[2], false))))
    return flat(map1((/** @type {readonly string[]} */ items) => spread
        ? cat([unstable('spread_object'), `([${items.join(', ')}])`])
        : cat([`[${items.join(', ')}]`, toObject, toAny]))(all(members)))
}

/** A scope can name its string descriptors. A standalone expression still takes an Any key.
 * @type {(s: _Context, method: string) => string} */
const propertyMethod = (s, method) => s.literals === undefined ? method : `${method}_index`

/** @type {(s: _Context, name: string) => Printed<string>} */
const propertyName = (s, name) => s.literals === undefined
    ? stringAny(s, name)
    : cat([vm('Index'), `::String(&LITERAL_${literalId(s, name)})`])

/** @type {(s: _Context, name: string) => Printed<string>} */
const runtimeProperty = (s, name) => cat([
    `(Any::${propertyMethod(s, 'dot')}(${runtimeExpr(s, true)}, `, propertyName(s, name), ').end())?',
])

/** Peel value-only regions without consuming the host stack. @type {(v: Value) => Value} */
const thunkValue = v => {
    let current = v
    while (current instanceof Array && current[0] === 'block' && current[1].statements.length === 0 && current[1].exit[0] === 'yield' && current[1].exit[1].length === 1) {
        current = current[1].exit[1][0]
    }
    return current
}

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
    if (s.literals === undefined) { return expression(s, operand, false) }
    const k = compiledKey(operand)
    if (typeof k === 'string') { return ok(propertyName(s, k)) }
    if (typeof k === 'number') { return ok(cat([vm('Index'), `::Element(${s.tokens.number(`${k}`)})`])) }
    return flat(map1(v => cat([vm('Index'), `::Number(Any::number_value(${v})?)`]))(expression(s, k[1], false)))
}

/** A lazy demand reuses its callable; other operands return a Result. @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const thunk = (s, v) => {
    const value = thunkValue(v)
    return value instanceof Array && value[0] === 'demand' ? plain(binding(s, value[1])) : map1(text => `|| ${text}`)(expression(s, value, true))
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

/** Rust requires grouping a block or conditional on an infix left operand or method receiver. @type {(s: _Context, v: Value) => Result<Printed<string>, readonly unknown[]>} */
const grouped = (s, v) => {
    const value = thunkValue(v)
    const needsGroup = (value instanceof Array && (value[0] === 'if' || value[0] === 'block' || value[0] === ',')) || inlineStatic(s, value)
    return map1(text => needsGroup ? `(${text})` : text)(expression(s, v, false))
}

/** @type {(s: _Context, k: Key<Value>) => Result<Printed<string>, readonly unknown[]>} */
const keyThunk = (s, k) => map1(text => `|| Ok(${text})`)(key(s, k))

/** @type {(s: _Context, values: readonly (Value | readonly ['...', Value])[]) => Result<Printed<string>, readonly unknown[]>} */
const argumentThunk = (s, values) => map1(text => `|| ${text}`)(array(s, values, true))

/** Member/call continuation spelling follows its already resolved chain scope. @type {(s: _Context, step: Step<Value> | undefined, property: boolean, member: boolean) => Result<Printed<string>, readonly unknown[]>} */
const steps = (s, step, property, member) => ok(/** @type {Printed<string>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[Number(11 + (property ? 1 : 0) + (member ? 2 : 0))], step)))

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
    map2((v, d) => `Any::${method}(${v}, ${d})`)(expression(s, receiver, false), ok(descriptor(key)))

/** @type {(s: _Context, step: _MemberCall, property: boolean) => Result<Printed<string>, readonly unknown[]>} */
const knownStep = (s, step, property) => {
    const terminal = step[0] === '|!()' || step[0] === '|()' && property
    const method = terminal ? 'end_call' : step[0] === '|()' ? 'call' : 'option_call'
    const items = step[1]
    const args = hasSpread(items) ? argumentThunk(s, items)
        : map1((/** @type {readonly string[]} */ values) => `|| Ok([${values.join(', ')}])`)(all(items.map(v => expression(s, /** @type {Value} */ (v), false))))
    return map2((a, rest) => `.${method}(${a})${rest}`)(args, terminal ? plain('') : steps(s, step[2], false, false))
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

/** The target's runtime operation spelling; no placement or graph walk occurs here. @type {(s: _Context, n: Operator<Value>, result: boolean) => Result<Printed<string>, readonly unknown[]>} */
const operation = (s, n, result) => {
    const tag = n[0]
    if (isStatic([tag])) {
        const link = s.links?.find(link => link.id === tag)
        if (link !== undefined) {
            return ok(code(link.direct ? fallible(result)(`${link.local}()`) : pure(result)(linkValue(s, link.local))))
        }
        if (s.runtime !== null) {
            const read = s.native
                ? cat([unstable('static_read_keys'), `(${runtimeExpr(s, true)}, `, stringKey(s, 'static'), ', ', stringKey(s, tag), ')'])
                : cat([unstable('static_read'), `(${runtimeExpr(s, true)}, ${s.tokens.string(unwrap(stringLiteral(tag)))})`])
            return map1(fallible(result))(ok(read))
        }
        if (tag !== 'Object.entries' && tag !== 'String.fromCharCode' && tag !== 'Math.trunc' && tag !== 'Math.floor' && tag !== 'Math.abs' && tag !== 'Math.sqrt' && tag !== 'Math.ceil' && tag !== 'Math.imul' && tag !== 'Math.max' && tag !== 'Math.min' && tag !== 'Math.clz32') { return error(['a static function read with no runtime in scope; the core may not use what it defines', tag]) }
        if (tag === 'String.fromCharCode') {
            return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, tag, [vm('String'), '::from_char_code(_args).map(|v| v.to_any())']), ', 1, [], ', represented(s, staticText(tag)), ')', toAny])))
        }
        if (tag === 'Math.trunc' || tag === 'Math.floor' || tag === 'Math.abs' || tag === 'Math.sqrt' || tag === 'Math.ceil' || tag === 'Math.clz32') {
            const method = tag.slice(5)
            return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, tag, [argRead(s, 0), `.to_number().map(|v| v.${method}().to_any())`]), ', 1, [], ', represented(s, staticText(tag)), ')', toAny])))
        }
        if (tag === 'Math.imul') {
            return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, tag, [argRead(s, 0), '.to_number().and_then(|a| ', argRead(s, 1), '.to_number().map(|b| a.imul(b).to_any()))']), ', 2, [], ', represented(s, staticText(tag)), ')', toAny])))
        }
        if (tag === 'Math.max' || tag === 'Math.min') {
            const method = tag.slice(5)
            const initial = tag === 'Math.min' ? 'INFINITY' : 'NEG_INFINITY'
            return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, tag, ['_args.iter().try_fold(', vm('Number'), `::from(f64::${initial}), |current, value| value.to_number().map(|value| current.${method}(value))).map(|value| value.to_any())`]), ', 2, [], ', represented(s, staticText(tag)), ')', toAny])))
        }
        return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, tag, ['Any::entries(', argRead(s, 0), ')']), ', ', s.tokens.number('1'), ', [], ', represented(s, staticText('Object.entries')), ')', toAny])))
    }
    if (isHelper([tag])) {
        // the arity and the text are the helper table's; only the native
        // body is this writer's own
        const id = /** @type {import('../../edag/types.ts').HelperId} */ (tag)
        // the empty reference map is NaNVM's own, a new map wherever
        // the node is established, under the text the writer gives it
        if (id === 'refMap') {
            return map1(pure(result))(ok(cat([unstable(s.native ? 'ref_map_with_text' : 'ref_map'), '(', represented(s, helperText(_helperText(id)('helper'))), ')'])))
        }
        if (id === 'structEq') {
            if (s.runtime === null) { return error(['structEq requires the common runtime', tag]) }
            // Each helper has its own identity and source text, and captures the shared body.
            return map1(pure(result))(ok(cat([
                staticFunction(s), '(', nativeCode(s, id, ['Any::call_args(&Function::frame(_self).lend(0), _args)']),
                ', ', s.tokens.number('2'), ', [', runtimeProperty(s, id), ']',
                ', ', represented(s, helperText(_helperText(id)('helper'))), ')', toAny,
            ])))
        }
        const length = helperLength(id)
        const args = generate(length - 1, k => argRead(s, k + 1))
        const native = id === 'entry' ? ['Any::entry(', argRead(s, 0), ', ', argRead(s, 1), ')']
            : id === 'hasEntry' ? ['Any::has_entry(', argRead(s, 0), ', ', argRead(s, 1), ').map(|v| v.to_any())']
            : ['Any::known_dot(', argRead(s, 0), ', ', descriptor(id), ').end_call(|| Ok([', ...args.flatMap((x, k) => k === 0 ? [x] : [', ', x]), ']))']
        return map1(pure(result))(ok(cat([staticFunction(s), '(', nativeCode(s, id, native), ', ', s.tokens.number(`${length}`), ', [], ', represented(s, helperText(_helperText(id)('helper'))), ')', toAny])))
    }
    switch (tag) {
        case 'array': { return array(s, n[1], result) }
        case 'object': { return map1(pure(result))(object(s, n[1])) }
        case '()': {
            // A later expression can reassign a local slot. Snapshot the callee and earlier
            // arguments before evaluating it so each reference observes the original value.
            const lastExpression = n[2].findLastIndex(computed)
            const callee = borrowedOperand(s, n[1], lastExpression < 0)
            if (!hasSpread(n[2])) {
                const args = all(n[2].map((v, i) => borrowedOperand(s, /** @type {Value} */ (v), i >= lastExpression)))
                return map1(fallible(result))(map2((fn, items) => `Any::call_refs(${fn}, &[${items.join(', ')}])`)(callee, args))
            }
            return map1(fallible(result))(map2((fn, args) => `Any::call(${fn}, ${args})`)(callee, array(s, n[2])))
        }
        case 'memberPresent': {
            if (isAllowedCall(n[2])) {
                return map1(fallible(result))(knownReceiver(s, 'known_member_present', n[1], n[2]))
            }
            if (s.runtime === null) { return error(['a member presence query with no runtime in scope; the core may not use what it defines', n]) }
            return map1(fallible(result))(map2((v, k) => `Any::${propertyMethod(s, 'member_present')}(${v}, ${k}, ${runtimeExpr(s, true)})`)(borrowedOperand(s, n[1], !computedKey(n[2])), key(s, n[2])))
        }
        case '.': case '?.': case '?.()': {
            const step = /** @type {Step<Value> | undefined} */ (n[3])
            if (tag !== '?.()' && step !== undefined && knownCall(n[2], step)) {
                const open = knownReceiver(s, tag === '.' ? 'known_dot' : 'option_known_dot', n[1], /** @type {string} */ (n[2]))
                return map1(fallible(result))(map2((start, rest) => `${start}${rest}`)(open, knownStep(s, step, tag === '.')))
            }
            // The chain holds its receiver until it ends. A local is read in place where nothing the
            // chain runs can write it: a key that is at hand, and no step after the read.
            const receiver = borrowedOperand(s, n[1], step === undefined && tag !== '?.()' && !computedKey(n[2]))
            const open = tag === '.' ? map2((v, k) => `Any::${propertyMethod(s, 'dot')}(${v}, ${k})`)(receiver, key(s, /** @type {Key<Value>} */ (n[2])))
                : tag === '?.' ? map2((v, k) => `Any::${propertyMethod(s, 'option_dot')}(${v}, ${k})`)(receiver, keyThunk(s, /** @type {Key<Value>} */ (n[2])))
                : map2((v, args) => `Any::option_call(${v}, ${args})`)(expression(s, n[1], false), argumentThunk(s, /** @type {readonly (Value | readonly ['...', Value])[]} */ (n[2])))
            const args = ownCallArgs(s, n)
            if (args !== undefined) {
                return map1(fallible(result))(map2((start, thunk) => `${start}.end_call_native(${thunk})`)(open, argumentThunk(s, args)))
            }
            return map1(fallible(result))(map2((start, rest) => `${start}${rest}`)(open, steps(s, step, tag === '.', tag !== '?.()')))
        }
        case 'instanceof': { return map1(fallible(result))(flat(map1(v => cat([`Any::instanceof_(&${v}, `, vm('Constructor'), `::${n[2]})`]))(inspectionOperand(s, n[1])))) }
        case 'tryFold': {
            if (s.runtime === null) { return error(['a tryFold operator with no runtime in scope', n]) }
            const [, step, complete, source, initial] = n
            return map1(fallible(result))(flat(map1(args => cat([
                '{ ', s.tokens.keyword('let'), ' (fold_args, fold_body) = (', args,
                ', ', runtimeProperty(s, 'tryFold'), '); ',
                'Any::call(&fold_body, fold_args) }',
            ]))(array(s, [step, complete, source, initial]))))
        }
        case 'in': {
            return map1(fallible(result))(flat(map1(v => cat([`Any::in_(${v}, &`, stringKey(s, n[1]), ')']))(borrowedOperand(s, n[2], true))))
        }
        // Boolean is the shared `!!value` body. The tuple evaluates its
        // operand before lookup, with both outside the new bindings' scope.
        case 'Boolean': {
            if (s.runtime === null) { return error(['a Boolean operator with no runtime in scope; the core may not use what it defines', n]) }
            return map1(fallible(result))(flat(map1(v => cat(['{ ', s.tokens.keyword('let'), ' (boolean_value, boolean_body) = (', v,
                ', ', runtimeProperty(s, 'Boolean'), '); ',
                'Any::call(&boolean_body, [boolean_value]', toArray, toAny, ') }']))(expression(s, n[1], false))))
        }
        case ',': {
            const values = n[1]
            return values.length === 0 ? map1(pure(result))(ok(undefinedAny))
                : map2((/** @type {readonly string[]} */ before, /** @type {string} */ last) => `{ ${before.map(text => `${text}; `).join('')}${last} }`)(all(values.slice(0, -1).map(v => expression(s, v, false))), expression(s, values[Number(values.length - 1)], result))
        }
        default: {
            const lazy = tag === '&&' || tag === '||' || tag === '??' || tag === '?:'
            const infix = n.length === 3 && ['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'].includes(tag)
            const eager = (/** @type {Value} */ v) => infix || tag === 'String' ? grouped(s, v) : expression(s, v, false)
            const rest = (/** @type {Value} */ v) => lazy ? thunk(s, v) : eager(v)
            return map1(fallible(result))(flat(n.length === 2 ? map2((fn, v) => fn(v))(op1(tag), tag === 'typeof' || tag === '!' ? inspectionOperand(s, n[1]) : eager(n[1]))
                : n.length === 3 ? map3((fn, a, b) => fn(a, b))(op2(tag), eager(n[1]), rest(n[2]))
                    : map4((fn, a, b, c) => fn(a, b, c))(op3(tag), expression(s, n[1], false), rest(n[2]), rest(n[3]))))
        }
    }
}

/** Immediate value spelling reads only its already completed children. @type {(s: _Context, v: Value, result: boolean) => Result<Printed<string>, readonly unknown[]>} */
const expressionReady = (s, v, result) => {
    if (!(v instanceof Array)) { return map1(pure(result))(ok(primitiveExpr(s, v))) }
    const container = s.moduleInit ? mapGet(/** @type {_Names} */ (s.names).containers, v) : undefined
    if (container !== undefined) {
        return map1(pure(result))(ok(cat(['{ ', containerDeclaration(s, 'VALUE', container), ' ', vm(container.kind), '::from_static(&VALUE)', toAny, ' }'])))
    }
    switch (v[0]) {
        case 'ref': {
            const found = s.bindings.find(([id]) => id === v[1])
            if (found !== undefined) { return map1(pure(result))(ok(found[1])) }
            const id = originalBinding(s, v[1])
            const move = s.moveLocal === id || s.owner !== undefined && s.ownership !== undefined && mapGet(s.ownership.moves, id) === s.owner
            return map1(pure(result))(ok(code(`${binding(s, id)}${move ? '' : '.clone()'}`)))
        }
        case 'demand': { return plain(fallible(result)(`${binding(s, v[1])}()`)) }
        case 'function': { return map1(pure(result))(closure(s, v[1])) }
        case 'block': {
            const b = v[1]
            if (b.statements.length === 0 && b.exit[0] === 'throw') {
                return map1(text => fallible(result)(`Err::<Any, Any>(${text})`))(expression(s, b.exit[1], false))
            }
            return b.statements.length === 0 && b.exit[0] === 'yield' && b.exit[1].length === 1
                ? expression(s, b.exit[1][0], result)
                : map1(parts => braced(parts))(block(s, b, result, false, true))
        }
        case 'if': {
            return flat(map3((/** @type {string} */ condition, /** @type {readonly string[]} */ yes, /** @type {readonly string[]} */ no) =>
                `${s.tokens.keyword('if')} ${truth(condition)} ${braced(yes)} ${s.tokens.keyword('else')} ${braced(no)}`)(
                inspectionOperand(s, v[1]), block(s, v[2], result, false, true), block(s, v[3], result, false, true)))
        }
        default: { return operation(s, v, result) }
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
    return map2((args, rest) => `.${method}(${member ? `${runtimeExpr(s, true)}, ` : ''}${args})${rest}`)(
        argumentThunk(s, step[1]), terminal ? plain('') : steps(s, step[2], false, false))
}

/** Borrowed trait objects keep memo dependency diamonds out of closure types. @type {(s: _Context, m: Memo) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const memo = (s, m) => map1((/** @type {readonly string[]} */ body) => [
    `${s.tokens.keyword('let')} ${binding(s, m.valueSlot)} = std::cell::RefCell::new(None::<Any>);`,
    `${s.tokens.keyword('let')} ${binding(s, m.binding)}: &${s.tokens.keyword('dyn')} Fn() -> Result<Any, Any> = &|| -> Result<Any, Any> ${braced([
        `${s.tokens.keyword('if')} ${s.tokens.keyword('let')} Some(value) = ${binding(s, m.valueSlot)}.borrow().as_ref() { ${s.tokens.keyword('return')} Ok(value.clone()); }`,
        `${s.tokens.keyword('let')} value: Any = ${braced(body)};`,
        `*${binding(s, m.valueSlot)}.borrow_mut() = Some(value.clone());`,
        'Ok(value)',
    ])};`,
])(block(s, m.initializer, false, false, true))

/** A group member is always introduced by a required definition.
 * @type {(st: Statement) => PreparedFunction | null} */
const definedMember = st => st[0] === 'define' && st[2] instanceof Array && st[2][0] === 'function' && st[2][1].group !== undefined
    ? st[2][1] : null

/** @type {(s: _Context, statements: readonly Statement[]) => readonly _Task[]} */
const statementTasks = (s, statements) => statements.map((statement, i) => {
    const member = definedMember(statement)
    const ids = member?.group
    if (ids === undefined || statement[1] !== ids[0]) { return { kind: 'statement', context: s, statement } }
    const members = statements.slice(i, i + ids.length).map(st => /** @type {PreparedFunction} */ (definedMember(st)))
    return { kind: 'statement', context: s, statement, members }
})

/** One allocation carries every entry and its shared capture frame.
 * @type {(s: _Context, groupName: string, members: readonly PreparedFunction[]) => Result<Printed<string>, readonly unknown[]>} */
const groupDeclaration = (s, groupName, members) => {
    const frame = frameCaptures(members[0]).map(c => expression(s, c.value, false))
    const held = [...frame, ...(s.runtime === null ? [] : [plain(runtimeExpr(s, false))]), ...carried(s, members[0]).map(link => plain(linkValue(s, link.local)))]
    const entries = members.map(fn => cat([vm('GroupEntry'), ' { code: ', codePointer(s, codeName(fn), functionBody(s, fn)),
        `, length: ${s.tokens.number(`${fn.parameters.length}`)}, text: Some(${s.tokens.string(unwrap(stringLiteral(s.text(fn))))}) }`]))
    return flat(map1((/** @type {readonly string[]} */ slots) => cat([
        `${s.tokens.keyword('let')} ${groupName} = `, vm('Function'), '::function_group(',
        `[${slots.join(', ')}]`,
        ', [', ...entries.flatMap((item, i) => [i === 0 ? '' : ', ', item]), ']);',
    ]))(all(held)))
}

/** Fold a straight-line read/compute/write of the private loop slot. Only
 * move the old value if exactly one eager operand consumes it. Operands with
 * their own evaluation regions keep the ordinary snapshot spelling.
 * @type {(w: While) => Value | undefined} */
const loopUpdate = w => {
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
            if (snapshot(value[1]) && !(value[2] instanceof Array)) { return [value[0], source, value[2]] }
            return snapshot(value[2]) && !(value[1] instanceof Array) ? [value[0], value[1], source] : undefined
        }
        default: { return undefined }
    }
}

/** A prepared instruction has exactly one Rust spelling. @type {(s: _Context, st: Statement) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const statement = (s, st) => ok(/** @type {Printed<readonly string[]>} */ (mapGet(/** @type {NonNullable<_Context['ready']>} */ (s.ready)[10], st)))

/** A statement loop and a terminal loop share their lexical target and body. @type {(s: _Context, loop: readonly ['loop', LoopTarget, Block]) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const loopText = (s, loop) => map1(parts => [`'${loopLabel(s, loop[1])}: ${s.tokens.keyword('loop')} ${braced(parts)}`])(block(s, loop[2], false))

/** One binding spelling for compiler temporaries and corpus-supplied names. @type {(tokens: _Tokens, name: string, mutable: boolean, value: Result<Printed<string>, readonly unknown[]>) => Result<Printed<string>, readonly unknown[]>} */
const declaration = (tokens, name, mutable, value) => map1(text => `${tokens.keyword('let')} ${mutable ? `${tokens.keyword('mut')} ` : ''}${name}: Any = ${text};`)(value)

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
        case 'define': case 'slot': { return map1(text => [text])(declaration(s.tokens, binding(s, st[1]), st[0] === 'slot' && st[3], expression(s, st[2], false))) }
        case 'write': { return map1(text => [`${binding(s, st[1])} = ${text};`])(expression(s, st[2], false)) }
        case 'memo': { return memo(s, st[1]) }
        case 'block': { return map1(parts => [braced(parts)])(block(s, st[1], false)) }
        case 'if': { return map3((condition, yes, no) => [`${s.tokens.keyword('if')} ${truth(condition)} ${braced(yes)}${no.length === 0 ? '' : ` ${s.tokens.keyword('else')} ${braced(no)}`}`])(inspectionOperand(s, st[1]), block(s, st[2], false), block(s, st[3], false)) }
        case 'loop': { return loopText(s, st) }
        // `'while'`, the one statement left: `children` refuses any other
        default: {
            const w = /** @type {While} */ (st[1])
            const [, guard, update] = dependencies
            assert(guard.kind === 'value')
            return map3((initial, condition, body) => [
                `${s.tokens.keyword('let')} ${w.mutable ? `${s.tokens.keyword('mut')} ` : ''}${binding(s, w.slot)}: Any = ${initial};`,
                `'${loopLabel(s, w.target)}: ${s.tokens.keyword('while')} ${truth(condition)} ${braced(body)}`,
                `${s.tokens.keyword('let')} ${binding(s, w.result)}: Any = ${binding(s, w.slot)};`,
            ])(expression(s, w.initial, false), inspectionOperand(s, guard.value), update.kind === 'value'
                ? map1(value => [`${binding(s, w.slot)} = ${value};`])(expression(s, update.value, false))
                : block(s, w.body, false))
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

/** A typeof guard may inspect the slot in place when its snapshot is the only
 * declaration and the comparison's other operand is a literal string.
 * @type {(condition: Value) => Value} */
const loopCondition = condition => {
    if (!(condition instanceof Array) || condition[0] !== 'block') { return condition }
    const { statements, exit } = flattened(condition[1])
    const read = statements[0]
    const test = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : undefined
    if (statements.length !== 1 || read?.[0] !== 'define' || !(read[2] instanceof Array) || read[2][0] !== 'ref'
        || !(test instanceof Array) || (test[0] !== '===' && test[0] !== '!==') || typeof test[2] !== 'string') { return condition }
    const operand = test[1]
    return operand instanceof Array && operand[0] === 'typeof' && operand[1] instanceof Array
        && operand[1][0] === 'ref' && operand[1][1] === read[1] ? [test[0], ['typeof', read[2]], test[2]] : condition
}

/** @type {(s: _Context, b: Block, result: boolean, functionBody: boolean, valueBlock: boolean) => Result<Printed<readonly string[]>, readonly unknown[]>} */
const blockReady = (s, b, result, functionBody, valueBlock) => {
    const region = flattened(b)
    const exit = region.exit
    /** @type {Result<Printed<readonly string[]>, readonly unknown[]>} */
    const end = exit[0] === 'yield'
        ? b === s.tupleRoot ? map1(parts => [`Ok((${parts.join(', ')},))`])(all(exit[1].map(v => expression(s, v, false))))
            : exit[1].length === 0 ? ok(code([])) : map1(text => [text])(expression(s, exit[1][0], result))
        : exit[0] === 'loop' ? loopText(s, exit)
            : exit[0] === 'continue' || exit[0] === 'break' ? ok(code([`${s.tokens.keyword(exit[0])} '${loopLabel(s, exit[1])};`]))
                : exit[0] === 'throw' ? map1(text => [result ? `Err(${text})` : valueBlock ? `(Err::<Any, Any>(${text}))?` : `${s.tokens.keyword('return')} Err(${text});`])(expression(s, exit[1], false))
                    : map1(text => [functionBody ? text : `${s.tokens.keyword('return')} ${text};`])(expression(s, exit[2], true))
    return map2((parts, last) => [...parts.flat(), ...last])(all(region.statements.map(st => statement(s, st))), end)
}

/** One value spelling request in a selected invocation context. @type {(context: _Context, value: Value, result?: boolean) => _Task} */
const valueTask = (context, value, result = false) => ({ kind: 'value', context, value, result })

/** Name collection visits every key. Once a scope has its literal table, only
 * the operand of a computed key needs a value expression.
 * @type {(s: _Context, k: Key<Value>) => readonly _Task[]} */
const keyTasks = (s, operand) => {
    const k = s.native ? compiledKey(operand) : operand
    if (s.literals === undefined) { return [valueTask(s, k)] }
    return k instanceof Array ? [valueTask(s, k[1])] : []
}

/** One region spelling request, retaining its transfer context. @type {(context: _Context, b: Block, result?: boolean, functionBody?: boolean, valueBlock?: boolean) => _Task} */
const blockTask = (context, b, result = false, functionBody = false, valueBlock = false) => ({ kind: 'block', context, block: b, result, functionBody, valueBlock })

/** @type {(context: _Context, loop: readonly ['loop', LoopTarget, Block]) => readonly _Task[]} */
const loopTasks = (context, loop) => [blockTask({ ...context, moduleInit: false }, loop[2])]

/** @type {(context: _Context, step: Step<Value> | undefined, property: boolean, member: boolean) => _Task} */
const stepTask = (context, step, property, member) => ({ kind: 'steps', context, step, property, member })

/** @type {(context: _Context, values: readonly (Value | readonly ['...', Value])[]) => readonly _Task[]} */
const itemTasks = (context, values) => values.map(v => valueTask(context, v instanceof Array && v[0] === '...' ? v[1] : /** @type {Value} */ (v)))

/** A demanded memo already supplies a callable, rather than a thunk body. @type {(context: _Context, v: Value) => readonly _Task[]} */
const thunkTasks = (context, v) => {
    const value = thunkValue(v)
    return value instanceof Array && value[0] === 'demand' ? [] : [valueTask(context, value, true)]
}

/** @type {(s: _Context, step: _MemberCall, property: boolean) => readonly _Task[]} */
const knownTasks = (s, step, property) => {
    return [...itemTasks(s, step[1]), ...(step[0] === '|!()' || step[0] === '|()' && property ? [] : [stepTask(s, step[2], false, false)])]
}

/** Immediate requests keep continuations on the explicit work stack. @type {(context: _Context, n: Operator<Value>, result: boolean) => readonly _Task[]} */
const operationTasks = (context, n, result) => {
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
        case ',': { return n[1].map((v, i) => valueTask(context, v, i === n[1].length - 1 && result)) }
        case '&&': case '||': case '??': { return [valueTask(context, n[1]), ...thunkTasks(context, n[2])] }
        case '?:': { return [valueTask(context, n[1]), ...thunkTasks(context, n[2]), ...thunkTasks(context, n[3])] }
        default: { return n.length === 2 ? [valueTask(context, n[1])] : [valueTask(context, n[1]), valueTask(context, n[2])] }
    }
}

/** The same block may use different argument or capture slots in two functions.
 * @type {(s: _Context, fn: PreparedFunction) => _Task} */
const functionTask = (s, fn) => ({ kind: 'block', context: closureContext(s, fn), block: fn.body, callable: fn, result: true, functionBody: true, valueBlock: false })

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
                        ? [valueTask(s, b.exit[1][0], task.result)] : [blockTask(s, b, task.result, false, true)]
                }
                case 'if': { return [valueTask(s, v[1]), blockTask(s, v[2], task.result, false, true), blockTask(s, v[3], task.result, false, true)] }
                default: { return operationTasks(s, v, task.result) }
            }
        }
        case 'block': {
            const region = flattened(task.block)
            const last = region.statements.at(-1)
            const local = last?.[0] === 'while' ? last[1].result : last?.[0] === 'define' ? last[1] : undefined
            const final = local === undefined ? s : { ...s, moveLocal: local }
            const exit = region.exit
            const end = exit[0] === 'yield' ? task.block === s.tupleRoot ? exit[1].map(v => valueTask(s, v)) : exit[1].length === 0 ? [] : [valueTask(exit[1][0] instanceof Array && exit[1][0][0] === 'ref' ? final : s, exit[1][0], task.result)]
                : exit[0] === 'return' ? [valueTask(exit[2] instanceof Array && exit[2][0] === 'ref' ? final : s, exit[2], true)]
                    : exit[0] === 'throw' ? [valueTask(s, exit[1])] : exit[0] === 'loop' ? loopTasks(s, exit) : []
            return [...statementTasks(s, region.statements), ...end]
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
                case 'memo': { return [blockTask({ ...s, moduleInit: false }, st[1].initializer, false, false, true)] }
                case 'block': { return [blockTask(s, st[1])] }
                case 'if': { return [valueTask(s, st[1]), blockTask(s, st[2]), blockTask(s, st[3])] }
                case 'loop': { return loopTasks(s, st) }
                case 'while': {
                    const repeated = { ...s, moduleInit: false }
                    const update = loopUpdate(st[1])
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

/** A small fixed cache separates the spelling modes for the same child identity. @type {(task: _Task) => number} */
const taskKind = task => task.kind === 'value' ? task.result ? 1 : 0
    : task.kind === 'block' ? 2 + (task.result ? 1 : 0) + (task.functionBody ? 2 : 0) + (task.valueBlock ? 4 : 0)
        : task.kind === 'statement' ? 10 : 11 + (task.property ? 1 : 0) + (task.member ? 2 : 0)

/** @type {(task: _Task) => unknown} */
const taskInput = task => task.kind === 'value' ? valueKey(task.value) : task.kind === 'block' ? task.callable ?? task.block : task.kind === 'statement' ? task.statement : task.step

/** Render one completed frame using only local child lookups. @type {(task: _Task, dependencies: readonly _Task[], values: readonly _Output[]) => Result<_Output, readonly unknown[]>} */
const completed = (task, dependencies, values) => {
    const ready = generate(15, kind => fromEntries(dependencies.flatMap((child, i) => taskKind(child) === kind ? [/** @type {const} */ ([taskInput(child), values[Number(i)]])] : [])))
    const s = { ...task.context, ready }
    switch (task.kind) {
        case 'value': { return expressionReady(s, task.value, task.result) }
        case 'block': { return blockReady(s, task.block, task.result, task.functionBody, task.valueBlock) }
        case 'statement': { return statementReady(s, task.statement, dependencies, task.members) }
        // `'steps'`, the one kind left: every task is built in this module
        default: { return stepsReady(s, task.step, task.property, task.member) }
    }
}

/** The walk owns depth; each suspended frame holds only its immediate children. @type {(task: _Task) => Result<_Output, readonly unknown[]>} */
const spellingWalk = walk({
    enter: (/** @type {_Task} */ task) => {
        const dependencies = children(task)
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
 * VM literals one instruction loads from a descriptor, including names
 * introduced by the Rust backend. In a scope a callable's text and a static's
 * name are descriptors; a value printed outside one passes them as `&str`.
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
        bindings = { first: instructionBindings(top), tail: bindings }
        loops = { first: instructionLoops(top), tail: loops }
        pending = pushAll(children(top), tail)
    }
    return {
        literals, staticFunctions, staticBindings, containers, links,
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
    const task = blockTask({ ...options, tupleRoot: options.tuple ? b : undefined, tokens, native: true, moduleInit: true, bindings: external.map(e => [e.binding, [e.text, e.uses ?? []]]) }, b, true)
    const ids = namesOf(task)
    const known = size(options.known ?? empty)
    // A nonzero-sized static has its own address, which is the literal's
    // identity: two literals of a program are one value exactly when they
    // are one static.
    const declarations = mapEntries(ids.literals).filter(([, id]) => id >= known).map(([value, id]) => {
        const prefix = `${tokens.keyword('static')} LITERAL_${id}: `
        if (typeof value === 'string') {
            const shared = entry(knownStrings, value)
            if (shared !== undefined) {
                return code(`${tokens.keyword('use')} nanvm_lib::vm::known_strings::${shared} ${tokens.keyword('as')} LITERAL_${id};`)
            }
            const [tag, text] = asciiLiteral(value)
            const units = tag === 'ok' ? [vm('ascii'), `(${tokens.string(text)})`] : [vm('utf16'), `(${slice(tokens, utf16Units(value))})`]
            return cat([prefix, vm('StaticString'), ' = ', ...units, ';'])
        }
        return cat([prefix, vm('StaticBigInt'), ' = ', vm('bigint'), `(Sign::${value < 0n ? 'Negative' : 'Positive'}, ${slice(tokens, u64WordItems(value))});`])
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
const renderValue = tokens => (v, options, external = [], result = false) => /** @type {Result<Printed<string>, readonly unknown[]>} */ (
    run(valueTask({ ...options, tokens, bindings: external.map(e => [e.binding, [e.text, e.uses ?? []]]) }, v, result)))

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
 * The functions of `nanvm_lib::vm` that make a literal's descriptor, each
 * with the parameters, type and arguments of the wrapper a generated file
 * declares for it. They are `unsafe`: two descriptors of one value compare
 * as different values, and only the program that declares each literal
 * once can promise there is no second. A file states that once, in a
 * wrapper of the same name, and its declarations call the wrapper.
 *
 * @type {readonly (readonly [name: string, parameters: (lifetime: string) => string, type: string, call: string])[]}
 */
const descriptors = [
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
        const made = descriptors.filter(([name]) => vm.includes(name))
        const named = setValues(fromValues(vm.filter(name => !made.some(([m]) => m === name)))).toSorted()
        return [
            ...(made.some(([name]) => name === 'bigint') ? [`${tokens.keyword('use')} nanvm_lib::sign::Sign;`] : []),
            ...(unstable.length === 0 ? [] : useLine(tokens, 'nanvm_lib::vm::unstable', unstable)),
            ...(named.length === 0 ? [] : useLine(tokens, 'nanvm_lib::vm', named)),
            ...made.flatMap(([name, parameters, type, call]) => [
                '',
                `${tokens.keyword('const')} ${tokens.keyword('fn')} ${name}(${parameters(tokens.keyword('static'))}) -> ${type} {`,
                `${indent}${mark('comment')('// SAFETY: this generated program declares one descriptor for each literal value.')}`,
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
