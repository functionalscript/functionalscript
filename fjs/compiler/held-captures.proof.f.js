/** What a called function's captures hold is written once: one call in the source is one in the text. */

import { assertEq } from '../asserts/module.f.js'
import { fjsRoundTrip, fjsSettles, graphSource } from './proof.f.js'

export const proof = /** @type {const} */ ({
    oneValueIsNamedOnce: () => {
        // A value a called function captures is named before the
        // function, and a call or a member read it holds at every use
        // is named with it: one call in the source is one in the text.
        assertEq(
            fjsRoundTrip('export default f => { const a = f(); const b = a ? a : [a]; const g = n => n < b.length ? n : b; return g(0); };'),
            'export default ($0)=>{const $1=$0();const $2=$1?$1:[$1];const $3=($4)=>$4<$2.length?$4:$2;return $3(0);};')
        assertEq(
            fjsRoundTrip('export default f => { const a = f[0]; const b = a ? a : [a]; const g = n => n < b.length ? n : b; return g(0); };'),
            'export default ($0)=>{const $1=$0[0];const $2=$1?$1:[$1];const $3=($4)=>$4<$2.length?$4:$2;return $3(0);};')
        // A `for…of` loop's guard reads its source three times and the
        // loop's function captures the guard: the source is one call
        // in the first output and in the one that reads back as itself.
        /** @type {string} */
        const overCall = 'export default f => { let s = 0; for (const x of f()) { s += x; } return s; };'
        assertEq(
            graphSource(overCall)('output.f.js'),
            'export default ($0)=>{const $1=$0();const $2=$1 instanceof Array?$1:[...$1];const $3=($4)=>{let $5=$4;while((()=>{const $6=$5;const $7=$6[1];const $8=$6[0];return $8<$2.length;})()){const $9=$5;const $7=$9[1];const $8=$9[0];const $10=$7+$2[Number($8)];const $11=[$8+1,$10];$5=$11;}const $12=(()=>{const $13=$5;const $7=$13[1];return [$7];})();return $12;};return $3([0,0])[0];};')
        assertEq(
            fjsSettles(overCall),
            'export default ($0)=>(()=>{const $1=$0();const $2=$1 instanceof Array?$1:[...$1];const $3=($4)=>{const $5=($6)=>{let $7=$6;while((()=>{const $8=$7;const $9=$8[1];return $8[0]<$2.length;})()){const $10=$7;const $11=$10[1];const $12=$10[0];const $13=$11+$2[Number($12)];const $14=[$12+1,$13];$7=$14;}return $7;};return [$5($4)[1]];};return $3([0,0]);})()[0];')
    },
})
