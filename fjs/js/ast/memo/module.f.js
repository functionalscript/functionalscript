/**
 * Normalize shared lazy values and owning returns before helper lowering.
 * Private memo cells record readiness separately from their source payload.
 * Generated loops transport packets without changing a source loop's declared
 * input/result signature. Source functions and private initializer recipes
 * retain separate return owners; first-demand dispatch connects them.
 *
 * @module
 *
 * @import { BindingId, Block, Exit, Function as FastFunction, FunctionTarget, Loop, Operator, Statement, Value } from '../types.ts'
 * @import { List, Result as ListResult } from '../../../types/list/types.ts'
 * @import { MemoLayout } from './cells/types.ts'
 * @import { PersistentMap } from '../../../types/map/types.ts'
 * @import { _Block, _BlockTask, _Context, _Exit, _Loop, _Recipe, _Value, _ValueTask, _Values } from './private.ts'
 * @import { Task } from '../task/types.ts'
 */

import { concat, next } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { logicalChoice, mapOperator, operatorOperands } from '../module.f.js'
import { exitValues, freeBindings } from '../control/module.f.js'
import { _hasReturn, memoCells, recipeCells } from './cells/module.f.js'
import { bind, call, done, fresh, runFrom } from '../task/module.f.js'
import { _exposeOperandsTask, liftReturnsTask } from '../returns/module.f.js'
import { after } from '../unique/module.f.js'
import { generate } from '../../../types/array/generate/module.f.js'
import { assert, assertNotNullish } from '../../../asserts/module.f.js'
import { empty as emptyMap, fromEntries, mapEntries, mapGet, mapHas, mapSet } from '../../../types/map/module.f.js'
import { empty as emptySet, has as setHas } from '../../../types/set/module.f.js'
import { _isSelf } from '../invocation/module.f.js'
import { _tailPrefix, _tailRegion } from '../invocation/tail/module.f.js'

/**
 * Continue with `count` bindings the pass makes, each its own: numbered
 * from the run's supply, which starts after every binding of the tree the
 * pass was given.
 * @type {<T>(count: number, next: (ids: readonly BindingId[]) => Task<T>) => Task<T>}
 */
const bindings = (count, next) => bind(fresh(count), first => next(generate(count, index => first + index)))
/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]
/** A source binder shadows only this region's active aliases. @type {(aliases: PersistentMap<BindingId, number>, bindings: readonly BindingId[]) => PersistentMap<BindingId, number>} */
const withoutAliases = (aliases, bindings) => fromEntries(mapEntries(aliases).filter(([id]) => !bindings.includes(id)))
/** @type {(aliases: readonly BindingId[], bindings: readonly BindingId[]) => readonly BindingId[]} */
const withoutSelfAliases = (aliases, bindings) => aliases.filter(id => !bindings.includes(id))

/** Only lexical self aliases are rewritten in an otherwise deferred value. @type {MemoLayout} */
const selfOnlyPlan = { cells: [], definitions: emptyMap, loops: emptySet }

/** Replace one private cell, retaining every other lifetime's latest state. @type {(plan: MemoLayout, memo: BindingId, index: number, cell: Value) => Value} */
const withCell = (plan, memo, index, cell) => ['array', plan.cells.map((_, slot) => slot === index ? cell : ['.', ref(memo), slot])]
/** @type {(value: Value, context: _Context) => _Value} */
const plain = (value, context) => ({ statements: null, value, memo: context.memo, usesMemo: false })

/** A successful normal region returns its current memo vector to the caller. @type {(result: _Block) => Block} */
const memoResult = result => result.normal && result.block.exit[0] === 'yield'
    ? { ...result.block, exit: ['yield', [...result.block.exit[1], ref(result.memo)]] } : result.block

/** An operand's zero/many normal results are one array payload. @type {(result: _Block) => Block} */
const valueMemoResult = result => result.normal && result.block.exit[0] === 'yield'
    ? { ...result.block, exit: ['yield', [result.block.exit[1].length === 1 ? result.block.exit[1][0] : ['array', result.block.exit[1]], ref(result.memo)]] } : result.block

/** Establish eager operands before later demand prefixes. @type {(valueTask: _ValueTask, input: readonly Value[], context: _Context) => Task<_Values>} */
const valuesTask = (valueTask, input, context) => {
    /** @type {(index: number, values: List<_Value>, memo: BindingId) => Task<_Values>} */
    const each = (index, values, memo) => call(() => {
        if (index !== input.length) {
            return bind(valueTask(input[Number(index)], { ...context, memo }), value => each(index + 1, { first: value, tail: values }, value.memo))
        }
        const parts = toArray(values).toReversed()
        const lifted = parts.some(part => part.statements !== null)
        return bindings(lifted ? parts.length : 0, ids => {
            /** @type {List<Statement>} */
            let statements = null
            /** @type {List<Value>} */
            let stable = null
            for (let i = 0; i < parts.length; i += 1) {
                const part = parts[Number(i)]
                statements = concat(statements)(part.statements)
                if (lifted) {
                    const id = ids[Number(i)]
                    statements = concat(statements)([['define', id, part.value, 'required']])
                    stable = { first: ref(id), tail: stable }
                } else { stable = { first: part.value, tail: stable } }
            }
            return done({ statements, values: toArray(stable).toReversed(), memo, usesMemo: parts.some(part => part.usesMemo) })
        })
    })
    return each(0, null, context.memo)
}

