/**
 * Prints the shared operator test data as Rust.
 *
 * The output is the directory `nanvm/lib/tests/test/gen.corpus/`: a file per
 * group, one statement per case, calling the hand-written helpers in
 * `nanvm/lib/tests/test/harness.rs`, and a `mod.rs` that runs them all. Only
 * the helpers are written by hand — a new operator case is added to
 * [`../module.f.js`](../module.f.js) and appears on both the JavaScript and
 * the Rust side at once.
 *
 * Each statement is printed from the EDAG expression the case denotes, the
 * same expression [`../proof.f.js`](../proof.f.js) evaluates, so the two
 * consumers read one program rather than each reading the case its own way.
 * [`fjs/edag/rust`](../../edag/rust/module.f.js) admits each graph through
 * the common FAST conversion and preparation passes, then the prepared Rust
 * serializer spells it. The `.rs` output branch of `fjs compile` uses this
 * same pipeline. What stays here is everything
 * test-corpus-specific: naming a group's Rust function, the per-group `let`
 * bindings a case's shared operands need, and the assertion statements
 * themselves.
 *
 * Rust naming is this module's alone and never leaks back into the shared
 * data: {@link rustName} maps a group's key to a Rust identifier explicitly,
 * because `snakeCase` over a punctuation tag such as `*` produces nothing
 * usable.
 *
 * No emitted item carries `#[rustfmt::skip]`: the line layout here is one
 * statement per case, and `cargo fmt -- --check` runs in CI, so the
 * formatting policy is declared once for the whole module, as
 * `#[rustfmt::skip]` on its `mod generated;` in the hand-written
 * `nanvm/lib/tests/test/main.rs`. Not as an inner `#![rustfmt::skip]` here:
 * a custom inner tool attribute is unstable on stable Rust.
 *
 * @module
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { RuntimeUses } from '../../edag/rust/types.ts'
 * @import { Bundle } from '../../compiler/rust/types.ts'
 * @import { Printed, Uses } from '../../rust/serializer/types.ts'
 * @import { Data, Expectation, Group, SharedNode, Value } from '../types.ts'
 *
 * @example
 *
 * ```js
 * import { generate } from './module.f.js'
 * import { data } from '../module.f.js'
 *
 * generate(data, runtimeGraph) // the files of `nanvm/lib/tests/test/gen.corpus/`
 * ```
 */

import {
    caseExp,
    casesOf,
    groupKey,
    isThrows,
    orders,
    sharedExp,
    valueExp,
} from '../module.f.js'
import { snakeCase, stringLiteral } from '../../media/rust/module.f.js'
import { unwrap } from '../../types/result/module.f.js'
import { generatedHeader, indent } from '../../media/rust/item/module.f.js'
import { bindingPrinted, needsRuntime, printedExpWith, runtimeUsesOf, scopeWith } from '../../edag/rust/module.f.js'
import { braced, plainPrinter, usesOf } from '../../rust/serializer/module.f.js'
import { empty as noLiterals } from '../../types/map/module.f.js'
import { bundleBindings, bothUses, moduleDeclaration } from '../../compiler/rust/module.f.js'
import { bundleOf } from '../../compiler/rust/runtime/module.f.js'
import { entry, hasEntry } from '../../types/object/entry/module.f.js'

/** The name a group's `run` binds the runtime value to, {@link groupFile}. */
const runtimeName = 'rt'

const scopeOf = scopeWith(plainPrinter)

/** An expression with the names it spells. @type {(e: Exp) => Printed<string>} */
const printedNode = e => unwrap(printedExpWith(plainPrinter)([], runtimeName)(e))

/** @type {(e: Exp) => string} */
export const nodeExpr = e => printedNode(e)[0]

/**
 * Where this printer's output goes, relative to the repository root: a
 * directory of its own, every file in it generated.
 *
 * Under `tests/test/` rather than `tests/`: cargo turns every `tests/*.rs`
 * into its own test target, so a generated file directly in `tests/` would
 * be built as a second, harness-less crate. Inside `tests/test/` it is an
 * ordinary submodule of the `tests/test/main.rs` target, which includes
 * `mod.rs` by `#[path]`, a `gen.` name being no Rust identifier.
 *
 * One file per group rather than one for the corpus: a file is written as a
 * UTF-8 bit vector, which `fjs/types/bit_vec` caps at `maxLength`, and the
 * corpus as one file had grown to within a few kilobytes of it. A group
 * stays far below the cap, and a new group is a new file.
 */
export const directory = 'nanvm/lib/tests/test/gen.corpus'

/**
 * The Rust function name for each group the corpus covers, keyed by
 * `groupKey`: the operation tag, or for an `Op12` group the tag and its
 * arity, since `-` at one operand and at two are two functions.
 *
 * Written out rather than derived: canonical ids and source logical labels
 * may be punctuation, and the
 * generated function names are this printer's concern and stay stable when an
 * id is respelled — `neg` and `unary_plus` were named for the ids `neg` and
 * `unaryPlus` and kept their names when those became `-` and `+`.
 *
 * @type {{ readonly [k in string]?: string }}
 */
