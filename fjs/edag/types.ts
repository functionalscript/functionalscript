/**
 * Type-level API for `fjs/edag/module.f.js`: `Exp`, the union of every EDAG
 * node kind — see the union immediately below for the current list, rather
 * than enumerating it here too, where it silently drifts stale as nodes are
 * added — each pinned against its rtti schema in the sibling module with
 * `Assert<Check<..., typeof ...>>`. Every tuple here is closed on both sides:
 * none of the schemas says `open`, so these types are exact rather than the
 * approximation `TupleTs` in `../rtti/ts/types.ts` describes.
 */

import type { Assert } from '../asserts/types.ts'
import type { Check, Check3 } from '../rtti/ts/types.ts'
import type { And, Equal } from '../types/ts/types.ts'
import type {
    _exp,
    _optionLambda,
    _optionPropertyLambda,
    helpers,
    intrinsics,
    array,
    arg,
    func,
    group,
    fn,
    indexedSelf,
    call,
    comma,
    constructorId,
    dot,
    exp,
    exps,
    frame,
    instanceOf,
    inOp,
    tryFoldOp,
    memberPresent,
    items,
    numberCast,
    object,
    op0,
    op0Id,
    op1,
    op1Id,
    op12,
    op12Id,
    op2,
    op2Id,
    op3,
    op3Id,
    logical,
    logicalId,
    optionCall,
    optionDot,
    optionLambda,
    optionPropertyLambda,
    primitive,
    properties,
    property,
    propertyLambda,
    spread,
    staticId,
} from './module.f.js'
import type { StaticPath } from '../js/static/types.ts'

// exp

export type Exp =
    | Primitive
    | Array
    | Object
    | Dot
    | Call
    | OptionDot
    | OptionCall
    | Comma
    | Op3
    | Logical
    | Op12
    | Op2
    | Op1
    | Op0
    | InstanceOf
    | In
    | TryFold
    | MemberPresent
    | Function
    | Group
    | Fn
    | IndexedSelf
    | Arg
    | Frame

// primitive

/**
 * Bare constant values, not operation nodes — `undefined` is deliberately
 * excluded, since `['undefined']` is a tagged `Op0` operation, not a bare
 * value; see `primitive` in `module.f.js`.
 */
export type Primitive = null | boolean | number | string | bigint

/** A literal description, with function leaves answered by `fromValue`'s hook. */
export type Plain<F extends globalThis.Function> =
    | Primitive
    | undefined
    | F
    | readonly Plain<F>[]
    | { readonly [k in string]?: Plain<F> }

// expressions

export type Exps = readonly Exp[]

// spread

export type Spread = readonly['...', Exp]

// array items

export type Items = Exp | Spread

// array

export type Array = readonly['[]', readonly Items[]]

// call arguments

/**
 * A call's arguments: the item list `[]` holds, read by position, so
 * `f(a, ...b)` is `['()', f, [a, ['...', b]]]` and the arguments are no
 * node of their own.
 */
export type Args = readonly Items[]

// property

export type Property = readonly[':', Exp, Exp]

// properties

export type Properties = Property | Spread

// object

export type Object = readonly['{}', readonly Properties[]]

// Number

export type NumberCast = readonly['Number', Exp]

// Index — shape only; see `index` in `module.f.js` for what this doesn't
// cover (e.g. denylisted property names like `constructor`)

export type Index = number | NumberCast | string

// chain lambdas — one type per state a chain can be in, named by the two bits
// of hidden control flow it carries: a live receiver (`Property`) and an open
// short-circuit region (`Option`). Neither bit live is a node boundary, which
// is why the fourth combination is an `Exp` and not a fourth type.
//
// A chain ends by **arity**: every production that can hand the chain on is
// written twice, once carrying its continuation and once one element shorter,
// so ending is the absence of that operand rather than a `null` in it. The
// tuples stay exact, which is what keeps a trailing hole unspellable.

/**
 * The continuation of a `Dot`: a receiver is live, no region is open.
 *
 * Only a call can be here — a property step would waste the receiver with no
 * region to keep it in, so `a.b.c` nests `Dot`s instead. `|()` is terminal
 * and so has only the shorter arity; `|?.()` opens a region and has both.
 */
export type PropertyLambda =
    | readonly['|()', Args]
    | readonly['|?.()', Args]
    | readonly['|?.()', Args, OptionLambda]

/**
 * The continuation of a step that produced a plain value inside an open
 * region: `OptionCall`'s, and every call step that stays in its region.
 */
