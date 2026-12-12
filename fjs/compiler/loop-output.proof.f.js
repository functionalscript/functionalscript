/**
 * `fjs compile` writes the loop a function ends in as that function's own.
 * Graph construction makes a helper of every loop that is not its
 * function's, so such a function reaches the writers as one that defines
 * the helper and returns its call; they get the loop back as a statement of
 * the function, with no closure made and nothing called. The output
 * compiles to the graph it was written from. Rust has a loop where it
 * stands wherever its helper was called.
 */

import { assert, assertEq } from '../asserts/module.f.js'
import { compileSource, fjsCompiled, fjsRoundTrip, graphSource } from './proof.f.js'

/** The measured case of the terminal-loops todo: a return inside the loop and code after it. */
const kept = /** @type {const} */ ('(few, xs) => { let size = 0; let top = xs; while (top !== null) { if (size > few) { return ["many", size] } size = size + 1; top = top.tail } return size > 1 ? ["some", size] : ["none"] }')

/** A loop whose state holds what it builds, and code after it that makes a function. */
const held = /** @type {const} */ ('n => { let r = 0; let fs = []; while (r < n) { const k = r; fs = [...fs, () => k + n]; r = r + 1 } return fs.map(f => f()) }')

export const proof = /** @type {const} */ ({
    // One `let` for each state value, entered with what the helper was
    // called with; the loop reads the function's own names where the
    // helper read its captures.
    written: () => {
        for (const [source, expected] of /** @type {const} */ ([
            ['export default (n, o) => { const y = o.p; let r = 0; while (r < n) { r = r + 1 } return r > 2 ? y : 0 }',
                'export default ($0,$1)=>{const $2=$1.p;const $3=0;let $4=$3;while(true){const $5=$4;if($5<$0){const $6=$5+1;$4=$6;continue;}else{if($5>2){return $2;}else{return 0;}}}};'],
            // the function's parameters are entry values like any other
            // where the loop reads one of them
            ['export default (a, b) => { const g = (x, y) => { while (x < y) { x = x + 1 + a; y = y - 1 } return [x, y] }; return g(a, b) }',
                'export default ($0,$1)=>{const $2=$0;const $3=$1;let $4=$2;let $5=$3;while(true){const $6=$4;const $7=$5;if($6<$7){const $8=$6+1+$0;const $9=$7-1;$4=$8;$5=$9;continue;}else{return [$6,$7];}}};'],
        ])) {
            assertEq(fjsRoundTrip(source), expected)
            assertEq(fjsCompiled(source), expected)
        }
        // and where the helper takes them in another order
        assertEq(fjsRoundTrip('export default (a, b) => { const g = (x, y) => { while (x < y) { x = x + 1; y = y - 1 } return [x, y] }; return g(b, a) }'),
            'export default ($0,$1)=>{const $2=$1;const $3=$0;let $4=$2;let $5=$3;while(true){const $6=$4;const $7=$5;if($6<$7){const $8=$6+1;const $9=$7-1;$4=$8;$5=$9;continue;}else{return [$6,$7];}}};')
        // by the command's route the constant is the module's
        assertEq(fjsRoundTrip(`export default ${kept}`),
            'export default ($0,$1)=>{const $2=0;const $3=$1;let $4=$2;let $5=$3;while(true){const $6=$4;const $7=$5;if($7!==null){if($6>$0){return ["many",$6];}else{const $8=$6+1;const $9=$7.tail;$4=$8;$5=$9;continue;}}else{if($6>1){return ["some",$6];}else{return ["none"];}}}};')
        assertEq(fjsCompiled(`export default ${kept}`),
            'const $0=["none"];export default ($1,$2)=>{const $3=0;const $4=$2;let $5=$3;let $6=$4;while(true){const $7=$5;const $8=$6;if($8!==null){if($7>$1){return ["many",$7];}else{const $9=$7+1;const $10=$8.tail;$5=$9;$6=$10;continue;}}else{if($7>1){return ["some",$7];}else{return $0;}}}};')
    },
    // A helper called anywhere but at its function's exit keeps its call:
    // at the exit of an earlier loop, as an operand, after a `for…of` whose
    // variable it reads, and where the function would loop over its own
    // parameters and read back as the helper itself.
    helpers: () => {
        for (const [source, expected] of /** @type {const} */ ([
            ['export default n => { let a = 0; while (a < n) { a = a + 1 } let b = 0; while (b < a) { b = b + 2 } return [a, b] }',
                'export default ($0)=>{const $1=0;let $2=$1;while(true){const $3=$2;if($3<$0){const $4=$3+1;$2=$4;continue;}else{const $5=($6)=>{const $7=$6;let $8=$7;while(true){const $9=$8;if($9<$3){const $10=$9+2;$8=$10;continue;}else{return [$3,$9];}}};return $5(0);}}};'],
            ['export default (n, m) => { let r = 0; while (r < n) { if (r === m) { break } r = r + 1 } return [r, r * 2] }',
                'export default ($0,$1)=>{const $2=($3)=>{const $4=$3;let $5=$4;while(true){const $6=$5;if($6<$0){if($6===$1){return $6;}else{const $7=$6+1;$5=$7;continue;}}else{return $6;}}};const $8=$2(0);return [$8,$8*2];};'],
            ['export default (n, xs) => { let s = 0; for (const x of xs) { s = s + x } let r = 0; while (r < s) { r = r + n } return [r, s] }',
                'export default ($0,$1)=>{let $2=0;for(const $3 of $1){$2=$2+$3;}const $4=$2;const $5=($6)=>{const $7=$6;let $8=$7;while(true){const $9=$8;if($9<$4){const $10=$9+$0;$8=$10;continue;}else{return [$9,$4];}}};return $5(0);};'],
        ])) {
            assertEq(fjsRoundTrip(source), expected)
            assertEq(fjsCompiled(source), expected)
        }
        const own = /** @type {const} */ ('export default (a, b) => { const g = (x, y) => { while (x < y) { x = x + 1; y = y - 1 } return [x, y] }; return g(a, b) }')
        assertEq(fjsRoundTrip(own),
            'export default ($0,$1)=>{const $2=($3,$4)=>{const $5=$3;const $6=$4;let $7=$5;let $8=$6;while(true){const $9=$7;const $10=$8;if($9<$10){const $11=$9+1;const $12=$10-1;$7=$11;$8=$12;continue;}else{return [$9,$10];}}};return $2($0,$1);};')
        // a helper that reads nothing of its function is a constant of the
        // module by the command's route, which the function calls
        assertEq(fjsCompiled(own),
            'const $0=($1,$2)=>{const $3=$1;const $4=$2;let $5=$3;let $6=$4;while(true){const $7=$5;const $8=$6;if($7<$8){const $9=$7+1;const $10=$8-1;$5=$9;$6=$10;continue;}else{return [$7,$8];}}};export default ($11,$12)=>$0($11,$12);')
    },
    // Rust has the loop in the function: no function is made for it and
    // none is called.
    rust: () => {
        const rust = graphSource(`export default ${kept}`)('output.rs')
        assert(rust.includes("'_loop") && !rust.includes('function_with_text') && !rust.includes('call_refs'), rust)
    },
    // Rust has the loop where it stands anywhere else too: after another
    // loop, in the body of one, in a branch, in one arm of a conditional that
    // joins after it, and with two breaks before the code after it.
    rustPlaces: () => {
        for (const source of /** @type {const} */ ([
            'n => { let a = 0; while (a < n) { a = a + 1 } let b = 0; while (b < a) { b = b + 2 } return [a, b] }',
            '(n, m) => { let i = 0; let s = 0; while (i < n) { let j = 0; while (j < m) { s = s + i * j; j = j + 1 } i = i + 1 } return [s, i] }',
            '(n, c) => { if (c) { let r = 0; while (r < n) { r = r + 1 } return [r, r] } return [n] }',
            '(n, c) => { let r = 0; if (c) { r = 5 } else { while (r < n) { r = r + 1 } } return [r] }',
            '(n, m) => { let r = 0; while (r < n) { if (r === m) { break } r = r + 1 } return [r, r * 2] }',
        ])) {
            for (const write of [graphSource, compileSource]) {
                const rust = write(`export default ${source}`)('output.rs')
                assert(rust.includes("'_loop") && !rust.includes('function_with_text') && !rust.includes('call_refs'), rust)
            }
        }
    },
    // A helper that reads nothing of its function is a constant of the
    // module by the command's route, and the function captures it. Used
    // once, it is that function's loop all the same.
    rustConstant: () => {
        const source = /** @type {const} */ ('export default (n, c) => { if (c) { return 0 } let q = n; while (q > 0) { q = q - 2 } return q }')
        for (const write of [graphSource, compileSource]) {
            const rust = write(source)('output.rs')
            assert(rust.includes("'_loop") && !rust.includes('call_refs'), rust)
        }
    },
    // The command hoists a function's constants in the order the graph
    // reaches them, a helper before its arguments. The loop's text reads its
    // entry values first, so where an entry value and a value the body
    // reads are both constants, the first output declares them in the
    // graph's order, the output of that in the text's, and that one is its
    // own.
    constants: () => {
        const first = compileSource(`export default ${held}`)('output.f.js')
        assertEq(first, 'const $0=($1)=>$1();const $2=[];export default ($3)=>{const $4=0;const $5=$2;let $6=$4;let $7=$5;while(true){const $8=$6;const $9=$7;if($8<$3){const $10=[...$9,()=>$8+$3];const $11=$8+1;const $12=$10;$6=$11;$7=$12;continue;}else{return $9.map($0);}}};')
        assertEq(fjsCompiled(first), 'const $0=[];const $1=($2)=>$2();export default ($3)=>{const $4=0;const $5=$0;let $6=$4;let $7=$5;while(true){const $8=$6;const $9=$7;if($8<$3){const $10=[...$9,()=>$8+$3];const $11=$8+1;const $12=$10;$6=$11;$7=$12;continue;}else{return $9.map($1);}}};')
    },
    // What the written module computes is what its source computes, at a
    // depth a call for each round would not reach.
    results: () => {
        for (const [source, expected] of /** @type {const} */ ([
            [`const f = ${kept}; export default [f(2, null), f(2, { tail: { tail: null } }), f(1, { tail: { tail: { tail: null } } })]`, '[["none"],["some",2],["many",2]]'],
            [`const f = ${held}; export default [f(0), f(3)]`, '[[],[3,4,5]]'],
            ['const f = (a, b) => { let x = a + 1; let y = b; while (y !== 0) { const t = x % y; x = y; y = t } return x }; export default [f(11, 18), f(6, 0)]', '[6,7]'],
            ['const f = n => { let r = 0; while (r < n) { r = r + 1 } return r }; export default f(100000)', '100000'],
        ])) {
            assertEq(compileSource(source)('output.json'), expected)
            assertEq(compileSource(graphSource(source)('output.f.js'))('output.json'), expected)
        }
    },
})
