/** What a called function's captures hold is written once: one call in the source is one in the text. */

import { assertEq } from '../asserts/module.f.js'
import { fjsRoundTrip } from './proof.f.js'

export const proof = /** @type {const} */ ({
    oneValueIsNamedOnce: () => {
        // A value a called function captures is named before the
        // function, and a call or a member read it holds at every use
        // is named with it: one call in the source is one in the text.
        assertEq(
            fjsRoundTrip('export default f => { const a = f(); const b = a ? a : [a]; const g = n => n < b.length ? n : b; return g(0); };'),
            'export default ($0)=>{const $1=$0();const $2=$1||[$1];const $3=($4)=>$4<$2.length?$4:$2;return $3(0);};')
        assertEq(
            fjsRoundTrip('export default f => { const a = f[0]; const b = a ? a : [a]; const g = n => n < b.length ? n : b; return g(0); };'),
            'export default ($0)=>{const $1=$0[0];const $2=$1||[$1];const $3=($4)=>$4<$2.length?$4:$2;return $3(0);};')
        // A `for…of` loop is written over the name of the one call its
        // source is.
        assertEq(
            fjsRoundTrip('export default f => { let s = 0; for (const x of f()) { s += x; } return s; };'),
            'export default ($0)=>{const $1=$0();let $2=0;for(const $3 of $1){$2=$2+$3;}return $2;};')
        assertEq(
            fjsRoundTrip('export default f => { let s = 0; for (const x of f()) { if (x < 0) { continue; } s += x; } return s; };'),
            'export default ($0)=>{const $1=$0();let $2=0;for(const $3 of $1){if($3<0){continue;}$2=$2+$3;continue;}return $2;};')
        // An early break still evaluates the source call exactly once.
        const breaking = fjsRoundTrip('export default f => { let s = 0; for (const x of f()) { if (x < 0) { break; } s += x; } return s; };')
        assertEq(breaking.split('$0()').length, 2, breaking)
    },
})
