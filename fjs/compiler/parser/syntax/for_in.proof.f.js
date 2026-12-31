/**
 * A classic `for` keeps the first `in` operator of its first clause that
 * no bracket closes, which JavaScript's grammar forbids there and the
 * fold refuses: where it stands, or `null` where a bracket closes every
 * one, as syntax alone, with no admission implied.
 *
 * @import { Module } from './types.ts'
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { unwrap } from '../../../types/result/module.f.js'
import { stringToList } from '../../../text/utf16/module.f.js'
import { tokenize } from '../../tokenizer/module.f.js'
import { parseSyntax } from './module.f.js'

/** @type {(source: string) => Module} */
const read = source => unwrap(parseSyntax(tokenize(stringToList(source))('for-in.f.js')))

/** The column of the header's recorded operator, or `null`. @type {(header: string) => number | null} */
const column = header => {
    const loop = read(`${header}{}export default 0;`).statements[0]
    assert(loop[0] === 'for')
    const { bareIn } = loop[1]
    return bareIn === null ? null : bareIn.metadata.column
}

export const proof = {
    theFirstClauseKeepsItsFirstUnbracketedOperator: () => {
        for (const [before, after] of /** @type {const} */ ([
            // a binary layer's own round, alone, after other layers, and twice
            ['for(let i="a" ', 'in o;;)'],
            ['for(const i="a" ', 'in o?0:5;;)'],
            ['for(let i=1+2 ', 'in o;;)'],
            ['for(let i="a" ', 'in o in p;;)'],
            ['for(let i="a" ', 'in o===true;;)'],
            // a round's lower layers, under an eager and under a lazy operator
            ['for(let i=1|"a" ', 'in o;;)'],
            ['for(let i=1&2|"a" ', 'in o|"b" in p;;)'],
            ['for(let i=a||"a" ', 'in o;;)'],
            ['for(let i=a||b||"a" ', 'in o;;)'],
            ['for(let i=a&&"a" ', 'in o;;)'],
            ['for(let i=a&&b||"a" ', 'in o;;)'],
            ['for(let i=a??"a" ', 'in o;;)'],
            // the eager layers come before the chain, the chain before the arm
            ['for(let i="a" ', 'in o||"b" in p;;)'],
            ['for(let i=a||"a" ', 'in o?1:"b" in p;;)'],
            // a conditional's last arm, a prefix, and what follows a `)`
            ['for(let i=a?1:"a" ', 'in o;;)'],
            ['for(let i=a?1:b?2:"a" ', 'in o;;)'],
            ['for(let i=!"a" ', 'in o;;)'],
            ['for(let i=("a") ', 'in o;;)'],
            ['for(let i=(a,"a") ', 'in o;;)'],
            ['for(let i=("b" in p)||"a" ', 'in o;;)'],
            // a function's unbraced body, whatever opens its parameters
            ['for(let f=x=>"a" ', 'in x;;)'],
            ['for(let f=(x)=>"a" ', 'in x;;)'],
            ['for(let f=(x,y)=>"a" ', 'in x;;)'],
            ['for(let f=(x=1)=>"a" ', 'in x;;)'],
            ['for(let f=()=>"a" ', 'in o;;)'],
            ['for(let f=x=>y=>a?1:"a" ', 'in y;;)'],
            // an assignment's value and a call statement's own suffix
            ['for(i="a" ', 'in o;;)'],
            ['for(i+="a" ', 'in o;;)'],
            ['for(i ', 'in o;;)'],
            ['for(i() ', 'in o;;)'],
        ])) { assertEq(column(before + after), before.length + 1, before + after) }
    },
    aBracketClosesTheOperator: () => {
        for (const header of [
            'for(;;)',
            'for(let i;;)',
            'for(let i=0;;)',
            'for(let i=("a" in o)?0:5;;)',
            'for(let i=("a" in o?0:5);;)',
            'for(let i=("a" in o,1);;)',
            'for(let i=a?"a" in o:0;;)',
            'for(let i=a||(b?"a" in o:0);;)',
            'for(let [i]=["a" in o];;)',
            'for(let {i}={i:"a" in o};;)',
            'for(let [i="a" in o]=[];;)',
            'for(let i=id("a" in o);;)',
            'for(let i=a[Number("a" in o)];;)',
            'for(let i=`${"a" in o}`;;)',
            'for(let f=x=>{return "a" in x;};;)',
            'for(let f=x=>("a" in x);;)',
            'for(let f=(x="a" in o)=>x;;)',
            'for(let i=-("a" in o);;)',
            'for(i=("a" in o)?1:2;;)',
            'for(id("a" in o);;)',
            // a name and a key are no operator
            'for(let i=o.in;;)',
            'for(let i={in:3}.in;;)',
            // the condition and the step are not the first clause
            'for(let i=0;"a" in o;)',
            'for(let i=0;;i="a" in o)',
            'for(;"a" in o;i="a" in o)',
        ]) { assertEq(column(header), null, header) }
    },
}