export type OptionLambda =
    | readonly['|()', Args]
    | readonly['|()', Args, OptionLambda]
    | readonly['|.', Index]
    | readonly['|.', Index, OptionPropertyLambda]

/**
 * The continuation of a property step inside an open region: both bits live,
 * so this is the state with every production — the three ways a call can
 * relate to the region it sits in, plus the property step the region keeps
 * from leaving. `|!()` closes the region and is terminal, so it alone has a
 * single arity.
 */
export type OptionPropertyLambda =
    | OptionLambda
    | readonly['|?.()', Args]
    | readonly['|?.()', Args, OptionLambda]
    | readonly['|!()', Args]

// The chain states nest, and saying so beats restating the four productions
// the two option states share — which is what both of these used to do, and
// what `module.f.js`'s `regionProductions` now does once for the schema.
//
// These came here ahead of the schema pins below, for the reason those
// followed: a `@typedef` in `proof.f.js` is checked only where a statement
// follows it in the same block, and the `consistency` entry that held them
// was nothing but typedefs. A module-scope alias in a `.ts` file is resolved
// either way; `../AGENTS.md` §1.4 states the rule.

type _OptionInsideOptionProperty = Assert<Equal<OptionLambda extends OptionPropertyLambda ? true : false, true>>
type _PropertyInsideOptionProperty = Assert<Equal<PropertyLambda extends OptionPropertyLambda ? true : false, true>>

// ... and exactly which three productions the wider state adds, so a change
// to one of *those three*, or a containment broken, is a type error rather
// than a silent change of what the grammar admits.
//
// The shared segment is not theirs to pin, in either direction. An arm
// gained or lost there lands on both sides of the `Exclude` and cancels,
// so all three stay green — measured both ways, zero errors from these.
// The pin for the shared segment is `_OptionLambda` below, the schema
// against the type, which either change makes disagree.
type _OptionPropertyAdds = Assert<Equal<
    Exclude<OptionPropertyLambda, OptionLambda>,
    | readonly['|?.()', Args]
    | readonly['|?.()', Args, OptionLambda]
    | readonly['|!()', Args]>>

// call

export type Call = readonly['()', Exp, Args]

// dot

export type Dot =
    | readonly['.', Exp, Index]
    | readonly['.', Exp, Index, PropertyLambda]

// optionDot

export type OptionDot =
    | readonly['?.', Exp, Index]
    | readonly['?.', Exp, Index, OptionPropertyLambda]

// optionCall

export type OptionCall =
    | readonly['?.()', Exp, Args]
    | readonly['?.()', Exp, Args, OptionLambda]

// Comma

export type Comma = readonly[',', Exps]

// Op0Ids

export type Op0Id =
    | 'undefined' | 'args' | 'rest' | 'self' | 'entry' | 'hasEntry' | 'structEq' | 'refMap' | IntrinsicId | StaticId

/** An intrinsic's tag, the member's name: `'slice'`, `'charCodeAt'`. The list is `intrinsics` in `module.f.js`. */
export type IntrinsicId = (typeof intrinsics)[number][0]

/** A helper's tag: `'entry'`, `'hasEntry'`, `'refMap'` or an intrinsic's. The list is `helpers` in `module.f.js`. */
export type HelperId = (typeof helpers)[number][0]

/** A static function's tag, its path's keys joined by `.`: `'Object.is'`, `'Number.isInteger'`. */
export type StaticId = 'encodeURIComponent' | 'String.fromCharCode' | 'Object.is' | 'Object.entries' | 'Object.keys' | 'Object.values' | 'Object.fromEntries' | 'Number.isInteger' | 'Number.isSafeInteger' | 'Number.isNaN' | 'Number.isFinite' | 'Math.log2' | 'Math.trunc' | 'Math.floor' | 'Math.abs' | 'Math.sqrt' | 'Math.ceil' | 'Math.imul' | 'Math.max' | 'Math.min' | 'Math.fround' | 'Math.clz32' | 'Math.round'

/** A path's keys joined by `.`, the tag a static node carries for it. */
type Joined<P> = P extends readonly [infer G extends string, infer N extends string] ? `${G}.${N}`
    : P extends readonly [infer G extends string] ? G
    : never

export type Op0 = readonly[Op0Id]

/**
 * A function: what its `length` answers, canonical nonnegative integer
 * metadata; the slots of its frame, an array operand; its body; and, where
 * it has parameters past its `length`, `option`, the default of each in
 * order, never empty. Parameter `length + k` is its argument, or the value
 * of `option[k]` where the argument is `undefined`, evaluated at the call
 * before the body. An entry is a scope of its own, as the body is.
 */
