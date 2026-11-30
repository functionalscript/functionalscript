/**
 * The FunctionalScript writer, claim by claim.
 *
 * Graphs in the established canonical domain are checked twice: the text
 * itself, so the output is pinned rather than merely round-tripping, and the
 * graph the front end reads back out of that text, so the output is FunctionalScript
 * and not only a string. The second check goes through `parse` and
 * `unresolved`, the front end's own two halves, which is what makes it the
 * compiler's answer rather than a second writer's; the graphs are compared
 * as their tables, since that is what a round trip preserves — the names and
 * the places a value is written are the writer's to choose.
 *
 * A refusal is checked by its message, since a message is what a user of the
 * compiler meets, and every one of them names a feature that will replace it.
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { conditional } from '../../edag/testlib.f.js'
import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { _sourceOf, demo } from './demo.f.js'
import { examples } from '../examples/module.f.js'
import { htmlToString } from '../../media/html/module.f.js'
import { invoke, memo } from '../../edag/memo/module.f.js'
import { call } from '../../edag/value/call/module.f.js'
import { read } from '../../edag/value/property/module.f.js'
import { toData } from '../../edag/value/to_unknown/module.f.js'
import { analysis, identityAnalysis } from '../../edag/analysis/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { invert, ok, unwrap } from '../../types/result/module.f.js'
import { _defaultExport, unresolved } from '../edag/module.f.js'
import { parse } from '../transpiler/module.f.js'
import { _tryModuleSerialize, _trySerialize, functionText, tryFunctionText, trySerialize, tryStringify, tryModuleSerialize, tryModuleStringify, tryMarked, tryModuleLocated, tryModuleMarked, unlocated } from './module.f.js'
import { keywords } from '../../js/keywords/module.f.js'
import { staticIds } from '../../edag/module.f.js'
import { operandsOf, visit } from '../../edag/sharing/module.f.js'
import { disagreement } from '../../js/marked/module.f.js'
import { textOfResult, toText } from '../../text/marked/module.f.js'
import { generate } from '../../types/array/module.f.js'

/** The name the front end gives the text it reads back. */
const path = '/proof.f.js'

/**
 * The text the writer writes for a graph, once the front end has read it
 * back to the same table, and the graph read back is written as the same
 * text again: the table, which merges equal nodes, says the program is
 * the one written, and the text, which names each shared node and writes
 * every other in place, says the graph read back shares what the text
 * does. That is what the source shared, but for the one node the writer
 * writes in each of two blocks — one two lazy operands reach with no
 * eager path, a loop's condition and block among them — which reads back
 * as two equal nodes; only the pinned text records that split. A module
 * of the writer's own making imports nothing, so `unresolved` needs no
 * resolution to hand back its graph.
 *
 * @type {(e: Exp) => string}
 */
const reads = e => {
    const text = unwrap(tryStringify(e))
    const { imports, edag } = unresolved(unwrap(parse(path)(text)))
    assertEq(imports.length, 0, text)
    assertStructurallySame(assertOk(analysis(_defaultExport(edag))), assertOk(analysis(e)), text)
    assertEq(unwrap(tryStringify(_defaultExport(edag))), text)
    // and what it marks is what the tokenizer finds, in every case that reads
    assertEq(disagreement(unwrap(tryMarked(e))), null, text)
    return text
}

/** Include nested function bodies when classifying generated fixtures. @type {(node: readonly unknown[]) => readonly unknown[]} */
const allOperands = node => node[0] === '=>' ? [...operandsOf(node), node[3]] : operandsOf(node)

/** The nodes a root reaches through its operands, a function's body aside. @type {(root: unknown) => readonly unknown[]} */
const reached = root => visit(operandsOf)(root).map(([n]) => n)

/**
 * Whether a comma in a graph anchors a node another of its operands
 * reaches, or the total, identity-free literal `undefined`: an anchor the
 * graph did not need, which breaks the `,` contract
 * ([`fjs/edag`](../../edag/README.md)). The writer writes it as the graph
 * says, the node's `const`, and the text reads back without it.
 *
 * @type {(e: Exp) => boolean}
 */
const redundantAnchor = e => {
    return visit(allOperands)(e).some(([n]) => {
        if (!(n instanceof Array) || n[0] !== ',') { return false }
        /** @type {readonly unknown[]} */
        const all = n[1]
        return all.some((x, i) => i < all.length - 1 && (
            x instanceof Array && x[0] === 'undefined'
            || all.some((y, j) => j !== i && reached(y).includes(x))
        ))
    })
}

/**
 * Newly admitted operand prefixes in the generated family. Its old scope
 * roots are the graph, function bodies and conditional arms; all other
 * operands previously refused commas. Both shared and independent operand
 * prefixes can normalize their sequence regions when read back. `sharedOnly`
 * selects precisely the family members newly admitted by removing the shared
 * operand-comma restriction; the family's only region openers are functions
 * and conditionals.
 * @type {(e: Exp, sharedOnly?: boolean) => boolean}
 */
const generatedOperandPrefix = (e, sharedOnly = false) => {
    /** @type {readonly Exp[]} */
    const shared = sharedOnly ? visit(allOperands)(e).filter(([, count]) => count > 1).map(([node]) => node) : []
    /** @type {readonly { readonly value: unknown; readonly region: boolean }[]} */
    let pending = [{ value: e, region: true }]
    while (pending.length !== 0) {
        const [{ value, region }, ...rest] = pending
        if (!(value instanceof Array)) { pending = rest; continue }
        if (value[0] === ',' && !region && (!sharedOnly || shared.some(node => Object.is(node, value)))) { return true }
        const children = value[0] === '=>'
            ? [...value[2].map((/** @type {unknown} */ value) => ({ value, region: false })), { value: value[3], region: true }]
            : operandsOf(value).map((child, index) => ({ value: child, region: value[0] === '?:' && index !== 0 }))
        pending = [...children, ...rest]
    }
    return false
}

/**
 * `true` for a graph in which both arms of one selection reach the same
 * node. The function then reads that node on every path, so the writer
 * requires it before the selection, and the text reads back with the node
 * as an anchor the graph did not hold: its first parse establishes the graph
 * the law holds for ({@link rewrites}).
 *
 * @type {(e: Exp) => boolean}
 */
const sharedByBothArms = e => {
    return visit(allOperands)(e).some(([n]) => {
        if (!(n instanceof Array) || n[0] !== '?:') { return false }
        const otherwise = reached(n[3])
        return reached(n[2]).some(x => x instanceof Array && otherwise.includes(x))
    })
}

/** Newly admitted primitive captures retain semantic readback rather than raw graph identity. @type {(e: Exp) => boolean} */
const generatedPrimitiveCapture = e => visit(allOperands)(e).some(([node]) => node instanceof Array && node[0] === '=>'
    && node[2].some(slot => !(slot instanceof Array) || slot[0] === 'undefined'))

/**
 * The text the writer writes for a graph holding a redundant anchor
 * ({@link redundantAnchor}), or a newly admitted operand prefix whose safe
 * anchors can move outward: its first parse establishes a graph the writer
 * writes and reads back to the same table and exact text ({@link reads}).
 *
 * @type {(e: Exp) => string}
 */
const rewrites = e => {
    const text = unwrap(tryStringify(e))
    const { imports, edag } = unresolved(unwrap(parse(path)(text)))
    assertEq(imports.length, 0, text)
    reads(_defaultExport(edag))
    return text
}

/** That, and the text. @type {(e: Exp, expected: string) => void} */
const writes = (e, expected) => { assertEq(reads(e), expected) }

/** Why the writer has no spelling for a graph, with nothing written. @type {(e: Exp, expected: string) => void} */
const refuses = (e, expected) => { assertEq(unwrap(invert(tryStringify(e))), expected) }

/** `(...a) => ... => a`, `n` bodies deep. @type {(n: number) => Exp} */
const nested = n => n === 0 ? ['rest'] : ['=>', 0, [], nested(n - 1)]

/** `(...a) => a`, the graph a spelling is wanted for rather than read from. @type {Exp} */
const identity = ['=>', 0, [], ['rest']]

/**
 * The keys a generated access is given: a word that follows `.`, a number,
 * the one prototype name an access may read, one it may not, a word that
 * denotes a value, and a letter that is no letter.
 *
 * @type {readonly (string | number)[]}
 */
const keys = ['a', 0, 'length', 'constructor', 'true', '\u212a']

/** Every array rebuilt, every leaf as it stands. @type {(x: unknown) => unknown} */
const deep = x => x instanceof Array ? x.map(deep) : x

/** A structural copy: the same graph, sharing no node with the original. @type {(e: Exp) => Exp} */
const copy = e => /** @type {Exp} */ (deep(e))

/**
 * One graph per shape over the graphs `p`: each container, an access with
 * each key, a function body, a node shared twice, each side of a root
 * comma, a root comma whose two sides are one node, a root comma with one
 * operand, the same graph twice over in two scopes, a function that
 * captures the graph beside it, and the lazy operators: the graph as both
 * operands of `&&`, as the lazy operand of `??`, shared under one arm of a
 * conditional, as the condition and both arms of one, anchored by a comma
 * under the lazy operand of `||`, under one access both arms of a
 * conditional read, and once in an array of each arm's own; and Stage
 * A's: as both operands of a binary minus, whose right operand takes
 * parentheses at its own level and a space before a `-`; as both
 * operands of `**`, whose left one takes them; under `~` through `+`; and
 * as a base under `*`; and under both call forms, a call of a method call.
 *
 * That last one is a copy and not the node again: two nodes, one in a body
 * and one outside it, which is a graph the compiler emits — and which the
 * writer has to spell so that reading it back gives two nodes again, since
 * one node in two scopes is no EDAG and the analysis refuses it.
 *
 * A shared node is duplicated within one container, never across a `=>`, so
 * a later shape that wraps it in a body takes both occurrences with it —
 * the EDAG's scope rule is about a node reached from two scopes, and these
 * graphs never build one.
 *
 * @type {(p: readonly Exp[]) => readonly Exp[]}
 */
const shapes = p => [
    ...p.map(x => /** @type {Exp} */(['[]', [x]])),
    ...p.map(x => /** @type {Exp} */(['{}', [[':', 'k', x]]])),
    ...p.flatMap(x => keys.map(k => /** @type {Exp} */(['.', x, k]))),
    ...p.map(x => /** @type {Exp} */(['=>', 0, [], x])),
    ...p.map(x => /** @type {Exp} */(['[]', [x, x]])),
    ...p.map(x => /** @type {Exp} */([',', [x, 1]])),
    ...p.map(x => /** @type {Exp} */([',', [['[]', []], x]])),
    ...p.map(x => /** @type {Exp} */([',', [x, x]])),
    ...p.map(x => /** @type {Exp} */([',', [x]])),
    ...p.map(x => /** @type {Exp} */(['[]', [x, ['=>', 0, [], copy(x)]]])),
    ...p.map(x => /** @type {Exp} */(['[]', [x, ['=>', 0, [x], ['frame', 0]]]])),
    ...p.map(x => /** @type {Exp} */(conditional('&&', x, x))),
    ...p.map(x => /** @type {Exp} */(conditional('??', ['[]', []], x))),
    ...p.map(x => /** @type {Exp} */(['?:', true, ['[]', [x, x]], 2])),
    ...p.map(x => /** @type {Exp} */(['?:', x, ['-', ['[]', [x]]], x])),
    ...p.map(x => /** @type {Exp} */(conditional('||', 1, [',', [x, 2]]))),
    ...p.map(x => /** @type {Exp} */(['?:', true, ['.', x, 'k'], ['.', x, 'k']])),
    ...p.map(x => /** @type {Exp} */(['?:', true, ['[]', [x]], ['[]', [x]]])),
    ...p.map(x => /** @type {Exp} */(['-', x, x])),
    ...p.map(x => /** @type {Exp} */(['**', x, x])),
    ...p.map(x => /** @type {Exp} */(['~', ['+', x, 1]])),
    ...p.map(x => /** @type {Exp} */(['.', ['*', x, x], 'k'])),
    ...p.map(x => /** @type {Exp} */(['()', ['.', x, 'm', ['|()', [x]]], [x]])),
]

/**
 * Every leaf, a negative number among them, the arguments, both empty
 * containers, `undefined`, and a negation and a unary plus — the prefixes,
 * whose operand binds tighter than they do, so every shape below has to say
 * where the prefix happens, and whose text opens with a sign, which `**`
 * refuses on its left and a binary operator of that sign cannot touch.
 *
 * @type {readonly Exp[]}
 */
const atoms = [1, -1, 'a', null, true, 1n, ['rest'], ['[]', []], ['{}', []], ['undefined'], ['-', ['[]', []]], ['+', ['[]', []]]]

/** How many tests {@link proof}'s `law` is split into. */
const lawParts = 8

/** The atoms and two rounds of shapes over them. @type {readonly Exp[]} */
const generated = (() => {
    const one = shapes(atoms)
    return [...atoms, ...one, ...shapes(one)]
})()

/** @type {(source: string) => Exp} */
const moduleGraph = source => unresolved(unwrap(parse(path)(source))).edag

/** @type {(graph: Exp) => unknown} */
const moduleValue = graph => assertOk(toData(unwrap(memo(assertOk(identityAnalysis(graph)))({ args: [] }))))

/** Render an already analyzed function root. @type {(e: Exp) => string} */
const analyzedFunction = e => {
    const a = assertOk(identityAnalysis(e))
    assert(a.root instanceof Array)
    return functionText(a, a.root[1])
}

