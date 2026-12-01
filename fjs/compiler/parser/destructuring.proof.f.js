/**
 * The proof of the parser's destructuring — binding patterns in `const`, a
 * module's, a body's and a loop block's, and in a fixed parameter — split
 * off `./proof.f.js` when
 * that file outgrew what the website's build accepts in one file — 128 KiB,
 * which it passed at `37cd4b33` — along the seam its own section drew, as
 * `./func.proof.f.js` was. It reads the parser as that proof does,
 * through the helpers it exports.
 *
 * No `@module`: a proof's documentation reaches no reader of the published
 * API, which is the case that rule names outright.
 */

import { parseFromTokens } from './module.f.js'
import { expectModule, expectRefused, tokenizeString } from './proof.f.js'
import { assertEq, assertOk } from '../../asserts/module.f.js'
import { generate } from '../../types/array/module.f.js'

/** An array pattern nested as deep as the parser's bar, binding `a` at the bottom. */
const deep = `${'['.repeat(20000)}a${']'.repeat(20000)}`

/** An object pattern as wide as the parser's bar, binding `a0` to `a19999`. */
const wide = `{ ${generate(20000, i => `a${i}`).join(', ')} }`

/**
 * What an array pattern reads: its source as it is if that is an array, a
 * spread of it otherwise.
 *
 * @type {(given: string) => string}
 */
const read = given => `["?:",["instanceof",${given},"Array"],${given},["[]",[["...",${given}]]]]`