export type Function =
    | readonly ['=>', length: number, frame: Exps, body: Exp]
    | readonly ['=>', length: number, frame: Exps, body: Exp, option: Exps]

/** One member's `length`, its independently scoped body and, as a {@link Function}'s, its `option`. */
export type GroupMember =
    | readonly [length: number, body: Exp]
    | readonly [length: number, body: Exp, option: Exps]
export type Group = readonly ['group', Exps, readonly GroupMember[]]
export type Fn = readonly ['fn', Group, number]
export type IndexedSelf = readonly ['self', number]

/** Constant index of an argument of the owning function's invocation: below the
 * limit on a function's length, and not bounded by the function's own. */
export type Arg = readonly ['arg', number]

/** Constant index of a slot of the owning function's frame. */
export type Frame = readonly ['frame', number]

// Op1Ids

export type Op1Id =
    | 'String' | 'Number' | 'BigInt' | 'Boolean' | '!' | '~' | 'typeof' | 'throw'

export type Op1 = readonly[Op1Id, Exp]

// Op2Ids

export type Op2Id =
    | '===' | '!==' | '>' | '>=' | '<' | '<='
    | '*' | '/' | '%' | '**'
    | '&' | '|' | '^' | '<<' | '>>' | '>>>'

export type Op2 = readonly[Op2Id, Exp, Exp]

// Op12Ids — the tags legal at both arities. Disjoint from `Op1Id` and
// `Op2Id`, so those two still fix an operand count by membership alone;
// here the node's length does, one closed tuple per arity like a chain step.

export type Op12Id = '+' | '-'

export type Op12 =
    | readonly[Op12Id, Exp]
    | readonly[Op12Id, Exp, Exp]

// Op3Ids — the conditional, and the first node whose operand shape is lazy
// on its own account: the condition is established, then exactly one arm.
// See `op3` in `module.f.js`.

export type Op3Id = '?:'

export type Op3 = readonly[Op3Id, Exp, Exp, Exp]

// LogicalIds — `&&`, `||` and `??`: the left operand is established, the
// right one only where the left decides nothing. A kind of its own, not
// `Op2Id`, whose operands are both established. See `logical` in
// `module.f.js`.

export type LogicalId = '&&' | '||' | '??'

export type Logical = readonly[LogicalId, Exp, Exp]

// Instance check — one operand and a constructor *name*, which is no
// operand: `Over` keeps it as the literal it is. See `instanceOf` in
// `module.f.js`.

export type ConstructorId = 'Array'

export type InstanceOf = readonly['instanceof', Exp, ConstructorId]

// Entry check — a key *spelling*, which is no operand, and one operand:
// `Over` keeps the key as the string it is. See `inOp` in `module.f.js`.

export type In = readonly['in', string, Exp]

export type TryFold = readonly['tryFold', Exp, Exp, Exp, Exp]

/** Internal member-call presence query; the key uses existing index conversion. */
export type MemberPresent = readonly ['memberPresent', Exp, Index]

/** The operator ids at every arity: the tag of an operator node. */
export type OpId = Op1Id | Op2Id | Op12Id | Op3Id | LogicalId | InstanceOf[0] | In[0]

// Operation nodes by tag

/** The operation nodes: every `Exp` but a primitive. */
export type ExpOp = Extract<Exp, readonly unknown[]>

type Get0<T extends ExpOp, K extends ExpOp[0]> =
    T extends readonly [infer Op, ...readonly unknown[]]
        ? K extends Op
            ? T
            : never
        : never

/**
 * The tag → node-tuple correlation as one mapped type, so that a dispatcher
 * generic over `K` sees a handler table's `[K]` as the one signature for
 * `TagMap[K]` rather than the union of every handler's — the
 * correlated-union workaround (microsoft/TypeScript#47109). Indexing a
 * table with a non-generic union key still yields the uncallable union, so
 * dispatch must go through such a `K`; `operation` in
 * [`operations`](./host/operations/module.f.js) and the walk in
 * [`analysis`](./analysis/module.f.js) both do.
 */
export type TagMap = { readonly[K in ExpOp[0]]: Get0<ExpOp, K> }

// The correlation pinned tag by tag, the tags whose node kinds are not
// `op1`/`op2` included. Each was falsified once and seen to fail before
// being restored (`../AGENTS.md` §1.4).