/**
 * {@link recipeFunction} over its initializer, with its returns lifted
 * where the recipe completes, and the bindings it was given.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask, index: number, context: _Context, initializer: Value, initialized: BindingId, memo: BindingId, ownMemo: BindingId) => Task<FastFunction>}
 */
const recipeBody = (blockTask, valueTask, index, context, initializer, initialized, memo, ownMemo) => {
    const source = context.plan.cells[Number(index)]
    const owned = recipeCells(initializer, context.plan, context.aliases, context.completions ? context.sourceOwner : null)
    const localMemo = owned.localCount === 0 ? memo : ownMemo
    const target = /** @type {const} */ ({ kind: 'function', index: source.binding })
    const width = context.plan.cells.length
    const locals = owned.layout.cells.slice(width)
    return bindings(locals.length, localIds => {
        /** @type {readonly _Recipe[]} */
        const recipes = [...context.recipes, ...localIds.map(binding => ({ binding, width: owned.layout.cells.length }))]
        /** @type {readonly Statement[]} */
        const prefix = owned.localCount === 0 ? [] : [['define', localMemo, ['array', [
            ...context.plan.cells.map((_, slot) => /** @type {Value} */ (['.', ref(memo), slot])),
            ...locals.map(() => /** @type {Value} */ (['array', [false, undefined]])),
        ]], 'required']]
        /** @type {(statements: readonly Statement[], ready: BindingId) => Task<FastFunction>} */
        const finish = (statements, ready) => {
            const updated = withCell(context.plan, ready, index, ['array', [true, ref(initialized)]])
            const pair = /** @type {Value} */ (['array', [ref(initialized), updated]])
            const body = /** @type {Block} */ ({ statements: [...prefix, ...statements],
                exit: ['return', target, context.completions ? ['array', ['normal', pair]] : pair] })
            return done({ target, parameters: [memo], rest: null, self: null,
                captures: freeBindings(body, [memo]).map(id => ({ binding: id, value: ref(id) })), body })
        }
        /** @type {_Context} */
        const local = { ...context, plan: owned.layout, recipes, memo: localMemo, owners: null, operand: false,
            recipeOwner: context.completions ? target : null }
        if (context.completions) {
            assert(owned.value instanceof Array && owned.value[0] === 'block')
            return bind(blockTask(owned.value[1], local), recipe => finish(recipe.block.statements, recipe.memo))
        }
        return bind(valueTask(owned.value, local), recipe => finish(
            [...toArray(concat(recipe.statements)([['define', initialized, recipe.value, 'required']]))], recipe.memo))
    })
}

/**
 * Snapshot established prerequisites at the original lazy declaration. Fresh
 * getter-local cells extend only this invocation; the pair result trims them
 * while retaining updates to the parent layout.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask, index: number, context: _Context) => Task<FastFunction>}
 */
const recipeFunction = (blockTask, valueTask, index, context) => bindings(3, ([initialized, memo, ownMemo]) => {
    const source = context.plan.cells[Number(index)]
    /** @type {Task<Value>} */
    const lifted = context.completions ? bind(liftReturnsTask({
        statements: [['define', initialized, source.initializer, 'required']], exit: ['yield', [ref(initialized)]],
    }, assertNotNullish(context.sourceOwner)), block => done(/** @type {Value} */ (['block', block]))) : done(source.initializer)
    return bind(lifted, initializer => recipeBody(blockTask, valueTask, index, context, initializer, initialized, memo, ownMemo))
})

/** Forward abrupt recipe completions; only the source owner invokes its self. @type {(initialized: BindingId, context: _Context) => readonly Statement[]} */
const completionDispatch = (initialized, context) => {
    if (!context.completions) { return [] }
    const owner = assertNotNullish(context.recipeOwner ?? context.sourceOwner)
    /** @type {Value} */
    const payload = ['.', ref(initialized), 1]
    /** @type {Block} */
    const escaping = context.recipeOwner !== null || context.sourceSelf === null
        ? { statements: [], exit: ['return', owner, context.recipeOwner === null ? payload : ref(initialized)] }
        : { statements: [['if', [], ['===', ['.', ref(initialized), 0], 'tail'],
            { statements: [], exit: ['return', owner, ['()', ref(context.sourceSelf), [['...', payload]]]] },
            { statements: [], exit: ['return', owner, payload] },
        ]], exit: ['yield', []] }
    return [['if', [], [context.sourceSelf === null ? '===' : '!==', ['.', ref(initialized), 0], context.sourceSelf === null ? 'return' : 'normal'],
        escaping, { statements: [], exit: ['yield', []] },
    ]]
}