export const rustName = {
    '?:': 'conditional',
    '+/1': 'unary_plus',
    '-/1': 'neg',
    '~': 'bitwise_not',
    '*': 'mul',
    '/': 'div',
    '**': 'pow',
    '-/2': 'sub',
    '+/2': 'add',
    '%': 'rem',
    '&': 'bitand',
    '|': 'bitor',
    '^': 'bitxor',
    '<<': 'shl',
    '>>': 'shr',
    '>>>': 'unsigned_right_shift',
    '<': 'lt',
    '<=': 'le',
    '>': 'gt',
    '>=': 'ge',
    '!': 'not',
    '&&': 'logical_and',
    '||': 'logical_or',
    '??': 'nullish_coalescing',
    '===': 'eq',
    '!==': 'ne',
    typeof: 'typeof_',
    'instanceof Array': 'instanceof_array',
    'in "x"': 'in_x',
    'in "0"': 'in_0',
    'in "length"': 'in_length',
    throw: 'throw',
    String: 'string_coercion',
    Number: 'number_cast',
    BigInt: 'bigint_cast',
}

/**
 * What a key names in {@link rustName}. A key with no entry is a gap here,
 * not a case to print a plausible wrong function name for.
 *
 * @type {(id: string) => string}
 */
const operatorFnName = id => {
    const v = entry(rustName, id)
    if (v === undefined) { throw ['no Rust for', id] }
    return v
}

/**
 * A group's Rust function name: {@link rustName}'s entry for an operator,
 * and for a method `method_` and the name in snake case — a method name is
 * already an identifier, which is what {@link rustName} exists to supply
 * for a punctuation tag, and `method_` keeps it from colliding with one.
 *
 * @type {(g: Group) => string}
 */
export const fnName = g => hasEntry(g, 'method') ? `method_${snakeCase(g.method)}` : operatorFnName(groupKey(g))

/**
 * A statement's lines, indented into the group's function — one, unless a
 * lazy operand's thunk binds temporaries of its own, a block over several
 * (`fjs/edag/rust`'s printer) — or, for a statement `nanvm-lib` cannot
 * pass yet, the same commented out, keeping the case visible in the
 * generated file as the work still to do.
 *
 * Reason and statement together, on the statement's first line: a group
 * where every case carries the same `rust` reason (an operator with no
 * `nanvm-lib` implementation at all, such as `&`) would otherwise repeat
 * that reason on its own line before each one, doubling the line count for
 * no new information.
 *
 * @type {(reason: string|undefined) => (statement: string) => readonly string[]}
 */
