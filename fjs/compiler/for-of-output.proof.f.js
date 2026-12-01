/**
 * `fjs compile` writes a `for…of` loop as one, by both of its routes to
 * the writer. From a module's graph, the program as written, the output
 * compiles to the graph it was written from. From a module's value, what
 * the command writes, constants are precomputed first: the state a loop
 * starts from reaches the writer as a module-level array its function
 * captures, and the loop is written all the same. Either output compiles
 * to itself again.
 */

import { assert, assertEq } from '../asserts/module.f.js'
import { compileSource, fjsRoundTrip, fjsSettles, graphSource } from './proof.f.js'

/** What the command writes for a module, once compiling that gives it again. @type {(source: string) => string} */
const compiled = source => {
    const output = compileSource(source)('output.f.js')
    assertEq(compileSource(output)('output.f.js'), output)
    return output
}

/** Whether a text keeps a loop's helper. @type {(output: string) => boolean} */
const helper = output => !output.includes('for(') && output.includes('while(')

export const proof = /** @type {const} */ ({
    // Each loop by both routes: the state at entry, hoisted or not, goes
    // with the helper.
    written: () => {
        for (const [source, expected] of /** @type {const} */ ([
            ['export default xs => { let total = 0; for (const x of xs) { total = total + x } return total }',
                'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}return $1;};'],
            ['export default xs => { for (const x of xs) { } return 1 }', 'export default ($0)=>{for(const $1 of $0){}return 1;};'],
            ['export default xs => { let a = 0; let b = 1; for (const x of xs) { a = a + x; b = b * x } return [a, b] }',
                'export default ($0)=>{let $1=0;let $2=1;for(const $3 of $0){$1=$1+$3;$2=$2*$3;}return [$1,$2];};'],
            ['export default xs => { let a = 0; let b = 1; for (const x of xs) { const t = a; a = b; b = t } return [a, b] }',
                'export default ($0)=>{let $1=0;let $2=1;for(const $3 of $0){const $4=$1;$1=$2;$2=$4;}return [$1,$2];};'],
            ['export default xs => { let total = 0; for (const ys of xs) { for (const y of ys) { total = total + y } } return total }',
                'export default ($0)=>{let $1=0;for(const $2 of $0){for(const $3 of $2){$1=$1+$3;}}return $1;};'],
            ['export default f => { let t = 0; for (const x of f()) { t = t + x } return t }',
                'export default ($0)=>{const $1=$0();let $2=0;for(const $3 of $1){$2=$2+$3;}return $2;};'],
        ])) {
            assertEq(fjsRoundTrip(source), expected)
            assertEq(compiled(source), expected)
        }
        assertEq(compiled('export const sum = xs => { let total = 0; for (const x of xs) { total = total + x } return total }'),
            'export const sum=($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}return $1;};')
    },
    // A value at entry that is no primitive stays in the hoisted array,
    // which the loop's variable reads by position.
    heldState: () => {
        const source = 'export default xs => { let fs = []; for (const x of xs) { fs = [...fs, () => x] } return fs }'
        assertEq(fjsRoundTrip(source), 'export default ($0)=>{let $1=[];for(const $2 of $0){$1=[...$1,()=>$2];}return $1;};')
        assertEq(compiled(source), 'const $0=[0,[]];export default ($1)=>{let $2=$0[1];for(const $3 of $1){$2=[...$2,()=>$3];}return $2;};')
    },
    // What the written module computes is what its source computes.
    results: () => {
        for (const [source, expected] of /** @type {const} */ ([
            ['const f = xs => { let t = 0; for (const x of xs) { t = t + x } return t }; export default [f([1, 2, 3]), f("12"), f([])]', '[6,"012",0]'],
            ['const f = xs => { let fs = []; for (const x of xs) { fs = [...fs, () => x] } return fs }; export default [f([4, 5])[0](), f([4, 5])[1]()]', '[4,5]'],
            ['const f = xs => { let t = 0; for (const [a, b] of xs) { t = t + a * b } return t }; export default f([[1, 2], [3, 4]])', '14'],
            ['let s = 0; for (const x of [1, 2, 3]) { s = s + x } export default s', '6'],
        ])) {
            assertEq(compileSource(source)('output.json'), expected)
            assertEq(compileSource(graphSource(source)('output.f.js'))('output.json'), expected)
        }
    },
    // A loop under a `while` is written inside the `while`'s helper.
    underWhile: () => {
        const source = 'export default (xs, n) => { let t = 0; let i = 0; while (i < n) { for (const x of xs) { t = t + x } i = i + 1 } return t }'
        for (const output of [fjsSettles(source), compiled(source)]) { assert(output.includes('for(const ') && output.includes('while('), output) }
    },
    // A constant array's length is precomputed out of the loop's test, and
    // a body with an exit of its own has more than one end: both keep
    // the helper.
    unrecovered: () => {
        const constant = 'export default k => { let t = 0; for (const x of [1, 2, 3]) { t = t + x * k } return t }'
        assertEq(fjsRoundTrip(constant), 'export default ($0)=>{const $1=[1,2,3];let $2=0;for(const $3 of $1){$2=$2+$3*$0;}return $2;};')
        const folded = compileSource(constant)('output.f.js')
        assert(helper(folded) && folded.includes('<3;'), folded)
        assert(helper(compiled(folded)))
        for (const exit of ['continue', 'break', 'return 7']) {
            const source = `export default xs => { let t = 0; for (const x of xs) { if (x < 0) { ${exit} } t = t + x } return t }`
            assert(helper(fjsRoundTrip(source)))
            assert(helper(compiled(source)))
        }
    },
})