/**
 * First demand invokes the declaration's recipe; hits reuse its payload.
 * A narrower getter receives only its prefix and cannot replace caller-local
 * state. Its returned prefix rejoins the caller's original suffix.
 * @type {(index: number, context: _Context) => Task<_Value>}
 */
const demand = (index, context) => bindings(3, ([value, memo, initialized]) => {
    const cell = /** @type {Value} */ (['.', ref(context.memo), index])
    const recipe = context.recipes[Number(index)]
    const completed = /** @type {Value} */ (context.completions ? ['.', ref(initialized), 1] : ref(initialized))
    const sameWidth = recipe.width === context.plan.cells.length
    const input = /** @type {Value} */ (sameWidth ? ref(context.memo)
        : ['array', context.plan.cells.slice(0, recipe.width).map((_, slot) => ['.', ref(context.memo), slot])])
    const updated = /** @type {Value} */ (sameWidth ? ['.', completed, 1]
        : ['array', context.plan.cells.map((_, slot) => ['.', slot < recipe.width ? ['.', completed, 1] : ref(context.memo), slot])])
    const dispatch = completionDispatch(initialized, context)
    return done(/** @type {_Value} */ ({
        statements: [['if', [value, memo], ['.', cell, 0],
            { statements: [], exit: ['yield', [['.', cell, 1], ref(context.memo)]] },
            { statements: [['define', initialized, ['()', ref(recipe.binding), [input]], 'required'], ...dispatch],
                exit: ['yield', [['.', completed, 0], updated]] },
        ]],
        value: ref(value), memo, usesMemo: true,
    }))
})

/** @type {(operator: Operator<Value>) => boolean} */
const guarded = operator => operator[0] === '?.' || operator[0] === '?.()' || operator[0] === '.' && operator.length === 4
    || operator[0] === '()' && operator[1] instanceof Array && operator[1][0] === '.'
/** Objects sequence every entry; array and plain-call items need expansion. @type {(operator: Operator<Value>) => boolean} */
const itemSpreads = operator => operator[0] === 'array' ? operator[1].some(item => item instanceof Array && item[0] === '...')
    : operator[0] === '()' && operator[2].some(item => item instanceof Array && item[0] === '...')

/** Selected declaration/loop occurrences can be bound entirely inside an operand. @type {(source: Value, plan: MemoLayout) => boolean} */
const ownsMemo = (source, plan) => {
    /** @type {List<Value | Block>} */
    let pending = [source]
    while (true) {
        /** @type {ListResult<Value | Block>} */
        const item = next(pending)
        if (item === null) { return false }
        pending = item.tail
        const value = item.first
        if (value === null || typeof value !== 'object') { continue }
        if (!(value instanceof Array)) {
            if (value.exit[0] === 'loop' && setHas(value.exit[1])(plan.loops) || value.statements.some(statement => statement[0] === 'define' && mapHas(plan.definitions, statement)
                || statement[0] === 'loop' && setHas(statement[1])(plan.loops))) { return true }
            /** @type {readonly (Value | Block)[]} */
            const children = [...value.statements.flatMap(statement => statement[0] === 'define'
                ? statement[3] === 'required' ? [statement[2]] : []
                : statement[0] === 'loop' ? [...statement[1].initial, statement[1].body]
                    : statement[0] === 'block' ? [statement[2]] : [statement[2], statement[3], statement[4]]), ...exitValues(value.exit),
                ...value.exit[0] === 'loop' ? [value.exit[1].body] : []]
            pending = concat(children)(pending)
            continue
        }
        /** @type {readonly (Value | Block)[]} */
        const children = value[0] === 'function' ? value[1].captures.map(capture => capture.value)
            : value[0] === 'block' ? [value[1]] : value[0] === 'if' ? [value[1], value[2], value[3]]
                : value[0] === 'ref' ? [] : operatorOperands(value)
        pending = concat(children)(pending)
    }
}

/** @type {(test: _Value, then: _Block, otherwise: _Block, source: Value) => Task<_Value>} */
const conditionalValue = (test, then, otherwise, source) => {
    const usesMemo = test.usesMemo || then.usesMemo || otherwise.usesMemo
    if (then.normal && then.memo !== test.memo || otherwise.normal && otherwise.memo !== test.memo) {
        return bindings(2, ([value, memo]) => done(/** @type {_Value} */ ({
            statements: concat(test.statements)([['if', [value, memo], test.value, valueMemoResult(then), valueMemoResult(otherwise)]]), value: ref(value), memo, usesMemo })))
    }
    return done({ statements: test.statements, value: source, memo: test.memo, usesMemo })
}

