/**
 * A source `for…of` loop whose body ends at its end alone is written as a
 * `for…of` loop. The text reads back to the table it was written from and
 * is written again as itself, and what it computes is what its source
 * computes. A loop the writer does not recover keeps the helper it had.
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { ValueResult } from '../../edag/value/control/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { analysis, identityAnalysis } from '../../edag/analysis/module.f.js'
import { memo } from '../../edag/memo/module.f.js'
import { toData } from '../../edag/value/to_unknown/module.f.js'
import { _defaultExport, unresolved } from '../edag/module.f.js'
import { parse } from '../source/module.f.js'
import { tryMarked, tryStringify } from './module.f.js'
import { disagreement } from '../../js/marked/module.f.js'

/** @type {(source: string) => Exp} */
const moduleOf = source => unresolved(assertOk(parse('/for-of.f.js')(source))).edag

/** @type {(source: string) => Exp} */
const graph = source => _defaultExport(moduleOf(source))

/** What the writer writes for a source. @type {(source: string) => string} */
const written = source => assertOk(tryStringify(graph(source)))

/**
 * The text of a source, read back to the table of the source and written
 * again as itself, its marks what the tokenizer finds.
 *
 * @type {(source: string, expected: string) => void}
 */
const writes = (source, expected) => {
    const text = written(source)
    assertEq(text, expected)
    assertStructurallySame(assertOk(analysis(graph(text))), assertOk(analysis(graph(source))), text)
    assertEq(written(text), text)
    assertEq(disagreement(assertOk(tryMarked(graph(source)))), null, text)
}

/**
 * The text of a source whose first output establishes the graph: `first`
 * reads back as another table than the source's, and {@link writes} holds
 * of it.
 *
 * @type {(source: string, first: string, expected: string) => void}
 */
const settles = (source, first, expected) => {
    assertEq(written(source), first)
    writes(first, expected)
}

/** A module that applies the function a text exports. @type {(text: string, application: string) => Exp} */
const applied = (text, application) => {
    const head = 'export default '
    assert(text.startsWith(head) && text.endsWith(';'), text)
    return moduleOf(`const f=${text.slice(head.length, -1)};export default ${application};`)
}

/** @type {(module: Exp) => ValueResult} */
const evaluate = module => memo(assertOk(identityAnalysis(module)))({ args: [] })

/**
 * What a source's function and its written text both answer, once the
 * function is `f` of `application`.
 *
 * @type {(source: string, application: string, expected: unknown) => void}
 */
const answers = (source, application, expected) => {
    for (const text of [`export default ${source};`, written(`export default ${source};`)]) {
        assertStructurallySame(assertOk(toData(assertOk(evaluate(applied(text, application))))), { default: expected }, text)
    }
}

/** An application both the source and its text fail. @type {(source: string, application: string) => void} */
const fails = (source, application) => {
    for (const text of [`export default ${source};`, written(`export default ${source};`)]) { assertError(evaluate(applied(text, application))) }
}

/** A loop whose text keeps its helper. @type {(source: string) => void} */
const keeps = source => {
    const text = written(source)
    assert(!text.includes('for('), text)
    assert(text.includes('while('), text)
}

const sum = 'xs=>{let total=0;for(const x of xs){total=total+x;}return total;}'