type _MulIsOp2 = Assert<Equal<TagMap['*'], Op2>>
type _NotIsOp1 = Assert<Equal<TagMap['!'], Op1>>
type _PlusIsOp12 = Assert<Equal<TagMap['+'], Op12>>
type _MinusIsOp12 = Assert<Equal<TagMap['-'], Op12>>
type _ConditionalIsOp3 = Assert<Equal<TagMap['?:'], Op3>>
type _AndIsLogical = Assert<Equal<TagMap['&&'], Logical>>
type _NullishIsLogical = Assert<Equal<TagMap['??'], Logical>>
type _InstanceofIsInstanceOf = Assert<Equal<TagMap['instanceof'], InstanceOf>>
type _InstanceofIsOpId = Assert<Equal<Extract<OpId, 'instanceof'>, 'instanceof'>>
type _InIsIn = Assert<Equal<TagMap['in'], In>>
type _InIsOpId = Assert<Equal<Extract<OpId, 'in'>, 'in'>>
type _MemberPresentTag = Assert<Equal<TagMap['memberPresent'], MemberPresent>>
type _BracketsIsArray = Assert<Equal<TagMap['[]'], Array>>
type _CallIsCall = Assert<Equal<TagMap['()'], Call>>
type _DotIsDot = Assert<Equal<TagMap['.'], Dot>>

// The node kinds over another operand type

/**
 * A chain step whose operands are `E`, and whose naming operand — `|.`'s —
 * is `I`. The EDAG keeps three step types, one per state a chain can be
 * in; over another operand type there is one, since which step may follow
 * which is the schema's question, settled before a graph is read by the
 * consumers that use this — an executor's step walk carries no state.
 */
export type StepOver<E, I = E> =
    | readonly ['|()', ItemsOver<E>]
    | readonly ['|()', ItemsOver<E>, StepOver<E, I>]
    | readonly ['|.', I]
    | readonly ['|.', I, StepOver<E, I>]
    | readonly ['|?.()', ItemsOver<E>]
    | readonly ['|?.()', ItemsOver<E>, StepOver<E, I>]
    | readonly ['|!()', ItemsOver<E>]

/** An item list whose operands are `E`, an array's or a call's arguments: {@link Items} translated, a spread's operand included. */
export type ItemsOver<E> = readonly (E | readonly ['...', E])[]

/**
 * One position of a node kind, by the type the EDAG declares for it: an
 * operand position becomes `E`, a naming position `I`, an operand list a
 * list of them, a continuation a {@link StepOver}, and a tag stays the tag.
 */
type Position<T, E, I> =
    Equal<T, Exp> extends true ? E :
    Equal<T, Group> extends true ? E :
    Equal<T, readonly GroupMember[]> extends true ? readonly (readonly [number, E] | readonly [number, E, readonly E[]])[] :
    Equal<T, Index> extends true ? I :
    Equal<T, Exps> extends true ? readonly E[] :
    Equal<T, readonly Items[]> extends true ? ItemsOver<E> :
    Equal<T, readonly Properties[]> extends true ? readonly (readonly [':', E, E] | readonly ['...', E])[] :
    Equal<T, PropertyLambda> extends true ? StepOver<E, I> :
    Equal<T, OptionLambda> extends true ? StepOver<E, I> :
    Equal<T, OptionPropertyLambda> extends true ? StepOver<E, I> :
    T

/**
 * The node kinds `T` with every operand position translated, one tuple per
 * arity as in the EDAG: `Over<ExpOp, E>` is the operation nodes whose
 * operands are `E` rather than `Exp` — indices into a table for the
 * analysis, values for a table of operations — and a node kind added to
 * the EDAG is a node kind there without a second declaration. `Over<ExpOp,
 * Exp>` admits every `ExpOp`, which is what lets one table of operations
 * serve the EDAG's own nodes and a table's entries alike.
 */
export type Over<T, E, I = E> = T extends readonly unknown[] ? { readonly [K in keyof T]: Position<T[K], E, I> } : never

type _OverExp = Assert<Equal<ExpOp extends Over<ExpOp, Exp> ? true : false, true>>
type _OverOp2 = Assert<Equal<Over<Op2, 0>, readonly [Op2Id, 0, 0]>>
type _OverDot = Assert<Equal<Over<Dot, 0, 1>,
    | readonly ['.', 0, 1]
    | readonly ['.', 0, 1, StepOver<0, 1>]>>
type _OverIsClosed = Assert<And<
    Equal<Over<ExpOp, 0> extends readonly [ExpOp[0], ...readonly unknown[]] ? true : false, true>,
    Equal<Over<Call, 0>, readonly ['()', 0, ItemsOver<0>]>>>