/** Normalize demands inside values while preserving conditional evaluation. @type {(blockTask: _BlockTask) => _ValueTask} */
const valueTaskWith = blockTask => {
    /** @type {_ValueTask} */
    const valueTask = (source, context) => call(() => {
        if (source === null || typeof source !== 'object') { return done(plain(source, context)) }
        if (source[0] === 'ref') {
            if (_isSelf(source, context.selfAliases)) { return done(plain(ref(assertNotNullish(context.sourceSelf)), context)) }
            const index = mapGet(context.aliases, source[1])
            return index === undefined ? done(plain(source, context)) : demand(index, context)
        }
        if (source[0] === 'function') {
            return bind(valuesTask(valueTask, source[1].captures.map(capture => capture.value), context), values => {
                const items = assertNotNullish(entry(values, 'values'))
                if (items.every((value, i) => value === source[1].captures[Number(i)].value)) { return done({ ...plain(source, context), memo: values.memo, statements: values.statements, usesMemo: values.usesMemo }) }
                const fn = /** @type {FastFunction} */ ({ ...source[1], captures: source[1].captures.map((capture, i) => ({ binding: capture.binding, value: items[Number(i)] })) })
                return done({ statements: values.statements, value: ['function', fn], memo: values.memo, usesMemo: values.usesMemo })
            })
        }
        if (source[0] === 'block') {
            return bind(blockTask(source[1], { ...context, operand: true, owners: null }), result => {
                if (result.normal && result.memo !== context.memo) {
                    return bindings(2, ([value, memo]) => done(/** @type {_Value} */ ({
                        statements: [['block', [value, memo], valueMemoResult(result)]], value: ref(value), memo, usesMemo: result.usesMemo })))
                }
                return done(/** @type {_Value} */ ({ statements: null, value: result.block === source[1] ? source : ['block', result.block], memo: context.memo, usesMemo: result.usesMemo }))
            })
        }
        if (source[0] === 'if' || source[0] === '?:') {
            const then = source[0] === 'if' ? source[2] : /** @type {Block} */ ({ statements: [], exit: ['yield', [source[2]]] })
            const otherwise = source[0] === 'if' ? source[3] : /** @type {Block} */ ({ statements: [], exit: ['yield', [source[3]]] })
            return bind(valueTask(source[1], context), test =>
                bind(blockTask(then, { ...context, memo: test.memo, operand: true, owners: null }), a =>
                    bind(blockTask(otherwise, { ...context, memo: test.memo, operand: true, owners: null }), b => {
                        const original = test.value === source[1] && a.block === then && b.block === otherwise ? source : /** @type {Value} */ (['if', test.value, a.block, b.block])
                        return conditionalValue(test, a, b, original)
                    })))
        }
        if (source[0] === '&&' || source[0] === '||' || source[0] === '??') {
            const [tag, left, right] = source
            /** @type {Block} */
            const region = { statements: [], exit: ['yield', [right]] }
            return bind(valueTask(left, context), test =>
                bind(blockTask(region, { ...context, memo: test.memo, operand: true, owners: null }), selected => {
                    // a right operand that leaves the memo state as the left
                    // found it is the operator's own; one that changes it
                    // joins both states, as the conditional it selects with
                    if (selected.normal && selected.memo !== test.memo) {
                        return bindings(1, ([id]) => valueTask(['block', logicalChoice(tag, left, right, id)], context))
                    }
                    const unchanged = test.value === left && selected.block === region
                    const operand = selected.block.statements.length === 0 && selected.block.exit[0] === 'yield' && selected.block.exit[1].length === 1
                        ? selected.block.exit[1][0] : /** @type {Value} */ (['block', selected.block])
                    return done({ statements: test.statements, value: unchanged ? source : [tag, test.value, operand], memo: test.memo, usesMemo: test.usesMemo || selected.usesMemo })
                }))
        }
        if ((guarded(source) || source[0] === 'object' || itemSpreads(source))
            && (freeBindings({ statements: [], exit: ['yield', [source]] }).some(id => mapHas(context.aliases, id)) || ownsMemo(source, context.plan))) {
            return bindings(1, ([destination]) => bind(_exposeOperandsTask(source, destination, context.sourceOwner), value => {
                if (value.statement === null) { throw 'deferred completion requires an admitted operand region' }
                return valueTask(['block', { statements: [value.statement], exit: ['yield', [value.value]] }], context)
            }))
        }
        const operands = operatorOperands(source)
        return bind(valuesTask(valueTask, operands, context), values => {
            const items = assertNotNullish(entry(values, 'values'))
            const unchanged = items.every((value, i) => value === operands[Number(i)])
            return done({ statements: values.statements, value: unchanged ? source : mapOperator((_, index) => items[Number(index)])(source), memo: values.memo, usesMemo: values.usesMemo })
        })
    })
    return valueTask
}

/** Returned normal values belong to the source function, even inside a recipe. @type {(blockTask: _BlockTask, block: Block, context: _Context) => Task<_Block>} */
const returnedBlockTask = (blockTask, block, context) => blockTask(block.exit[0] === 'yield' && block.exit[1].length === 1
    ? { ...block, exit: ['return', assertNotNullish(context.sourceOwner), block.exit[1][0]] } : block, { ...context, operand: false })

