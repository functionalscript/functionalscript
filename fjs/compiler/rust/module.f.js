/**
 * The `.rs` output branch of `fjs compile`: a linked EDAG printed as a
 * self-contained Rust module that builds the module's value through the
 * `nanvm-lib` API —
 * [mvp-roadmap](../../../nanvm/lib/todo/mvp-roadmap.md),
 * [fjs-nanvm-integration](../../../todo/fjs-nanvm-integration.md).
 *
 * [`fjs/edag/rust`](../../edag/rust/module.f.js) admits the graph, then
 * the shared EDAG-to-FAST conversion and preparation passes establish its
 * bindings and regions. [`fjs/rust/serializer`](../../rust/serializer/module.f.js)
 * spells that prepared program, through the same pipeline used by
 * [`fjs/nanvm/rust`](../../nanvm/rust/module.f.js) for the operator corpus.
 * What is specific to this module:
 * laying a module's scope out as the body of the
 * `pub fn module<A: IVm>() -> Result<Any<A>, Any<A>>` a
 * harness can call, building the runtime value it needs itself
 * (`fjs/js/runtime/README.md`, "How NaNVM finds it") —
 * `A: IStaticFunction` once the module holds a function, the capability its
 * closures bind through — and importing exactly the `nanvm_lib` names the
 * printer reports its text spells (`scope`'s `uses`, `useLines`) — the
 * crate is the output's one dependency, so the descriptors a string or
 * bigint literal is held in and the functions a number becomes are its own,
 * `vm`'s and `vm::unstable`'s, never copied here.
 *
 * The printer spells keywords, literals and the generated comment through
 * a token writer. For plain Rust the writer returns each token as given.
 * `toRustMarked` uses the tagged writer and resolves the runs at the module
 * boundary; see `fjs/text/marked/README.md`, §§4 and 9.
 *
 * @module
 *
 * @import { Exp, ExpOp } from '../../edag/types.ts'
 * @import { Scope } from '../../edag/rust/types.ts'
 * @import { Literals, Printer, Uses } from '../../rust/serializer/types.ts'
 * @import { Bundle, FunctionItem, SuppliedValue } from './types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Marked } from '../../text/marked/types.ts'
 */

import { error, mapOk, okThen, unwrap } from '../../types/result/module.f.js'
import { analysis, checked } from '../../edag/analysis/module.f.js'
import { holdsFunction, needsRuntime, readsArgs, scopeWith } from '../../edag/rust/module.f.js'
import { plainPrinter, taggedPrinter } from '../../rust/serializer/module.f.js'
import { generatedHeader, indent } from '../../media/rust/item/module.f.js'
import { fromTagged, withNames } from '../../text/marked/module.f.js'
import { fromValues, values as setValues } from '../../types/set/module.f.js'
import { empty as noLiterals } from '../../types/map/module.f.js'

/**
 * The bound on the module's VM parameter: `IVm`, or `IStaticFunction` —
 * which is `IVm` and the capability to bind a Rust static function — once
 * the module holds a function, read off the EDAG (`holdsFunction`) and not
 * the text: the bound is the output's public API, and no data may change it.
 *
 * @type {(root: Exp) => string}
 */
const vmBound = root => holdsFunction(root) ? 'IStaticFunction' : 'IVm'

