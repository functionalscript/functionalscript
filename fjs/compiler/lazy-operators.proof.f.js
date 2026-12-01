/** Source `||` and `&&` are written as themselves and read back as the graph they were written from. */

import { assertEq } from '../asserts/module.f.js'
import { fjsRoundTrip } from './proof.f.js'

/** @type {(cases: readonly (readonly [string, string])[]) => void} */
const roundTrips = cases => {
    for (const [source, text] of cases) { assertEq(fjsRoundTrip(source), `export default ${text};`, source) }
}

export const proof = /** @type {const} */ ({
    // A left value only its own choice reads is written as the
    // operator's operand, in the grouping the source had, and a left
    // value that is a name is one as it stands.
    roundTrip: () => {
        roundTrips([
            ['export default (...a) => a[0]() || a[1]() && a[2]();', '(...$0)=>$0[0]()||$0[1]()&&$0[2]()'],
            ['export default (...a) => (a[0]() || a[1]()) && a[2]();', '(...$0)=>($0[0]()||$0[1]())&&$0[2]()'],
            ['export default (...a) => a[0]() || (a[1]() || a[2]());', '(...$0)=>$0[0]()||($0[1]()||$0[2]())'],
            ['export default (...a) => (a[0]() || a[1]() ? 1 : 2) + (a[2]() && 3);', '(...$0)=>($0[0]()||$0[1]()?1:2)+($0[2]()&&3)'],
            ['export default (...a) => [a[0]() || a[1](), ...(a[2]() && [])];', '(...$0)=>[$0[0]()||$0[1](),...$0[2]()&&[]]'],
            ['export default (...a) => { let i = 0; while (i < 3 && a[0](i)) { i = i + 1 } return i; };',
                '(...$0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<3&&$0[0]($4);})()){const $5=$3;const $6=$5+1;$3=$6;}return $3;};return $1(0);}'],
            ['export default (x, y) => x || y;', '($0,$1)=>$0||$1'],
            ['export default (x, y) => x && y;', '($0,$1)=>$0&&$1'],
            ['export default (x, y) => x ?? y;', '($0,$1)=>$0??$1'],
        ])
        assertEq(fjsRoundTrip('const k = [1]; const v = k[0] || k[1]; export default [v, v];'), 'const $0=[1];const $1=$0[0]||$0[1];export default [$1,$1];')
    },
    // `??` stands bare beside neither `||` nor `&&`, on either side; its
    // own chain needs no grouping, and a conditional takes it as it is.
    coalescing: () => roundTrips([
        ['export default (...a) => a[0]() ?? a[1]();', '(...$0)=>$0[0]()??$0[1]()'],
        ['export default (...a) => a[0]() ?? a[1]() ?? a[2]();', '(...$0)=>$0[0]()??$0[1]()??$0[2]()'],
        ['export default (...a) => a[0]() ?? (a[1]() ?? a[2]());', '(...$0)=>$0[0]()??($0[1]()??$0[2]())'],
        ['export default (...a) => (a[0]() ?? a[1]()) || a[2]();', '(...$0)=>($0[0]()??$0[1]())||$0[2]()'],
        ['export default (...a) => (a[0]() ?? a[1]()) && a[2]();', '(...$0)=>($0[0]()??$0[1]())&&$0[2]()'],
        ['export default (...a) => a[0]() || (a[1]() ?? a[2]());', '(...$0)=>$0[0]()||($0[1]()??$0[2]())'],
        ['export default (...a) => a[0]() && (a[1]() ?? a[2]());', '(...$0)=>$0[0]()&&($0[1]()??$0[2]())'],
        ['export default (...a) => (a[0]() || a[1]()) ?? a[2]();', '(...$0)=>($0[0]()||$0[1]())??$0[2]()'],
        ['export default (...a) => (a[0]() && a[1]()) ?? a[2]();', '(...$0)=>($0[0]()&&$0[1]())??$0[2]()'],
        ['export default (...a) => a[0]() ?? (a[1]() || a[2]());', '(...$0)=>$0[0]()??($0[1]()||$0[2]())'],
        ['export default (...a) => a[0]() ?? (a[1]() && a[2]());', '(...$0)=>$0[0]()??($0[1]()&&$0[2]())'],
        ['export default (...a) => a[0]() ?? a[1]() ? 1 : 2;', '(...$0)=>$0[0]()??$0[1]()?1:2'],
        ['export default (...a) => a[0]() ? a[1]() ?? 1 : a[2]() ?? 2;', '(...$0)=>$0[0]()?$0[1]()??1:$0[2]()??2'],
        ['export default (...a) => a[0]() ?? a[1]() | a[2]();', '(...$0)=>$0[0]()??$0[1]()|$0[2]()'],
        ['export default (...a) => (a[0]() ?? a[1]()) | a[2]();', '(...$0)=>($0[0]()??$0[1]())|$0[2]()'],
    ]),
    // A choice written out on a name is the graph its operator is, and
    // comes back as the operator; one on two calls that are alike is not.
    sameName: () => roundTrips([
        ['export default (x, y) => x ? x : y;', '($0,$1)=>$0||$1'],
        ['export default (x, y) => x ? y : x;', '($0,$1)=>$0&&$1'],
        ['export default (x, y) => (x === null ? true : x === undefined) ? y : x;', '($0,$1)=>$0??$1'],
        ['export default (...a) => a[0]() ? a[0]() : a[1]();', '(...$0)=>$0[0]()?$0[0]():$0[1]()'],
    ]),
    // A left value keeps its name where it is read again, where a block
    // that is a statement stands beside it, and where anything is
    // evaluated between it and its choice; past a name nothing is.
    evaluationOrder: () => roundTrips([
        ['export default (...a) => { const t = a[0](); return [t || a[1](), t]; };', '(...$0)=>{const $1=$0[0]();return [$1||$0[1](),$1];}'],
        ['export default (...a) => a[0]() || (() => { const s = [a[1]()]; return [s, s]; })();', '(...$0)=>{const $1=$0[0]();if($1){return $1;}else{const $2=[$0[1]()];return [$2,$2];}}'],
        ['export default (...a) => { const t = a[0](); return [a[1](), t || 2]; };', '(...$0)=>{const $1=$0[0]();return [$0[1](),$1||2];}'],
        ['export default (...a) => { const t = a[0](); return a[1].x + (t || 2); };', '(...$0)=>{const $1=$0[0]();return $0[1].x+($1||2);}'],
        ['export default (...a) => [a[0]() || a[1](), a[2]() ?? 1];', '(...$0)=>[$0[0]()||$0[1](),$0[2]()??1]'],
        ['export default (...a) => { throw a[0]() || a[1](); };', '(...$0)=>{throw $0[0]()||$0[1]();}'],
        ['export default (...a) => ({ k: a[0]() || a[1]() }).k;', '(...$0)=>{return {"k":$0[0]()||$0[1]()}.k;}'],
    ]),
})