/**
 * Keep an owning tail call outside the getter's invocation. The private packet
 * carries evaluated arguments, never a computed recursive result. Other getters
 * forward the packet until the original demand can make the owning return.
 * @type {(blockTask: _BlockTask, valueTask: _ValueTask, source: Value, context: _Context) => Task<_Exit>}
 */
const returnedValueTask = (blockTask, valueTask, source, context) => {
    /** @type {() => Task<_Exit>} */
    const visit = () => bind(fresh(_tailPrefix(source)), /** @type {(first: number) => Task<_Exit>} */ (first => {
        const region = _tailRegion(source, first)
        if (region.kind === 'block') {
            return bind(returnedBlockTask(blockTask, region.block, context), result => done({ statements: result.block.statements,
                exit: result.block.exit, memo: result.memo, normal: false, usesMemo: result.usesMemo }))
        }
        if (region.kind === 'if') {
            return bind(valueTask(region.test, context), test => bind(returnedBlockTask(blockTask, region.then, { ...context, memo: test.memo }), then =>
                bind(returnedBlockTask(blockTask, region.otherwise, { ...context, memo: test.memo }), otherwise => done({
                    statements: concat(test.statements)([['if', [], test.value, then.block, otherwise.block]]), exit: ['yield', []], memo: test.memo,
                    normal: false, usesMemo: test.usesMemo || then.usesMemo || otherwise.usesMemo,
                }))))
        }
        const value = region.value
        const tail = value instanceof Array && value[0] === '()' && _isSelf(value[1], context.selfAliases)
        /** @type {Value} */
        const input = tail ? ['array', value[2]] : value
        return bind(valuesTask(valueTask, [input], context), values => done({ statements: values.statements,
            exit: ['return', assertNotNullish(context.recipeOwner), ['array', [tail ? 'tail' : 'return', assertNotNullish(entry(values, 'values'))[0]]]],
            memo: values.memo, normal: false, usesMemo: values.usesMemo,
        }))
    }))
    return call(visit)
}

/** Replace one source loop by a private user-state/memo transport loop. @type {(blockTask: _BlockTask, valueTask: _ValueTask, loop: Loop, context: _Context, terminal?: boolean) => Task<_Loop>} */
const loopTask = (blockTask, valueTask, loop, context, terminal = false) => call(() => {
    if (!setHas(loop)(context.plan.loops)) {
        return bind(valuesTask(valueTask, loop.initial, context), initial => {
            const items = assertNotNullish(entry(initial, 'values'))
            /** @type {(body: Block) => Task<_Loop>} */
            const finish = body => {
                const mapped = body === loop.body && items.every((value, i) => value === loop.initial[Number(i)])
                    ? loop : { ...loop, initial: items, body }
                return done({
                    statements: terminal ? initial.statements : concat(initial.statements)([['loop', mapped]]),
                    exit: terminal ? ['loop', mapped] : null,
                    memo: initial.memo, usesMemo: initial.usesMemo, changed: mapped !== loop || initial.usesMemo,
                })
            }
            // Removed self aliases must be rewritten in every reached loop,
            // including bodies that need no memo transport of their own.
            return context.completions && context.recipeOwner !== null || context.selfAliases.length !== 0
                ? bind(blockTask(loop.body, { ...context, aliases: withoutAliases(context.aliases, loop.parameters), selfAliases: withoutSelfAliases(context.selfAliases, loop.parameters), memo: initial.memo, operand: false }), body => finish(body.block))
                : finish(loop.body)
        })
    }
    const target = /** @type {const} */ ({ kind: 'loop', index: loop.target.index })
    return bindings(4, ([state, memo, result, outputMemo]) => bind(valuesTask(valueTask, loop.initial, context), initial => {
        const items = assertNotNullish(entry(initial, 'values'))
        return bind(blockTask(loop.body, { ...context, aliases: withoutAliases(context.aliases, loop.parameters), selfAliases: withoutSelfAliases(context.selfAliases, loop.parameters), memo, owners: { first: { source: loop.target, target }, tail: context.owners }, operand: false }), body => {
            const internal = /** @type {Loop} */ ({
                ...loop, target, parameters: [state, memo], initial: [['array', items], ref(initial.memo)], results: terminal ? [] : [result, outputMemo],
                body: { statements: [
                    ...loop.parameters.map((id, i) => /** @type {Statement} */ (['define', id, ['.', ref(state), i], 'required'])),
                    ...body.block.statements,
                ], exit: body.block.exit },
            })
            return done({ statements: terminal ? initial.statements : concat(initial.statements)([
                ['loop', internal],
                ...loop.results.map((id, i) => /** @type {Statement} */ (['define', id, ['.', ref(result), i], 'required'])),
            ]), exit: terminal ? ['loop', internal] : null, memo: terminal ? initial.memo : outputMemo, usesMemo: true, changed: true })
        })
    }))
})