/**
 * The prepared module scope, indented into the module's function, with the
 * names it spells, or the
 * refusal. Validate bindings against their owning functions before printing:
 * a fixed read cannot reach past its owner's length, and a closure's frame
 * belongs to the enclosing scope. The fragment printer cannot perform that
 * check without the complete graph. A module has no arguments, so an
 * `['args']` node in its own scope — a function body's node, which the
 * lowering never puts here, handed in directly — is refused rather than
 * printed as a name nothing binds; a module has no frame either, and a
 * `['frame', i]` in its own scope is `checked`'s refusal.
 *
 * `text` is the text a caller gives a function node in place of the
 * writer's, where it gives one: the runtime's built-ins
 * ([`./runtime`](./runtime/module.f.js)), each the NativeFunction text of
 * its path. `runtime` names the runtime value in the scope, a compiled
 * module's parameter, or is `null` for the runtime module itself, which
 * has none and may use nothing it defines.
 *
 * @type {(scope: ReturnType<typeof scopeWith>, root: Exp, text: ((e: ExpOp) => string | undefined) | undefined, runtime: string | null, native: boolean, supplied: readonly SuppliedValue[], known?: Literals) => Result<Scope, readonly unknown[]>}
 */
const body = (scope, root, text, runtime, native, supplied, known = undefined) => {
    const [kind, a] = okThen(checked)(analysis(root))
    if (kind === 'error') { return error([a, root]) }
    return readsArgs(root)
    ? error(['no Rust for `args` in a module\'s own scope; a module has no arguments', root])
    : mapOk((/** @type {Scope} */ { statics, lines, uses, literals }) => ({ statics: statics.map(l => `${indent}${l}`), lines: lines.map(l => `${indent}${l}`), uses, literals }))(scope(root, text, runtime, native, supplied.map(([node, name]) => [node, `${name}.clone()`]), known))
}

/**
 * A runtime's value printed for the module that uses it, {@link Bundle}:
 * the scope `itemWith` puts ahead of the module's own. The runtime has no
 * runtime in its scope, as its own item has none.
 *
 * @type {(printer: Printer) => (text: ((e: ExpOp) => string | undefined) | undefined, native: boolean, supplied: readonly SuppliedValue[]) => (root: Exp) => Result<Bundle, readonly unknown[]>}
 */
export const bundleWith = printer => {
    const scope = scopeWith(printer)
    return (text, native, supplied) => root =>
        mapOk((/** @type {Scope} */ printed) => ({ scope: printed, bound: vmBound(root), supplied }))(body(scope, root, text, null, native, supplied))
}

/** The names of both, each once, in order. @type {(a: readonly string[], b: readonly string[]) => readonly string[]} */
const names = (a, b) => setValues(fromValues([...a, ...b])).toSorted()

/** What both scopes import, each name once, in order. @type {(a: Uses, b: Uses) => Uses} */
export const bothUses = (a, b) => ({ vm: names(a.vm, b.vm), unstable: names(a.unstable, b.unstable) })

/** No runtime in the function: nothing ahead of the module's scope. @type {Bundle} */
const noBundle = { scope: { statics: [], lines: [], uses: { vm: [], unstable: [] }, literals: noLiterals }, bound: 'IVm', supplied: [] }

/**
 * A module's scope as one Rust function item with the names it
 * spells and the bound on its VM parameter, under `#[rustfmt::skip]`:
 * a compiled `module`,
 * `pub fn module<A: bound>() -> Result<Any<A>, Any<A>>`, and the runtime
 * module's own `runtime` ([`./runtime`](./runtime/module.f.js)),
 * `pub fn runtime<A: bound>()`, with the texts `text` gives its
 * built-ins. Neither takes a parameter. `runtime` is the name the scope
 * reads the runtime value under, or `null` for the runtime itself, which
 * reads none. A supplied node reads its local value, initialized once
 * before the scope.
 *
 * A module that reaches a built-in carries its runtime, the `bundle`: the
 * function builds the runtime value first, under that name, and the
 * module's scope reads it. The two scopes are one function and share one
 * set of literal statics: the bundle's are declared first, and the
 * module's scope declares only what the bundle did not. A throw of the
 * runtime's is the module's. With no bundle such a module is refused: it
 * has no runtime to read.
 *
 * @type {(printer: Printer) => (name: string, text: ((e: ExpOp) => string | undefined) | undefined, runtime: string | null, native?: boolean, supplied?: readonly SuppliedValue[], bundle?: Bundle) => (root: Exp) => Result<FunctionItem, readonly unknown[]>}
 */