export const proof = {
    // A refusal carries the node of the graph it is of, for a caller that
    // linked the graph and can say which file made it; one of the module as
    // a whole carries none. What is written is what the other writers write.
    refusedNode: () => {
        /** @type {Exp} */
        const args = ['args']
        const refused = assertError(tryModuleLocated(['{}', [[':', 'a', ['[]', [args]]]]]))
        assertEq(refused[0], 'a args node')
        assertEq(refused[1], args)
        assertStructurallySame(assertError(tryModuleLocated(['{}', []])), ['a module without exports', null])
        /** @type {Exp} */
        const written = ['{}', [[':', 'a', 1]]]
        assertStructurallySame(tryModuleLocated(written), tryModuleMarked(written))
        assertStructurallySame(unlocated(ok(1)), ['ok', 1])
        assertStructurallySame(unlocated(invert(ok('why'))), ['error', ['why', null]])
    },
    deferredLoweringIsDisplayed: () => {
        for (const source of ['export default 1==1;', 'export default (a,x)=>a==x;', 'export default ()=>{return 1;const unused=2==2;};']) {
            const result = _sourceOf(source)
            assert(result[0] === 'error')
            assertEq(result[1], '== AST-to-FAST conversion is not implemented')
            const html = htmlToString(demo.view(source))
            assert(html.includes('== AST-to-FAST conversion is not implemented'), html)
            assert(html.includes('data-result="error"'), html)
            assert(!html.includes('<svg'), html)
        }
    },
    bigintConversion: () => {
        assertEq(reads(['BigInt', '9007199254740993']), 'export default BigInt("9007199254740993");')
    },
    literalUndefinedAnchorsNormalizeButResultsRemain: () => {
        assert(redundantAnchor([',', [['undefined'], 1]]))
        assert(redundantAnchor(['?:', true, 1, [',', [['undefined'], 2]]]))
        assert(!redundantAnchor(['undefined']))
        assert(!redundantAnchor([',', [['[]', []], ['undefined']]]))
        reads(['undefined'])
        rewrites([',', [['undefined'], 1]])
        rewrites(['?:', true, 1, [',', [['undefined'], 2]]])
    },
    structuralRefusals: () => {
        for (const length of [-0, -1, 0.5, NaN, Infinity]) {
            /** @type {Exp} */
            const f = ['=>', length, [], 1]
            assertEq(assertError(tryStringify(f)), 'invalid function length')
            assertEq(assertError(tryFunctionText(f)), 'invalid function length')
            assertEq(assertError(tryModuleStringify(['{}', [[':', 'f', f]]])), 'invalid function length')
        }
        /** @type {Exp} */
        const shared = ['[]', []]
        // A node of two scopes is written in each, as two equal nodes are.
        /** @type {Exp} */
        const both = ['[]', [shared, ['=>', 0, [], shared]]]
        assertEq(assertOk(tryStringify(both)), 'export default [[],()=>[]];')
        assertEq(assertOk(tryFunctionText(['=>', 0, [], both])), '()=>[[],()=>[]]')
        assertEq(assertOk(tryFunctionText(['=>', 0, [shared], ['[]', [shared, ['frame', 0]]]])), '()=>[[],$0]')
        assertEq(assertOk(tryModuleStringify(['{}', [[':', 'f', both]]])), 'export const f=[[],()=>[]];')
    },
    namedExports: {
        roundTrip: () => {
            for (const source of [
                'export const a=5;',
                'const unused=[2]; export const z=[1]; export const a=z;',
                'const base=[1]; export const z=base; export const a=[z,z]; export default a;',
                'export const z=1; const local=[z]; export const a=local; export default z;',
                'export const __proto__=7; export const constructor=8;',
                'export const $0=[]; export const $$0=$0; export default $$0;',
                'export const a=undefined; export default undefined;',
                'export const a=(1).x; export const b=-1;',
            ]) {
                const graph = moduleGraph(source)
                const text = unwrap(tryModuleStringify(graph))
                const result = moduleValue(moduleGraph(text))
                assertStructurallySame(result, moduleValue(graph), text)
            }
            const output = unwrap(tryModuleStringify(moduleGraph('export const z=[]; export const a=z; export default a;')))
            assertEq(output, 'const $0=[];export const a=$0;export const z=$0;export default $0;')
            const result = /** @type {{ a: unknown, z: unknown, default: unknown }} */ (moduleValue(moduleGraph(output)))
            assert(result.a === result.z && result.a === result.default)
            assertStructurallySame(Object.keys(result), ['a', 'default', 'z'])
            assertEq(unwrap(tryModuleStringify(moduleGraph('export default 7;'))), 'export default 7;')
        },
        functions: () => {
            const text = unwrap(tryModuleStringify(moduleGraph('export const f=(...a)=>a; export default f;')))
            const result = memo(assertOk(identityAnalysis(moduleGraph(text))))({ args: [] })
            const fn = assertOk(read(result, 'f'))
            assertEq(fn, assertOk(read(result, 'default')))
            const called = assertOk(call(ok(fn), [() => ok(1), () => ok(2)], invoke))
            assertStructurallySame(assertOk(toData(called)), [1, 2])
            const primitive = /** @type {const} */ (['{}', [[':', 'a', ['=>', 0, [7], ['frame', 0]]]]])
            const restored = memo(assertOk(identityAnalysis(moduleGraph(assertOk(tryModuleStringify(primitive))))))({ args: [] })
            assertEq(assertOk(call(read(restored, 'a'), [], invoke)), 7)
        },
        refusals: () => {
            for (const graph of /** @type {readonly Exp[]} */ ([
                ['{}', []],
                ['{}', [[':', 'a', 1], [':', 'a', 2]]],
                ['{}', [[':', 'then', 1]]],
                ['{}', [[':', 'if', 1]]],
                ['{}', [[':', 'NaN', 1]]],
                // a reserved global, which no module binds
                ['{}', [[':', 'Array', 1]]],
                ['{}', [[':', 'Number', 1]]],
                ['{}', [[':', 'String', 1]]],
                ['{}', [[':', 'not-a-name', 1]]],
                ['{}', [[':', 'a', [',', [1]]]]],
                ['{}', [[':', 'a', ['memberPresent', null, 'x']], [':', 'b', 1]]],
                ['{}', [[':', 'a', ['.', 1, 'constructor']]]],
            ])) { assertEq(tryModuleSerialize(graph)[0], 'error') }
        },
    },
    // A module is one line and one statement when nothing is shared: the
    // export, its value spelled where it stands. The leaves are the DataJS
    // serializer's, this writer owning none of their spelling.
    leaves: () => {
        writes(1, 'export default 1;')
        writes('x', 'export default "x";')
        writes(['undefined'], 'export default undefined;')
        writes(['[]', []], 'export default [];')
        // an object key that is no string is computed, written in brackets
        // from the operand it is: a number, `null`, or a node
        writes(['{}', [[':', 1, 2]]], 'export default {[1]:2};')
        writes(['{}', [[':', null, 2]]], 'export default {[null]:2};')
        writes(['{}', [[':', ['+', 1, 1], 2]]], 'export default {[1+1]:2};')
        writes(['{}', [[':', 'a', 1], [':', ['[]', [1]], 2], ['...', ['{}', []]]]], 'export default {"a":1,[[1]]:2,...{}};')
        writes(['{}', []], 'export default {};')
        writes(
            ['[]', [null, true, false, 1, 1.5, 1n, 'a"b', '\u{1f600}']],
            'export default [null,true,false,1,1.5,1n,"a\\"b","\u{1f600}"];')
        writes(['{}', [[':', 'a', 1], [':', 'b', 2], [':', '', 3]]], 'export default {"a":1,"b":2,"":3};')
        // an array's spread, `...` before its operand, which is any value an
        // item is: a conditional or a function as it stands, ungrouped
        writes(['[]', [1, ['...', ['[]', [2]]], ['...', 'ab']]], 'export default [1,...[2],..."ab"];')
        writes(['[]', [['...', ['?:', true, ['[]', []], 'a']]]], 'export default [...true?[]:"a"];')
        writes(['[]', [['...', ['=>', 0, [], 1]]]], 'export default [...()=>1];')
        // an object's spread, the same way, among its properties
        writes(['{}', [[':', 'a', 1], ['...', ['{}', []]], ['...', 'ab']]], 'export default {"a":1,...{},..."ab"};')
        writes(['{}', [['...', ['?:', true, ['{}', []], 'a']]]], 'export default {...true?{}:"a"};')
    },
    // The prefix `+`, `op12` of one operand as the negation is, written by
    // the same rules: apart from a `+` beside it, inside an access, and in
    // a group where it is a base. The generated law holds it in every shape.
    plus: () => {
        writes(['+', 1], 'export default +1;')
        writes(['+', 'a'], 'export default +"a";')
        // `+ +1` and not `++1`, which is the increment token
        writes(['+', ['+', 1]], 'export default + +1;')
        writes(['+', 1, ['+', 2]], 'export default 1+ +2;')
        writes(['-', ['+', 1]], 'export default -+1;')
        writes(['+', ['.', ['[]', [1]], 0]], 'export default +[1][0];')
        writes(['.', ['+', ['[]', []]], 'a'], 'export default (+[]).a;')
        writes(['+', ['=>', 0, [], 1]], 'export default +(()=>1);')
        writes(['**', ['+', 1], 2], 'export default (+1)**2;')
    },
    // The prefix `-`. It binds looser than a step, so a negation under an
    // access is a base only in a group — `-1[0]` is `-(1[0])` — and a
    // negated function is no `UnaryExpression`, so it stands in a group
    // too. `op12` of two operands is the binary minus, `operators` below.
    neg: () => {
        writes(['-', ['[]', [1]]], 'export default -[1];')
        writes(['-', 'a'], 'export default -"a";')
        // `- -1` and not `--1`, which is the decrement token. The operand
        // here is a container, since a negated *literal* has no text
        writes(['-', ['-', ['[]', []]]], 'export default - -[];')
        // the negation is inside the access, which is where the text puts it
        writes(['-', ['.', ['[]', [1]], 0]], 'export default -[1][0];')
        // and outside it only in a group
        writes(['.', ['-', ['[]', []]], 0], 'export default (-[])[0];')
        writes(['.', ['-', ['[]', []]], 'a'], 'export default (-[]).a;')
        // a negated function likewise
        writes(['-', ['=>', 0, [], 1]], 'export default -(()=>1);')
        writes(['-', 1, 2], 'export default 1-2;')
        // `-1()` is `-(1())`, so a negative callee says that the negation
        // happens first. A negative leaf is grouped; common placement
        // establishes a computed callee before the call.
        writes(['()', -1, []], 'export default (-1)();')
        writes(['()', ['-', ['[]', []]], []], 'const $0=-[];export default $0();')
    },
    /**
     * A negative number is a leaf — a JSON input gives one — and the
     * language's only spelling for it is the prefix, which the lowering
     * folds back into the leaf. So the text reads back as the graph it was
     * written from.
     */
    negativeLeaves: () => {
        writes(['[]', [-0, -1.5, -1n]], 'export default [-0,-1.5,-1n];')
    },

    /**
     * What {@link writes} means by "reads back as the same graph": the same
     * graph *as the lowering makes of it*. Reading a text is parsing and
     * lowering, and the lowering folds — a negated numeric literal is the
     * number — so a text read back is always in the form the lowering
     * produces.
     *
     * For every graph the compiler emits that is the graph itself, since
     * the compiler's graphs come out of that same lowering. A graph built
     * by hand need not be: `['-', 1]` is a fine EDAG, worth `-1`, and its
     * text reads back as the leaf `-1` — the same value, and the form the
     * fold gives it.
     *
     * Refusing it was considered and is wrong. The writer has a faithful
     * text for the *value*, and the node count differs only because the
     * reading normalizes. Tying a refusal to what the folder happens to do
     * would also grow one per fold: `['+', 1, 2]` would want the same
     * treatment the moment that fold lands, and so would every constant
     * expression after it.
     */
    readsBackNormalized: () => {
        assertEq(unwrap(tryStringify(['-', 1])), 'export default -1;')
        const { edag } = unresolved(unwrap(parse(path)('export default -1;')))
        assertStructurallySame(edag, ['{}', [[':', 'default', -1]]])
        // and one deeper, where the fold runs twice
        assertEq(unwrap(tryStringify(['-', ['-', 1]])), 'export default - -1;')
        assertStructurallySame(unresolved(unwrap(parse(path)('export default - -1;'))).edag, ['{}', [[':', 'default', 1]]])
        // and under a binary operator, where the fold reaches the operand
        // alone: `['-', 0]` is the leaf `-0` once read, the operator over it
        // as written
        assertEq(unwrap(tryStringify(['-', 1, ['-', 0]])), 'export default 1- -0;')
        assertStructurallySame(unresolved(unwrap(parse(path)('export default 1- -0;'))).edag, ['{}', [[':', 'default', ['-', 1, -0]]]])
    },
    // A node that mints identity is one value however many edges reach it,
    // and a `const` is the only thing in text that keeps that, so a shared
    // one is hoisted and written once. An unshared one is written where it
    // stands, every occurrence its own value.
    identity: () => {
        /** @type {Exp} */
        const o = ['{}', []]
        writes(['[]', [o, o]], 'const $0={};export default [$0,$0];')
        writes(['[]', [['{}', []], ['{}', []]]], 'export default [{},{}];')
        writes(['[]', [identity, identity]], 'const $0=(...$1)=>$1;export default [$0,$0];')
    },
    // An access is not hoisted, though the analysis merged its occurrences:
    // the merge happens again when the output is read, and a `const` would
    // evaluate it where the source did not.
    merged: () => {
        /** @type {Exp} */
        const o = ['{}', [[':', 'a', 1]]]
        writes(['[]', [['.', o, 'a'], ['.', o, 'a']]], 'const $0={"a":1};export default [$0.a,$0.a];')
    },
    // Numeric and function bases are grouped where JavaScript requires it.
    // Grouping preserves the access graph without introducing a binding.
    // Container bases and invocation reads retain their ordinary spelling.
    bases: () => {
        writes(['.', 1, 'x'], 'export default (1).x;')
        writes(['.', 1n, 'x'], 'export default (1n).x;')
        writes(['.', identity, 'length'], 'export default ((...$0)=>$0).length;')
        writes(['.', ['{}', [[':', 'a', 1]]], 'a'], 'export default {"a":1}.a;')
        writes(['.', ['[]', [1, 2]], 0], 'export default [1,2][0];')
        // Equal primitive bases need no identity binding. Required access
        // anchors remain established before the final access.
        writes(['[]', [['.', 1, 'x'], ['.', 1, 'y']]], 'export default [(1).x,(1).y];')
        writes(['[]', [['.', 1, 'x'], ['.', 2, 'y']]], 'export default [(1).x,(2).y];')
        writes([',', [['.', 1, 'x'], ['.', 1, 'y']]], 'const $0=(1).x;export default (1).y;')
    },
    // A key is a name after `.` where the word admits one, and a key in
    // brackets otherwise: the empty word, a word a digit opens, a word
    // holding what an identifier may not, and every number.
    keys: () => {
        writes(['=>', 0, [], ['.', ['rest'], 'length']], 'export default (...$0)=>$0.length;')
        writes(['=>', 0, [], ['.', ['rest'], 'A_$9']], 'export default (...$0)=>$0.A_$9;')
        writes(['=>', 0, [], ['.', ['rest'], '']], 'export default (...$0)=>$0[""];')
        writes(['=>', 0, [], ['.', ['rest'], '0a']], 'export default (...$0)=>$0["0a"];')
        writes(['=>', 0, [], ['.', ['rest'], 'a-b']], 'export default (...$0)=>$0["a-b"];')
        // a word that denotes a value names a property like any other
        writes(['=>', 0, [], ['.', ['rest'], 'NaN']], 'export default (...$0)=>$0.NaN;')
        writes(['=>', 0, [], ['.', ['rest'], '_x']], 'export default (...$0)=>$0._x;')
        writes(['=>', 0, [], ['.', ['rest'], '$x']], 'export default (...$0)=>$0.$x;')
        // The Kelvin sign lowercases to `k` and is no letter the tokenizer
        // takes, so a key holding one is a key in brackets. The characters
        // are classified by code point for that reason, never by case fold.
        writes(['=>', 0, [], ['.', ['rest'], '\u212a']], 'export default (...$0)=>$0["K"];')
        writes(['=>', 0, [], ['.', ['rest'], 0]], 'export default (...$0)=>$0[0];')
        writes(['=>', 0, [], ['.', ['rest'], 1.5]], 'export default (...$0)=>$0[1.5];')
    },
    // Every keyword is a name after `.`, the six words that denote a value
    // included: a property is named by an `IdentifierName` in JavaScript,
    // and the grammar follows. So the writer has no rule about them — this
    // is the case that would fail if one were needed again, over every
    // keyword rather than over a list someone remembered to update.
    keywords: () => {
        for (const k of keywords) {
            const written = tryStringify(['=>', 0, [], ['.', ['rest'], k]])
            // `arguments` and `with` are on the prototypes, and an access on
            // either has no text at all.
            if (written[0] === 'error') {
                assertEq(written[1], `a read of the prohibited property name "${k}"`, k)
                continue
            }
            assertEq(reads(['=>', 0, [], ['.', ['rest'], k]]), `export default (...$0)=>$0.${k};`)
        }
    },
    // A function is written with its parameter and no other, since a body
    // reads its arguments as one node: one counter names all scopes,
    // so a body names its own and
    // reaches the ones outside it.
    functions: () => {
        writes(identity, 'export default (...$0)=>$0;')
        writes(['=>', 0, [], ['=>', 0, [], ['rest']]], 'export default ()=>(...$0)=>$0;')
        writes(['=>', 0, [], ['[]', [['=>', 0, [], 1]]]], 'export default ()=>[()=>1];')
        // Empty parameter lists consume no numbers even beyond 26 nested bodies.
        assert(reads(nested(27)).endsWith('()=>()=>(...$0)=>$0;'))
    },
    // The `entry` helper has its one spelling, the helper itself, under
    // names of its own as every function's parameters are, and it is a
    // function wherever it stands: hoisted where it is shared, since it
    // mints identity. Common placement names a called helper; an access
    // groups a helper expression where it remains unshared.
    entry: () => {
        const text = '($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}'
        writes(['entry'], `export default ${text};`)
        writes(['[]', [['entry'], ['entry']]], `export default [${text},($3,$4)=>{const $5=Object.getOwnPropertyDescriptor($3,$4);return $5?.enumerable?$5.value:undefined;}];`)
        /** @type {Exp} */
        const helper = ['entry']
        const named = '($1,$2)=>{const $3=Object.getOwnPropertyDescriptor($1,$2);return $3?.enumerable?$3.value:undefined;}'
        writes(['[]', [helper, helper]], `const $0=${named};export default [$0,$0];`)
        writes(['()', ['entry'], [1, 2]], `const $0=${named};export default $0(1,2);`)
        writes(['.', ['entry'], 'length'], `export default (${text}).length;`)
        writes(['=>', 0, [], ['entry']], `export default ()=>${text};`)
        // `hasEntry` in its one spelling, the same way
        const has = '($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable===true;}'
        writes(['hasEntry'], `export default ${has};`)
        writes(['()', ['hasEntry'], [1, 2]], `const $0=($1,$2)=>{const $3=Object.getOwnPropertyDescriptor($1,$2);return $3?.enumerable===true;};export default $0(1,2);`)
        writes(['.', ['hasEntry'], 'length'], `export default (${has}).length;`)
        // an intrinsic's helper in its one spelling, the member call of the
        // name on its first parameter with the rest
        writes(['slice'], 'export default ($0,$1,$2)=>$0.slice($1,$2);')
        writes(['charCodeAt'], 'export default ($0,$1)=>$0.charCodeAt($1);')
        writes(['()', ['slice'], ['abc', 1, 2]], 'const $0=($1,$2,$3)=>$1.slice($2,$3);export default $0("abc",1,2);')
        writes(['.', ['slice'], 'length'], 'export default (($0,$1,$2)=>$0.slice($1,$2)).length;')
        // an operand of an operator, a prefix's and a conditional's
        // condition are grouped as a function is, an arrow being no
        // operand bare; a conditional's arm, an item and an argument are
        // not, as a function is not
        const second = '($3,$4)=>{const $5=Object.getOwnPropertyDescriptor($3,$4);return $5?.enumerable?$5.value:undefined;}'
        writes(['typeof', ['entry']], `export default typeof (${text});`)
        writes(['-', ['entry']], `export default -(${text});`)
        writes(['===', ['entry'], ['entry']], `export default (${text})===(${second});`)
        writes(['**', ['entry'], 2], `export default (${text})**2;`)
        writes(['**', 2, ['entry']], `export default 2**(${text});`)
        writes(conditional('&&', 1, ['entry']), `export default 1?${text}:1;`)
        writes(['?:', ['entry'], 1, 2], `export default (${text})?1:2;`)
        writes(['?:', 1, ['entry'], 2], `export default 1?${text}:2;`)
        writes(['()', ['=>', 0, [], 1], [['entry']]], `const $0=()=>1;export default $0(${named});`)
        assertEq(unwrap(tryFunctionText(['entry'])), text)
        assertEq(unwrap(tryFunctionText(['hasEntry'])), has)
        assertEq(unwrap(tryFunctionText(['slice'])), '($0,$1,$2)=>$0.slice($1,$2)')
        const a = assertOk(identityAnalysis(['[]', [['entry'], 1]]))
        assertEq(functionText(a, 0), text)
    },
    // `Object.is` is written as the source reads it, a value wherever it
    // stands — a callee, an operand, an item — and, where one node is
    // read from two places, a `const`, as every shared node is: the front
    // end reads each `Object.is` written as a node of its own.
    objectIs: () => {
        writes(['Object.is'], 'export default Object.is;')
        writes(['[]', [['Number.isInteger'], ['()', ['Number.isFinite'], [1]]]], 'const $0=Number.isFinite;export default [Number.isInteger,$0(1)];')
        writes(['()', ['Object.is'], [0, -0]], 'const $0=Object.is;export default $0(0,-0);')
        writes(['[]', [['Object.is'], ['.', ['Object.is'], 'length']]], 'export default [Object.is,Object.is.length];')
        writes(['===', ['Object.is'], ['Object.is']], 'export default Object.is===Object.is;')
        writes(['=>', 1, [], ['()', ['Object.is'], [['arg', 0], ['arg', 0]]]], 'export default ($0)=>{const $1=Object.is;return $1($0,$0);};')
        /** @type {Exp} */
        const is = ['Object.is']
        writes(['[]', [['()', is, [1, 1]], ['()', is, [2, 2]]]], 'const $0=Object.is;export default [$0(1,1),$0(2,2)];')
        writes(['[]', [['()', ['Object.is'], [1, 1]], ['()', ['Object.is'], [2, 2]]]], 'const $0=Object.is;const $1=Object.is;export default [$0(1,1),$1(2,2)];')
        // every static, each its own tag, with no case of its own to miss
        for (const id of staticIds) { writes([id], `export default ${id};`) }
    },
    // A function's `length` is at most 16: 16 reads back, and a larger one,
    // top-level or nested, is an error from every entry point, not a throw
    // out of allocating its parameter names.
    lengthLimit: () => {
        assert(reads(['=>', 16, [], ['arg', 15]]).includes('$15)=>'))
        for (const e of /** @type {readonly Exp[]} */ ([
            ['=>', 2 ** 32, [], 1],
            ['=>', 0, [], ['=>', 2 ** 32, [], 1]],
        ])) {
            /** @type {Exp} */
            const module = ['{}', [[':', 'f', e], [':', 'default', 1]]]
            for (const result of [trySerialize(e), tryStringify(e), tryModuleSerialize(module), tryModuleStringify(module)]) {
                assertStructurallySame(result, ['error', 'a function length above 16'])
            }
        }
    },
    // A body whose text opens with `{` is written as a block: `=> {` opens a
    // block and not an object, so the value has to be returned from it. The
    // question is the text's and not the node's — an access on an object
    // literal opens with one too, and reads back as a block just the same.
    block: () => {
        writes(['=>', 0, [], ['{}', [[':', 'x', 1]]]], 'export default ()=>{return {"x":1};};')
        writes(['=>', 0, [], ['.', ['{}', [[':', 'a', 1]]], 'a']], 'export default ()=>{return {"a":1}.a;};')
        writes(['=>', 0, [], ['[]', [1]]], 'export default ()=>[1];')
        writes(['=>', 0, [], ['.', 'x', 'length']], 'export default ()=>"x".length;')
    },
    // A body's own `const`s: a shared constructor, hoisted so that it is one
    // value per call; a numeric or function access base, which the grammar
    // takes no access on; and the anchors of a comma the body holds. Each is
    // allocated from the same counter as parameters, so a scope's names
    // collide with no other's and a body reads only its own.
    //
    // A body needing none keeps the expression form, which `functions`
    // above pins: the `const`s are what make it a block.
    bodyConsts: () => {
        /** @type {Exp} */
        const o = ['{}', []]
        writes(['=>', 0, [], ['[]', [o, o]]], 'export default ()=>{const $0={};return [$0,$0];};')
        writes(['=>', 0, [], ['.', 1, 'x']], 'export default ()=>(1).x;')
        writes(['=>', 0, [], ['.', identity, 'length']], 'export default ()=>((...$0)=>$0).length;')
        writes(['=>', 0, [], [',', [['[]', []], 1]]], 'export default ()=>{const $0=[];return 1;};')
        // the arguments are a body's to name, which no module `const` can
        writes(['=>', 0, [], ['[]', [['[]', [['rest']]], ['[]', [['rest']]]]]], 'export default (...$0)=>[[$0],[$0]];')
        // One counter across the module and both bodies keeps their
        // constants and parameters distinct.
        writes(
            (() => {
                /** @type {Exp} */
                const m = ['[]', []]
                /** @type {Exp} */
                const inner = ['{}', []]
                return [',', [['[]', [m, m]], ['=>', 0, [], ['[]', [['=>', 0, [], ['[]', [inner, inner]]]]]]]]
            })(),
            'const $0=[];const $1=[$0,$0];export default ()=>[()=>{const $2={};return [$2,$2];}];')
    },
    // A comma at the root is the module it came from: an unused `const` per
    // anchor and then the export, each anchor taking a name it does not
    // spend so that one graph is one text. Any other root is the export
    // alone.
    roots: () => {
        writes([',', [['[]', []], 1]], 'const $0=[];export default 1;')
        writes([',', [1, 2]], 'const $0=1;export default 2;')
        /** @type {Exp} */
        const o = ['{}', []]
        writes([',', [['[]', []], ['[]', [o, o]]]], 'const $0=[];const $1={};export default [$1,$1];')
        writes([',', [['[]', [o, o]], ['[]', [o]]]], 'const $0={};const $1=[$0,$0];export default [$0];')
    },
    // The chunks, which is what the writer writes and the string is joined
    // from.
    chunks: () => {
        assertStructurallySame(toArray(unwrap(trySerialize(1))), ['export', ' ', 'default', ' ', '1', ';'])
    },
    // The leaves carry their kinds, and so do the writer's own keywords and
    // `undefined`; punctuation and operators stay plain, as the tokenizer's
    // fallback leaves them.
    markedLeaves: () => {
        assertStructurallySame(toArray(unwrap(_trySerialize(1))), [['export', 'keyword'], ' ', ['default', 'keyword'], ' ', ['1', 'number'], ';'])
        assertStructurallySame(toArray(unwrap(_trySerialize(['[]', [1, 'a', null, ['undefined'], true, 2n]]))).filter(c => typeof c !== 'string'),
            [['export', 'keyword'], ['default', 'keyword'], ['1', 'number'], ['"a"', 'string'], ['null', 'literal'], ['undefined', 'literal'], ['true', 'literal'], ['2n', 'number']])
    },
    // The writer's own words, one case each: `const`, `return`, `throw`,
    // `typeof`, `instanceof`, a named export.
    markedKeywords: () => {
        /** @type {(e: Exp) => readonly string[]} */
        const keywordsOf = e => toArray(unwrap(_trySerialize(e))).flatMap(c => typeof c !== 'string' && c[1] === 'keyword' ? [c[0]] : [])
        assertStructurallySame(keywordsOf(['[]', [['[]', [1]], ['[]', [1]]]]), ['export', 'default'])
        assertStructurallySame(keywordsOf(['=>', 0, [], ['typeof', ['rest']]]), ['export', 'default', 'typeof'])
        assertStructurallySame(keywordsOf(['=>', 0, [], ['instanceof', ['rest'], 'Array']]), ['export', 'default', 'instanceof'])
        assertStructurallySame(keywordsOf(['=>', 0, [], ['in', 'x', ['rest']]]), ['export', 'default', 'in'])
        assertStructurallySame(keywordsOf(['throw', 1]), ['throw'])
    },
    // The names are identifiers: a parameter and its use, a property after `.`,
    // and a global, while the words it spells stay keywords.
    markedNames: () => {
        assertStructurallySame(unwrap(tryMarked(['=>', 0, [], ['instanceof', ['.', ['rest'], 'x'], 'Array']])),
            [['export', 'keyword'], [' '], ['default', 'keyword'], [' (...'], ['$0', 'identifier'], [')=>'], ['$0', 'identifier'], ['.'], ['x', 'identifier'], [' '], ['instanceof', 'keyword'], [' '], ['Array', 'identifier'], [';']])
        // a property named like a keyword or a literal is still a name
        assertStructurallySame(unwrap(tryMarked(['.', ['[]', [1]], 'true'])).filter(([, kind]) => kind === 'identifier'), [['true', 'identifier']])
    },
    // A module with named exports writes its anchors and bindings as `const`s
    // before them, which no shared example reaches: each word is marked, and
    // the tokenizer finds what the writer marked.
    markedNamedExports: () => {
        /** @type {readonly (readonly [source: string, text: string])[]} */
        const cases = [
            ['const c = [1].x;\nexport const a = 1;\nexport const b = 2;', 'const $0=[1].x;export const a=1;export const b=2;'],
            ['const x = [1];\nconst checked = x.y;\nexport const a = x;\nexport const b = 2;', 'const $0=[1];const $1=$0.y;export const a=$0;export const b=2;'],
            ['const checked = 1 + 2;\nconst v = [1];\nexport const a = v;\nexport default v;', 'const $0=1+2;const $1=[1];export const a=$1;export default $1;'],
        ]
        for (const [source, text] of cases) {
            const marked = unwrap(tryModuleMarked(moduleGraph(source)))
            assertEq(toText(marked), text)
            assertEq(disagreement(marked), null, text)
        }
        // an anchor inside an exported value, built as a graph: a comma is an operand
        /** @type {Exp} */
        const x = ['[]', [1]]
        /** @type {readonly (readonly [Exp, string])[]} */
        const graphs = [
            [['{}', [[':', 'a', [',', [['.', x, 0], ['[]', [2]]]]], [':', 'b', 2]]], 'export const a=(()=>{const $0=[1][0];return [2];})();export const b=2;'],
            [['{}', [[':', 'a', ['[]', [[',', [['.', x, 0], 3]]]]], [':', 'b', 2]]], 'export const a=[(()=>{const $0=[1][0];return 3;})()];export const b=2;'],
        ]
        for (const [graph, text] of graphs) {
            const marked = unwrap(tryModuleMarked(graph))
            assertEq(toText(marked), text)
            assertEq(disagreement(marked), null, text)
        }
    },
    // The writer marks what the tokenizer finds, one for one, in every example.
    markedAgreesWithTokenizer: () => {
        for (const [name, source] of examples) {
            const parsed = parse('')(source)
            if (parsed[0] === 'error') { continue }
            const written = tryModuleMarked(unresolved(parsed[1]).edag)
            if (written[0] === 'error') { continue }
            assertEq(disagreement(written[1]), null, name)
        }
    },
    // A function with a frame is a closure: each frame element takes a
    // `const` in the scope around the function — even one the writer would
    // write in place, since a capture is a name — and a read of slot `i` is
    // that name. A slot that reads the scope's own frame is that slot's
    // name already. Read back, the body's outside names are its captures
    // in first-use order, which is the frame's.
    captures: () => {
        /** @type {Exp} */
        const c = ['[]', [1]]
        /** A read of slot `i`, a node of its own — one node in two bodies is no EDAG. @type {(i: number) => Exp} */
        const slot = i => ['frame', i]
        writes(['=>', 0, [c], slot(0)], 'const $0=[1];export default ()=>$0;')
        writes(['[]', [c, ['=>', 0, [c], slot(0)]]], 'const $0=[1];export default [$0,()=>$0];')
        // the frame's `const` comes before the function's own
        /** @type {Exp} */
        const f = ['=>', 0, [c], ['[]', [slot(0), ['.', ['rest'], 0]]]]
        writes(['[]', [f, f]], 'const $0=[1];const $1=(...$2)=>[$0,$2[0]];export default [$1,$1];')
        // a slot read is a base like any name
        writes(['=>', 0, [c], ['.', slot(0), 0]], 'const $0=[1];export default ()=>$0[0];')
        // one slot read twice is one name, and two slots are two: read in
        // slot order, they are read as the names they capture
        /** @type {Exp} */
        const d = ['{}', []]
        writes(['=>', 0, [c, d], ['[]', [slot(0), slot(1), slot(0)]]], 'const $0=[1];const $1={};export default ()=>[$0,$1,$0];')
        // inside a body: a parameter is a name already, and a nested
        // function captures through its parent
        writes(
            ['=>', 0, [], ['=>', 0, [['rest']], ['=>', 0, [slot(0), ['rest']], ['[]', [slot(0), slot(1), slot(0)]]]]],
            'export default (...$0)=>(...$1)=>()=>[$0,$1,$0];')
        writes(
            ['=>', 0, [], ['=>', 0, [['.', ['rest'], 0]], ['[]', [slot(0), slot(0)]]]],
            'export default (...$0)=>{const $1=$0[0];return ()=>[$1,$1];};')
        // what the compiler builds is written, two `const`s reading one
        // value among it: two nodes, which the lowering gives a slot each
        assertEq(
            reads(_defaultExport(moduleGraph('const o=[1]; const x=o[0]; const y=o[0]; export default (...a)=>[x,y];'))),
            'const $0=[1];const $1=$0[0];const $2=$0[0];export default ()=>[$1,$2];')
        // where the writer's own order reads the slots in another — here
        // the body's text is the frame's order backwards, and a shared
        // function hoisted above the `return` reads the later slot first —
        // the captures are read in place all the same. The reader orders
        // slots by first reference, so the first parse establishes the
        // frame's order, and the text is the same from then on
        assertEq(rewrites(['=>', 0, [c, d], ['[]', [slot(1), slot(0)]]]), 'const $0=[1];const $1={};export default ()=>[$1,$0];')
        assertEq(
            rewrites(_defaultExport(moduleGraph('const x=[1]; const y=[2]; export default (...a)=>{const z=x; const f=(...b)=>y; return [z,f,f];};'))),
            'const $0=[1];const $1=[2];export default ()=>{const $2=()=>$1;return [$0,$2,$2];};')
        // Primitive captures can normalize their frame while preserving its value.
        const primitive = _defaultExport(moduleGraph(assertOk(tryStringify(['=>', 0, [1], slot(0)]))))
        assertEq(moduleValue(['()', primitive, []]), 1)
        // Repeated nonprimitive and unused slots keep their source restrictions.
        refuses(['=>', 0, [c, c], ['[]', [slot(0), slot(1)]]], 'a frame slot that repeats another')
        refuses(['=>', 0, [c], 1], 'a frame slot the body never reads')
        // a read of no slot, one whose index is no canonical index, and one
        // outside a function are the analysis's refusals, before any text
        // is written
        refuses(['=>', 0, [c], slot(1)], 'invalid frame slot index or scope')
        refuses(['=>', 0, [c], slot(-0)], 'invalid frame slot index or scope')
        refuses(slot(0), 'invalid frame slot index or scope')
        // A capture's local prefix can normalize to an enclosing anchor when
        // reparsed; the established capture and canonical source remain stable.
        assertEq(rewrites(['=>', 0, [[',', [['[]', []], c]]], slot(0)]),
            'const $0=(()=>{const $1=[];return [1];})();export default ()=>$0;')
    },
    calls: () => {
        /** @type {(e: Exp) => Exp} */
        const f = e => ['=>', 0, [], e]
        /** @type {Exp} */
        const a = ['rest']
        writes(f(['()', a, [1, 2]]), 'export default (...$0)=>$0(1,2);')
        writes(f(['()', a, []]), 'export default (...$0)=>$0();')
        writes(f(['()', ['()', a, [1]], [2]]), 'export default (...$0)=>{const $1=$0(1);return $1(2);};')
        writes(f(['()', a, [['=>', 0, [], 1], ['?:', a, 1, 2]]]), 'export default (...$0)=>$0(()=>1,$0?1:2);')
        // a function called with no arguments is a callee by its name: the
        // front end inlines one called where it is written
        writes(f(['()', ['=>', 0, [], 1], []]), 'export default ()=>{const $0=()=>1;return $0();};')
        // and so is one called with arguments, as a function access base is
        writes(f(['()', ['=>', 1, [], ['arg', 0]], [1]]), 'export default ()=>{const $0=($1)=>$1;return $0(1);};')
        writes(f(['()', ['+', a, 1], []]), 'export default (...$0)=>{const $1=$0+1;return $1();};')
        writes(f(['.', ['()', a, []], 'x']), 'export default (...$0)=>$0().x;')
        writes(f(['()', ['.', a, 'f'], []]), 'export default (...$0)=>{const $1=$0.f;return $1();};')
        writes(f(['.', a, 'f', ['|()', [1]]]), 'export default (...$0)=>$0.f(1);')
        writes(f(['.', ['+', a, 1], 'f', ['|()', []]]), 'export default (...$0)=>($0+1).f();')
        writes(f(['.', 1, 'f', ['|()', []]]), 'export default ()=>(1).f();')
        writes(f(['()', ['.', a, 'f', ['|()', []]], []]), 'export default (...$0)=>{const $1=$0.f();return $1();};')
        writes(f(['.', ['.', a, 'f', ['|()', []]], 'g', ['|()', []]]), 'export default (...$0)=>$0.f().g();')
        // a method call's key is refused by the parser's own list of the
        // member functions a module may not call, not by the one of reads
        writes(f(['.', a, 'at', ['|()', [0]]]), 'export default (...$0)=>$0.at(0);')
        refuses(f(['.', a, 'push', ['|()', [0]]]), 'a call of the prohibited member function "push"')
        refuses(f(['.', a, 'at']), 'a read of the prohibited property name "at"')
        // one call node is one call, however many edges reach it
        /** @type {Exp} */
        const c = ['()', a, []]
        writes(f(['[]', [c, c]]), 'export default (...$0)=>{const $1=$0();return [$1,$1];};')
        writes(f(['[]', [['()', a, []], ['()', a, []]]]), 'export default (...$0)=>[$0(),$0()];')
        // and one it stays where every edge is inside a value a called
        // function captures: the capture is named in the caller's block,
        // and the call it holds with it
        /** @type {Exp} */
        const held = ['?:', c, c, ['[]', [c]]]
        /** @type {(captures: readonly Exp[], body: Exp) => Exp} */
        const called = (captures, body) => f(['()', ['=>', 1, captures, body], [0]])
        writes(called([held], ['?:', ['arg', 0], ['arg', 0], ['frame', 0]]),
            'export default (...$0)=>{const $1=$0();const $2=$1?$1:[$1];const $3=($4)=>$4?$4:$2;return $3(0);};')
        writes(called([['[]', [c, 1]], ['[]', [c, 2]]], ['?:', ['arg', 0], ['frame', 0], ['frame', 1]]),
            'export default (...$0)=>{const $1=$0();const $2=[$1,1];const $3=[$1,2];const $4=($5)=>$5?$2:$3;return $4(0);};')
        // a member read as a call is
        /** @type {Exp} */
        const r = ['.', a, 0]
        writes(called([['?:', r, r, ['[]', [r]]]], ['?:', ['arg', 0], ['arg', 0], ['frame', 0]]),
            'export default (...$0)=>{const $1=$0[0];const $2=$1?$1:[$1];const $3=($4)=>$4?$4:$2;return $3(0);};')
        // a slot is a name, and a callee as it stands
        writes(['=>', 0, [['[]', []]], ['()', ['frame', 0], []]], 'const $0=[];export default ()=>$0();')
        // a shared call under a lazy operand takes its block's `const` after
        // the one its callee or its base takes
        /** @type {Exp} */
        const m = ['.', 1, 'm', ['|()', []]]
        writes(['?:', true, ['[]', [m, m]], 2], 'export default true?(()=>{const $0=(1).m();return [$0,$0];})():2;')
        /** @type {Exp} */
        const n = ['()', 1, []]
        writes(conditional('&&', ['[]', []], ['[]', [n, n]]), 'const $0=[];export default $0?(()=>{const $1=1();return [$1,$1];})():$0;')
        // a spread argument, `...` before its operand
        writes(f(['()', a, [['...', a]]]), 'export default (...$0)=>$0(...$0);')
        writes(f(['.', a, 'm', ['|()', [1, ['...', a]]]]), 'export default (...$0)=>$0.m(1,...$0);')
        // what the compiler builds is written
        assertEq(
            reads(_defaultExport(moduleGraph('export default (...a)=>{const g=a.b; return [g(1), a.b(2), a.b(1)(2)];};'))),
            'export default (...$0)=>[(0,$0.b)(1),$0.b(2),(0,$0.b(1))(2)];')
    },
    // A function's text is the function written as one expression: the
    // module text of a function with no frame, less `export default` and
    // the `;`, and with a frame, each slot a name, `$0` for slot `0`,
    // whatever the slot holds. Frame items are not rendered or checked for
    // enclosing bindings: an outer rest parameter is a slot like any other.
    functionText: () => {
        /** @type {(e: Exp) => string} */
        const text = e => unwrap(tryFunctionText(e))
        /** @type {(i: number) => Exp} */
        const slot = i => ['frame', i]
        for (const e of /** @type {readonly Exp[]} */ ([
            ['=>', 0, [], 1],
            ['=>', 1, [], ['+', ['arg', 0], ['.', ['rest'], 'length']]],
            ['=>', 0, [], ['[]', [['[]', []], ['=>', 0, [], ['rest']]]]],
            ['=>', 0, [], ['?:', ['rest'], ['.', ['rest'], 'f', ['|()', [1]]], null]],
        ])) { assertEq(`export default ${text(e)};`, reads(e)) }
        assertEq(text(['=>', 0, [], 1]), '()=>1')
        assertEq(text(['=>', 0, [], ['String', 1]]), '()=>String(1)')
        assertEq(text(['=>', 1, [], ['+', ['arg', 0], ['.', ['rest'], 'length']]]), '($0,...$1)=>$0+$1.length')
        assertEq(text(['=>', 0, [['rest']], slot(0)]), '()=>$0')
        assertEq(text(['=>', 0, [['rest'], ['arg', 3]], ['[]', [slot(0), slot(1), ['rest']]]]), '(...$2)=>[$0,$1,$2]')
        // Unary plus has no source spelling, but a captured expression is
        // named without rendering it in the body.
        assertEq(text(['=>', 0, [['+', 1]], slot(0)]), '()=>$0')
        // Captured functions' bindings and parameter limits are outside the
        // selected body's code, just like its enclosing argument reads.
        assertEq(text(['=>', 0, [['=>', 0, [], ['arg', 0]]], slot(0)]), '()=>$0')
        assertEq(text(['=>', 0, [['=>', 17, [], 1]], slot(0)]), '()=>$0')
        assertEq(text(['=>', 0, [['frame', 8]], slot(0)]), '()=>$0')
        // Capture-table entries do not affect body hoists or supply its rest parameter.
        const captured = /** @type {const} */ (['=>', 0, [], ['rest']])
        const sharedArray = /** @type {const} */ (['[]', [1]])
        assertEq(text(['=>', 0, [captured], ['[]', [slot(0), sharedArray, sharedArray]]]),
            '()=>{const $1=[1];return [$0,$1,$1];}')
        // Repeated nested closures keep their capture and one hoisted function.
        const sharedFunction = /** @type {const} */ (['=>', 0, [slot(0)], slot(0)])
        assertEq(text(['=>', 0, [captured], ['[]', [sharedFunction, sharedFunction]]]),
            '()=>{const $1=()=>$0;return [$1,$1];}')
        // a nested function captures a slot through its own frame
        assertEq(text(['=>', 0, [['rest']], ['=>', 0, [slot(0)], slot(0)]]), '()=>()=>$0')
        // Code-only slots retain their positional external names, including reversed reads.
        assertEq(text(['=>', 0, [1, 2], ['[]', [slot(1), slot(0)]]]), '()=>[$1,$0]')
        // A body outside the source subset uses the JavaScript renderer.
        assertEq(text(['=>', 0, [], ['+', 1]]), '()=>+1')
        // Refused: non-functions and invalid body metadata or bindings.
        assertStructurallySame(tryFunctionText(1), ['error', 'not a function'])
        assertStructurallySame(tryFunctionText(['[]', []]), ['error', 'not a function'])
        assertStructurallySame(tryFunctionText(['=>', 0, [], ['arg', 0]]), ['error', 'invalid fixed parameter index or scope'])
        assertStructurallySame(tryFunctionText(['=>', 0, [], ['=>', 0, [], ['arg', 0]]]), ['error', 'invalid fixed parameter index or scope'])
        assertStructurallySame(tryFunctionText(['=>', 0, [], ['=>', 17, [], 1]]), ['error', 'a function length above 16'])
    },
    analyzedFunctionText: {
        evaluatedCaptures: () => {
            const captured = /** @type {const} */ (['[]', [1]])
            /** @type {readonly (readonly [Exp, string])[]} */
            const cases = [
                [['=>', 0, [null, false, -0, NaN, 'value', 1n, ['undefined']],
                    ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['frame', 3], ['frame', 4], ['frame', 5], ['frame', 6]]]],
                '()=>[$0,$1,$2,$3,$4,$5,$6]'],
                [['=>', 0, [captured, captured], ['[]', [['frame', 0], ['frame', 1]]]], '()=>[$0,$1]'],
            ]
            for (const [e, expected] of cases) {
                assertEq(analyzedFunction(e), expected)
                assertEq(analyzedFunction(e), assertOk(tryFunctionText(e)))
            }
        },
        unusedCaptures: () => {
            /** @type {readonly (readonly [Exp, string])[]} */
            const cases = [
                [['=>', 0, [null, false, 1], 2], '()=>2'],
                [['=>', 0, [1, 2, 3, 4], ['[]', [['frame', 1], ['frame', 3]]]], '()=>[$1,$3]'],
                [['=>', 0, [1, 2, 3], ['[]', [['frame', 2], ['frame', 0]]]], '()=>[$2,$0]'],
            ]
            for (const [e, expected] of cases) {
                assertEq(analyzedFunction(e), expected)
                assertEq(assertOk(tryFunctionText(e)), expected)
            }
            // Source text must still recover the complete frame on parsing.
            // Distinct nonprimitive slots reach that check without a prior refusal.
            const e = /** @type {const} */ (['=>', 0, [['[]', [1]], ['[]', [2]]], ['frame', 1]])
            assertEq(analyzedFunction(e), '()=>$1')
            assertEq(assertOk(tryFunctionText(e)), '()=>$1')
            assertEq(assertError(tryStringify(e)), 'a frame slot the body never reads')
            assertEq(assertError(tryModuleStringify(['{}', [[':', 'f', e]]])), 'a frame slot the body never reads')
        },
        nestedUnusedCaptures: () => {
            const inner = /** @type {const} */ (['=>', 1, [['frame', 0], ['frame', 1]], ['[]', [['frame', 1], ['arg', 0]]]])
            /** @type {readonly (readonly [Exp, string])[]} */
            const cases = [
                [['=>', 0, [1, 2], inner], '()=>($2)=>[$1,$2]'],
                // Constructing a nested function still evaluates each capture,
                // including a fallible expression whose slot goes unread.
                [['=>', 0, [], ['=>', 0, [['.', null, 'x']], 1]],
                '()=>{const $0=null.x;return ()=>1;}'],
                // The shared nested function lives in a lazy operand's block.
                [['=>', 0, [1, 2], conditional('&&', true, ['[]', [inner, inner]])],
                '()=>{if(true){const $2=($3)=>[$1,$3];return [$2,$2];}return true;}'],
                // A parent's reversed reads keep positional external slots;
                // its nested function may leave a capture unused.
                [['=>', 0, [1, 2], ['[]', [['frame', 1], ['frame', 0], inner]]],
                '()=>[$1,$0,($2)=>[$1,$2]]'],
            ]
            for (const [e, expected] of cases) {
                assertEq(analyzedFunction(e), expected)
                assertEq(assertOk(tryFunctionText(e)), expected)
            }
            const e = /** @type {const} */ (['=>', 0, [['[]', [1]], ['[]', [2]]], inner])
            assertEq(assertError(tryStringify(e)), 'a frame slot the body never reads')
            assertEq(assertError(tryModuleStringify(['{}', [[':', 'f', e]]])), 'a frame slot the body never reads')
        },
        selectedFunctions: () => {
            const shared = /** @type {const} */ (['[]', []])
            const inner = /** @type {const} */ (['=>', 2, [['arg', 0]],
                ['[]', [['frame', 0], ['arg', 1], ['rest'], shared, shared]]])
            const outer = /** @type {const} */ (['=>', 1, [], inner])
            const a = assertOk(identityAnalysis(['[]', [['[]', [9]], outer, ['=>', 0, [], ['rest']]]]))
            /** @type {readonly (readonly [Exp, number, string])[]} */
            const cases = [
                [inner, 2, '($1,$2,...$3)=>{const $4=[];return [$0,$2,$3,$4,$4];}'],
                [outer, 1, '($0)=>($1,$2,...$3)=>{const $4=[];return [$0,$2,$3,$4,$4];}'],
            ]
            for (const [e, length, expected] of cases) {
                const i = a.nodes.findIndex(node => node[0] === '=>' && node[1] === length)
                assert(i >= 0)
                assertEq(functionText(a, i), expected)
                assertEq(functionText(a, i), assertOk(tryFunctionText(e)))
            }
        },
        selectedUnusedFunction: () => {
            const inner = /** @type {const} */ (['=>', 1, [['arg', 0], ['arg', 1]], ['frame', 1]])
            const outer = /** @type {const} */ (['=>', 2, [], inner])
            const a = assertOk(identityAnalysis(['[]', [['[]', [9]], outer]]))
            const i = a.nodes.findIndex(node => node[0] === '=>' && node[1] === 1)
            assert(i >= 0)
            assertEq(functionText(a, i), '($2)=>$1')
            assertEq(assertOk(tryFunctionText(inner)), '($2)=>$1')
            assertEq(assertOk(tryFunctionText(outer)), '($0,$1)=>($2)=>$1')
        },
        completeBodies: () => {
            const e = /** @type {const} */ (['=>', 0, [], ['String', 1]])
            assertEq(analyzedFunction(e), '()=>String(1)')
            assertEq(analyzedFunction(e), assertOk(tryFunctionText(e)))
            const outsideSource = /** @type {const} */ (['=>', 0, [], ['+', 1]])
            assertEq(analyzedFunction(outsideSource), '()=>+1')
            assertEq(analyzedFunction(outsideSource), assertOk(tryFunctionText(outsideSource)))
            // Function text accepts evaluated captures while the source
            // writer keeps its structural round-trip restrictions.
            /** @type {readonly (readonly [Exp, string])[]} */
            const cases = [
                [['=>', 0, [], ['=>', 0, [1], 2]], 'a frame slot the body never reads'],
                [['=>', 0, [['[]', [1]]], ['=>', 0, [['frame', 0], ['frame', 0]], 2]], 'a frame slot that repeats another'],
            ]
            for (const [graph, expected] of cases) {
                assertEq(analyzedFunction(graph), assertOk(tryFunctionText(graph)))
                assertEq(assertError(tryStringify(graph)), expected)
            }
        },
    },
    // Every refusal, by the message it carries: a node kind with no spelling
    // yet, a position a spelling has none in, and a key no literal reads
    // back. Each names the feature that replaces it.
    // A scope whose value is a `throw` node ends in the statement it came
    // from, `throw v;` where `return v;` or `export default v;` would stand
    // — a body always a block, since the statement has no expression form —
    // with the `const`s the scope needs before it as ever. Anywhere else
    // the node is the call of a function that throws, JavaScript's one
    // spelling of an expression that fails: it reads back as that call and
    // fails at the same point (`throw.nested` below), so that round trip is
    // by behaviour and not by table.
    throws: () => {
        writes(['=>', 0, [], ['throw', 1]], 'export default ()=>{throw 1;};')
        writes(['=>', 0, [], ['throw', ['[]', [1]]]], 'export default ()=>{throw [1];};')
        writes(['=>', 0, [], [',', [['[]', []], ['throw', 1]]]], 'export default ()=>{const $0=[];throw 1;};')
        writes(['throw', 'x'], 'throw "x";')
        // `null` is a value to throw, not the absence of one
        writes(['throw', null], 'throw null;')
        writes(['=>', 0, [], ['throw', null]], 'export default ()=>{throw null;};')
        assertEq(unwrap(tryModuleStringify(['throw', null])), 'throw null;')
        writes([',', [['[]', []], ['throw', 1]]], 'const $0=[];throw 1;')
        // Sharing confined to the payload stays inside its value block.
        /** @type {Exp} */
        const o = ['{}', []]
        writes(['throw', ['[]', [o, o]]], 'throw (()=>{const $0={};return [$0,$0];})();')
        // the module writer takes a throwing module to the same text
        assertEq(unwrap(tryModuleStringify(['throw', 'x'])), 'throw "x";')
        assertEq(unwrap(tryModuleStringify([',', [['[]', []], ['throw', 1]]])), 'const $0=[];throw 1;')
        // nested: the call of a function that throws, which the front end
        // inlines, so it reads back as the node it was written from
        writes(['[]', [['throw', 1]]], 'export default [(()=>{throw 1;})()];')
        writes(['=>', 0, [], ['[]', [['throw', ['rest']]]]], 'export default (...$0)=>[(()=>{throw $0;})()];')
    },
    throw: {
        // the call a nested `throw` is written as fails where the node does
        nested: () => {
            const { edag } = unresolved(unwrap(parse(path)(unwrap(tryStringify(['[]', [['throw', 1]]])))))
            unwrap(memo(assertOk(identityAnalysis(_defaultExport(edag))))({ args: [] }))
        },
    },
    // The optional chains, `fjs/edag/README.md`'s Chains: one spelling per
    // node, read back as the node it was written from. A group is written
    // where a `.` node or a call stands over a region, since the steps
    // after a `?.` are the region's own; a `?.` over one needs none.
    chains: () => {
        /** @type {(e: Exp) => Exp} */
        const f = e => ['=>', 0, [], e]
        /** @type {Exp} */
        const a = ['rest']
        writes(f(['?.', a, 'b']), 'export default (...$0)=>$0?.b;')
        writes(f(['?.', a, 'b c']), 'export default (...$0)=>$0?.["b c"];')
        writes(f(['?.', a, 0]), 'export default (...$0)=>$0?.[0];')
        writes(f(['?.', a, 'b', ['|.', 'c']]), 'export default (...$0)=>$0?.b.c;')
        writes(f(['.', ['?.', a, 'b'], 'c']), 'export default (...$0)=>($0?.b).c;')
        writes(f(['?.', a, 'b', ['|()', [1]]]), 'export default (...$0)=>$0?.b(1);')
        writes(f(['?.', a, 'b', ['|?.()', [1]]]), 'export default (...$0)=>$0?.b?.(1);')
        writes(f(['?.', a, 'b', ['|!()', [1]]]), 'export default (...$0)=>($0?.b)(1);')
        writes(f(['?.', a, 'b', ['|.', 'c', ['|!()', [1]]]]), 'export default (...$0)=>($0?.b.c)(1);')
        writes(f(['.', ['?.', a, 'b'], 'c', ['|()', [1]]]), 'export default (...$0)=>($0?.b).c(1);')
        writes(f(['?.', a, 'b', ['|()', [1], ['|.', 'd', ['|()', [2]]]]]), 'export default (...$0)=>$0?.b(1).d(2);')
        writes(f(['?.', ['?.', a, 'b'], 'c']), 'export default (...$0)=>$0?.b?.c;')
        writes(f(['?.()', a, [1]]), 'export default (...$0)=>$0?.(1);')
        writes(f(['?.()', a, [['...', a]]]), 'export default (...$0)=>$0?.(...$0);')
        writes(f(['?.()', a, [1], ['|.', 'd']]), 'export default (...$0)=>$0?.(1).d;')
        writes(f(['?.()', a, [1], ['|()', [2]]]), 'export default (...$0)=>$0?.(1)(2);')
        writes(f(['()', ['?.()', a, [1]], [2]]), 'export default (...$0)=>{const $1=$0?.(1);return $1(2);};')
        writes(f(['?.()', ['?.()', a, [1]], [2]]), 'export default (...$0)=>{const $1=$0?.(1);return $1?.(2);};')
        writes(f(['?.', ['?.()', a, [1]], 'c']), 'export default (...$0)=>$0?.(1)?.c;')
        writes(f(['.', a, 'b', ['|?.()', [1]]]), 'export default (...$0)=>$0.b?.(1);')
        writes(f(['.', a, 'b', ['|?.()', [1], ['|.', 'c']]]), 'export default (...$0)=>$0.b?.(1).c;')
        writes(f(['()', ['.', a, 'b', ['|?.()', [1]]], [2]]), 'export default (...$0)=>{const $1=$0.b?.(1);return $1(2);};')
        // a base that is an operator's text is grouped, as an access's is
        writes(f(['?.', ['+', a, 1], 'b']), 'export default (...$0)=>($0+1)?.b;')
        writes(f(['?.', ['-', a], 'b']), 'export default (...$0)=>(-$0)?.b;')
        writes(f(['?.', a, 'b', ['|()', [['+', a, 1], ['=>', 0, [], 1]]]]), 'export default (...$0)=>$0?.b($0+1,()=>1);')
        // a base or a callee that takes a `const` takes it before the
        // node: a number, a function, and a property reference under a
        // call that would keep it as the receiver — the detached receiver,
        // which the name is the one spelling of
        writes(f(['?.', 1, 'x']), 'export default ()=>(1)?.x;')
        writes(f(['?.', ['=>', 0, [], 1], 'b']), 'export default ()=>(()=>1)?.b;')
        writes(f(['?.()', ['.', a, 'b'], [1]]), 'export default (...$0)=>{const $1=$0.b;return $1?.(1);};')
        writes(f(['()', ['?.', a, 'b'], [1]]), 'export default (...$0)=>{const $1=$0?.b;return $1(1);};')
        writes(f(['?.()', ['?.', a, 'b', ['|.', 'c']], [1]]), 'export default (...$0)=>{const $1=$0?.b.c;return $1?.(1);};')
        writes(f(['?.()', ['?.()', a, [1], ['|.', 'd']], [2]]), 'export default (...$0)=>{const $1=$0?.(1).d;return $1?.(2);};')
        writes(f(['()', ['?.', a, 'b', ['|()', [1], ['|.', 'd']]], [2]]), 'export default (...$0)=>{const $1=$0?.b(1).d;return $1(2);};')
        writes(f(['()', ['?.()', a, [1], ['|()', [2]]], [3]]), 'export default (...$0)=>{const $1=$0?.(1)(2);return $1(3);};')
        // an argument inside the region is a lazy operand: a block where
        // it shares, in place otherwise
        /** @type {Exp} */
        const x = ['[]', [1]]
        writes(f(['?.', a, 'b', ['|()', [['[]', [x, x]]]]]), 'export default (...$0)=>$0?.b((()=>{const $1=[1];return [$1,$1];})());')
        writes(f(['?.()', a, [['[]', [x, x]]]]), 'export default (...$0)=>$0?.((()=>{const $1=[1];return [$1,$1];})());')
        // the guard's own arguments too, where it is an access's first step
        writes(f(['.', a, 'b', ['|?.()', [['[]', [x, x]]]]]), 'export default (...$0)=>$0.b?.((()=>{const $1=[1];return [$1,$1];})());')
        writes(f(['.', a, 'b', ['|?.()', [1], ['|()', [['[]', [x, x]]]]]]), 'export default (...$0)=>$0.b?.(1)((()=>{const $1=[1];return [$1,$1];})());')
        // a key is judged as an access's is: a prototype name is refused as
        // a read and admitted as a call, a member function a module may not
        // call refused at the key — through a step too
        writes(f(['?.', a, 'at', ['|()', [0]]]), 'export default (...$0)=>$0?.at(0);')
        refuses(f(['?.', a, 'at']), 'a read of the prohibited property name "at"')
        refuses(f(['?.', a, 'push', ['|()', [0]]]), 'a call of the prohibited member function "push"')
        refuses(f(['?.', a, 'b', ['|.', 'push', ['|()', []]]]), 'a call of the prohibited member function "push"')
        refuses(f(['?.()', a, [1], ['|.', 'at']]), 'a read of the prohibited property name "at"')
    },
    enclosingLazyBindings: () => {
        for (const condition of [false, true]) {
            const sources = [
                `const f=()=>1;export default [${condition}&&f(),f];`,
                `const a=[];const f=()=>a;export default [${condition}&&f(),a,f];`,
            ]
            for (const source of sources) {
                const graph = _defaultExport(unresolved(assertOk(parse(path)(source))).edag)
                // Reparse even the untaken arm: a duplicate local declaration
                // must not shadow the outer callee or its captured allocation.
                reads(graph)
            }
        }
    },
    continuedArguments: () => {
        const array = /** @type {const} */ (['[]', []])
        const pair = /** @type {const} */ (['[]', [array, array]])
        // An ordinary property path nests Dot nodes. A property continuation
        // belongs to an optional region, whose later call owns this argument.
        // Ordinary lookup also precedes the argument's local sharing block.
        writes(['=>', 1, [], ['.', ['.', ['arg', 0], 'x'], 'y', ['|()', [pair]]]],
            'export default ($0)=>$0.x.y((()=>{const $1=[];return [$1,$1];})());')
        writes(['=>', 1, [], ['?.', ['arg', 0], 'x', ['|.', 'y', ['|()', [pair]]]]],
            'export default ($0)=>$0?.x.y((()=>{const $1=[];return [$1,$1];})());')
        writes(['=>', 1, [], ['.', ['arg', 0], 'x', ['|?.()', [], ['|.', 'y', ['|()', [pair]]]]]],
            'export default ($0)=>$0.x?.().y((()=>{const $1=[];return [$1,$1];})());')
        writes(['=>', 1, [], ['?.', ['arg', 0], 'x', ['|.', ['Number', 0], ['|?.()', [pair]]]]],
            'export default ($0)=>$0?.x[Number(0)]?.((()=>{const $1=[];return [$1,$1];})());')
    },
    operandPrefixes: () => {
        // Existing source IIFEs keep these prefixes at their operand positions.
        writes(['[]', [[',', [1, 2]]]], 'export default [(()=>{const $0=1;return 2;})()];')
        writes(['=>', 0, [], ['[]', [[',', [1, 2]]]]], 'export default ()=>[(()=>{const $0=1;return 2;})()];')
        writes(['{}', [['...', [',', [1, 2]]]]], 'export default {...(()=>{const $0=1;return 2;})()};')
        const comma = /** @type {const} */ ([',', [1, 2]])
        assertEq(generatedOperandPrefix(comma), false)
        assertEq(generatedOperandPrefix(['=>', 0, [], comma]), false)
        assertEq(generatedOperandPrefix(['?:', true, comma, 0]), false)
        assertEq(generatedOperandPrefix(['[]', [comma]]), true)
        assertEq(generatedOperandPrefix(['=>', 0, [comma], ['frame', 0]]), true)
        const shared = /** @type {const} */ (['[]', [7]])
        const original = /** @type {Exp} */ (['[]', [[',', [['[]', []], ['[]', [shared, shared, ['[]', [7]]]]]]]])
        const first = rewrites(original)
        assertEq(first, 'export default [(()=>{const $0=[];const $1=[7];return [$1,$1,[7]];})()];')
        const normalized = _defaultExport(moduleGraph(first))
        const canonical = reads(normalized)
        assertEq(canonical, 'const $0=[];const $1=[7];export default [[$1,$1,[7]]];')
        for (const graph of [original, normalized, _defaultExport(moduleGraph(canonical))]) {
            const outer = moduleValue(graph)
            assert(outer instanceof Array)
            const inner = outer[0]
            assert(inner instanceof Array)
            assertEq(inner[0], inner[1])
            assert(inner[0] !== inner[2])
        }
    },
    refuses: () => {
        // A node kind this writer has no spelling for, which is how the
        // feature that adds one is made to add its spelling here too: the
        // internal member-presence query, which no source spells
        refuses(['memberPresent', null, 'x'], 'an internal member-presence query')
        // A node kind with a spelling, in a position that has none.
        refuses(['rest'], 'the arguments outside a function')
        // An access key no literal spells: a computed one, and the three
        // numbers the tokenizer does not read back.
        // a key the EDAG's index admits nowhere, which only a graph built
        // by hand holds
        refuses(/** @type {Exp} */ (/** @type {unknown} */ (['=>', 0, [], ['.', ['rest'], ['rest']]])), 'an access key that is no literal')
        refuses(/** @type {Exp} */ (/** @type {unknown} */ (['=>', 0, [], ['.', ['rest'], true]])), 'an access key that is no literal')
        refuses(['=>', 0, [], ['.', ['rest'], NaN]], 'a number key no literal reads back')
        refuses(['=>', 0, [], ['.', ['rest'], Infinity]], 'a number key no literal reads back')
        refuses(['=>', 0, [], ['.', ['rest'], -0]], 'a number key no literal reads back')
        // A key naming a property of a built-in prototype: the grammar
        // refuses it in either spelling, `.k` and `["k"]` alike, so an
        // access on one has no text at all — `length`, which both languages
        // read as an own property, is the one such name that has.
        refuses(['=>', 0, [], ['.', ['rest'], 'constructor']], 'a read of the prohibited property name "constructor"')
        refuses(['=>', 0, [], ['.', ['rest'], '__proto__']], 'a read of the prohibited property name "__proto__"')
        refuses(['=>', 0, [], ['.', ['rest'], 'toString']], 'a read of the prohibited property name "toString"')
        // The first refusal is the one reported, and nothing after it is
        // written: among the values a statement hoists, and among the
        // statements of a module.
        refuses(
            (() => {
                /** @type {Exp} */
                const bad = ['{}', [[':', 'a', ['memberPresent', null, 'x']]]]
                /** @type {Exp} */
                const good = ['{}', []]
                return ['[]', [bad, bad, good, good]]
            })(),
            'an internal member-presence query')
        refuses([',', [['memberPresent', null, 'x'], 1]], 'an internal member-presence query')
        // A comma with no anchor to write: with one operand it would read
        // back as that operand alone, and with none it is no scope. Linking
        // emits neither, at a root or in a body — a comma is built only
        // where an anchor or an unbound import is there to carry.
        refuses([',', [1]], 'a comma with fewer than two operands')
        refuses([',', []], 'a comma with fewer than two operands')
        refuses(['=>', 0, [], [',', [1]]], 'a comma with fewer than two operands')
        refuses(['=>', 0, [], [',', []]], 'a comma with fewer than two operands')
        // An anchor whose node already has a `const` is that `const`, which
        // evaluates it there: the text is what the graph says. Another
        // operand reaching the node too makes the anchor one the graph did
        // not need, and the text reads back without it, the same value
        assertEq(
            rewrites((() => {
                /** @type {Exp} */
                const o = ['[]', []]
                return [',', [o, o]]
            })()),
            'const $0=[];export default $0;')
        assertEq(
            rewrites((() => {
                /** @type {Exp} */
                const t = ['+', ['arg', 0], 1]
                return ['=>', 1, [], [',', [t, ['*', t, 2]]]]
            })()),
            'export default ($0)=>{const $1=$0+1;return $1*2;};')
        // and a comma whose anchor no other operand reaches holds none
        assertEq(redundantAnchor([',', [['[]', []], 1]]), false)
        // An anchor that is a name the scope binds without a `const` is
        // refused: the front end reads `const $1=$0;` as an alias, no
        // anchor at all
        refuses(['=>', 0, [], [',', [['rest'], 1]]], 'an anchor that is a name')
        refuses(['=>', 1, [], [',', [['arg', 0], 1]]], 'an anchor that is a name')
        refuses(['[]', [['[]', []], ['=>', 0, [['[]', []]], [',', [['frame', 0], 1]]]]], 'an anchor that is a name')
    },
    // Stage A: the eager binary operators and `~`, each spelled with the
    // parentheses JavaScript's own precedence asks for and no more. A left
    // operand as loose as the operator stands bare and a right one that
    // loose takes them, the other way round for `**`, which associates to
    // the right; a looser operand takes them on either side, a tighter one
    // never. The text reads back as the graph, a leaf's negation folded.
    // A function reading its own `self` is written as a `const` whose
    // initializer reads the name, the one FunctionalScript form of a
    // function that reaches itself, so it takes a `const` even where
    // nothing else shares it; a nested function captures that name.
    unifiedNames: () => {
        // Sibling functions and the blocks of a shared node's arms still
        // allocate distinct bindings, even when their declarations occur in
        // separate scopes.
        writes(['=>', 0, [], ['[]', [['=>', 1, [], ['arg', 0]], ['=>', 1, [], ['arg', 0]]]]],
            'export default ()=>[($0)=>$0,($1)=>$1];')
        const numeric = /** @type {const} */ (['.', 1, 'x'])
        const lazy = /** @type {const} */ (['?:', true, numeric, numeric])
        writes(['=>', 0, [], ['[]', [lazy, lazy]]],
            'export default ()=>{const $0=true?(1).x:(1).x;return [$0,$0];};')
        // Reserved names are skipped throughout the module, including parameters.
        const exported = moduleGraph('export const $0=(x)=>x;export const $2=[];')
        const text = unwrap(tryModuleStringify(exported))
        assertEq(text, 'export const $0=($1)=>$1;export const $2=[];')
        assertEq(unwrap(tryModuleStringify(moduleGraph(text))), text)
        // Literal names and the internal symbol delimiter remain literal data.
        writes(['=>', 1, [], ['[]', [['arg', 0], '$a_0', '$0', '\u0000!binding\u0000']]],
            'export default ($0)=>[$0,"$a_0","$0","\\u0000!binding\\u0000"];')
    },
    // Eligible scalar function graphs become structured loops before syntax
    // rendering. Calls retain their established function value; the loop's
    // parameter, condition, required work and transition are explicit. Source
    // lowering reconstructs the same canonical scalar function graph.
    scalarNoUpdate: () => {
        writes(['=>', 1, [], ['?:', false, ['()', ['self'], [['arg', 0]]], ['arg', 0]]],
            'export default ($0)=>{let $1=$0;while((()=>{const $2=$1;return false;})()){const $3=$1;$1=$1;}return $1;};')
    },
    unchangedOuterLoopState: () => {
        // A source binding assigned before the loop is mutable even when this
        // loop only reads it. Carrying that unchanged value must preserve the
        // established scalar graph and its bounded-stack source spelling.
        const parsed = unwrap(parse(path)('export default n=>{let limit=n;limit=limit+0;let i=0;while(i<limit){i=i+1;}return i;};'))
        const graph = _defaultExport(unresolved(parsed).edag)
        assert(reads(graph).includes('while('))
    },
    loops: () => {
        /** @type {(next: Exp) => Exp} */
        const call = next => ['()', ['self'], [next]]
        /** @type {(slots: readonly Exp[], condition: Exp, step: Exp) => Exp} */
        const loop = (slots, condition, step) => ['=>', 1, slots, ['?:', condition, step, ['arg', 0]]]
        const counting = loop([['arg', 0]], ['<', ['arg', 0], ['frame', 0]], call(['+', ['arg', 0], 2]))
        const counted = /** @type {const} */ (['()', counting, [0]])
        writes(['=>', 1, [], ['[]', [counted, counted]]], 'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<$0;})()){const $5=$3;const $6=$5+2;$3=$6;}return $3;};const $7=$1(0);return [$7,$7];};')
        writes(['=>', 1, [], counted], 'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<$0;})()){const $5=$3;const $6=$5+2;$3=$6;}return $3;};return $1(0);};')
        // a nested function whose frame reads the variable keeps the
        // recursion: written by name, it would hold the variable's last
        // value, where the recursion's holds the value of its round — and
        // the language refuses the capture, so the loop would read back as
        // nothing; a slot computed from the variable is a `const` of the
        // block, captured by value, and loops
        const closure = /** @type {const} */ (['=>', 0, [['arg', 0]], ['frame', 0]])
        writes(['=>', 1, [], ['()', loop([], ['===', ['typeof', ['arg', 0]], 'number'], call(closure)), [['arg', 0]]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return typeof $4==="number";})()){const $5=$3;const $6=()=>$5;$3=$6;}return $3;};return $1($0);};')
        writes(['=>', 1, [], ['()', loop([], true, [',', [['()', closure, []], call(1)]]), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return true;})()){const $5=$3;const $6=()=>$5;const $7=$6();const $8=1;$3=$8;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], call(['=>', 0, [['+', ['arg', 0], 1]], ['frame', 0]])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=$5+1;const $7=()=>$6;$3=$7;}return $3;};return $1(0);};')
        // an assert in the block is a `const` there; a shared value the
        // next value reads takes one too
        const shared = /** @type {const} */ (['[]', [['arg', 0]]])
        writes(['=>', 0, [], ['()', loop([], true, [',', [['[]', [1]], call(['+', ['.', shared, 0], ['.', shared, 'length']])]]), [0]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return true;})()){const $4=$2;const $5=[1];const $6=[$4];const $7=$6[0]+$6.length;$2=$7;}return $2;};return $0(0);};')
        // the initial value and the condition are any value; a block that
        // leaves the variable as it is is empty, as one of asserts alone is
        // its asserts
        writes(['=>', 1, [], ['()', loop([['arg', 0]], ['()', ['frame', 0], [['arg', 0]]], call(['arg', 0])), [['[]', [1]]]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $0($4);})()){const $5=$3;$3=$3;}return $3;};return $1([1]);};')
        writes(['=>', 0, [], ['()', loop([], true, [',', [['[]', [1]], call(['arg', 0])]]), [0]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return true;})()){const $4=$2;const $5=[1];$2=$2;}return $2;};return $0(0);};')
        // a loop under a lazy operand is the block's, as any value there
        writes(['=>', 1, [], ['?:', ['arg', 0], counted, 1]],
            'export default ($0)=>$0?(($1)=>{let $2=$1;while((()=>{const $3=$2;return $3<$0;})()){const $4=$2;const $5=$4+2;$2=$5;}return $2;})(0):1;')
        // the names around the loop are the function's slots, each with
        // its `const` before the loop; the loop's own `self` is the
        // function's name
        const base = /** @type {const} */ (['[]', [3]])
        writes(['=>', 0, [], ['()', loop([base], ['frame', 0], call(['frame', 0])), [base]]],
            'export default ()=>{const $0=[3];const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $0;})()){const $5=$3;const $6=$0;$3=$6;}return $3;};return $1($0);};')
        writes(['=>', 0, [], ['()', loop([['self']], true, call(['()', ['frame', 0], []])), [0]]],
            'const $0=()=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return true;})()){const $5=$3;const $6=$0();$3=$6;}return $3;};return $1(0);};export default $0;')
        // Named helpers retain their loop spelling at module call sites and
        // when shared. Required condition-only work runs inside each test.
        writes(['()', loop([], ['<', ['arg', 0], 9], call(['+', ['arg', 0], 2])), [0]], 'const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return $3<9;})()){const $4=$2;const $5=$4+2;$2=$5;}return $2;};export default $0(0);')
        writes(['=>', 1, [], ['[]', [['()', counting, [0]], ['()', counting, [1]]]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<$0;})()){const $5=$3;const $6=$5+2;$3=$6;}return $3;};return [$1(0),$1(1)];};')
        writes(['=>', 0, [], ['()', ['=>', 1, [], [',', [['[]', []], ['?:', true, call(0), ['arg', 0]]]]], [0]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;const $4=[];return true;})()){const $5=$2;const $6=0;$2=$6;}return $2;};return $0(0);};')
        // a next value that throws is assigned as the applied function a
        // throw is spelled as in expression position, never as the `throw`
        // statement a block refuses
        writes(['=>', 0, [], ['()', loop([], true, call(['throw', 1])), [0]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return true;})()){const $4=$2;const $5=(()=>{throw 1;})();$2=$5;}return $2;};return $0(0);};')
        writes(['=>', 0, [], ['()', loop([], true, call(0)), [0, 1]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return true;})()){const $4=$2;const $5=0;$2=$5;}return $2;};return $0(0,1);};')
        writes(['=>', 0, [], ['()', loop([], true, call(0)), [['...', ['[]', [0]]]]]],
            'export default ()=>{const $0=($1)=>{let $2=$1;while((()=>{const $3=$2;return true;})()){const $4=$2;const $5=0;$2=$5;}return $2;};return $0(...[0]);};')
        // Plain rest roots now retain loops and the shared fresh-rest slice.
        // The first parse introduces the scalar helper; subsequent graphs
        // and text keep the existing strict normalized round-trip checks.
        assertEq(rewrites(['=>', 0, [], ['()', loop([], ['.', ['rest'], 'length'], call(0)), [0]]]),
            'export default ()=>{const $0=($1,...$2)=>{let $3=[$1,$2];while((()=>{const $4=$3[0];const $5=$3[1];return $5.length;})()){const $6=$3[0];const $7=$3[1];const $8=[0];const $9=[$8[0],(($10,$11,$12)=>$10.slice($11,$12))($8,1)];$3=$9;}const $13=(()=>{const $14=$3[0];const $15=$3[1];return $14;})();return $13;};return $0(0);};')
        // the loop's three parts are written as any value is, each refusal
        // its own; a call of a primitive is a call
        refuses(['=>', 0, [], ['()', loop([], true, call(0)), [['memberPresent', null, 'x']]]], 'an internal member-presence query')
        refuses(['=>', 0, [], ['()', loop([], ['memberPresent', null, 'x'], call(0)), [0]]], 'an internal member-presence query')
        refuses(['=>', 0, [], ['()', loop([], true, call(['memberPresent', null, 'x'])), [0]]], 'an internal member-presence query')
        writes(['=>', 0, [], ['()', 'f', [0]]], 'export default ()=>"f"(0);')
        // a condition sharing a value of its own is written as its block,
        // the value established afresh at every test — as the whole
        // condition and as a lazy operand of it
        const one = /** @type {const} */ (['[]', [1]])
        writes(['=>', 1, [], ['()', loop([], ['===', one, one], call(['+', ['arg', 0], 1])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;const $5=[1];return $5===$5;})()){const $6=$3;const $7=$6+1;$3=$7;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], conditional('&&', ['<', ['arg', 0], 3], ['===', one, one]), call(['+', ['arg', 0], 1])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;const $5=$4<3;if($5){const $6=[1];return $6===$6;}return $5;})()){const $7=$3;const $8=$7+1;$3=$8;}return $3;};return $1(0);};')
        const over = /** @type {const} */ (['[]', [['arg', 0]]])
        // a block reading the variable is a function called where it is
        // written, which the language admits in a loop: the condition's
        // own block, a lazy operand's in the condition, and one in the arm;
        // a lazy operand reading the variable with nothing to hoist is
        // written in place
        writes(['=>', 1, [], ['()', loop([], ['<', ['.', over, 0], ['.', over, 'length']], call(['+', ['arg', 0], 1])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;const $5=[$4];return $5[0]<$5.length;})()){const $6=$3;const $7=$6+1;$3=$7;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], conditional('&&', ['<', ['arg', 0], 3], ['===', ['.', over, 0], ['.', over, 0]]), call(['+', ['arg', 0], 1])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;const $5=$4<3;if($5){const $6=[$4];return $6[0]===$6[0];}return $5;})()){const $7=$3;const $8=$7+1;$3=$8;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], call(conditional('&&', true, ['+', ['.', over, 0], ['.', over, 0]]))), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=true?(()=>{const $7=[$5];return $7[0]+$7[0];})():true;$3=$6;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], call(conditional('&&', true, ['.', over, 0]))), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=true?[$5][0]:true;$3=$6;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], conditional('&&', one, ['===', one, one]), call(['+', ['arg', 0], 1])), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;const $5=[1];return $5?$5===$5:$5;})()){const $6=$3;const $7=$6+1;$3=$7;}return $3;};return $1(0);};')
        // A named helper keeps each loop in its own function body when called
        // from another loop's block or a lazy operand's function body.
        /** @type {(limit: number) => Exp} */
        const countTo = limit => ['()', loop([], ['<', ['arg', 0], limit], call(['+', ['arg', 0], 1])), [0]]
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], [',', [countTo(2), call(['+', ['arg', 0], 1])]]), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=($7)=>{let $8=$7;while((()=>{const $9=$8;return $9<2;})()){const $10=$8;const $11=$10+1;$8=$11;}return $8;};const $12=$6(0);const $13=$5+1;$3=$13;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], call(countTo(2))), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=($7)=>{let $8=$7;while((()=>{const $9=$8;return $9<2;})()){const $10=$8;const $11=$10+1;$8=$11;}return $8;};const $12=$6(0);$3=$12;}return $3;};return $1(0);};')
        writes(['=>', 1, [], ['()', loop([], ['<', ['arg', 0], 3], call(conditional('&&', true, ['()', loop([], ['<', ['arg', 0], 2], call(['+', ['arg', 0], 1])), [['[]', [1]]]]))), [0]]],
            'export default ($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3;})()){const $5=$3;const $6=true?(($7)=>{let $8=$7;while((()=>{const $9=$8;return $9<2;})()){const $10=$8;const $11=$10+1;$8=$11;}return $8;})([1]):true;$3=$6;}return $3;};return $1(0);};')
        // An unused frame slot is refused even when it holds a primitive.
        refuses(['=>', 1, [], ['()', loop([1], true, call(0)), [0]]], 'a frame slot the body never reads')
        // Source loop exits keep a condition/body allocation inside one round.
        // This bounded spelling retains its immutable iteration snapshot and
        // the exact raw graph and source round trip.
        writes(['=>', 0, [], ['()', loop([], ['.', one, 0], call(['.', one, 1])), [0]]],
            'export default ()=>{const $0=($1)=>{const $2=$1;let $3=$2;while(true){const $4=$3;const $5=[1];if($5[0]){const $6=$5[1];$3=$6;continue;}else{const $7=$4;$3=$7;break;}}return $3;};return $0(0);};')
        writes(['=>', 0, [], ['()', loop([], ['.', shared, 0], call(['.', shared, 1])), [0]]],
            'export default ()=>{const $0=($1)=>{const $2=$1;let $3=$2;while(true){const $4=$3;const $5=[$4];if($5[0]){const $6=$5[1];$3=$6;continue;}else{const $7=$4;$3=$7;break;}}return $3;};return $0(0);};')
        // A condition or transition that reads the captures in another
        // order than the frame's reads them in place; the first parse
        // establishes the order the text reads them in.
        assertEq(rewrites(['=>', 1, [], ['()', loop([['arg', 0], ['[]', []]], true, call(['[]', [['frame', 1], ['frame', 0]]])), [0]]]),
            'export default ($0)=>{const $1=[];const $2=($3)=>{let $4=$3;while((()=>{const $5=$4;return true;})()){const $6=$4;const $7=[$1,$0];$4=$7;}return $4;};return $2(0);};')
        assertEq(rewrites(['=>', 1, [], ['()', loop([['arg', 0], ['[]', []], ['{}', []]], ['frame', 0], call(['[]', [['frame', 2], ['frame', 1]]])), [0]]]),
            'export default ($0)=>{const $1=[];const $2={};const $3=($4)=>{let $5=$4;while((()=>{const $6=$5;return $0;})()){const $7=$5;const $8=[$2,$1];$5=$8;}return $5;};return $3(0);};')
        assertEq(rewrites(['=>', 1, [], ['()', loop([['arg', 0], ['[]', []]], ['frame', 1], call(['frame', 0])), [0]]]),
            'export default ($0)=>{const $1=[];const $2=($3)=>{let $4=$3;while((()=>{const $5=$4;return $1;})()){const $6=$4;const $7=$0;$4=$7;}return $4;};return $2(0);};')
        // code-only text spells a loop the same way inside a body, and a
        // loop function on its own as the loop `function_text` spells
        assertEq(assertOk(tryFunctionText(['=>', 1, [], counted])), '($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<$0;})()){const $5=$3;const $6=$5+2;$3=$6;}return $3;};return $1(0);}')
        const text = assertOk(tryFunctionText(loop([], ['<', ['arg', 0], 2], call(['+', ['arg', 0], 1]))))
        assertEq(text, '($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<2;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;}')
        // which is FunctionalScript: the front end reads it
        assertEq(parse(path)(`export default ${text};`)[0], 'ok')
    },
    self: () => {
        // Empty-input while source introduces the parser's aggregate helper
        // on its first parse; source/loops proves the normalized fixed point.
        const divergent = /** @type {Exp} */ (['=>', 0, [], ['()', ['self'], []]])
        assertEq(assertOk(tryStringify(divergent)), 'const $0=()=>{while(true){continue;}return undefined;};export default $0;')
        assertEq(disagreement(assertOk(tryMarked(divergent))), null)
        writes(['=>', 1, [], ['?:', ['<', ['arg', 0], 2], 1, ['*', ['arg', 0], ['()', ['self'], [['-', ['arg', 0], 1]]]]]],
            'const $0=($1)=>$1<2?1:$1*$0($1-1);export default $0;')
        writes(['=>', 1, [], ['?:', ['arg', 0], ['()', ['=>', 0, [['self']], ['()', ['frame', 0], [0]]], []], 'done']],
            'const $0=($1)=>{if($1){const $2=()=>$0(0);return $2();}return "done";};export default $0;')
        // the module writer names it the same way
        assertEq(unwrap(tryModuleStringify(['{}', [[':', 'f', ['=>', 0, [], ['()', ['self'], []]]], [':', 'default', 1]]])), 'const $0=()=>{while(true){continue;}return undefined;};export const f=$0;export default 1;')
        refuses(['self'], 'self outside a function')
        // Code-only text lowers the direct zero-parameter tail call too.
        assertEq(assertOk(tryFunctionText(['=>', 0, [], ['()', ['self'], []]])),
            '()=>{L0:while(true){continue L0;}}')
        assertEq(assertOk(tryFunctionText(['=>', 0, [], ['?:', false, ['()', ['self'], []], 7]])),
            '()=>{let $0=undefined;while(false){$0=$0;}const $1=7;return $1;}')
    },
    operators: () => {
        /** @type {(b: Exp) => Exp} */
        const fn = b => ['=>', 0, [], b]
        /** @type {Exp} */
        const r0 = ['.', ['rest'], 0]
        /** @type {Exp} */
        const r1 = ['.', ['rest'], 1]
        for (const op of /** @type {const} */ (['|', '^', '&', '===', '!==', '<', '<=', '>', '>=', '<<', '>>', '>>>', '+', '-', '*', '/', '%', '**'])) {
            writes(fn([op, r0, r1]), `export default (...$0)=>$0[0]${op}$0[1];`)
        }
        writes(fn(['~', r0]), 'export default (...$0)=>~$0[0];')
        writes(fn(['!', r0]), 'export default (...$0)=>!$0[0];')
        writes(fn(['typeof', r0]), 'export default (...$0)=>typeof $0[0];')
        writes(fn(['Number', r0]), 'export default (...$0)=>Number($0[0]);')
        writes(fn(['String', r0]), 'export default (...$0)=>String($0[0]);')
        writes(['+', 'a', 1n], 'export default "a"+1n;')
        // associativity: to the left, `**` to the right
        writes(['-', ['-', 1, 2], 3], 'export default 1-2-3;')
        writes(['-', 1, ['-', 2, 3]], 'export default 1-(2-3);')
        writes(['**', ['**', 2, 3], 2], 'export default (2**3)**2;')
        writes(['**', 2, ['**', 3, 2]], 'export default 2**3**2;')
        // the levels, each against its neighbours
        writes(['+', 1, ['*', 2, 3]], 'export default 1+2*3;')
        writes(['*', ['+', 1, 2], 3], 'export default (1+2)*3;')
        writes(['**', 2, ['*', 3, 4]], 'export default 2**(3*4);')
        writes(['%', ['/', 1, 2], 3], 'export default 1/2%3;')
        writes(['<<', 1, ['+', 2, 3]], 'export default 1<<2+3;')
        writes(['<', ['<<', 1, 2], 5], 'export default 1<<2<5;')
        writes(['<<', ['<', 1, 2], 5], 'export default (1<2)<<5;')
        writes(['===', ['<', 1, 2], true], 'export default 1<2===true;')
        writes(['&', ['===', 1, 2], 1], 'export default 1===2&1;')
        writes(['^', ['&', 1, 2], 3], 'export default 1&2^3;')
        writes(['|', ['^', 1, 2], 3], 'export default 1^2|3;')
        writes(['^', 1, ['|', 2, 3]], 'export default 1^(2|3);')
        // under the lazy operators and the conditional, which bind looser
        // than them all
        writes(fn(conditional('&&', ['+', r0, 1], r1)), 'export default (...$0)=>{const $1=$0[0]+1;return $1?$0[1]:$1;};')
        writes(fn(['+', conditional('&&', r0, r1), 1]), 'export default (...$0)=>(()=>{const $1=$0[0];return $1?$0[1]:$1;})()+1;')
        writes(fn(['+', r0, ['?:', r1, 1, 2]]), 'export default (...$0)=>$0[0]+($0[1]?1:2);')
        writes(fn(['?:', ['+', r0, 1], 1, 2]), 'export default (...$0)=>$0[0]+1?1:2;')
        writes(fn(['|', r0, conditional('??', r1, 1)]), 'export default (...$0)=>$0[0]|(()=>{const $1=$0[1];return ($1===null?true:$1===undefined)?1:$1;})();')
        // the prefixes bind tighter than every binary operator, so an
        // operator's text is grouped under one and a prefix stands bare
        // under anything, another prefix included
        writes(['-', ['+', 1, 2]], 'export default -(1+2);')
        writes(['~', ['|', 1, 2]], 'export default ~(1|2);')
        writes(['+', ['~', 1], ['-', ['[]', []]]], 'export default ~1+-[];')
        writes(['~', ['~', 1]], 'export default ~~1;')
        writes(['~', ['-', ['[]', []]]], 'export default ~-[];')
        writes(['-', ['~', 1]], 'export default -~1;')
        writes(['!', ['|', 1, 2]], 'export default !(1|2);')
        writes(['!', ['!', 1]], 'export default !!1;')
        writes(['!', ['-', ['[]', []]]], 'export default !-[];')
        writes(['-', ['!', 1]], 'export default -!1;')
        // `typeof` is a word, so a space always follows it
        writes(['typeof', 1], 'export default typeof 1;')
        writes(['typeof', ['|', 1, 2]], 'export default typeof (1|2);')
        writes(['typeof', ['typeof', 1]], 'export default typeof typeof 1;')
        writes(['typeof', ['-', ['[]', []]]], 'export default typeof -[];')
        writes(['!', ['typeof', 1]], 'export default !typeof 1;')
        // `instanceof` is a relational operator whose right side is a
        // name: spaces around the word, the operand grouped as `<`'s left
        // operand would be, and a node holding it grouped where `<` is
        writes(fn(['instanceof', r0, 'Array']), 'export default (...$0)=>$0[0] instanceof Array;')
        writes(['instanceof', ['[]', []], 'Array'], 'export default [] instanceof Array;')
        writes(['instanceof', ['!', 1], 'Array'], 'export default !1 instanceof Array;')
        // one level with `<`, left-associative, so a `<` on its left stands bare
        writes(['instanceof', ['<', 1, 2], 'Array'], 'export default 1<2 instanceof Array;')
        writes(['instanceof', ['instanceof', 1, 'Array'], 'Array'], 'export default 1 instanceof Array instanceof Array;')
        writes(['<', ['instanceof', 1, 'Array'], 2], 'export default 1 instanceof Array<2;')
        writes(['<', 1, ['instanceof', 2, 'Array']], 'export default 1<(2 instanceof Array);')
        writes(['===', ['instanceof', 1, 'Array'], true], 'export default 1 instanceof Array===true;')
        writes(['instanceof', ['+', 1, 2], 'Array'], 'export default 1+2 instanceof Array;')
        writes(['+', ['instanceof', 1, 'Array'], 2], 'export default (1 instanceof Array)+2;')
        writes(['.', ['instanceof', ['[]', []], 'Array'], 'x'], 'export default ([] instanceof Array).x;')
        writes(['!', ['instanceof', 1, 'Array']], 'export default !(1 instanceof Array);')
        writes(['instanceof', ['=>', 0, [], 1], 'Array'], 'export default (()=>1) instanceof Array;')
        // the entry check, read back as written: its key a string literal,
        // spaces around the word, the right operand grouped as `<`'s right
        // operand would be, and the node grouped where `<` is
        writes(fn(['in', 'x', r0]), 'export default (...$0)=>"x" in $0[0];')
        writes(['in', 'x', ['{}', []]], 'export default "x" in {};')
        writes(['in', 'a b', ['!', 1]], 'export default "a b" in !1;')
        writes(['in', 'x', ['<', 1, 2]], 'export default "x" in (1<2);')
        writes(['in', 'x', ['in', 'y', 1]], 'export default "x" in ("y" in 1);')
        writes(['<', ['in', 'x', 1], 2], 'export default "x" in 1<2;')
        writes(['===', ['in', 'x', 1], true], 'export default "x" in 1===true;')
        writes(['in', 'x', ['+', 1, 2]], 'export default "x" in 1+2;')
        writes(['+', ['in', 'x', 1], 2], 'export default ("x" in 1)+2;')
        writes(['!', ['in', 'x', 1]], 'export default !("x" in 1);')
        writes(['in', 'x', ['=>', 0, [], 1]], 'export default "x" in (()=>1);')
        // `**` takes no prefix on its left bare, a negative number
        // included, as JavaScript does not; on its right either stands bare
        writes(['**', -2, 2], 'export default (-2)**2;')
        writes(['**', ['-', ['[]', []]], 2], 'export default (-[])**2;')
        writes(['**', ['~', 1], 2], 'export default (~1)**2;')
        writes(['**', 2, -2], 'export default 2**-2;')
        writes(['**', 2, ['~', 1]], 'export default 2**~1;')
        writes(['**', ['!', 1], 2], 'export default (!1)**2;')
        writes(['**', 2, ['!', 1]], 'export default 2**!1;')
        writes(['**', ['typeof', 1], 2], 'export default (typeof 1)**2;')
        writes(['**', 2, ['typeof', 1]], 'export default 2**typeof 1;')
        writes(['-', ['**', 2, 2]], 'export default -(2**2);')
        writes(['**', 2, ['-', ['**', 2, 2]]], 'export default 2**-(2**2);')
        // a `-` before a text opening with `-` takes a space, `--` being
        // the decrement token; no other operator meets its own character
        writes(['-', 1, -2], 'export default 1- -2;')
        writes(['-', 1, ['-', ['[]', []]]], 'export default 1- -[];')
        writes(['+', 1, -2], 'export default 1+-2;')
        // a function is an operand only in a group
        writes(['+', ['=>', 0, [], 1], 1], 'export default (()=>1)+1;')
        writes(['+', 1, ['=>', 0, [], 1]], 'export default 1+(()=>1);')
        writes(['~', ['=>', 0, [], 1]], 'export default ~(()=>1);')
        writes(['!', ['=>', 0, [], 1]], 'export default !(()=>1);')
        writes(['typeof', ['=>', 0, [], 1]], 'export default typeof (()=>1);')
        // each conversion is the call it is in JavaScript: its
        // operand an argument, which groups nothing, and the call binding
        // tighter than every operator, as a call does
        for (const tag of /** @type {const} */ (['Number', 'String', 'Boolean'])) {
            writes([tag, 1], `export default ${tag}(1);`)
            writes([tag, ['|', 1, 2]], `export default ${tag}(1|2);`)
            writes([tag, ['=>', 0, [], 1]], `export default ${tag}(()=>1);`)
            writes([tag, [tag, 1n]], `export default ${tag}(${tag}(1n));`)
            writes(['-', [tag, 1]], `export default -${tag}(1);`)
            writes(['**', [tag, 1], 2], `export default ${tag}(1)**2;`)
            writes(['.', [tag, 1], 'x'], `export default ${tag}(1).x;`)
            writes(['()', [tag, 1], [2]], `const $0=${tag}(1);export default $0(2);`)
        }
        writes(['String', ['Number', '7']], 'export default String(Number("7"));')
        writes(['Number', ['String', 7]], 'export default Number(String(7));')
        // a value shared only through conversions is one value: the
        // conversion's operand is an eager operand, so the hoisting walk
        // finds the array under both and names it once
        const shared = /** @type {Exp} */ (['[]', [1]])
        writes(['[]', [['Number', shared], ['Number', shared]]], 'const $0=[1];export default [Number($0),Number($0)];')
        writes(['[]', [['String', shared], ['String', shared]]], 'const $0=[1];export default [String($0),String($0)];')
        writes(['[]', [['Number', shared], ['String', shared]]], 'const $0=[1];export default [Number($0),String($0)];')
        // a computed key is the conversion in brackets, written from the
        // node in every position a key stands: a plain access, a method
        // call, a guarded access and a chain's step, where its operand is a
        // lazy one, a block where it holds an anchor
        writes(fn(['.', ['rest'], ['Number', r0]]), 'export default (...$0)=>$0[Number($0[0])];')
        writes(fn(['.', ['rest'], ['Number', r0], ['|()', [1]]]), 'export default (...$0)=>$0[Number($0[0])](1);')
        writes(fn(['?.', ['rest'], ['Number', r0]]), 'export default (...$0)=>$0?.[Number($0[0])];')
        writes(fn(['?.', ['rest'], 'b', ['|.', ['Number', r0]]]), 'export default (...$0)=>$0?.b[Number($0[0])];')
        writes(['?.', null, 'b', ['|.', ['Number', [',', [['.', null, 'y'], 0]]]]], 'export default null?.b[Number((()=>{const $0=null.y;return 0;})())];')
        // a key is read back from its text alone, a node of its own, so a
        // key node anything else reaches too has no text that keeps it one;
        // two equal keys are two nodes, and are written
        const k = /** @type {const} */ (['Number', r0])
        refuses(fn(['[]', [['.', ['rest'], k], ['.', ['rest'], k]]]), 'a shared computed key')
        refuses(fn(['[]', [['.', ['rest'], k], k]]), 'a shared computed key')
        writes(fn(['[]', [['.', ['rest'], ['Number', r0]], ['.', ['rest'], ['Number', r0]]]]), 'export default (...$0)=>{const $1=$0[0];return [$0[Number($1)],$0[Number($1)]];};')
        // and an operator an access base only in a group, where an access
        // is a prefix's operand bare
        writes(['.', ['+', 1, 2], 'x'], 'export default (1+2).x;')
        writes(['.', ['~', ['[]', []]], 0], 'export default (~[])[0];')
        writes(['~', ['.', ['[]', [1]], 0]], 'export default ~[1][0];')
        writes(['.', ['!', ['[]', []]], 0], 'export default (![])[0];')
        writes(['.', ['typeof', ['[]', []]], 0], 'export default (typeof [])[0];')
        // a shared operator takes a `const`, as every shared node does,
        // what it holds written in it once; two equal ones are two, each
        // written in place, and a minting operand they share hoisted
        /** @type {Exp} */
        const o = ['[]', []]
        /** @type {Exp} */
        const sum = ['+', o, 1]
        writes(['[]', [sum, sum]], 'const $0=[]+1;export default [$0,$0];')
        writes(['[]', [['+', o, 1], ['+', o, 1]]], 'const $0=[];export default [$0+1,$0+1];')
        /** @type {Exp} */
        const held = ['+', ['?:', true, o, 1], 1]
        writes(['[]', [held, held]], 'const $0=(true?[]:1)+1;export default [$0,$0];')
        // in a body, the same
        writes(fn(['[]', [sum, sum]]), 'export default ()=>{const $0=[]+1;return [$0,$0];};')
    },
    // Canonical conditional forms of source &&, || and ??. Each selected
    // arm is a block root: a
    // value shared under it alone is hoisted in a block of its own, an
    // IIFE, which is the call the front end inlines, and so is a comma
    // there — its anchors the block's unreferenced `const`s. A value the
    // scope reaches eagerly as well is the scope's `const`, as ever, and
    // one a lazy operand reaches from outside the operand that would hoist
    // it has no text that reads back as one node.
    lazy: {
        spelling: () => {
            /** @type {(b: Exp) => Exp} */
            const fn = b => ['=>', 0, [], b]
            /** @type {Exp} */
            const r0 = ['.', ['rest'], 0]
            /** @type {Exp} */
            const r1 = ['.', ['rest'], 1]
            /** @type {Exp} */
            const r2 = ['.', ['rest'], 2]
            writes(fn(conditional('&&', r0, r1)), 'export default (...$0)=>{const $1=$0[0];return $1?$0[1]:$1;};')
            writes(fn(conditional('||', r0, r1)), 'export default (...$0)=>{const $1=$0[0];return $1?$1:$0[1];};')
            writes(fn(conditional('??', r0, r1)), 'export default (...$0)=>{const $1=$0[0];return ($1===null?true:$1===undefined)?$0[1]:$1;};')
            writes(fn(['?:', r0, r1, r2]), 'export default (...$0)=>$0[0]?$0[1]:$0[2];')
            // Nesting retains the source operators' operand-selection order.
            // Canonical output uses conditional precedence; source mixing
            // restrictions remain parser tests. Conditional arms accept both
            // nested choices and function values.
            writes(fn(conditional('&&', conditional('&&', r0, r1), r2)), 'export default (...$0)=>{const $1=$0[0];const $2=$1?$0[1]:$1;return $2?$0[2]:$2;};')
            writes(fn(conditional('&&', r0, conditional('&&', r1, r2))), 'export default (...$0)=>{const $1=$0[0];if($1){const $2=$0[1];return $2?$0[2]:$2;}return $1;};')
            writes(fn(conditional('||', conditional('&&', r0, r1), r2)), 'export default (...$0)=>{const $1=$0[0];const $2=$1?$0[1]:$1;return $2?$2:$0[2];};')
            writes(fn(conditional('&&', conditional('||', r0, r1), r2)), 'export default (...$0)=>{const $1=$0[0];const $2=$1?$1:$0[1];return $2?$0[2]:$2;};')
            writes(fn(conditional('??', r0, conditional('||', r1, r2))), 'export default (...$0)=>{const $1=$0[0];if($1===null?true:$1===undefined){const $2=$0[1];return $2?$2:$0[2];}return $1;};')
            writes(fn(conditional('||', conditional('??', r0, r1), r2)), 'export default (...$0)=>{const $1=$0[0];const $2=($1===null?true:$1===undefined)?$0[1]:$1;return $2?$2:$0[2];};')
            writes(fn(['?:', ['?:', r0, 1, 2], 3, 4]), 'export default (...$0)=>($0[0]?1:2)?3:4;')
            writes(fn(['?:', r0, ['?:', r1, 1, 2], 3]), 'export default (...$0)=>$0[0]?$0[1]?1:2:3;')
            writes(fn(['?:', r0, 1, ['?:', r1, 2, 3]]), 'export default (...$0)=>$0[0]?1:$0[1]?2:3;')
            writes(fn(conditional('&&', ['?:', r0, 1, 2], r1)), 'export default (...$0)=>{const $1=$0[0]?1:2;return $1?$0[1]:$1;};')
            writes(fn(['?:', r0, 1, conditional('&&', r1, r2)]), 'export default (...$0)=>{if($0[0]){return 1;}else{const $1=$0[1];return $1?$0[2]:$1;}};')
            // a function is no operand bare, an arm excepted
            writes(fn(conditional('&&', r0, ['=>', 0, [], 1])), 'export default (...$0)=>{const $1=$0[0];return $1?()=>1:$1;};')
            writes(fn(conditional('&&', ['=>', 0, [], 1], r0)), 'export default (...$0)=>{const $1=()=>1;return $1?$0[0]:$1;};')
            writes(fn(['?:', ['=>', 0, [], 1], 1, 2]), 'export default ()=>(()=>1)?1:2;')
            writes(fn(['?:', r0, ['=>', 0, [], 1], 2]), 'export default (...$0)=>$0[0]?()=>1:2;')
            writes(fn(['?:', r0, 1, ['=>', 0, [], 1]]), 'export default (...$0)=>$0[0]?1:()=>1;')
            // an operator binds looser than a step and than the prefix
            writes(fn(['.', conditional('&&', r0, r1), 'x']), 'export default (...$0)=>(()=>{const $1=$0[0];return $1?$0[1]:$1;})().x;')
            writes(fn(['-', conditional('&&', r0, r1)]), 'export default (...$0)=>-(()=>{const $1=$0[0];return $1?$0[1]:$1;})();')
            writes(fn(conditional('&&', ['-', r0], r1)), 'export default (...$0)=>{const $1=-$0[0];return $1?$0[1]:$1;};')
            // a body whose text opens with `{` is a block, whatever follows
            writes(fn(['?:', ['.', ['{}', []], 'x'], 1, 2]), 'export default ()=>{return {}.x?1:2;};')
            writes(fn(['?:', r0, ['.', ['{}', []], 'x'], 2]), 'export default (...$0)=>$0[0]?{}.x:2;')
        },
        blocks: () => {
            /** @type {(b: Exp) => Exp} */
            const fn = b => ['=>', 0, [], b]
            /** @type {Exp} */
            const r0 = ['.', ['rest'], 0]
            /** @type {Exp} */
            const r1 = ['.', ['rest'], 1]
            /** @type {Exp} */
            const r2 = ['.', ['rest'], 2]
            /** @type {Exp} */
            const c = ['[]', [1]]
            // a value shared under one arm alone is the arm's block's
            writes(fn(['?:', r0, ['[]', [c, c]], 4]), 'export default (...$0)=>{if($0[0]){const $1=[1];return [$1,$1];}return 4;};')
            writes(['?:', true, ['[]', [c, c]], 4], 'export default true?(()=>{const $0=[1];return [$0,$0];})():4;')
            // a comma under a lazy operand is a block too, its anchors the
            // block's own `const`s, unreferenced
            writes(fn(conditional('&&', r0, [',', [['.', null, 'x'], 1]])), 'export default (...$0)=>{const $1=$0[0];if($1){const $2=null.x;return 1;}return $1;};')
            writes(fn(conditional('&&', r0, [',', [['.', null, 'x'], ['[]', [c, c]]]])), 'export default (...$0)=>{const $1=$0[0];if($1){const $2=null.x;const $3=[1];return [$3,$3];}return $1;};')
            // the block reads the names around it: the function's
            // arguments and parameters, and the scopes' `const`s
            writes(fn(['?:', r0, ['[]', [c, c, ['rest']]], 1]), 'export default (...$0)=>{if($0[0]){const $1=[1];return [$1,$1,$0];}return 1;};')
            writes(['=>', 1, [], ['?:', ['arg', 0], ['[]', [c, c, ['arg', 0]]], 1]], 'export default ($0)=>{if($0){const $1=[1];return [$1,$1,$0];}return 1;};')
            writes(fn([',', [['[]', []], ['?:', r0, ['[]', [c, c]], 1]]]), 'export default (...$0)=>{const $1=[];if($0[0]){const $2=[1];return [$2,$2];}return 1;};')
            // a function in the block captures the block's `const`, and is
            // one depth further in
            writes(['?:', true, ['[]', [c, ['=>', 0, [c], ['frame', 0]]]], 1], 'export default true?(()=>{const $0=[1];return [$0,()=>$0];})():1;')
            // Sharing stays in its operand, inside the selected outer block.
            /** @type {Exp} */
            const d = ['[]', [2]]
            writes(fn(['?:', r0, ['[]', [c, c, conditional('&&', r1, ['[]', [d, d]])]], 4]), 'export default (...$0)=>{if($0[0]){const $1=[1];return [$1,$1,(()=>{const $2=$0[1];if($2){const $3=[2];return [$3,$3];}return $2;})()];}return 4;};')
            // a value the scope reaches eagerly as well — in the same
            // statement, or a later one — is the scope's `const`
            writes(fn(['[]', [c, ['?:', r0, ['[]', [c, c]], 1]]]), 'export default (...$0)=>{const $1=[1];return [$1,$0[0]?[$1,$1]:1];};')
            writes([',', [['[]', [conditional('&&', 1, c)]], ['[]', [c, 2]]]], 'const $0=[1];const $1=[1?$0:1];export default [$0,2];')
            // an anchor that is a value the scope reaches only lazily is
            // its `const` and nothing more: read back, the `const` is
            // anchored for the same reason
            writes([',', [c, ['[]', [conditional('&&', 1, c), conditional('&&', 2, c)]]]], 'const $0=[1];export default [1?$0:1,2?$0:2];')
            writes([',', [['[]', [2]], c, ['[]', [conditional('&&', 1, ['[]', [c, c]]), conditional('&&', 2, ['[]', [2]])]]]], 'const $0=[2];const $1=[1];export default [1?[$1,$1]:1,2?[2]:2];')
            // a shared node takes a `const`, whatever it holds: a value
            // minting identity through a lazy edge, which written twice
            // would mint twice, or values alone, which written twice would
            // read back as two nodes
            /** @type {Exp} */
            const y = ['?:', r0, ['[]', []], 1]
            writes(fn(['[]', [y, y]]), 'export default (...$0)=>{const $1=$0[0]?[]:1;return [$1,$1];};')
            /** @type {Exp} */
            const w = ['.', ['?:', r0, ['[]', []], 1], 'k']
            writes(fn(['[]', [w, w]]), 'export default (...$0)=>{const $1=($0[0]?[]:1).k;return [$1,$1];};')
            /** @type {Exp} */
            const n = ['-', ['?:', r0, ['[]', []], 1]]
            writes(fn(['[]', [n, n]]), 'export default (...$0)=>{const $1=-($0[0]?[]:1);return [$1,$1];};')
            /** @type {Exp} */
            const z = conditional('??', r0, r1)
            writes(fn(['[]', [z, z]]), 'export default (...$0)=>{const $1=$0[0];const $2=($1===null?true:$1===undefined)?$0[1]:$1;return [$2,$2];};')
            // and two equal nodes are two, each written where it stands
            /** @type {() => Exp} */
            const twin = () => conditional('??', ['.', ['rest'], 0], ['.', ['rest'], 1])
            writes(fn(['[]', [twin(), twin()]]), 'export default (...$0)=>[(()=>{const $1=$0[0];return ($1===null?true:$1===undefined)?$0[1]:$1;})(),(()=>{const $2=$0[0];return ($2===null?true:$2===undefined)?$0[1]:$2;})()];')
            /** @type {Exp} */
            const m = ['?:', r0, c, 1]
            writes(fn([',', [c, ['[]', [m, m]]]]), 'export default (...$0)=>{const $1=[1];const $2=$0[0]?$1:1;return [$2,$2];};')
            // a value nothing outside its lazy operand reaches, but two
            // lazy operands do, or one that is the operand itself, has no
            // text that reads back as one node
            refuses(['?:', true, c, c], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(['[]', [conditional('&&', 1, c), conditional('&&', 2, c)]], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(['?:', true, ['[]', [c, c]], c], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(fn(['?:', r0, ['[]', [conditional('&&', 1, c), conditional('&&', 2, c)]], 1]), 'a shared node reached from outside the lazy operand that establishes it')
            // and so has an operand two edges reach that holds one: the
            // access is written at each and merges again when read, but
            // the array under it would be built twice
            /** @type {Exp} */
            const length = ['.', c, 'length']
            refuses(['?:', true, length, length], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(['[]', [conditional('&&', 1, length), conditional('&&', 2, length)]], 'a shared node reached from outside the lazy operand that establishes it')
            // and so has one each of two lazy operands reaches once, held
            // in place — under a container of the operand's own, or under
            // an access two containers hold
            refuses(['[]', [conditional('&&', 1, ['[]', [c]]), conditional('&&', 2, ['[]', [c]])]], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(['?:', true, ['[]', [c]], ['[]', [c]]], 'a shared node reached from outside the lazy operand that establishes it')
            refuses(['[]', [conditional('&&', 1, ['[]', [length]]), conditional('&&', 2, ['[]', [length]])]], 'a shared node reached from outside the lazy operand that establishes it')
            // where one holding values alone is written at each, and reads
            // back merged
            writes(fn(['?:', r0, r1, r1]), 'export default (...$0)=>$0[0]?$0[1]:$0[1];')
            // and one the scope reaches eagerly as well is the scope's
            writes([',', [c, ['?:', true, length, length]]], 'const $0=[1];export default true?$0.length:$0.length;')
            // and what a value the scope names holds is not the block's:
            // its `const` writes it once, and each occurrence reads the
            // name — a nested array, and a call, whose arguments are an
            // array, read in both arms, or eagerly and under `||` or in
            // one arm
            /** @type {Exp} */
            const nest = ['[]', [c]]
            /** @type {Exp} */
            const nestLength = ['.', nest, 'length']
            writes([',', [nest, ['?:', true, nestLength, nestLength]]], 'const $0=[[1]];export default true?$0.length:$0.length;')
            /** @type {Exp} */
            const call = ['()', ['rest'], []]
            /** @type {() => Exp} */
            const field = () => ['.', call, 'a']
            writes(fn(conditional('||', ['===', field(), 1], ['===', field(), 2])), 'export default (...$0)=>{const $1=$0();const $2=$1.a===1;return $2?$2:$1.a===2;};')
            writes(fn(['[]', [field(), ['?:', r0, field(), 0]]]), 'export default (...$0)=>{const $1=$0();return [$1.a,$0[0]?$1.a:0];};')
            writes(fn([',', [call, ['?:', r0, field(), field()]]]), 'export default (...$0)=>{const $1=$0();return $0[0]?$1.a:$1.a;};')
            // and so is what the value holds under a lazy operand of its
            // own: an array in an arm, or an object after a `??` in a
            // call's arguments
            /** @type {Exp} */
            const choice = ['?:', r0, ['[]', [r1]], 0]
            /** @type {Exp} */
            const choiceField = ['.', choice, 'a']
            writes(fn([',', [choice, ['?:', r2, choiceField, choiceField]]]), 'export default (...$0)=>{const $1=$0[0]?[$0[1]]:0;return $0[2]?$1.a:$1.a;};')
            writes(fn(['[]', [choice, ['?:', r2, choiceField, ['[]', [choiceField]]]]]), 'export default (...$0)=>{const $1=$0[0]?[$0[1]]:0;return [$1,$0[2]?$1.a:[$1.a]];};')
            /** @type {Exp} */
            const defaulted = ['()', ['rest'], [conditional('??', r0, ['{}', []])]]
            /** @type {Exp} */
            const defaultedField = ['.', defaulted, 'a']
            writes(fn([',', [defaulted, ['?:', r1, defaultedField, defaultedField]]]), 'export default (...$0)=>{const $1=$0[0];const $2=$0(($1===null?true:$1===undefined)?{}:$1);return $0[1]?$2.a:$2.a;};')
        },
    },
    // The writer's canonical law, over graphs nobody chose: a graph is refused,
    // or its text is read back to the same table. Every canonical case above is a
    // text this module pins; this is the claim that nothing outside them
    // is answered with a plausible wrong value
    // ([DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)),
    // which is what a writer whose contract is the round trip may not do,
    // and which four hand-picked accept sets in a row did not catch. A
    // graph holding a redundant anchor, which the `,` contract excludes, is
    // written as it says and reads back without the anchor: its text reads
    // back to a graph the law holds for ({@link rewrites}). Newly admitted
    // unshared operand prefixes use that first-source normalization too;
    // every formerly admitted nonredundant shape keeps the raw-table law.
    // Primitive captures and shared operand commas have dedicated semantic
    // readback coverage without expanding that canonical domain.
    //
    // The graphs are every shape over every shape over the atoms, some
    // thousands of them, of which about half have a text and the rest are
    // refused by name.
    //
    // The graphs are split into parts, each its own test, so that no one
    // test runs near a runner's time limit.
    law: Object.fromEntries(generate(lawParts, k => [
        `part${k}`,
        () => { for (const e of generated.filter((_, i) => i % lawParts === k)) {
            const written = tryStringify(e)
            if (written[0] === 'error') { continue }
            // Primitive captures and shared operand commas extend source
            // support without extending the old canonical graph/text domain.
            // Dedicated semantic proofs check capture values, allocation
            // identity and failures through this public source boundary.
            if (generatedPrimitiveCapture(e) || generatedOperandPrefix(e, true)) {
                const { imports } = unresolved(unwrap(parse(path)(written[1])))
                assertEq(imports.length, 0, written[1])
                continue
            }
            if (redundantAnchor(e) || generatedOperandPrefix(e) || sharedByBothArms(e)) { rewrites(e) } else { reads(e) }
        } },
    ])),
    /**
     * **Every shared example is proved to behave as its name says.** The
     * parser's refusals and the import, which has no file set to link from,
     * are the refusals; everything else is written as a module.
     */
    demo: {
        examples: () => {
            for (const [name, source] of examples) {
                const [tag, value] = _sourceOf(source)
                assertEq(tag, ['An import', 'A named import and a call', 'A module imported twice', 'A cyclic import', 'Hex escape', 'Non-breaking space', 'Non-ASCII identifier', 'Parse error'].includes(name) ? 'error' : 'ok', name)
                if (tag === 'ok') { assertEq(disagreement(value), null, name) }
            }
            assertEq(textOfResult(_sourceOf('const a = [1];\nexport default [a, a];')), 'const $0=[1];export default [$0,$0];')
        },
        view: () => {
            const shown = htmlToString(demo.view(demo.init))
            assert(shown.includes('<p data-caption="">JavaScript module:</p><div data-code="" data-code-block=""><pre>'), shown)
            assert(shown.includes('aria-label="Copy JavaScript module"'), shown)
            const refused = htmlToString(demo.view('export default {bad'))
            assert(refused.includes('Refused:</p><pre data-result="error">'), refused)
        },
    },
}
