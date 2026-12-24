/**
 * What the lowering carries through a function. These types live here, not
 * in `private.ts`, because the declarations of the
 * [flow helpers](./flow/module.f.js), which ship in the package, name them
 * ([`package.json` `files`](../../../package.json) excludes `private.d.ts`).
 *
 * @module
 */

import type { Error as ErrorResult, Ok, Result } from '../../types/result/types.ts'
import type { BindingId, Block, Capture, Function as FastFunction, Item, LoopTarget, Statement, Value } from '../../js/ast/types.ts'
import type { Typing } from '../check/typing/types.ts'
import type { ConstantOf, Fn, Interface, Module, OpName, Scope, Term, Type } from '../types.ts'
import type { Split } from '../split/types.ts'
import type { Represented, Stats as D1Stats } from './d1/bodies/types.ts'
import type { Past } from './scope/types.ts'

/**
 * What a binding of FAST stands for: a local of the IR, a term that does
 * nothing, which an argument of an inlined function or a constant gave, a
 * function of the module that the lowering makes, a function that the
 * function defines, a function of the module that it does not export, both
 * inlined, with the place where it is made if another function's body is
 * that place, a function literal that an inlined function is given and calls
 * once, an operator, a name of the L0 view, one of L1's native rows,
 * L1's error table, or,
 * where a constant's term reads the module's bindings, why the lowering
 * refuses a term that reads it.
 */
export type _Meaning =
    | readonly ['local', name: string]
    | readonly ['term', Term]
    | readonly ['function', name: string, shared: string | null]
    /** A function of fixed code `code` whose one value is the constant `shared`: a call of it calls the code. */
    | readonly ['code', code: string, shared: string]
    | readonly ['inline', FastFunction]
    | readonly ['closure', FastFunction, name: string, made?: _Place]
    | readonly ['callback', FastFunction, made: _Place]
    | readonly ['module', FastFunction]
    | readonly ['op', OpName]
    | readonly ['static', id: string]
    | readonly ['l0', name: string]
    | readonly ['native', name: string]
    | readonly ['errors', table: _Errors]
    | readonly ['refused', reason: string]

/** Where a function literal of another function's body is made: what the bindings stand for there, and what is being inlined. */
export type _Place = Pick<_Scope, 'bindings' | 'inlining' | 'returnTo'>

/** The tables of L1, as the runtime gives them: each export's name and its value, an array literal of numbers and strings, which the lowering makes a constant of. */
export type _Tables = readonly (readonly [name: string, value: Value])[]

/** The error table of L1, as the runtime gives it: each name and the text of its error, in their order. */
export type _Errors = readonly (readonly [name: string, text: string])[]

/** What an import of the module stands for: a name of the L0 view, one of L1's native rows, L1's error table, or why the lowering refuses a term that reads it. */
export type _Import =
    | readonly ['l0', name: string]
    | readonly ['native', name: string]
    | readonly ['errors', table: _Errors]
    | readonly ['refused', reason: string]

/** What an export of a module of the runtime stands for: an import, or one of L1's tables by its value, which a binding of the module holds as a constant. */
export type _Sourced = _Import | readonly ['table', value: Value]

/**
 * What a binding that the module defines stands for: one of its functions,
 * the arguments that hold its imports, an operator of the IR that a static
 * function is, a constant, by the value that defines it, an import, or why
 * the lowering refuses a term that reads it.
 */
export type _Global =
    | readonly ['function', FastFunction]
    | readonly ['args']
    | readonly ['op', OpName]
    | readonly ['static', id: string]
    | readonly ['constant', Value]
    | _Import

/** What the lowering made of a module-level definition: its constant, or why the lowering refused it. */
export type _Lowered = Result<readonly [name: string, ConstantOf<Term>], string>

/** A function or a constant that the lowering made, by its name, with the module's constants that it reads and the functions and constants that it calls or reads, each name once. */
export type _Reading<T extends Fn | ConstantOf<Term>> = {
    readonly entry: readonly [name: string, T]
    readonly reads: readonly string[]
    readonly uses: readonly string[]
}

