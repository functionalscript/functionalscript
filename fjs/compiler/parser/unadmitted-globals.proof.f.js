/**
 * A global the language does not admit is refused wherever a name is bound;
 * read, it is a name nothing binds, and as a key or a member it is a word like
 * any other.
 */

import { assertOk } from '../../asserts/module.f.js'
import { unadmittedGlobals } from '../../js/keywords/module.f.js'
import { parseFromTokens } from './module.f.js'
import { expectModule, expectRefused, tokenizeString } from './proof.f.js'

export const proof = /** @type {const} */ ({
    bound: () => {
        for (const name of unadmittedGlobals) {
            for (const [before, after] of [
                ['const ', ' = 1; export default 2;'],
                ['export const ', ' = 1;'],
                ['const { a: ', ' } = {}; export default 2;'],
                ['const { ', ' } = {}; export default 2;'],
                ['const [', '] = []; export default 2;'],
                ['import ', ' from "./m.f.js"; export default 1;'],
                ['import { ', ' } from "./m.f.js"; export default 1;'],
                ['import { a as ', ' } from "./m.f.js"; export default 1;'],
                ['export default (', ') => 1;'],
                ['export default ', ' => 1;'],
                ['export default (...', ') => 1;'],
                ['export default (', ' = 1) => 1;'],
                ['export default () => { const ', ' = 1; return 2; };'],
                ['export default () => { let ', ' = 1; return 2; };'],
                ['export default () => { for (const ', ' of []) { } return 2; };'],
            ]) { expectRefused(`${before}${name}${after}`, 'reserved word', before.length + 1) }
        }
    },
    read: () => {
        for (const name of unadmittedGlobals) {
            expectRefused(`export default ${name};`, 'const not found', 16)
            expectRefused(`export default () => { ${name} = 1; return 2; };`, 'const not found', 24)
        }
    },
    // the `entry` helper under such a name is no helper
    helper: () => expectRefused('export default (Map, b) => { const x = Object.getOwnPropertyDescriptor(Map, b); return x?.enumerable ? x.value : undefined; };', 'reserved word', 17),
    key: () => {
        expectModule('export default { Map: 1 }.Map;', '["{}",[[":","default",[".",["{}",[[":","Map",1]]],"Map"]]]]')
        assertOk(parseFromTokens(tokenizeString('import { Map as m } from "./m.f.js"; export default m;')))
    },
    // `escape` is Annex B's, and `console` a host's
    free: () => {
        for (const name of ['escape', 'unescape', 'console', 'process']) {
            expectModule(`const ${name} = 1; export default ${name};`, '["{}",[[":","default",1]]]')
        }
    },
})