/** @type {(blockTask: _BlockTask, valueTask: _ValueTask, exit: Exit, context: _Context) => Task<_Exit>} */
const exitTask = (blockTask, valueTask, exit, context) => call(() => {
    if (exit[0] === 'loop') {
        return bind(loopTask(blockTask, valueTask, exit[1], context, true), loop => done({
            statements: loop.statements, exit: assertNotNullish(loop.exit), memo: loop.memo, normal: false, usesMemo: loop.usesMemo,
        }))
    }
    if (!context.lexicalOnly && context.operand && exit[0] !== 'yield' && exit[0] !== 'throw') { throw 'memo demands cannot transport nonlocal operand completions yet' }
    if (context.completions && context.recipeOwner !== null && context.sourceSelf !== null
        && exit[0] === 'return' && exit[1] === context.sourceOwner) { return returnedValueTask(blockTask, valueTask, exit[2], context) }
    const inputs = exitValues(exit)
    return bind(valuesTask(valueTask, inputs, context), values => {
        const items = assertNotNullish(entry(values, 'values'))
        /** @type {Exit} */
        let mapped = items.every((value, i) => value === inputs[Number(i)]) ? exit
            : exit[0] === 'yield' ? ['yield', items]
                : exit[0] === 'break' || exit[0] === 'continue' ? [exit[0], exit[1], items]
                    : exit[0] === 'throw' ? ['throw', items[0]] : ['return', exit[1], items[0]]
        if (context.completions && context.recipeOwner !== null && exit[0] === 'return') {
            mapped = ['return', context.recipeOwner, ['array', ['return', items[0]]]]
        } else if (exit[0] === 'break' || exit[0] === 'continue') {
            const owner = toArray(context.owners).find(owner => owner.source === exit[1])
            if (owner !== undefined) { mapped = [exit[0], owner.target, [['array', items], ref(values.memo)]] }
        }
        return done({ statements: values.statements, exit: mapped, memo: values.memo, normal: exit[0] === 'yield', usesMemo: values.usesMemo })
    })
})