export const itemWith = printer => {
    const keyword = printer.mark('keyword')
    const scope = scopeWith(printer)
    /** @type {(local: string, initializer: string) => string} */
    const bind = (local, initializer) => `${indent}${keyword('let')} ${local}: Any<A> = ${initializer};`
    /** The runtime value built under `name`. @type {(name: string | null, bundle: Bundle) => readonly string[]} */
    const built = (name, bundle) => [
        ...bundle.supplied.map(([, local, initializer]) => bind(local, initializer)),
        ...bundle.scope.statics,
        `${indent}${keyword('let')} ${name}: Result<Any<A>, Any<A>> = {`,
        ...bundle.scope.lines.map(line => `${indent}${line}`),
        `${indent}};`,
        bind(`${name}`, `${name}?`),
    ]
    return (name, text, runtime, native = false, supplied = [], bundle = undefined) => root => {
        const ahead = bundle ?? noBundle
        if (runtime !== null && bundle === undefined && needsRuntime(root)) {
            return error(['no runtime for a module that reads a built-in: bundle one'])
        }
        return mapOk((/** @type {Scope} */ { statics, lines, uses }) => {
            const own = vmBound(root)
            const bound = own === 'IVm' ? ahead.bound : own
            return {
                scope: {
                    lines: [
                        '#[rustfmt::skip]',
                        // Preparation preserves the condition even when both results agree.
                        // Folding those arms here would introduce a target-specific pass.
                        '#[allow(clippy::if_same_then_else)]',
                        // A native body reaches a member of its own static object without the runtime.
                        ...(native && bundle !== undefined ? ['#[allow(unused_variables)]'] : []),
                        `${keyword('pub')} ${keyword('fn')} ${name}${native ? '' : `<A: ${bound}>`}() -> Result<Any<A>, Any<A>> {`,
                        ...supplied.map(([, local, initializer]) => bind(local, initializer)),
                        ...(bundle === undefined ? [] : built(runtime, bundle)),
                        ...statics,
                        ...lines,
                        '}',
                    ],
                    uses: bothUses(uses, ahead.scope.uses),
                },
                bound,
            }
        })(body(scope, root, text, runtime, native, supplied, bundle?.scope.literals))
    }
}

/** One function item with its token kinds. @type {ReturnType<typeof itemWith>} */
export const itemTagged = itemWith(taggedPrinter)

/**
 * The Rust module of a native file, `<name>.native.rs` beside the file this
 * is written in: the file names its VM `A` and takes none as a parameter,
 * so it is included under the VM it runs on, `vm`.
 *
 * @type {(name: string, vm?: string) => readonly string[]}
 */
export const includedModule = (name, vm = 'nanvm_lib::naive::Naive') => [
    `pub mod ${name} {`,
    `${indent}use ${vm} as A;`,
    `${indent}include!("${name}.native.rs");`,
    '}',
]

/** A Rust file containing one function item, with the imports required by its body.
 * @type {(printer: Printer, header: string, native: boolean) => (item: FunctionItem) => string}
 */
export const moduleText = ({ mark, useLines }, header, native) => ({ scope, bound }) => [
    mark('comment')(header),
    '',
    ...useLines(scope.uses, native ? null : bound),
    '',
    ...scope.lines,
    '',
].join('\n')

