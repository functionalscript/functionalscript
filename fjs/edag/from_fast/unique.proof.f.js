/**
 * One count of bindings runs through a function's preparation.
 * @import { Function as FastFunction } from '../../js/ast/types.ts'
 */

import { assert, assertStructurallySame } from '../../asserts/module.f.js'
import { runFrom } from '../../js/ast/task/module.f.js'
import { after, collisions, declared } from '../../js/ast/unique/module.f.js'
import { _prepareFunction, fromFast } from './module.f.js'
import { _body, _evaluate, _id, _ref } from './proof.f.js'

export const proof = {
    // One count runs through a function's preparation: lifted returns, memo
    // cells, the owning invocation loop, completion packets and the resolved
    // root each number the bindings they make from the run's supply. The
    // function's own bindings are apart, so a collision would be a pass's;
    // every binding made is numbered from the start, and none twice.
    everyBindingIsItsOwn: () => {
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const loop = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const self = _id(0), n = _id(1), acc = _id(2), cell = _id(3), i = _id(4), out = _id(5), v = _id(6), f = _id(7)
        /** @type {FastFunction} */
        const fn = { target: owner, self, parameters: [n, acc], rest: null, captures: [], body: _body(['return', owner, ['array', [_ref(out), _ref(v)]]], [
            // read inside the loop: a memo cell
            ['define', cell, ['array', [_ref(acc)]], 'lazy'],
            // a return inside a value: lifted
            ['define', v, ['if', ['===', _ref(n), 7], _body(['return', owner, 'early']), _body(['yield', [2]])], 'required'],
            ['loop', { target: loop, parameters: [i], initial: [_ref(n)], results: [out], body: _body(['continue', loop, [['-', _ref(i), 1]]], [
                ['if', [], ['===', _ref(i), 0], _body(['break', loop, [_ref(cell)]]), _body(['yield', []])],
                // a self tail call across the loop: the owning invocation loop
                ['if', [], ['===', _ref(i), 5], _body(['return', owner, ['()', _ref(self), [3, ['+', _ref(acc), 1]]]]), _body(['yield', []])],
                // a return across the loop: a completion packet
                ['if', [], ['===', _ref(i), 9], _body(['return', owner, _ref(cell)]), _body(['yield', []])],
            ]) }],
        ]) }
        const own = declared(['function', fn]).map(binding => binding.index)
        assertStructurallySame(collisions(['function', fn]), [])
        const start = after(['function', fn])
        const [prepared, next] = runFrom(_prepareFunction(fn), start)
        assert(prepared !== fn)
        assertStructurallySame(collisions(['function', prepared]), [])
        const made = declared(['function', prepared]).map(binding => binding.index).filter(index => !own.includes(index))
        assert(made.length > 8, made)
        assert(made.every(index => index >= start && index < next), made)
        // the function evaluates as it reads: the loop's break, the lifted
        // return, the tail call and the return across the loop
        const calls = /** @type {const} */ ([[2, 10], [7, 0], [5, 1], [9, 4]])
        assertStructurallySame(_evaluate(fromFast(_body(['yield', [['array', calls.map(args => ['()', _ref(f), args])]]], [['define', f, ['function', fn], 'required']]))),
            [[[10], 2], 'early', [[2], 2], [4]])
    },
}
