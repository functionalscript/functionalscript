/**
 * A source `for…of` loop whose body ends at its end, or at a `continue`
 * that closes an arm of it, is written as a `for…of` loop. The text reads
 * back to the table it was written from and is written again as itself,
 * and what it computes is what its source computes. Early exits render as
 * native loops too.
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
import { _representedRuntime as runtime } from '../../js/runtime/proof.f.js'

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

/** A module that applies the function a text exports. @type {(text: string, application: string) => Exp} */
const applied = (text, application) => {
    const head = 'export default '
    assert(text.startsWith(head) && text.endsWith(';'), text)
    return moduleOf(`const f=${text.slice(head.length, -1)};export default ${application};`)
}

/** @type {(module: Exp) => ValueResult} */
const evaluate = module => memo(assertOk(identityAnalysis(module)))({ args: [], runtime })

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

/** An early exit traverses a native loop and preserves its result. @type {(source: string, application: string, expected: unknown) => void} */
const exitsWith = (source, application, expected) => {
    const text = written(`export default ${source};`)
    assert(text.includes('for(const '), text)
    const normalized = written(text)
    assertEq(written(normalized), normalized)
    answers(source, application, expected)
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
    // The destructuring guard for the item runs once per iteration.
    destructured: () => {
        writes('export default xs=>{let t=0;for(const [a,b] of xs){t=t+a*b;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+(()=>{const $3=$2 instanceof Array?$2:[...$2];return $3[0]*$3[1];})();}return $1;};')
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
    // The source guard is evaluated before the initial state. Either can
    // fail in a supplied EDAG, including when the callbacks are canonical.
    guardedSourceBeforeInitial: () => {
        const fn = graph(`export default ${sum};`)
        assert(fn instanceof Array && fn[0] === '=>')
        const result = fn[3]
        assert(result instanceof Array && result[0] === '.')
        const fold = result[1]
        assert(fold instanceof Array && fold[0] === 'tryFold')
        /** @type {Exp} */
        const supplied = ['=>', 1, [], ['.', ['tryFold', fold[1], fold[2], fold[3], ['[]', [['throw', 'initial']]]], 0]]
        for (const read of [supplied, graph(assertOk(tryStringify(supplied)))]) {
            assertStructurallySame(assertError(evaluate(['()', read, [null]])), ['undefined'])
            assertEq(assertError(evaluate(['()', read, [['[]', []]]])), 'initial')
        }
    },
    // A body with a `continue` ends each of its arms with one: the arm
    // that skips, and what follows it.
    continues: () => {
        /** @type {string} */
        const skip = 'xs=>{let t=0;for(const x of xs){if(x<0){continue;}t=t+x;}return t;}'
        writes(`export default ${skip};`, 'export default ($0)=>{let $1=0;for(const $2 of $0){if($2<0){continue;}$1=$1+$2;continue;}return $1;};')
        answers(skip, 'f([1,-2,3])', 4)
        // the text is its own source, with or without the last `continue`, or with an `else`
        for (const round of ['if(x<0){continue;}t=t+x;continue;', 'if(x<0){continue;}else{t=t+x;}', 'if(x<0){continue;}else{t=t+x;continue;}']) {
            assertEq(written(`export default xs=>{let t=0;for(const x of xs){${round}}return t;};`), written(`export default ${skip};`))
        }
        writes('export default xs=>{let t=0;for(const x of xs){if(x<0){t=t-x;}else{continue;}}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){if($2<0){$1=$1-$2;continue;}continue;}return $1;};')
        // no variable, and one a `continue` leaves as it is
        writes('export default xs=>{for(const x of xs){if(x<0){continue;}}return 1;};', 'export default ($0)=>{for(const $1 of $0){if($1<0){continue;}continue;}return 1;};')
        writes('export default xs=>{let t=0;let k=5;for(const x of xs){if(x<k){continue;}t=t+x;}return [t,k];};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){if($2<5){continue;}$1=$1+$2;continue;}return [$1,5];};')
        // several, and each after the writes of its arm
        writes('export default xs=>{let t=0;for(const x of xs){if(x<0){continue;}if(x>9){continue;}t=t+x;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){if($2<0){continue;}if($2>9){continue;}$1=$1+$2;continue;}return $1;};')
        /** @type {string} */
        const counted = 'xs=>{let t=0;let u=0;for(const x of xs){if(x<0){u=u+1;t=t-x;continue;}t=t+x;}return [t,u];}'
        writes(`export default ${counted};`, 'export default ($0)=>{let $1=0;let $2=0;for(const $3 of $0){if($3<0){$2=$2+1;$1=$1-$3;continue;}$1=$1+$3;continue;}return [$1,$2];};')
        answers(counted, 'f([1,-2,3,-4])', [10, 2])
        writes('export default xs=>{let t=0;for(const x of xs){t=t+x;if(t>9){continue;}t=t*2;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){const $3=$1+$2;if($3>9){$1=$3;continue;}$1=$3*2;continue;}return $1;};')
        // in the arms of a decision under a decision
        /** @type {string} */
        const deep = 'xs=>{let t=0;for(const x of xs){if(x<0){if(x<-5){continue;}else{t=t-1;continue;}}else{if(x>5){t=t+1;continue;}}t=t+x;}return t;}'
        writes(`export default ${deep};`, 'export default ($0)=>{let $1=0;for(const $2 of $0){if($2<0){if($2<-5){continue;}$1=$1-1;continue;}if($2>5){$1=$1+1;continue;}$1=$1+$2;continue;}return $1;};')
        answers(deep, 'f([-9,-1,9,2])', 2)
        // a variable an end reads after writing it is named first
        /** @type {string} */
        const swapped = 'xs=>{let a=0;let b=1;for(const x of xs){if(x<0){const c=a;a=b;b=c;continue;}a=a+x;}return [a,b];}'
        writes(`export default ${swapped};`, 'export default ($0)=>{let $1=0;let $2=1;for(const $3 of $0){const $4=$1;if($3<0){$1=$2;$2=$4;continue;}$1=$4+$3;continue;}return [$1,$2];};')
        answers(swapped, 'f([5,-1,2])', [3, 5])
        writes('export default xs=>{let fs=[];for(const x of xs){if(x<0){continue;}const n=fs.length;fs=[...fs,()=>n+x];}return fs;};',
            'export default ($0)=>{let $1=[];for(const $2 of $0){if($2<0){continue;}const $3=$1.length;$1=[...$1,()=>$3+$2];continue;}return $1;};')
        // an arm that fails, and what is iterated written once
        writes('export default xs=>{let t=0;for(const x of xs){if(x<0){throw x;}if(x>5){continue;}t=t+x;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){const $3=$2<0?(()=>{throw $2;})():[];if($2>5){continue;}$1=$1+$2;continue;}return $1;};')
        writes('export default f=>{let s=0;for(const x of f()){if(x<0){continue;}s=s+x;}return s;};',
            'export default ($0)=>{const $1=$0();let $2=0;for(const $3 of $1){if($3<0){continue;}$2=$2+$3;continue;}return $2;};')
    },
    // A `continue` is its own loop's: an inner loop's in the inner round,
    // an outer loop's around an inner loop.
    continuesNested: () => {
        writes('export default xs=>{let t=0;for(const ys of xs){for(const y of ys){if(y<0){continue;}t=t+y;}}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){for(const $3 of $2){if($3<0){continue;}$1=$1+$3;continue;}}return $1;};')
        writes('export default xs=>{let t=0;for(const ys of xs){if(ys.length===0){continue;}for(const y of ys){t=t+y;}}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){if($2.length===0){continue;}for(const $3 of $2){$1=$1+$3;}continue;}return $1;};')
        /** @type {string} */
        const both = 'xs=>{let t=0;for(const ys of xs){if(ys.length===0){continue;}for(const y of ys){if(y<0){continue;}t=t+y;}}return t;}'
        writes(`export default ${both};`, 'export default ($0)=>{let $1=0;for(const $2 of $0){if($2.length===0){continue;}for(const $3 of $2){if($3<0){continue;}$1=$1+$3;continue;}continue;}return $1;};')
        answers(both, 'f([[1,-2],[],[3]])', 4)
        writes('export default xs=>{let t=0;let u=0;for(const x of xs){if(x<0){for(const y of x){u=u+y;}continue;}t=t+x;}return [t,u];};',
            'export default ($0)=>{let $1=0;let $2=0;for(const $3 of $0){if($3<0){for(const $4 of $3){$2=$2+$4;}continue;}$1=$1+$3;continue;}return [$1,$2];};')
        writes('export default xs=>{let t=0;for(const x of xs){for(const y of x){if(y<0){continue;}if(y>9){continue;}t=t+y;}if(t>99){continue;}t=t+1;}return t;};',
            'export default ($0)=>{let $1=0;for(const $2 of $0){let $3=$1;for(const $4 of $2){if($4<0){continue;}if($4>9){continue;}$3=$3+$4;continue;}if($3>99){$1=$3;continue;}$1=$3+1;continue;}return $1;};')
        const under = written('export default (xs,n)=>{let t=0;let i=0;while(i<n){for(const x of xs){if(x<0){continue;}t=t+x;}i=i+1;}return t;};')
        assert(under.includes('let $9=$7;for(const $10 of $0){if($10<0){continue;}$9=$9+$10;continue;}') && under.includes('while('), under)
        assertEq(written(under), under)
    },
    // A skipped round can leave more work after its decision. A break
    // returns the accumulated state and a return the function's answer.
    exits: () => {
        exitsWith('xs=>{let t=0;let u=1;for(const x of xs){if(x<0){if(x<-5){continue;}t=t+1;}else{u=u+x;}}return [t,u];}', 'f([-9,-1,5])', [1, 6])
        exitsWith('xs=>{let t=0;let u=1;for(const x of xs){if(x<0){if(x<-5){t=1;}else{u=2;}continue;}t=t+x;}return [t,u];}', 'f([-9,-1,5])', [6, 2])
        for (const [exit, expected] of /** @type {const} */ ([['break', 2], ['return 7', 7]])) {
            exitsWith(`xs=>{let t=0;for(const x of xs){if(x<0){${exit};}t=t+x;}return t;}`, 'f([2,-1,8])', expected)
            exitsWith(`xs=>{let t=0;for(const x of xs){if(x===0){${exit};}if(x<0){continue;}t=t+x;}return t;}`, 'f([-1,2,0,8])', expected)
        }
    },
})