/**
 * The EDAG as a generated Rust module, or the refusal: a node shape this
 * printer has no `nanvm-lib` spelling for, an invalid parameter binding, or
 * a function length above the language's limit.
 * Unsupported output is a `Result`, as in `fjs/edag/rust`'s `scope`.
 * Invalid length metadata or a node shared across invocation scopes is
 * refused through the same diagnostic channel.
 *
 * `pub fn module` carries `#[rustfmt::skip]` — the policy
 * [`fjs/nanvm/rust`](../../nanvm/rust/module.f.js)'s output gets once, on
 * its `mod` declaration, which a compiled module has no hand-written
 * owner to carry: the layout is
 * the serializer's own — prepared declarations and expression regions,
 * including each closure's body — and not rustfmt's, which breaks a closure argument
 * and a method chain its own way, and a line still grows with the items
 * of one literal. A layout-preserving printer would have to reproduce
 * rustfmt's own wrapping, which is what the skip avoids paying for.
 *
 * With a `bundle`, the module carries its runtime, as {@link itemWith}
 * prints it.
 *
 * @type {(printer: Printer) => (root: Exp, native?: boolean, bundle?: Bundle) => Result<string, readonly unknown[]>}
 */
export const generateWith = printer => {
    const item = itemWith(printer)
    const header = generatedHeader('`fjs compile`', 'recompile the source module instead')
    return (root, native = false, bundle = undefined) => mapOk(moduleText(printer, header, native))(item('module', undefined, 'runtime', native, [], bundle)(root))
}

const generateResult = generateWith(plainPrinter)

/**
 * {@link generateResult} as a throwing convenience, for direct use and for
 * this module's own proofs — `unwrap`'s throw is the ordinary FunctionalScript
 * panic `fjs/AGENTS.md` §1.5 describes, not a caught exception: nothing here
 * recovers from it, so it propagates uncaught exactly as a thrown value with
 * no `try`/`catch` does.
 *
 * @type {(root: Exp, native?: boolean) => string}
 */
export const generate = (root, native = false) => unwrap(generateResult(root, native))

/**
 * The reason {@link generateResult} refused, as text. Every refusal
 * `scopeWith` reports (`fjs/edag/rust/module.f.js`) is a `[reason, detail]`
 * pair — `lookup`'s convention, kept by every refusal added since — never a
 * bare value, so joining the pair's own `String` forms is exact rather than
 * approximate.
 *
 * @type {(reason: readonly unknown[]) => string}
 */
const reasonText = reason => reason.map(value => String(value)).join(': ')

/**
 * Report an unsupported Rust module against the requested output.
 * @type {(generate: ReturnType<typeof generateWith>) => (root: Exp, native?: boolean) => Result<string, string>}
 */
export const report = generate => (root, native = false) => {
    const result = generate(root, native)
    return result[0] === 'ok'
        ? result
        : error(`no Rust spelling for this module: ${reasonText(result[1])}`)
}

const toRustTagged = report(generateWith(taggedPrinter))

/**
 * The EDAG as Rust, or the refusal: a node shape this printer has no
 * `nanvm-lib` spelling for, reported the same way a `.json` output's refusal
 * is — against the output rather than the input, since the module compiled
 * without complaint. Built directly from {@link generateResult}'s own
 * `Result`, including structural graph diagnostics from analysis.
 * No `try`/`catch` or host adapter is needed to report unsupported output.
 *
 * @type {(root: Exp, native?: boolean) => Result<string, string>}
 */
export const toRust = report(generateResult)

/**
 * A tagged writer's text as marked runs, resolved at the module boundary.
 * @type {(tagged: (root: Exp, native?: boolean) => Result<string, string>) => (root: Exp, native?: boolean) => Result<Marked, string>}
 */
export const marked = tagged => (root, native = false) => mapOk((/** @type {string} */ text) => withNames(unwrap(fromTagged(text))))(tagged(root, native))

/**
 * {@link toRust} as marked text: the generated module's comment, keywords,
 * string and number literals and `true`/`false` carry their kinds, which the
 * printer says where it spells them, and every word left over is a name, an
 * `identifier`: all the data the printer writes is inside a string literal,
 * so what stays plain is its own code. The text is {@link toRust}'s.
 *
 * @type {(root: Exp, native?: boolean) => Result<Marked, string>}
 */
export const toRustMarked = marked(toRustTagged)