/** What every term of a module sees: the signatures of its functions, the interfaces it imports and the types of the constants that it may read. */
export type _Context = {
    readonly functionOf: (name: string, f: FastFunction) => _Meaning
    readonly functions: Scope['functions']
    readonly imports: Scope['imports']
    readonly constants: Scope['constants']
    /** The checker's view of `functions`, `imports` and `constants`, made once (`Scope['prepared']`). */
    readonly prepared?: Scope['prepared']
    readonly closureOf: (f: FastFunction) => _Closure | null
    /** Whether a closure's frame holds the binding: its value is boxed where it is defined, once. */
    readonly framed?: ((b: BindingId) => boolean) | undefined
    /** Where a program outlines the functions of the module that a call would inline past a size. */
    readonly outline?: _Outline | undefined
    /** D1's representation of a program's object literal, by its entries array of FAST: `'object'` makes it the object it is where it stands. */
    readonly represent?: Represented['of'] | undefined
    /** Whether the type that came with a lowered term is taken as it is (`_LowerRuntime['trusted']`). */
    readonly trusted: boolean
    /** What the functions lowered before found of the calls that pass the bound on inlining. */
    readonly past?: Past | undefined
}

/** What the functions of a program lowered so far found of the calls that pass the bound on inlining, `limit`. */
export type _Held = { readonly limit: number | undefined, readonly past: Past | undefined }

/**
 * A program's bound on inlining: a call of a function of the module that
 * the module does not export, whose inlined term has more nodes than the
 * limit that `limitOf` gives the function being lowered, is a call of the
 * IR function that `nameOf` names for it, of `any` alone, as a function of
 * the module that calls itself is.
 */
export type _Outline = {
    readonly limitOf: (name: string) => number
    readonly nameOf: (f: FastFunction) => string | null
}

/**
 * A function of a module that an earlier lowering of it made, by name,
 * which a lowering keeps instead of lowering it again.
 */
export type _Reuse = (name: string) => Fn | undefined

/** The runtime of a lowering, `null` for a module of no program. */
export type _LowerRuntime = {
    readonly l0: string
    readonly native: string
    /**
     * The interface of the runtime's containers, which a program imports as `Arrays`: the lowering takes it from
     * who composes the program and reads from its rows what it may call, such as how many arguments a fixed call takes.
     */
    readonly arrays: Interface
    readonly errors?: { readonly specifier: string, readonly table: readonly (readonly [string, string])[] }
    /** L1's tables: the specifier of their module and each export's name and literal value ({@link _Tables}). */
    readonly tables?: { readonly specifier: string, readonly table: _Tables }
    readonly l1?: Module
    readonly checkedKind?: boolean
    readonly debug?: boolean
    readonly paged?: boolean
    /** Whether the heap has what a host takes that works in copies of the process, as the C host's effect runner does. */
    readonly copies?: boolean
    /** The representation of long strings that the program is composed with ({@link import('./composition/types.ts').Options}). */
    readonly strings?: 'stock' | 'narrow'
    readonly inlineLimit?: number | ((name: string) => number)
    readonly reuse?: _Reuse
    /**
     * D1's call-string depth and solver budget for a program (`defaultDepth`, `defaultBudget` where not given; absent is
     * `{}`, the default), or `false` for none: each literal then is what the lowering's own rules make of it, as before D1.
     */
    readonly d1?: false | { readonly depth?: number, readonly budget?: number }
    /**
     * Whether the type that the lowering carries with a term is taken as it is, as a build takes it. Absent, the
     * lowering asks the checker for the type of each such term too and throws where the two differ, which holds the
     * lowering's rules for types to the checker's at the price of the checker's reading.
     */
    readonly trusted?: boolean
} | null

