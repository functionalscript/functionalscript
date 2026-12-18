/**
 * Proofs of [the builders of spread parts](./module.f.js): the calls each
 * builder makes, in their order, for an item that stands alone and for a
 * spread.
 *
 * @import { Term } from '../../types.ts'
 */

import { assert, assertStructurallySame } from '../../../asserts/module.f.js'
import { structurallySame } from '../../../types/object/structurally_same/module.f.js'
import { array, builder, object, string } from '../../l0/module.f.js'
import { add, call, cast, exact, f64, f64c, float, get, if_, let_, lit, loop, lt, next, u } from '../../module.f.js'
import { iface as arraysIface } from '../../runtime/containers/module.f.js'
import { arrayBuilderOf, arrayBuilt, objectBuilderOf, objectBuilt } from './module.f.js'

/** The length of a spread, as a float. @type {(x: Term) => Term} */
const length = x => float(call('Containers', 'length', [x]))

/** The count of an item `a` that stands alone and a spread `s`, and the builder that `module.begin` begins. @type {(begin: string, k: (b: Term) => Term, module?: string) => Term} */
const counted = (begin, k, module = 'Containers') => exact(u(31), add(lit(f64c, 1), length(get('s'))), 'S.n', n => k(call(module, begin, [n])))

/**
 * The object of a named value `a` and a spread `s`, built by the builder
 * `module` of the type `type`, with `begin`, `put` and its narrowing `seal`.
 *
 * @type {(module: string, type: import('../../types.ts').Type, begin: string, put: string, seal: (b: Term) => Term) => Term}
 */
const want = (module, type, begin, put, seal) => counted(begin, b =>
    let_('S.b0', call(module, put, [b, lit(string, 'x'), get('a')]),
        let_('S.b1', loop(
            'S.1',
            [['S.1.b', type, get('S.b0')], ['S.1.i', f64, lit(f64c, 0)]],
            if_(
                lt(get('S.1.i'), length(get('s'))),
                exact(u(31), get('S.1.i'), 'S.1.k', k => let_('S.1.pushed',
                    call(module, put, [get('S.1.b'), call('Containers', 'key', [get('s'), k]), call('Containers', 'item', [get('s'), k])]),
                    next('S.1', [['S.1.b', get('S.1.pushed')], ['S.1.i', add(get('S.1.i'), lit(f64c, 1))]]))),
                get('S.1.b'),
            ),
        ), seal(get('S.b1')))), module)

/** Whether the term `t` holds `x` at any depth. @type {(t: unknown, x: unknown) => boolean} */
const holds = (t, x) => structurallySame(t, x) || (t instanceof Array && t.some(y => holds(y, x)))

export const proof = {
    // An item by `push`, a spread by one `push_all`, sealed as an array.
    array: () => assertStructurallySame(arrayBuilt(arrayBuilderOf([]), 'S', [[false, get('a')], [true, get('s')]]), counted('begin_array', b =>
        let_('S.b0', call('Containers', 'push', [b, get('a')]),
            let_('S.b1', call('Containers', 'push_all', [get('S.b0'), get('s')]),
                cast(array, call('Containers', 'seal', [get('S.b1')]), 'array', x => x))))),
    // Where the module imports `Arrays`, the same parts onto an array of the IR heap, which needs no narrowing.
    irArray: () => assertStructurallySame(arrayBuilt(arrayBuilderOf([['Arrays', arraysIface]]), 'S', [[false, get('a')], [true, get('s')]]), counted('array_begin', b =>
        let_('S.b0', call('Arrays', 'array_push', [b, get('a')]),
            let_('S.b1', call('Arrays', 'array_append', [get('S.b0'), get('s')]),
                call('Arrays', 'array_seal', [get('S.b1')]))), 'Arrays')),
    // A named value as its property, a spread object key by key, sealed as an object.
    // `sealIn` binds the sealed array for its continuation: a narrowing of NaNVM's, a `let` of the IR heap's.
    sealIn: () => {
        assertStructurallySame(arrayBuilderOf([]).sealIn(get('b'), 'm', m => m),
            cast(array, call('Containers', 'seal', [get('b')]), 'm', m => m))
        assertStructurallySame(arrayBuilderOf([['Arrays', arraysIface]]).sealIn(get('b'), 'm', m => m),
            let_('m', call('Arrays', 'array_seal', [get('b')]), get('m')))
    },
    // The object of a named value `a` and a spread `s`, of either builder.
    object: () => {
        const parts = /** @type {const} */ ([[false, get('a')], [true, get('s')]])
        // A named value as its property, a spread object key by key, sealed as an object.
        assertStructurallySame(objectBuilt(objectBuilderOf([]), 'S', parts, ['x', '']),
            want('Containers', builder, 'begin_object', 'push_property', b => cast(object, call('Containers', 'seal', [b]), 'object', x => x)))
        // Where the module imports `Arrays`, onto an object of the IR heap, whose builder is the object, unnarrowed.
        assertStructurallySame(objectBuilt(objectBuilderOf([['Arrays', arraysIface]]), 'S', parts, ['x', '']),
            want('Arrays', object, 'object_begin', 'object_push', b => call('Arrays', 'object_seal', [b])))
        // A computed key: the term that holds it, where a name would be its literal.
        const keyed = objectBuilt(objectBuilderOf([['Arrays', arraysIface]]), 'S', [[false, get('a')]], [get('k')])
        assert(holds(keyed, ['get', 'k']) && !holds(keyed, lit(string, 'k')), 'the key is its term')
    },
}