const emit = reason => statement => statement.split('\n').map((line, i) =>
    `${indent}${reason === undefined ? '' : i === 0 ? `// TODO: ${reason}: ` : '// '}${line}`)

/**
 * A case's name as the Rust string literal `check` takes. The names are the
 * corpus's own, so one `stringLiteral` refuses is a defect in the corpus,
 * not an input to report: unwrapped, as {@link nodeExpr} above unwraps the
 * printer for the same reason.
 *
 * @type {(name: string) => string}
 */
const nameLiteral = name => unwrap(stringLiteral(name))

/** A case's assertion with the names its expected value spells. @type {(expected: Expectation) => (name: string) => (result: string) => Printed<string>} */
const assertion = expected => name => result => {
    if (isThrows(expected)) { return [`check_throws(${nameLiteral(name)}, ${result});`, []] }
    const [value, uses] = printedNode(valueExp(expected))
    return [`check(${nameLiteral(name)}, ${result}, ${value});`, uses]
}

/**
 * `true` when `e` reaches `n` — the arrays are the graph, so this is the
 * whole of "does this expression use that node".
 *
 * @type {(e: unknown, n: Exp) => boolean}
 */
const reaches = (e, n) =>
    e === n || (e instanceof Array && e.some(x => reaches(x, n)))

/**
 * The shared nodes one group's statements need bound, in order.
 *
 * Reaching the node is the whole test, with no transitive step to take: a
 * node shared *through* another — `wrapper` holding `base` — is that node by
 * identity, so it is literally inside the same expression and `reaches`
 * finds it there. A group that reaches none gets no bindings, which is every
 * group but `'==='`, and is why their printed functions are what they were.
 *
 * @type {(shared: readonly SharedNode[]) => (g: Group) => readonly SharedNode[]}
 */
const usedShared = shared => g => {
    const exps = casesOf(g).flatMap(
        c => orders(g)(c).map(([, args]) => caseExp(shared)(g)(args)))
    return shared.filter(([, n]) => exps.some(e => reaches(e, n)))
}

/** The first lines of every file this printer writes. */
const header = [
    generatedHeader('`npm run gen` from `fjs/nanvm/module.f.js`', 'change the shared test data and regenerate'),
    '',
]

/** @type {Uses} */
const noUses = { vm: [], unstable: [] }

/**
 * One group's file: its cases as the statements of one function, `run`,
 * named by the module the file is rather than by itself. The harness's
 * glob supplies the assertions and what an expected value names; the
 * `use` lines are the names the file's scopes spell.
 *
 * Each file is one program. Its literal arrays, objects and functions are statics. Where a case or a
 * shared value reaches the runtime — a member call, a static read — `run`
 * builds the runtime value first, `rt`, pruned to what the group's cases
 * use together (`bundle`); a group that reaches none builds nothing. The
 * runtime and the cases share one set of literal statics: each case reads
 * those declared before it and declares only its own, at the level of
 * `run`, ahead of its statement. A case commented out declares nothing a
 * later case reads.
 *
 * @type {(shared: readonly SharedNode[], bundle: (uses: RuntimeUses) => Bundle) => (g: Group) => string}
 */
const groupFile = (shared, bundle) => g => {
    const used = usedShared(shared)(g)
    /** @type {(s: SharedNode) => readonly[Exp, string]} */
    const binding = ([k, node]) => [node, `${snakeCase(k)}.clone()`]
    const bindings = used.map(binding)
    const cases = casesOf(g).flatMap(c => orders(g)(c).map(([name, args]) => /** @type {const} */ ([c, name, caseExp(shared)(g)(args)])))
    /** @type {readonly Exp[]} */
    const roots = [...used.map(([, node]) => node), ...cases.map(([, , e]) => e)]
    // Compare every native `in` result with the shared FJS body, including the thrown value.
    const membership = hasEntry(g, 'key')
    const requested = runtimeUsesOf(roots)
    /** @type {RuntimeUses['operators']} */
    const operators = membership ? [...requested.operators, 'in'] : requested.operators
    const runtime = membership || roots.some(root => needsRuntime(root))
        ? bundle({ ...requested, operators }) : undefined
    const rt = /** @type {const} */ (['{}', []])
    // An initializer is printed against the bindings established before
    // it, so a `ref` to an earlier shared value clones that binding
    // rather than constructing a second object. Printed without them the
    // Rust heap graph would not be the graph the nodes describe.
    const links = runtime?.links
    const lets = used.map(([k, node], i) => unwrap(bindingPrinted(bindings.slice(0, i), snakeCase(k), runtimeName, links)(node)))
    let known = runtime?.scope.literals ?? noLiterals
    let uses = bothUses(runtime?.scope.uses ?? noUses, usesOf(lets.flatMap(([, names]) => names)))
    /** @type {readonly string[]} */
    let statements = []
    for (const [c, name, e] of cases) {
        const scope = unwrap(scopeOf(e, undefined, runtimeName, bindings, known, links))
        const result = `scope(|| ${braced(scope.lines)})`
        // Bind the reference graph's runtime object to the one this group built.
        const reference = e instanceof Array && e[0] === 'in'
            ? unwrap(scopeOf(['()', ['.', rt, 'in'], [e[1], e[2]]], undefined, runtimeName, [...bindings, [rt, runtimeName]], scope.literals, links))
            : undefined
        const [check, expected] = assertion(c.expected)(name)(reference === undefined ? result
            : `{ let actual = ${result}; assert_eq!(actual, scope(|| ${braced(reference.lines)})); actual }`)
        statements = [...statements, ...emit(c.rust)([...scope.statics, ...(reference?.statics ?? []), check].join('\n'))]
        if (c.rust === undefined) {
            known = reference?.literals ?? scope.literals
            uses = bothUses(bothUses(uses, scope.uses), usesOf(expected))
            if (reference !== undefined) { uses = bothUses(uses, reference.uses) }
        }
    }
    return [
        ...header,
        'use crate::harness::*;',
        ...plainPrinter.imports(uses),
        '',
        // Identical prepared arms still evaluate their condition; preserve that
        // program rather than adding a corpus-specific simplification pass.
        '#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]',
        'pub fn run() {',
        ...(runtime === undefined ? [] : bundleBindings(plainPrinter, runtimeName, runtime, false)),
        ...lets.flatMap(([text]) => text.split('\n').map(line => `${indent}${line}`)),
        ...statements,
        '}',
        '',
    ].join('\n')
}

/**
 * The directory's `mod.rs`: a module declaration per group, then `all`, which runs them in the
 * corpus's order. The declarations are sorted, the order `rustfmt`
 * would keep them in, though the module-wide skip leaves this file as
 * printed too.
 *
 * @type {(data: Data) => string}
 */
const modFile = data => {
    const names = data.groups.map(fnName)
    return [
        ...header,
        ...names.toSorted().map(moduleDeclaration),
        '',
        'pub fn all() {',
        ...names.map(n => `${indent}${n}::run();`),
        '}',
        '',
    ].join('\n')
}

/**
 * Every file of the corpus's Rust, named relative to {@link directory}:
 * `mod.rs`, then one `.rs` per group, named by its function name, each
 * carrying what its cases use of the runtime module `runtime`.
 *
 * @type {(data: Data, runtime: Exp) => readonly (readonly[string, string])[]}
 */
export const generate = (data, runtime) => {
    const shared = sharedExp(data.shared)
    const pruned = bundleOf(plainPrinter)(runtime, true)
    const file = groupFile(shared, uses => unwrap(pruned(uses)))
    return [
        ['mod.rs', modFile(data)],
        ...data.groups.map(g => /** @type {const} */ ([`${fnName(g)}.rs`, file(g)])),
    ]
}