/** Thread normal-path memo bindings through source statement regions. @type {(block: Block, context: _Context) => Task<_Block>} */
const blockTask = (block, context) => {
    const valueTask = valueTaskWith(blockTask)
    /** @type {(index: number, statements: List<Statement>, memo: BindingId, aliases: PersistentMap<BindingId, number>, selfAliases: readonly BindingId[], changed: boolean, usesMemo: boolean) => Task<_Block>} */
    const each = (index, statements, memo, aliases, selfAliases, changed, usesMemo) => call(() => {
        const current = /** @type {_Context} */ ({ ...context, memo, aliases, selfAliases })
        /** @type {(pieces: List<Statement>, nextMemo: BindingId, different: boolean, used: boolean, normal?: boolean, nextAliases?: PersistentMap<BindingId, number>, nextSelfAliases?: readonly BindingId[]) => Task<_Block>} */
        const resume = (pieces, nextMemo, different, used, normal = true, nextAliases = aliases, nextSelfAliases = selfAliases) => {
            const next = concat(statements)(pieces)
            return normal || context.lexicalOnly ? each(index + 1, next, nextMemo, nextAliases, nextSelfAliases, changed || different, usesMemo || used)
                : done({ block: { statements: toArray(next), exit: block.exit }, memo: nextMemo, normal: false, usesMemo: usesMemo || used })
        }
        if (index === block.statements.length) {
            return bind(exitTask(blockTask, valueTask, block.exit, current), exit => done({
                block: changed || exit.exit !== block.exit || exit.statements !== null ? { statements: toArray(concat(statements)(exit.statements)), exit: exit.exit } : block,
                memo: exit.memo, normal: exit.normal, usesMemo: usesMemo || exit.usesMemo,
            }))
        }
        const statement = block.statements[Number(index)]
        if (statement[0] === 'define') {
            const shadowed = withoutAliases(aliases, [statement[1]])
            const shadowedSelf = withoutSelfAliases(selfAliases, [statement[1]])
            if (!context.lexicalOnly && _isSelf(statement[2], selfAliases)) { return resume(null, memo, true, false, true, shadowed, [...shadowedSelf, statement[1]]) }
            if (statement[3] === 'lazy') {
                const selected = mapGet(context.plan.definitions, statement)
                if (selected !== undefined) {
                    const active = mapSet(shadowed, statement[1], selected)
                    if (context.plan.cells[Number(selected)].definition === statement) {
                        const local = context.plan.cells[Number(selected)].iterationLocal
                        return bindings(local ? 1 : 0, ([nextMemo = memo]) => {
                            /** @type {readonly Statement[]} */
                            const reset = local ? [['define', nextMemo, withCell(context.plan, memo, selected, ['array', [false, undefined]]), 'required']] : []
                            return bind(recipeFunction(blockTask, valueTask, selected, current), fn => resume(
                                [...reset, ['define', context.recipes[Number(selected)].binding, ['function', fn], 'required']], nextMemo, true, local, true, active, shadowedSelf))
                        })
                    }
                    return resume(null, memo, true, false, true, active, shadowedSelf)
                }
                const initializer = statement[2]
                const root = initializer instanceof Array && initializer[0] === 'ref' ? mapGet(aliases, initializer[1]) : undefined
                if (root !== undefined) { return resume(null, memo, true, false, true, mapSet(shadowed, statement[1], root), shadowedSelf) }
                if (selfAliases.length === 0) { return resume([statement], memo, false, false, true, shadowed, shadowedSelf) }
                // Preserve first-demand evaluation while replacing references
                // to aliases whose declarations have been removed. An empty
                // memo plan exposes no demands, recipes or evaluation prefix.
                return bind(valueTask(initializer, { ...current, plan: selfOnlyPlan, aliases: emptyMap, owners: null,
                    completions: false, recipeOwner: null }), value => {
                    assert(value.statements === null)
                    return resume([['define', statement[1], value.value, 'lazy']], memo, value.value !== initializer,
                        false, true, shadowed, shadowedSelf)
                })
            }
            return bind(valueTask(statement[2], current), value => resume(concat(value.statements)([
                value.value === statement[2] ? statement : ['define', statement[1], value.value, statement[3]],
            ]), value.memo, value.value !== statement[2] || value.statements !== null, value.usesMemo, true, shadowed, shadowedSelf))
        }
        if (statement[0] === 'loop') {
            return bind(loopTask(blockTask, valueTask, statement[1], current), loop => resume(loop.statements, loop.memo,
                loop.changed, loop.usesMemo, true, withoutAliases(aliases, statement[1].results), withoutSelfAliases(selfAliases, statement[1].results)))
        }
        if (statement[0] === 'block') {
            return bind(blockTask(statement[2], current), result => {
                if (result.normal && result.memo !== memo) {
                    return bindings(1, ([nextMemo]) => resume([['block', [...statement[1], nextMemo], memoResult(result)]], nextMemo, true, result.usesMemo,
                        true, withoutAliases(aliases, statement[1]), withoutSelfAliases(selfAliases, statement[1])))
                }
                return resume([result.block === statement[2] ? statement : ['block', statement[1], result.block]], memo,
                    result.block !== statement[2], result.usesMemo, result.normal, withoutAliases(aliases, statement[1]), withoutSelfAliases(selfAliases, statement[1]))
            })
        }
        return bind(valueTask(statement[2], current), test =>
            bind(blockTask(statement[3], { ...current, memo: test.memo }), then =>
                bind(blockTask(statement[4], { ...current, memo: test.memo }), otherwise => {
                    const threaded = then.normal && then.memo !== test.memo || otherwise.normal && otherwise.memo !== test.memo
                    return bindings(threaded ? 1 : 0, ([nextMemo = test.memo]) => {
                        const mapped = /** @type {Statement} */ (threaded
                            ? ['if', [...statement[1], nextMemo], test.value, memoResult(then), memoResult(otherwise)]
                            : test.value === statement[2] && then.block === statement[3] && otherwise.block === statement[4] ? statement
                                : ['if', statement[1], test.value, then.block, otherwise.block])
                        return resume(concat(test.statements)([mapped]), nextMemo, mapped !== statement || test.statements !== null,
                            test.usesMemo || then.usesMemo || otherwise.usesMemo, then.normal || otherwise.normal, withoutAliases(aliases, statement[1]), withoutSelfAliases(selfAliases, statement[1]))
                    })
                })))
    })
    return each(0, null, context.memo, context.aliases, context.selfAliases, false, false)
}

/**
 * Give the implicit self one unshadowed binding before physical preparation.
 * The empty-plan walk only renames free reads of the old self. Definitions,
 * deferred evaluation, transfers and ordinary nested function bodies retain
 * their syntax; capture values still evaluate in the constructing scope.
 * The bindings made are numbered from `next`, or after the function's own
 * where those reach further: the function, and the first number not taken.
 * @type {(fn: FastFunction, next: number) => readonly [FastFunction, number]}
 */
export const _freshSelfFrom = (fn, next) => {
    const original = fn.self
    if (original === null) { return [fn, next] }
    return runFrom(bindings(2, ([self, memo]) => {
        /** @type {_Context} */
        const context = { plan: selfOnlyPlan, aliases: emptyMap, selfAliases: [original], sourceSelf: self,
            recipes: [], memo, owners: null, operand: false, sourceOwner: fn.target, recipeOwner: null,
            completions: false, lexicalOnly: true }
        return bind(blockTask(fn.body, context), body => done(/** @type {FastFunction} */ ({ ...fn, self, body: body.block })))
    }), Math.max(next, after(['function', fn])))
}

/** {@link _freshSelfFrom} in a run of its own, after the function's bindings. @type {(fn: FastFunction) => FastFunction} */
export const _freshSelf = fn => _freshSelfFrom(fn, 0)[0]