export const proof = /** @type {const} */ ({
    // No variable and an item nothing reads, one variable, several.
    variables: () => {
        writes('export default xs=>{for(const x of xs){}return 1;};', 'export default ($0)=>{for(const $1 of $0){}return 1;};')
        writes(`export default ${sum};`, 'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}return $1;};')
        writes('export default xs=>{let a=0;let b=1;for(const x of xs){a=a+x;b=b*x;}return [a,b];};',
            'export default ($0)=>{let $1=0;let $2=1;for(const $3 of $0){$1=$1+$3;$2=$2*$3;}return [$1,$2];};')
        writes('export default xs=>{let last=0;for(const x of xs){last=x;}return last;};', 'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$2;}return $1;};')
        writes('export default (xs,c)=>{let t=0;for(const x of xs){t=c?t+x:t-x;}return t;};', 'export default ($0,$1)=>{let $2=0;for(const $3 of $0){$2=$1?$2+$3:$2-$3;}return $2;};')
    },
    // A variable a round reads after it is written is named first, and so
    // is one a function of the round captures.
    snapshots: () => {
        writes('export default xs=>{let a=0;let b=1;for(const x of xs){const t=a;a=b;b=t;}return [a,b];};',
            'export default ($0)=>{let $1=0;let $2=1;for(const $3 of $0){const $4=$1;$1=$2;$2=$4;}return [$1,$2];};')
        writes('export default xs=>{let t=0;let n=0;for(const x of xs){n=n+1;t=t+x*n;}return [t,n];};',
            'export default ($0)=>{let $1=0;let $2=0;for(const $3 of $0){const $4=$2+1;$1=$1+$3*$4;$2=$4;}return [$1,$2];};')
        writes('export default xs=>{let a=0;let fs=[];for(const x of xs){const s=a;fs=[...fs,()=>s];a=a+x;}return fs;};',
            'export default ($0)=>{let $1=0;let $2=[];for(const $3 of $0){const $4=$1;$2=[...$2,()=>$4];$1=$4+$3;}return $2;};')
        answers('xs=>{let a=0;let b=1;for(const x of xs){const t=a;a=b;b=t;}return [a,b];}', 'f([7,8,9])', [1, 0])
    },
    // The item is one round's own binding: a function holds its round's.
    closures: () => {
        const source = 'xs=>{let fs=[];for(const x of xs){fs=[...fs,()=>x];}return fs;}'
        writes(`export default ${source};`, 'export default ($0)=>{let $1=[];for(const $2 of $0){$1=[...$1,()=>$2];}return $1;};')
        answers(source, '[f([4,5])[0](),f([4,5])[1]()]', [4, 5])
        // a result a later function captures is named after the loop
        writes('export default xs=>{let a=0;for(const x of xs){a=a+x;}const b=a;return ()=>b;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}const $3=$1;return ()=>$3;};')
    },
    // A pattern reads the item the loop names; its first output
    // establishes the graph, as a pattern's does outside a loop.
    destructured: () => {
        settles('export default xs=>{let t=0;for(const [a,b] of xs){t=t+a*b;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){const $3=$2 instanceof Array?$2:[...$2];const $4=$3[0];$1=$1+$4*$3[1];}return $1;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){const $3=$2 instanceof Array?$2:[...$2];$1=$1+$3[0]*$3[1];}return $1;};')
        answers('xs=>{let t=0;for(const [a,b] of xs){t=t+a*b;}return t;}', 'f([[1,2],[3,4]])', 14)
    },
    // An inner loop that takes a variable at entry and answers its next
    // value counts in the variable itself; one that does more has its own.
    nested: () => {
        writes('export default xs=>{let total=0;for(const ys of xs){for(const y of ys){total=total+y;}}return total;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){for(const $3 of $2){$1=$1+$3;}}return $1;};')
        writes('export default xs=>{let total=0;for(const ys of xs){for(const y of ys){total=total+y;}total=total+1;}return total;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){let $3=$1;for(const $4 of $2){$3=$3+$4;}$1=$3+1;}return $1;};')
        answers('xs=>{let total=0;for(const ys of xs){for(const y of ys){total=total+y;}total=total+1;}return total;}', 'f([[1,2],[],[3]])', 9)
    },
    // Where the loop stands: after another over the same source, at
    // module level, in an `if` arm and under a `while`, whose own helper
    // stays.
    places: () => {
        writes('export default xs=>{let a=0;let b=0;for(const x of xs){a=a+x;}for(const y of xs){b=b+y;}return [a,b];};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}let $3=0;for(const $4 of $0){$3=$3+$4;}return [$1,$3];};')
        writes('export default xs=>{let a=0;for(const x of xs){a=a+x;}for(const y of xs){a=a*y;}return a;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}let $3=$1;for(const $4 of $0){$3=$3*$4;}return $3;};')
        writes('let s=0;for(const x of [1,2,3]){s=s+x;}export default s;', 'const $0=[1,2,3];let $1=0;for(const $2 of $0){$1=$1+$2;}export default $1;')
        writes('export default (xs,c)=>{let t=0;if(c){for(const x of xs){t=t+x;}}return t;};',
            'export default ($0,$1)=>{const $2=0;if($1){let $3=0;for(const $4 of $0){$3=$3+$4;}return $3;}return 0;};')
        const under = 'export default (xs,n)=>{let t=0;let i=0;while(i<n){for(const x of xs){t=t+x;}i=i+1;}return t;};'
        const text = written(under)
        assert(text.includes('let $9=$7;for(const $10 of $0){$9=$9+$10;}') && text.includes('while('), text)
        assertEq(written(text), text)
        answers(under.slice('export default '.length, -1), 'f([1,2],3)', 9)
    },
    // What is iterated is evaluated once and written once; a string is
    // taken by its code points, an array as it is, and what cannot be
    // iterated fails at entry even where there is nothing to do.
    sources: () => {
        writes('export default f=>{let t=0;for(const x of f()){t=t+x;}return t;};', 'export default ($0)=>{const $1=$0();let $2=0;for(const $3 of $1){$2=$2+$3;}return $2;};')
        writes('export default ()=>{let t="";for(const x of "ab"){t=x+t;}return t;};', 'export default ()=>{let $0="";for(const $1 of "ab"){$0=$1+$0;}return $0;};')
        const collect = 'input=>{let items=[];for(const item of input){items=[...items,item];}return items;}'
        answers(collect, 'f("a😀\\ud800x")', ['a', '😀', '\ud800', 'x'])
        answers(collect, 'f([[1],2])', [[1], 2])
        answers(collect, 'f("")', [])
        answers(sum, 'f([1,2,3])', 6)
        answers('f=>{let t=0;for(const x of f()){t=t+x;}return t;}', 'f(()=>[1,2])', 3)
        for (const application of ['f(null)', 'f(5)', 'f({0:1,length:1})', 'f(undefined)']) {
            fails(collect, application)
            fails('xs=>{for(const x of xs){}return 1;}', application)
        }
    },
    // A body with a `continue`, a `break` or a `return` keeps its helper.
    exits: () => {
        for (const exit of ['continue', 'break', 'return 7']) {
            keeps(`export default xs=>{let t=0;for(const x of xs){if(x<0){${exit};}t=t+x;}return t;};`)
        }
        answers('xs=>{let t=0;for(const x of xs){if(x<0){continue;}t=t+x;}return t;}', 'f([1,-2,3])', 4)
    },
})