/** A module that a lowering made, and the functions that it lowered, before it linked anything in. */
export type _Made = {
    readonly module: Module
    /** What the last check of its linking typed, or `null` where it was not linked. */
    readonly typing: Typing | null
    readonly made: readonly (readonly [string, Fn])[]
    /** What D1 decided for a program's object literals: absent for a module that is not a program. */
    readonly d1?: D1Stats
}

/** What the tasks of a program's lowering answered, each at its number: a function or why it is refused, `null` for a constant, and nothing where no task ran. */
export type _Answers = readonly (Result<_Reading<Fn>, string> | null | undefined)[]

/** A program opened for its lowering: `task` lowers the function `k`, and `whole` makes the module of the functions that the tasks made, each at its number, and of those that it lowers itself. */
export type _Opened = {
    readonly task: (k: number) => Result<_Reading<Fn>, string>
    readonly whole: (answers: _Answers | null) => Split<Result<_Made, string>>
}

/**
 * A module's lowering as a graph of `count` tasks: each answers a
 * function, or `null`, and the tasks that it leads to; `roots` are the
 * ones to begin with. `whole` makes the module of the answers, of which
 * any may be missing, and `alone` makes it with no task.
 */
export type _Tasks = {
    readonly count: number
    readonly roots: readonly number[]
    readonly task: (k: number) => readonly [Result<_Reading<Fn>, string> | null, readonly number[]]
    readonly whole: (answers: readonly (Result<_Reading<Fn>, string> | null | undefined)[]) => Split<Result<_Made, string>>
    readonly alone: () => Result<_Made, string>
}

/**
 * A function of FAST that a program makes as a value: the name of its
 * lifted code, the module's constant that holds its one value where it is
 * a function of the module, the value of the module that each of its
 * captures that reads no value of the function around it reads, and the
 * captures that do, in the order of its frame.
 */
export type _Closure = {
    readonly code: string
    /** The code takes its captures as parameters, before its own. */
    readonly direct?: true
    readonly shared: string | null
    readonly statics: readonly (readonly [BindingId, Value])[]
    readonly frame: readonly Capture[]
    /**
     * Where the function is a member of a group that a function defines:
     * the members, in their order, its place among them, and where its
     * frame starts in the group's, the frames of the members before it.
     */
    readonly group?: _Group
}

/** A member of a group that a function defines, which a program makes as a value of its own block (B2 of #4631). */
export type _Group = {
    readonly members: readonly FastFunction[]
    readonly index: number
    readonly offset: number
}

/**
 * A part of an array, an object or the arguments of a call that holds a
 * spread: one item, or, where `many`, a spread, whose term is the array or
 * the object that L1 makes of it.
 */
export type _Part = readonly [many: boolean, x: Term]

/** A loop whose body holds a term: its target in FAST, its label and the locals of its parameters. */
export type _Loop = readonly [target: LoopTarget, label: string, params: readonly string[]]

/**
 * Where a block's end stands: in a value, which a `yield` gives; at the end
 * of a function's body, where a `return` is the body's value; at the end
 * of a loop's body, where a `break` of that loop is the loop's value; or in
 * an arm of a statement that goes on with what follows it, `rest`, where a
 * `yield` binds the statement's results and goes on, and any other exit
 * ends where the statement's own tail, `outer`, says.
 */
export type _Tail = readonly ['value'] | readonly ['return'] | readonly ['loop', LoopTarget]
    | readonly ['rest', readonly BindingId[], (scope: _Scope) => _LoweredTerm, _Tail]

/**
 * The scope of a term: where it stands in the IR, as the checker reads it,
 * what each binding of FAST stands for there, and what one stands for that
 * the scope does not bind, and the import that a value reads from the
 * arguments of the module: nothing in a function, which reads the module's
 * bindings and imports through its captures, and in a constant's term,
 * which reads them itself, the module's binding and the import. Then how
 * many locals of FAST enclose it, which name the next one, the loops whose
 * bodies hold it, innermost first, the functions that are inlined around
 * it, innermost first, and the open label that a `return` of the innermost
 * leaves to where it does not end its body, the labels of
 * the builds whose callbacks hold it, innermost first, whose builders a
 * throw would leave behind, and what a capture
 * of a function of the module stands for, given the value that it
 * captures.
 */