/**
 * Normalize local lazy values crossing a helper or returning at first demand.
 * The original block identity is returned when no such cells exist. Generated
 * required cells make repeated normalization a no-op. External lazy bindings
 * have no available recipe and remain explicit admission boundaries. Only a
 * source function supplies the owner for returns across statement helpers.
 * The bindings made are numbered from the supply of the caller's run.
 * @type {(root: Block, externalLazyIds: readonly BindingId[], functionTarget: FunctionTarget | null, returnsOnly: boolean, sourceSelf: BindingId | null) => Task<Block>}
 */
const normalizeTask = (root, externalLazyIds, functionTarget, returnsOnly, sourceSelf) => {
    const plan = memoCells(root, externalLazyIds, functionTarget, returnsOnly)
    if (plan === null) { return done(root) }
    const completions = functionTarget !== null && plan.cells.some(cell => _hasReturn(cell.initializer, functionTarget))
    // Alias declarations expose their original self read to the common free-
    // binding analysis. Actual tail matching still uses lexical alias snapshots.
    const originalSelf = completions && sourceSelf !== null && freeBindings(plan.block).includes(sourceSelf) ? sourceSelf : null
    const width = plan.cells.length
    // the memo, a recipe for each cell, and the self's alias where it has one
    return bindings(width + 2, ([memo, ownSelf, ...recipeIds]) => {
        const recipes = recipeIds.map(binding => ({ binding, width }))
        const self = originalSelf === null ? null : ownSelf
        const context = /** @type {_Context} */ ({ plan, aliases: emptyMap, selfAliases: self === null ? [] : [self, assertNotNullish(originalSelf)], sourceSelf: self, recipes, memo, owners: null, operand: false,
            sourceOwner: functionTarget, recipeOwner: null, completions })
        return bind(blockTask(plan.block, context), result => {
            const initializer = /** @type {Value} */ (['array', plan.cells.map(() => ['array', [false, undefined]])])
            /** @type {readonly Statement[]} */
            const selfSnapshot = self === null ? [] : [['define', self, ref(assertNotNullish(originalSelf)), 'lazy']]
            return done(/** @type {Block} */ ({ statements: [
                // A lexical alias retains the owning function even where a nested
                // declaration or loop parameter reuses its original binding identity.
                ...selfSnapshot,
                ['define', memo, initializer, 'required'], ...result.block.statements,
            ], exit: result.block.exit }))
        })
    })
}

/**
 * {@link normalizeTask} in a run of its own, which starts after the tree's
 * bindings and those it is told of that it may not read.
 * @type {(root: Block, externalLazyIds: readonly BindingId[], functionTarget: FunctionTarget | null, returnsOnly: boolean, sourceSelf: BindingId | null) => Block}
 */
const normalize = (root, externalLazyIds, functionTarget, returnsOnly, sourceSelf) => {
    const given = [...externalLazyIds, ...(sourceSelf === null ? [] : [sourceSelf])]
    return runFrom(normalizeTask(root, externalLazyIds, functionTarget, returnsOnly, sourceSelf),
        given.reduce((next, id) => Math.max(next, id + 1), after(['block', root])))[0]
}

/**
 * {@link normalizeMemo} as a task of the caller's run: the bindings made are
 * numbered from the run's supply, so a pass that normalizes several blocks
 * shares one count between them.
 * @type {(root: Block, externalLazyIds?: readonly BindingId[], functionTarget?: FunctionTarget | null, sourceSelf?: BindingId | null) => Task<Block>}
 */
export const normalizeMemoTask = (root, externalLazyIds = [], functionTarget = null, sourceSelf = null) => normalizeTask(root, externalLazyIds, functionTarget, false, sourceSelf)

/** @type {(root: Block, externalLazyIds?: readonly BindingId[], functionTarget?: FunctionTarget | null, sourceSelf?: BindingId | null) => Block} */
export const normalizeMemo = (root, externalLazyIds = [], functionTarget = null, sourceSelf = null) => normalize(root, externalLazyIds, functionTarget, false, sourceSelf)

/**
 * Preserve existing physical memo programs while sharing deferred return
 * transport. Lifting the returns and normalizing are one run, numbered from
 * `next`, or after the block's bindings and the self where those reach
 * further: the block, and the first number not taken.
 * @type {(root: Block, functionTarget: FunctionTarget, sourceSelf: BindingId | null, next: number) => readonly [Block, number]}
 */
export const normalizeLazyReturnsFrom = (root, functionTarget, sourceSelf, next) => memoCells(root, [], functionTarget, true) === null
    ? [root, next]
    : runFrom(bind(liftReturnsTask(root, functionTarget), lifted => normalizeTask(lifted, [], functionTarget, true, sourceSelf)),
        Math.max(next, after(['block', root]), sourceSelf === null ? 0 : sourceSelf + 1))

/** {@link normalizeLazyReturnsFrom} in a run of its own. @type {(root: Block, functionTarget: FunctionTarget, sourceSelf?: BindingId | null) => Block} */
export const normalizeLazyReturns = (root, functionTarget, sourceSelf = null) => normalizeLazyReturnsFrom(root, functionTarget, sourceSelf, 0)[0]