export const proof = {
    // A `const` of a binding pattern, `const { a, b: [c] } = v;`: the fold
    // writes the reads the pattern is sugar for — a hidden entry per source,
    // the initializer first, and one entry per name, each a `cref` of it —
    // and binds every name as a `const`'s
    // (spec/bindings/destructuring/README.md).
    destructuring: {
        arrayRest: () => {
            const source = read('["[]",[1,2,3]]')
            const tail = /** @type {const} */ (`[".",${source},"slice",["|()",[1]]]`)
            expectModule('const [head, ...tail] = [1, 2, 3]; export default [head, tail];',
                `["{}",[[":","default",["[]",[[".",${source},0],${tail}]]]]]`)
            expectModule('const [, ...tail] = [1, 2, 3]; export default tail;',
                `["{}",[[":","default",${tail}]]]`)
            expectModule('export const [...tail] = [1, 2, 3];',
                `["{}",[[":","tail",[".",${source},"slice",["|()",[0]]]]]]`)
        },
        arrayRestInBodiesAndParameters: () => {
            const source = read('["arg",0]')
            const value = /** @type {const} */ (`["[]",[[".",${source},0],[".",${source},"slice",["|()",[1]]]]]`)
            const expected = /** @type {const} */ (`["{}",[[":","default",["=>",1,[],${value}]]]]`)
            expectModule('export default ([head, ...tail]) => [head, tail];', expected)
            expectModule('export default source => { const [head, ...tail] = source; return [head, tail]; };', expected)
            expectModule('export default source => { let [head, ...tail] = source; return [head, tail]; };', expected)
        },
        arrayRestNestedTargets: () => {
            const source = read('["[]",[1,2,3]]')
            const remaining = read(`[".",${source},"slice",["|()",[1]]]`)
            expectModule('const [head, ...[second, ...tail]] = [1, 2, 3]; export default [head, second, tail];',
                `["{}",[[":","default",["[]",[[".",${source},0],[".",${remaining},0],[".",${remaining},"slice",["|()",[1]]]]]]]]`)
            expectModule('const [...{ length: size }] = [1, 2, 3]; export default size;',
                `["{}",[[":","default",[".",[".",${source},"slice",["|()",[0]]],"length"]]]]`)
        },
        arrayRestBindingErrors: () => {
            const later = /** @type {const} */ ('const [head = tail, ...tail] = []; export default head;')
            expectRefused(later, 'const not found', later.indexOf('tail') + 1)
            for (const source of [
                'const [value, ...value] = []; export default 0;',
                'const [...[value, value]] = []; export default 0;',
                'export default ([value, ...value]) => 0;',
            ]) { expectRefused(source, 'duplicate id', source.lastIndexOf('value') + 1) }
            const reserved = /** @type {const} */ ('const [...Number] = []; export default 0;')
            expectRefused(reserved, 'reserved word', reserved.indexOf('Number') + 1)
            const invalid = /** @type {const} */ ('const [...[1]] = []; export default 0;')
            expectRefused(invalid, 'invalid destructuring target', invalid.indexOf('1') + 1)
            for (const source of [
                'const [...tail = []] = []; export default 0;',
                'export default ([...tail = []]) => 0;',
            ]) { expectRefused(source, 'unexpected token', source.indexOf('=', source.indexOf('...')) + 1) }
        },
        arrayRestComma: () => {
            for (const source of [
                'const [...tail,] = []; export default 0;',
                'const [...tail, next] = []; export default 0;',
                'const [...tail,,] = []; export default 0;',
                'const [head, ...tail,] = []; export default 0;',
                'let [...tail,] = []; export default 0;',
                'export default ([head, ...tail,]) => 0;',
            ]) { expectRefused(source, 'comma after rest element', source.indexOf(',', source.indexOf('...')) + 1) }
            expectModule('const tail = [1]; export default [...tail,];',
                '["{}",[[":","default",["[]",[["...",["[]",[1]]]]]]]]')
        },
        module: () => {
            // an object pattern's property is an access of the hidden entry,
            // the shorthand and the string key alike; an array pattern is a
            // hidden entry — its source if that is an array, a spread of it
            // otherwise — and an access per element
            expectModule('const { a, "%": [c, d] } = { a: null, "%": [true, false] }; export default [a, c, d];',
                "[\"{}\",[[\":\",\"default\",[\"[]\",[[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"a\"],[\".\",[\"?:\",[\"instanceof\",[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"],\"Array\"],[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"],[\"[]\",[[\"...\",[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"]]]]],0],[\".\",[\"?:\",[\"instanceof\",[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"],\"Array\"],[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"],[\"[]\",[[\"...\",[\".\",[\"{}\",[[\":\",\"a\",null],[\":\",\"%\",[\"[]\",[true,false]]]]],\"%\"]]]]],1]]]]]]")
            // a nested pattern reads through a hidden entry of its own
            expectModule('const o = { a: { b: 1 } }; const { a: { b } } = o; export default b;',
                "[\"{}\",[[\":\",\"default\",[\".\",[\".\",[\"{}\",[[\":\",\"a\",[\"{}\",[[\":\",\"b\",1]]]]]],\"a\"],\"b\"]]]]")
            expectModule('const x = [1]; const [a] = x; export default a;',
                "[\"{}\",[[\":\",\"default\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1]],\"Array\"],[\"[]\",[1]],[\"[]\",[[\"...\",[\"[]\",[1]]]]]],0]]]]")
            // `length` is the one prototype name an access reads, so a pattern reads it
            expectModule('const { length } = "abc"; export default length;', "[\"{}\",[[\":\",\"default\",[\".\",\"abc\",\"length\"]]]]")
            // an empty pattern binds nothing and keeps its failure: the spread
            // of a source that is no array, alone, and one read of the
            // source's `length`
            expectModule('const x = {}; const {} = x; const [] = x; export default 1;',
                "[\",\",[[\".\",[\"{}\",[]],\"length\"],[\"?:\",[\"instanceof\",[\"{}\",[]],\"Array\"],[\"{}\",[]],[\"[]\",[[\"...\",[\"{}\",[]]]]]],[\"{}\",[[\":\",\"default\",1]]]]]")
            // a literal alone in the brackets is the constant key an access
            // admits in brackets, by its spelling: `[1.0]` names `1`
            expectModule('const o = { "3": 1, a: 2 }; const { [3]: x, ["a"]: y, [1.0]: z } = o; export default [x, y, z];',
                "[\"{}\",[[\":\",\"default\",[\"[]\",[[\".\",[\"{}\",[[\":\",\"3\",1],[\":\",\"a\",2]]],3],[\".\",[\"{}\",[[\":\",\"3\",1],[\":\",\"a\",2]]],\"a\"],[\".\",[\"{}\",[[\":\",\"3\",1],[\":\",\"a\",2]]],1]]]]]]")
            // a trailing comma, as the literals allow one; an exported
            // pattern exports each of its names, and the hidden entry none
            expectModule('export const { a, b, } = { a: 1, b: 2 };',
                "[\"{}\",[[\":\",\"a\",[\".\",[\"{}\",[[\":\",\"a\",1],[\":\",\"b\",2]]],\"a\"]],[\":\",\"b\",[\".\",[\"{}\",[[\":\",\"a\",1],[\":\",\"b\",2]]],\"b\"]]]]")
            expectModule('const x = {}; const [a] = x; const { b } = x\nexport default [a, b];',
                "[\"{}\",[[\":\",\"default\",[\"[]\",[[\".\",[\"?:\",[\"instanceof\",[\"{}\",[]],\"Array\"],[\"{}\",[]],[\"[]\",[[\"...\",[\"{}\",[]]]]]],0],[\".\",[\"{}\",[]],\"b\"]]]]]]")
        },
        body: () => {
            // a body's entries are numbered by the entries before them, not
            // by the statements: one pattern makes several
            expectModule('const f = (...r) => { const [x, y] = r; const z = 1; return [y, x, z]; }; export default f;',
                "[\"{}\",[[\":\",\"default\",[\"=>\",0,[],[\"[]\",[[\".\",[\"?:\",[\"instanceof\",[\"rest\"],\"Array\"],[\"rest\"],[\"[]\",[[\"...\",[\"rest\"]]]]],1],[\".\",[\"?:\",[\"instanceof\",[\"rest\"],\"Array\"],[\"rest\"],[\"[]\",[[\"...\",[\"rest\"]]]]],0],1]]]]]]")
            expectModule('const f = () => { const [a] = [1]; return a; }; export default f;',
                "[\"{}\",[[\":\",\"default\",[\"=>\",0,[],[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1]],\"Array\"],[\"[]\",[1]],[\"[]\",[[\"...\",[\"[]\",[1]]]]]],0]]]]]")
            // A loop's pattern reads finish before its later assignment.
            // The array read establishing f is anchored before r + d runs.
            expectModule('export default n => { let r = 0; while (r < n) { const { d, e: [f] } = { d: 1, e: [2] }; r = r + d + f; } return r; };',
                "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\"()\",[\"=>\",1,[[\"arg\",0]],[\"?:\",[\"<\",[\"arg\",0],[\"frame\",0]],[\",\",[[\".\",[\"?:\",[\"instanceof\",[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"],\"Array\"],[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"],[\"[]\",[[\"...\",[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"]]]]],0],[\"()\",[\"self\"],[[\"+\",[\"+\",[\"arg\",0],[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"d\"]],[\".\",[\"?:\",[\"instanceof\",[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"],\"Array\"],[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"],[\"[]\",[[\"...\",[\".\",[\"{}\",[[\":\",\"d\",1],[\":\",\"e\",[\"[]\",[2]]]]],\"e\"]]]]],0]]]]]],[\"arg\",0]]],[0]]]]]]")
            // in a guard's arms, each its own body
            expectModule('const f = (...r) => { if (r[0]) { const [a] = r; return a; } const [b] = r; return b; }; export default f;',
                "[\"{}\",[[\":\",\"default\",[\"=>\",0,[],[\"?:\",[\".\",[\"rest\"],0],[\".\",[\"?:\",[\"instanceof\",[\"rest\"],\"Array\"],[\"rest\"],[\"[]\",[[\"...\",[\"rest\"]]]]],0],[\".\",[\"?:\",[\"instanceof\",[\"rest\"],\"Array\"],[\"rest\"],[\"[]\",[[\"...\",[\"rest\"]]]]],0]]]]]]")
        },
        // A fixed parameter binds a pattern as a `const` does, the argument
        // its source: the pattern's reads are the first entries of the
        // function's body — the source itself, hidden, and one entry per
        // name — under an expression body and a block body alike, whose
        // own entries count from after them; and a pattern counts as one
        // parameter toward the function's `length`
        // (spec/bindings/destructuring/README.md).
        parameters: () => {
            expectModule('export default ({ a }) => a;', "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\".\",[\"arg\",0],\"a\"]]]]]")
            expectModule('export default ({ a }, [b, c], ...r) => [a, b, c, r];',
                "[\"{}\",[[\":\",\"default\",[\"=>\",2,[],[\"[]\",[[\".\",[\"arg\",0],\"a\"],[\".\",[\"?:\",[\"instanceof\",[\"arg\",1],\"Array\"],[\"arg\",1],[\"[]\",[[\"...\",[\"arg\",1]]]]],0],[\".\",[\"?:\",[\"instanceof\",[\"arg\",1],\"Array\"],[\"arg\",1],[\"[]\",[[\"...\",[\"arg\",1]]]]],1],[\"rest\"]]]]]]]")
            expectModule('export default (x, { a: [b] }) => { const c = b; return [x, c]; };',
                "[\"{}\",[[\":\",\"default\",[\"=>\",2,[],[\"[]\",[[\"arg\",0],[\".\",[\"?:\",[\"instanceof\",[\".\",[\"arg\",1],\"a\"],\"Array\"],[\".\",[\"arg\",1],\"a\"],[\"[]\",[[\"...\",[\".\",[\"arg\",1],\"a\"]]]]],0]]]]]]]")
            // a trailing comma, as the list allows one
            expectModule('export default ({ a },) => a;', "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\".\",[\"arg\",0],\"a\"]]]]]")
            // an empty pattern keeps its failure: the spread of an argument
            // that is no array, alone, and one read of the argument's `length`
            expectModule('export default ([]) => 0;', "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\",\",[[\"?:\",[\"instanceof\",[\"arg\",0],\"Array\"],[\"arg\",0],[\"[]\",[[\"...\",[\"arg\",0]]]]],0]]]]]]")
            expectModule('export default ({}) => 0;', "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\",\",[[\".\",[\"arg\",0],\"length\"],0]]]]]]")
            // the function's own name and a capture are read from the body
            // as under a name, and a nested function captures a pattern's
            // name as it captures any parameter
            expectModule('const f = ({ a }) => a ? f : 0; export default f;',
                "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\"?:\",[\".\",[\"arg\",0],\"a\"],[\"self\"],0]]]]]")
            expectModule('const k = 1; export default ({ a }) => [a, k];',
                "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\"[]\",[[\".\",[\"arg\",0],\"a\"],1]]]]]]")
            expectModule('export default ({ a }) => ({ b }) => [a, b];',
                "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\"=>\",1,[[\".\",[\"arg\",0],\"a\"]],[\"[]\",[[\"frame\",0],[\".\",[\"arg\",0],\"b\"]]]]]]]]")
        },
        // A parameter pattern's name is a parameter by every rule of one,
        // and the pattern itself one fixed parameter: bound twice — across
        // the list, in the pattern, against the body — reserved, a
        // prototype's name, or the 17th fixed parameter, at its bracket. A
        // value inside the pattern is refused where it stands, as in a
        // `const`, and a head that is no target at all for the list, as
        // before; the rest parameter keeps a plain name, and the line rule
        // before `=>` holds after a pattern.
        parametersRefused: () => {
            expectRefused('export default ({ a }, a) => 1;', 'duplicate id', 24)
            expectRefused('export default (a, [a]) => 1;', 'duplicate id', 21)
            expectRefused('export default ({ a, b: a }) => 1;', 'duplicate id', 25)
            expectRefused('export default ([a], ...a) => 1;', 'duplicate id', 25)
            expectRefused('export default ({ a }) => { const a = 1; return a; };', 'duplicate id', 35)
            expectRefused('export default ({ if }) => 1;', 'reserved word', 19)
            expectRefused('export default ({ toString }) => 1;', 'prohibited property name', 19)
            expectRefused('export default (a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,{a16})=>1;', 'more than 16 fixed parameters', 71)
            expectRefused('export default ([(a)]) => 1;', 'invalid destructuring target', 18)
            expectRefused('export default ({ a: 1 }) => 1;', 'invalid destructuring target', 22)
            expectRefused('export default (a, { b: c.d }) => 1;', 'invalid destructuring target', 25)
            expectRefused('export default ((a)) => 1;', 'malformed parameter list', 16)
            expectRefused('export default ([a].length) => 1;', 'malformed parameter list', 16)
            expectRefused('export default ({ [k]: a }) => 1;', 'computed key in a binding pattern not supported', 20)
            expectRefused('export default (...[a]) => 1;', 'unexpected token', 20)
            expectRefused('export default ({ a })\n=> 1;', 'unexpected token', 1)
        },
        // A pattern names no function as its whole value, so no name in it
        // is the function's own; and the `entry` helper is recognized whole,
        // so a pattern where its one `const` or either of its two
        // parameters stands makes it an ordinary function, in which
        // `Object` is a reserved global, refused where it is no namespace of
        // `Object.is`.
        noSelf: () => {
            expectRefused('const { a: f } = { a: () => f }; export default f;', 'const not found', 29)
            expectRefused('export default (a, b) => { const { x } = Object.getOwnPropertyDescriptor(a, b); return x; };', 'reserved word', 42)
            expectRefused('export default ({ a }, b) => { const x = Object.getOwnPropertyDescriptor(a, b); return x?.enumerable ? [x.value] : []; };', 'reserved word', 42)
            expectRefused('export default (a, { b }) => { const x = Object.getOwnPropertyDescriptor(a, b); return x?.enumerable ? [x.value] : []; };', 'reserved word', 42)
        },
        // A value in a binding position is JavaScript's early error, at the
        // token it begins with: a literal, an access, a call, a prefix, a
        // template, a stepped literal, a function — and a group, which
        // JavaScript admits in an assignment pattern and refuses in a binding
        // one, at its `(`.
        invalidTarget: () => {
            expectRefused('const x = {}; const { a: 1 } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: b.c } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: f() } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: -b } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: `t` } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: [b].length } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = {}; const { a: b => b } = x; export default 1;', 'invalid destructuring target', 26)
            expectRefused('const x = []; const [(a)] = x; export default 1;', 'invalid destructuring target', 22)
            expectRefused('const x = {}; const { a: [b, (c)] } = x; export default 1;', 'invalid destructuring target', 30)
            expectRefused('export default () => { const { x: 1 } = {}; return 1; };', 'invalid destructuring target', 35)
        },
        objectRestBindingPositions: () => {
            for (const source of [
                'const { a: renamed, ...rest } = { a: 1, b: 2 }; export default [renamed, rest];',
                'export const { a, ...rest } = { a: 1, b: 2 };',
                'const [{ x, ...rest }] = [{ x: 1, y: 2 }]; export default rest;',
                'export default ({ a = 1, ...rest }) => () => [a, rest];',
                'export default (head, { a, ...rest }) => [head, a, rest];',
                'let { ...rest } = { a: 1 }; rest = { b: 2 }; export default rest;',
                'let kept = {}; for (const { a, ...rest } of [{ a: 1, b: 2 }]) { kept = rest; } export default kept;',
            ]) { assertOk(parseFromTokens(tokenizeString(source))) }
        },
        objectRestBindingErrors: () => {
            const later = /** @type {const} */ ('const { a = rest, ...rest } = {}; export default a;')
            expectRefused(later, 'const not found', later.indexOf('rest') + 1)
            for (const source of [
                'const { a, ...a } = {}; export default 0;',
                'const { ...rest } = {}; const rest = 1; export default 0;',
                'export default ({ a, ...a }) => 0;',
            ]) {
                const name = source.includes('...a') ? 'a' : 'rest'
                expectRefused(source, 'duplicate id', source.indexOf(name, source.includes('...a') ? source.indexOf('...') : source.indexOf('const rest')) + 1)
            }
            const reserved = /** @type {const} */ ('const { ...Number } = {}; export default 0;')
            expectRefused(reserved, 'reserved word', reserved.indexOf('Number') + 1)
            for (const source of [
                'const { ...[rest] } = {}; export default 0;',
                'const { ...{ rest } } = {}; export default 0;',
                'const { ...rest.value } = {}; export default 0;',
                'const { ...rest() } = {}; export default 0;',
                'const { ...1 } = {}; export default 0;',
            ]) {
                const target = source.indexOf('...') + 3
                const first = source.slice(target).length - source.slice(target).trimStart().length
                expectRefused(source, 'invalid destructuring target', target + first + 1)
            }
            for (const source of [
                'const { ...rest = {} } = {}; export default 0;',
                'export default ({ ...rest = {} }) => 0;',
            ]) { expectRefused(source, 'unexpected token', source.indexOf('=', source.indexOf('...')) + 1) }
            for (const source of [
                'const { ...rest, } = {}; export default 0;',
                'const { ...rest, next } = {}; export default 0;',
                'const { ...rest, ...other } = {}; export default 0;',
                'export default ({ a, ...rest, }) => 0;',
            ]) { expectRefused(source, 'comma after rest element', source.indexOf(',', source.indexOf('...')) + 1) }
            const prohibited = /** @type {const} */ ('const { toString: a, ...rest } = {}; export default 0;')
            expectRefused(prohibited, 'prohibited property name', prohibited.indexOf('toString') + 1)
        },
        // Computed keys beyond the literal surface remain refused at the token
        // they begin with, the conversion included.
        unsupported: () => {
            expectRefused('const x = {}; const k = 1; const { [k]: a } = x; export default 1;', 'computed key in a binding pattern not supported', 37)
            expectRefused('const x = {}; const { [Number(1)]: a } = x; export default 1;', 'computed key in a binding pattern not supported', 24)
            // a grouped or a signed literal is no constant, as `o[(3)]` and
            // `o[-1]` are none; a constant one is checked as any key is
            expectRefused('const x = {}; const { [(3)]: a } = x; export default 1;', 'computed key in a binding pattern not supported', 24)
            expectRefused('const x = {}; const { [-1]: a } = x; export default 1;', 'computed key in a binding pattern not supported', 24)
            expectRefused('const x = {}; const { ["toString"]: a } = x; export default 1;', 'prohibited property name', 24)
        },
        // An elision skips a position of an array pattern: it binds and
        // reads nothing, and the element after it reads the next index of
        // the array read — leading, medial, trailing, alone, nested, in a body,
        // and in a parameter, the head of a list and after it
        // (spec/bindings/destructuring/README.md).
        elision: () => {
            expectModule('const x = [1, 2]; const [, b] = x; export default b;',
                "[\"{}\",[[\":\",\"default\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1,2]],\"Array\"],[\"[]\",[1,2]],[\"[]\",[[\"...\",[\"[]\",[1,2]]]]]],1]]]]")
            expectModule('const x = [1, 2, 3]; const [a, , c] = x; export default [a, c];',
                "[\"{}\",[[\":\",\"default\",[\"[]\",[[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1,2,3]],\"Array\"],[\"[]\",[1,2,3]],[\"[]\",[[\"...\",[\"[]\",[1,2,3]]]]]],0],[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1,2,3]],\"Array\"],[\"[]\",[1,2,3]],[\"[]\",[[\"...\",[\"[]\",[1,2,3]]]]]],2]]]]]]")
            // after a trailing elision's comma nothing follows, as after a
            // trailing comma
            expectModule('const x = [1, 2]; const [a, ,] = x; export default a;',
                "[\"{}\",[[\":\",\"default\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1,2]],\"Array\"],[\"[]\",[1,2]],[\"[]\",[[\"...\",[\"[]\",[1,2]]]]]],0]]]]")
            // elisions alone bind nothing and keep the spread's failure, as
            // the empty pattern does
            expectModule('const x = [1]; const [, ,] = x; export default 1;',
                "[\",\",[[\"?:\",[\"instanceof\",[\"[]\",[1]],\"Array\"],[\"[]\",[1]],[\"[]\",[[\"...\",[\"[]\",[1]]]]]],[\"{}\",[[\":\",\"default\",1]]]]]")
            expectModule('const x = [[1, 2]]; const [[, b], , { c }] = x; export default [b, c];',
                "[\"{}\",[[\":\",\"default\",[\"[]\",[[\".\",[\"?:\",[\"instanceof\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[[\"[]\",[1,2]]]],\"Array\"],[\"[]\",[[\"[]\",[1,2]]]],[\"[]\",[[\"...\",[\"[]\",[[\"[]\",[1,2]]]]]]]],0],\"Array\"],[\".\",[\"?:\",[\"instanceof\",[\"[]\",[[\"[]\",[1,2]]]],\"Array\"],[\"[]\",[[\"[]\",[1,2]]]],[\"[]\",[[\"...\",[\"[]\",[[\"[]\",[1,2]]]]]]]],0],[\"[]\",[[\"...\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[[\"[]\",[1,2]]]],\"Array\"],[\"[]\",[[\"[]\",[1,2]]]],[\"[]\",[[\"...\",[\"[]\",[[\"[]\",[1,2]]]]]]]],0]]]]],1],[\".\",[\".\",[\"?:\",[\"instanceof\",[\"[]\",[[\"[]\",[1,2]]]],\"Array\"],[\"[]\",[[\"[]\",[1,2]]]],[\"[]\",[[\"...\",[\"[]\",[[\"[]\",[1,2]]]]]]]],2],\"c\"]]]]]]")
            expectModule('export default () => { const [, b] = [1, 2]; return b; };',
                "[\"{}\",[[\":\",\"default\",[\"=>\",0,[],[\".\",[\"?:\",[\"instanceof\",[\"[]\",[1,2]],\"Array\"],[\"[]\",[1,2]],[\"[]\",[[\"...\",[\"[]\",[1,2]]]]]],1]]]]]")
            expectModule('export default ([, v]) => v;',
                "[\"{}\",[[\":\",\"default\",[\"=>\",1,[],[\".\",[\"?:\",[\"instanceof\",[\"arg\",0],\"Array\"],[\"arg\",0],[\"[]\",[[\"...\",[\"arg\",0]]]]],1]]]]]")
            expectModule('export default (a, [, , v]) => [a, v];',
                "[\"{}\",[[\":\",\"default\",[\"=>\",2,[],[\"[]\",[[\"arg\",0],[\".\",[\"?:\",[\"instanceof\",[\"arg\",1],\"Array\"],[\"arg\",1],[\"[]\",[[\"...\",[\"arg\",1]]]]],2]]]]]]]")
            // the names around an elision are bound by every rule of a name
            expectRefused('const x = []; const [a, a, , ] = x; export default 1;', 'duplicate id', 25)
            expectRefused('export default ([, a], [, a]) => 1;', 'duplicate id', 27)
        },
        // A hole in an array value is refused by design, at the comma that
        // makes it: an array of this language has none
        // (spec/values/arrays/README.md). A value's earlier failure comes first,
        // errors being first-to-last; and the grammar admits no elision in
        // a call's arguments, as JavaScript admits none, so it stops there.
        holes: () => {
            expectRefused('export default [1, , 2];', 'array hole', 20)
            expectRefused('export default [, 1];', 'array hole', 17)
            expectRefused('export default [1, ,];', 'array hole', 20)
            expectRefused('export default { a: [1, , 2] };', 'array hole', 25)
            expectRefused('const [a] = [, 1]; export default a;', 'array hole', 14)
            // a group that no `=>` follows is a value
            expectRefused('const a = 1; export default ([, a]);', 'array hole', 31)
            expectRefused('export default [missing, , 1];', 'const not found', 17)
            expectRefused('const f = (...a) => 1; export default f(1, , 2);', 'unexpected token', 44)
            expectRefused('const f = (...a) => 1; export default f(,);', 'unexpected token', 41)
        },
        // The walk is one over an explicit stack, so a pattern as deep as
        // the lazy operators' bar costs no call stack, and its names are
        // collected as lists against an environment, so one as wide as that
        // bar costs its width — the two shapes the resolution's own stack
        // and `containerStackCost` already hold a value to.
        // Each input is a test of its own: one takes seconds, and a runner
        // may hold a test to five.
        stackCost: {
            constDeep: () => { assertEq(parseFromTokens(tokenizeString(`const x = []; const ${deep} = x; export default a;`))[0], 'ok') },
            constWide: () => { assertEq(parseFromTokens(tokenizeString(`const x = {}; const ${wide} = x; export default a0;`))[0], 'ok') },
            // and the same two as a parameter, the head of a list and after it
            parameterDeep: () => { assertEq(parseFromTokens(tokenizeString(`export default (${deep}) => a;`))[0], 'ok') },
            parameterWide: () => { assertEq(parseFromTokens(tokenizeString(`export default (x, ${wide}) => a0;`))[0], 'ok') },
        },
        // A name in a pattern is a binding by every rule a `const`'s name
        // follows: reserved, bound twice — in the pattern itself, against
        // the module, against a parameter — exported as `then`, or shadowing
        // a capture; and a key is an access's, refusing a prototype's name.
        names: () => {
            expectRefused('const x = {}; const { if } = x; export default 1;', 'reserved word', 23)
            expectRefused('const x = {}; const { NaN } = x; export default 1;', 'reserved word', 23)
            expectRefused('const x = {}; const { a, b: a } = x; export default 1;', 'duplicate id', 29)
            expectRefused('const a = 1; const { a } = {}; export default 1;', 'duplicate id', 22)
            expectRefused('export default (y) => { const { y } = {}; return y; };', 'duplicate id', 33)
            expectRefused('export default (y) => { const [y] = []; return y; };', 'duplicate id', 32)
            expectRefused('export default () => { const [a, a] = []; return a; };', 'duplicate id', 34)
            expectRefused('export const { then } = {}; export default 1;', 'reserved export name then', 16)
            // an exported pattern exports the names it binds: none, and the
            // module exports nothing, which the grammar's `export` no longer
            // rules out — refused at the last `export`, unless a name or the
            // default follows
            expectRefused('export const {} = {};', 'module exports nothing', 1)
            expectRefused('const x = []; export const [] = x; export const {} = x;', 'module exports nothing', 36)
            expectModule('export const {} = {}; export default 1;', "[\",\",[[\".\",[\"{}\",[]],\"length\"],[\"{}\",[[\":\",\"default\",1]]]]]")
            expectModule('export const [] = []; export const a = 1;', "[\",\",[[\"?:\",[\"instanceof\",[\"[]\",[]],\"Array\"],[\"[]\",[]],[\"[]\",[[\"...\",[\"[]\",[]]]]]],[\"{}\",[[\":\",\"a\",1]]]]]")
            expectRefused('const x = {}; const { toString } = x; export default 1;', 'prohibited property name', 23)
            expectRefused('const x = {}; const { __proto__: p } = x; export default 1;', 'prohibited property name', 23)
            // the initializer read the name from outside, and the pattern
            // then binds it: `capture shadowed`, as for a name alone — in a
            // loop's block as in a body
            expectRefused('const a = [1]; export default () => { const { a } = a; return a; };', 'capture shadowed', 47)
            expectRefused('const d = { d: 1 }; export default n => { let r = 0; while (r < n) { const { d } = d; r = 1; } return r; };', 'capture shadowed', 78)
            // a `const`'s pattern binds no variable: an assignment to a name
            // it binds is refused, in a loop's block as in a body
            expectRefused('export default n => { let r = 0; while (r < n) { const [r] = [1]; r = 2; } return r; };', 'assignment to const', 67)
            expectRefused('export default n => { let r = 0; while (r < n) { const { a: [r] } = {}; r = 2; } return r; };', 'assignment to const', 73)
            // and `Object`, a reserved global, bound by a pattern after an
            // `entry` helper read it
            expectRefused('const e = (a, b) => { const x = Object.getOwnPropertyDescriptor(a, b); return x?.enumerable ? x.value : undefined; }; const { Object } = {}; export default e;', 'reserved word', 127)
            // the statement before it, written without its `;`, still ends
            // at a newline and not at a pattern on the same line
            expectRefused('const x = {}; const [a] = x const { b } = x; export default [a, b];', 'unexpected token', 29)
        },
    },
}