// Each RTTI constant in `./module.f.js` matches its declared type above.
//
// These were `proof.f.js`'s `consistency` entry, whose body was nothing but
// typedefs — so none of them bound to anything and all 28 were green whatever
// they claimed (`../AGENTS.md` §1.4). At module scope in a `.ts` file an alias
// is resolved on sight, so each one below was falsified once and seen to fail
// before being restored.
//
// `Check3` is for the three schemas that are thunks behind a `Phantom`: it
// checks the raw thunk as well as the wrapped export, since checking only the
// wrapped one is a tautology — `Ts<>` short-circuits to the annotation.

type _ExpAssert = Assert<Check3<Exp, typeof _exp, typeof exp>>
type _Group = Assert<Check<Group, typeof group>>
type _Fn = Assert<Check<Fn, typeof fn>>
type _IndexedSelf = Assert<Check<IndexedSelf, typeof indexedSelf>>
type _Function = Assert<Check<Function, typeof func>>
type _Arg = Assert<Check<Arg, typeof arg>>
type _Frame = Assert<Check<Frame, typeof frame>>
type _OverFunction = Assert<Equal<Over<Function, 0>,
    | readonly ['=>', number, readonly 0[], 0]
    | readonly ['=>', number, readonly 0[], 0, readonly 0[]]>>
type _OverArg = Assert<Equal<Over<Arg, 0>, readonly ['arg', number]>>
type _OverFrame = Assert<Equal<Over<Frame, 0>, readonly ['frame', number]>>
// The constructor name survives translation as the name it is, not an operand.
type _OverInstanceOf = Assert<Equal<Over<InstanceOf, 0>, readonly ['instanceof', 0, 'Array']>>
type _ConstructorId = Assert<Check<ConstructorId, typeof constructorId>>
type _InstanceOf = Assert<Check<InstanceOf, typeof instanceOf>>
// The key survives translation as the spelling it is, not an operand.
type _OverIn = Assert<Equal<Over<In, 0>, readonly ['in', string, 0]>>
type _In = Assert<Check<In, typeof inOp>>
type _TryFold = Assert<Check<TryFold, typeof tryFoldOp>>
type _MemberPresent = Assert<Check<MemberPresent, typeof memberPresent>>
type _OverMemberPresent = Assert<Equal<Over<MemberPresent, 0, 1>, readonly ['memberPresent', 0, 1]>>
type _Primitive = Assert<Check<Primitive, typeof primitive>>
type _Exps = Assert<Check<Exps, typeof exps>>
type _Spread = Assert<Check<Spread, typeof spread>>
type _Items = Assert<Check<Items, typeof items>>
type _Array = Assert<Check<Array, typeof array>>
type _Property = Assert<Check<Property, typeof property>>
type _Properties = Assert<Check<Properties, typeof properties>>
type _Object = Assert<Check<Object, typeof object>>
type _NumberCast = Assert<Check<NumberCast, typeof numberCast>>
type _OptionLambda = Assert<Check3<OptionLambda, typeof _optionLambda, typeof optionLambda>>
type _OptionPropertyLambda = Assert<Check3<OptionPropertyLambda, typeof _optionPropertyLambda, typeof optionPropertyLambda>>
type _PropertyLambda = Assert<Check<PropertyLambda, typeof propertyLambda>>
type _Call = Assert<Check<Call, typeof call>>
type _Dot = Assert<Check<Dot, typeof dot>>
type _OptionDot = Assert<Check<OptionDot, typeof optionDot>>
type _OptionCall = Assert<Check<OptionCall, typeof optionCall>>
type _Comma = Assert<Check<Comma, typeof comma>>
type _Op0Id = Assert<Check<Op0Id, typeof op0Id>>
type _StaticId = Assert<Check<StaticId, typeof staticId>>
// The tags are the admitted paths, one for one: a path with no tag, or a
// tag no path admits, fails here.
type _StaticIds = Assert<Equal<StaticId, Joined<StaticPath>>>
type _Op0 = Assert<Check<Op0, typeof op0>>
type _Op1Id = Assert<Check<Op1Id, typeof op1Id>>
type _Op1 = Assert<Check<Op1, typeof op1>>
type _Op2Id = Assert<Check<Op2Id, typeof op2Id>>
type _Op2 = Assert<Check<Op2, typeof op2>>
type _Op12Id = Assert<Check<Op12Id, typeof op12Id>>
type _Op12 = Assert<Check<Op12, typeof op12>>
type _Op3Id = Assert<Check<Op3Id, typeof op3Id>>
type _Op3 = Assert<Check<Op3, typeof op3>>
type _LogicalId = Assert<Check<LogicalId, typeof logicalId>>
type _Logical = Assert<Check<Logical, typeof logical>>