export type _Scope = {
    readonly ir: Scope
    readonly bindings: readonly (readonly [BindingId, _Meaning])[]
    readonly outer: (b: BindingId) => _Meaning | null
    readonly imported: (v: Value) => _Import | null
    readonly depth: number
    readonly loops: readonly _Loop[]
    readonly inlining: readonly FastFunction[]
    readonly returnTo?: string | undefined
    readonly building: readonly string[]
    readonly module: (v: Value) => Result<_Meaning, string>
    readonly closureOf: (f: FastFunction) => _Closure | null
    /** Whether a closure's frame holds the binding: its value is boxed where it is defined, once. */
    readonly framed?: ((b: BindingId) => boolean) | undefined
    readonly outline?: _Outline | undefined
    readonly represent?: Represented['of'] | undefined
    /** Whether a `continue` gives the binding to a loop's parameter of `any`: its value is boxed where it is defined, once. */
    readonly continued?: ((b: BindingId) => boolean) | undefined
    /** Whether the type that came with a lowered term is taken as it is (`_LowerRuntime['trusted']`). */
    readonly trusted?: boolean | undefined
    /** What the lowering of the function has found, before the scope, of the calls that pass the program's bound (`withPast`). */
    readonly past?: Past | undefined
}

/** The cast that a value does before anything else. */
export type _FirstCast = (scope: _Scope, v: Item<Value>) => readonly [string, string] | 'nothing' | null

/**
 * What was lowered, with what the lowering knows of it, or why there is none.
 * It is a type of its own, not a `Result`, so that the checker of types tells
 * a result that keeps what is known from one that drops it.
 */
export type _LoweredOf<T> =
    | Ok<T>
    | readonly ['ok', T, _Told]
    | ErrorResult<string>
    | readonly ['error', string, _Refused]

/** A lowered term. */
export type _LoweredTerm = _LoweredOf<Term>

/** What the lowering knows of a term that it made: its type in the scope that it was lowered in, the depth after every local that it binds, and what its lowering found of the calls that pass the program's bound (`withPast`). */
export type _Told = { readonly type?: Type | undefined, readonly depth?: number | undefined, readonly past?: Past | undefined }

/** What goes with a refusal: the parameters to widen that a refused `continue` names, and what the lowering found before it, as in `_Told`. */
export type _Refused = { readonly wanted?: _Wanted | undefined, readonly past?: Past | undefined }

/** The loop some of whose parameters a `continue` gives values that they do not hold, by its FAST target, and for each parameter whether it is one. */
export type _Wanted = readonly [target: LoopTarget, places: readonly boolean[]]

/** A parameter of a loop: its type and its first value. */
export type _Started = readonly [type: Type, first: Term]

/** Lower a value in the scope where it stands. */
export type _LowerValue = (scope: _Scope, v: Value) => _LoweredTerm

/** Lower a block, using the recursive value lowering for its values. */
export type _LowerBlock = (lowerValue: _LowerValue, scope: _Scope, b: Block, tail: _Tail) => _LoweredTerm

/** What an inlined body ends with in place of its own exit: its statements, and what is lowered in the scope that they leave. */
export type _End = readonly [statements: readonly Statement[], rest: (scope: _Scope) => _LoweredTerm]

/** Lower a statement around the continuation in the scope that it leaves. */
export type _LowerStatement = (
    lowerValue: _LowerValue,
    lowerBlock: _LowerBlock,
    scope: _Scope,
    s: Statement,
    tail: _Tail,
    rest: (scope: _Scope) => _LoweredTerm,
) => _LoweredTerm

/** The arguments of a call that are lowered already, each where it stands, in the call's own scope: `null` for one that is not. */
export type _Arguments = readonly (_LoweredTerm | null)[]
