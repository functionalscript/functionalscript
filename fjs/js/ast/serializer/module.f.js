/**
 * Prepared FAST to JavaScript. Placement, memo lifetimes, loop state and
 * simultaneous transfers have already been chosen by the common passes.
 * Source mode consumes the source-admitted subset; runtime mode also renders
 * arbitrary evaluated captures and memo definitions.
 * This module supplies syntax and lexical names only.
 *
 * @module
 * @import { BindingId, Item, Key, LoopTarget, Operator, Step } from '../types.ts'
 * @import { Block, Function as PreparedFunction, Statement, Value } from '../prepare/types.ts'
 * @import { List, NonEmpty } from '../../../types/list/types.ts'
 * @import { _Context as Context, _Spelling as Spelling, _ScanTask as ScanTask, _Scan as Scan, _ExpressionTask as ExpressionTask, _Expression as Expression, _BlockText as BlockText, _Lazy as Lazy } from './private.ts'
 */

import { isSpread, mapOperator, operatorOperands, tryFoldSource, tryFoldSourceWith } from '../module.f.js'
import { isIdentifier } from '../../../js/identifier/module.f.js'
import { leafSerialize, leafText } from '../../../media/datajs/serializer/module.f.js'
import { next, reverse } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { identity } from '../../../types/function/module.f.js'
import { tagged, untagged } from '../../../text/marked/module.f.js'
import { _name as symbol, _binding as declaration, _resolveText as resolve } from './names/module.f.js'
import { _helperChunks, _helperText } from './intrinsic/module.f.js'
import { _memberPresentChunks, _memberPresentText } from './member_present/module.f.js'
import { isFunctionGroup } from '../../../edag/group/module.f.js'
import { isHelper } from '../../../edag/module.f.js'
import { eagerLayers, prefixLayer } from '../../../compiler/ast/module.f.js'
import { maxLength } from '../../../types/function/length/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { fromValues as setFromValues, size as setSize, values as setValues } from '../../../types/set/module.f.js'
import { empty as noCounts, mapGet, mapSet } from '../../../types/map/module.f.js'

/** @type {(chunks: readonly import('../../../text/marked/types.ts').Chunk[]) => string} */
const taggedChunks = chunks => chunks.map(chunk => typeof chunk === 'string'
    ? chunk : tagged(/** @type {import('../../../text/marked/types.ts').TokenKind} */ (chunk[1]))(chunk[0])).join('')

/** @type {Spelling} */
const markedSpelling = {
    keyword: tagged('keyword'),
    tryFold: () => tryFoldSourceWith(tagged('keyword'), tagged('number')),
    primitive: value => taggedChunks(toArray(leafSerialize(value))),
    helper: id => path => taggedChunks(_helperChunks(id)(path)),
    memberPresent: path => taggedChunks(_memberPresentChunks(path)),
    visible: untagged,
}

/** @type {Spelling} */
const plainSpelling = {
    keyword: identity, primitive: leafText, tryFold: () => tryFoldSource,
    helper: _helperText, memberPresent: _memberPresentText, visible: identity,
}

/** Syntax identities collected with an explicit immutable work stack. @type {(input: readonly ScanTask[]) => Scan} */
const scan = input => {
    /** @type {List<ScanTask>} */
    let pending = input
    /** @type {List<Value>} */
    let values = null
    /** @type {List<LoopTarget>} */
    let loops = null
    /** @type {List<BindingId>} */
    let bindings = null
    while (true) {
        /** @type {NonEmpty<ScanTask> | null} */
        const item = next(pending)
        if (item === null) { break }
        const task = item.first
        /** @type {readonly ScanTask[]} */
        let children = []
        /** @type {readonly BindingId[]} */
        let ids = []
        if (task[0] === 'value') {
            const value = task[1]
            if (value instanceof Array) {
                values = { first: value, tail: values }
                if (value[0] === 'ref' || value[0] === 'demand') { ids = [value[1]] }
                else if (value[0] === 'function') { children = [['function', value[1]]] }
                else if (value[0] === 'block') { children = [['block', value[1]]] }
                else if (value[0] === 'if') { children = [['value', value[1]], ['block', value[2]], ['block', value[3]]] }
                else { children = operatorOperands(/** @type {Operator<Value>} */ (value)).map(child => ['value', child]) }
            }
        } else if (task[0] === 'function') {
            const fn = task[1]
            ids = [...fn.parameters, ...fn.rest === null ? [] : [fn.rest], ...fn.self === null ? [] : [fn.self], ...fn.captures.map(capture => capture.binding)]
            children = [...fn.captures.map(capture => /** @type {ScanTask} */ (['value', capture.value])), ['block', fn.body]]
        } else if (task[0] === 'block') {
            const block = task[1]
            const exit = block.exit
            const statements = exit[0] === 'loop' ? [...block.statements, exit] : block.statements
            children = [...statements.map(/** @returns {ScanTask} */ statement => ['statement', statement]),
                ...exit[0] === 'yield' ? exit[1].map(value => /** @type {ScanTask} */ (['value', value]))
                    : exit[0] === 'return' ? [/** @type {ScanTask} */ (['value', exit[2]])]
                        : exit[0] === 'throw' ? [/** @type {ScanTask} */ (['value', exit[1]])] : []]
        } else {
            const statement = task[1]
            switch (statement[0]) {
                case 'define': case 'slot': case 'write': { ids = [statement[1]]; children = [['value', statement[2]]]; break }
                case 'memo': { ids = [statement[1].binding, statement[1].valueSlot, statement[1].doneSlot]; children = [['block', statement[1].initializer]]; break }
                case 'block': { children = [['block', statement[1]]]; break }
                case 'if': { children = [['value', statement[1]], ['block', statement[2]], ['block', statement[3]]]; break }
                case 'loop': { loops = { first: statement[1], tail: loops }; children = [['block', statement[2]]]; break }
                case 'for-of': {
                    loops = { first: statement[1].target, tail: loops }
                    ids = [statement[1].item]
                    children = [['value', statement[1].source], ['block', statement[1].body]]
                    break
                }
                case 'while': {
                    const loop = statement[1]
                    loops = { first: loop.target, tail: loops }
                    ids = [loop.slot, loop.result]
                    children = [['value', loop.initial], ['value', loop.condition], ['block', loop.body]]
                    break
                }
            }
        }
        for (const first of ids) { bindings = { first, tail: bindings } }
        pending = { head: children, tail: item.tail }
    }
    return { values: toArray(reverse(values)), loops: toArray(reverse(loops)), bindings: toArray(reverse(bindings)) }
}

/**
 * Source resolution uses lexical references to recognize a group. A reference
 * in dead code can disappear from the EDAG. Restore only missing links of a
 * cycle, each as an unused const read that disappears when read back.
 * The read of each link is a binding of its own, numbered from `next`.
 * @type {(functions: readonly PreparedFunction[], next: number) => Context['sourceLinks']}
 */
const sourceGroupLinks = (functions, next) => {
    const groups = setValues(setFromValues(functions.flatMap(fn => fn.group === undefined ? [] : [fn.group])))
    return groups.flatMap(group => {
        // Each occurrence of the group declares all members in order.
        const members = functions.filter(fn => fn.group === group).map((fn, index) => ({ fn, from: index % group.length }))
        const edges = members.flatMap(({ fn, from }) => fn.captures.flatMap(({ value }) => {
            // Group construction establishes every frame slot before the
            // consecutive member definitions. Each capture names a slot or a peer.
            const to = group.indexOf(/** @type {readonly ['ref', BindingId]} */ (value)[1])
            return to < 0 ? [] : [{ from, to }]
        }))
        if (isFunctionGroup(0, group.length - 1, edges)) { return [] }
        return members.flatMap(({ fn, from }) => {
            const to = (from + 1) % group.length
            return edges.some(edge => edge.from === from && edge.to === to) ? []
                : [/** @type {const} */ ([fn, group[Number(to)]])]
        })
    }).map(([fn, to], index) => [fn, to, next + index])
}

/** Allocate presentation-only capture aliases before rendering any scope, numbered after every binding given: each as often as it is named. @type {(spelling: Spelling, syntax: Scan, runtime: boolean, external: boolean) => Context} */
const contextFor = (spelling, syntax, runtime, external) => {
    const ids = syntax.bindings
    const functions = setValues(setFromValues(assertNotNullish(entry(syntax, 'values')).flatMap(value => value instanceof Array && value[0] === 'function' ? [value[1]] : [])))
    // where each function's aliases start, and after the last where the links do
    const starts = functions.reduce((/** @type {readonly number[]} */ starts, fn) => [...starts, starts[Number(starts.length - 1)] + fn.captures.length],
        [ids.reduce((next, id) => Math.max(next, id + 1), 0)])
    const captureAliases = functions.map((fn, i) => /** @type {const} */ ([fn, fn.captures.map((_, index) => starts[Number(i)] + index)]))
    const sourceLinks = runtime ? [] : sourceGroupLinks(functions, starts[Number(functions.length)])
    return {
        ids: setValues(setFromValues([...ids, ...captureAliases.flatMap(([, bindings]) => bindings), ...sourceLinks.map(([, , binding]) => binding)])),
        named: ids.reduce((/** @type {Context['named']} */ named, id) => mapSet(named, id, (mapGet(named, id) ?? 0) + 1), noCounts),
        ...syntax, spelling, captureAliases, sourceLinks, runtime, aliases: [], binding: null, external,
    }
}

/** @type {(context: Context, fn: PreparedFunction) => readonly BindingId[]} */
const captureLocals = (context, fn) => assertNotNullish(context.captureAliases.find(([owner]) => owner === fn))[1]

/** @type {(context: Context, id: BindingId) => string} */
const name = (context, id) => {
    let current = id
    let alias = context.aliases.find(([from]) => from === id)
    while (alias !== undefined) {
        current = alias[1]
        const resolved = current
        alias = context.aliases.find(([from]) => from === resolved)
    }
    return symbol(`fast${context.ids.indexOf(current)}`)
}

/** @type {(context: Context, id: BindingId) => string} */
const declared = (context, id) => declaration(name(context, id))

/**
 * The writer's level of each binary operator of `compiler/ast`'s
 * `eagerLayers`, the grammar's own ladder: the loosest layer, `|`, at `5`,
 * above `?:` and the lazy operators, and each tighter layer one more, so an
 * operator moved between layers moves in the writer too.
 *
 * @type {readonly (readonly [string, number])[]}
 */
const binaryLevels = eagerLayers.flatMap((layer, i) =>
    Object.entries(layer).map(([, tag]) => /** @type {const} */ ([tag, 4 + eagerLayers.length - i])))

/** The prefix operators' tags, as `compiler/ast`'s `prefixLayer` states them. @type {readonly string[]} */
const prefixTags = Object.entries(prefixLayer).map(([, tag]) => tag)

/** A result block requiring no statements has the syntax of its value. @type {(value: Value) => Value} */
const syntaxValue = value => {
    let current = value
    while (current instanceof Array && current[0] === 'block' && current[1].statements.length === 0 && current[1].exit[0] === 'yield') { current = current[1].exit[1][0] }
    return current
}

/** The value a callee's syntax is: its own behind result blocks and the parentheses of a comma of one. @type {(value: Value) => Value} */
const calleeValue = input => {
    let value = syntaxValue(input)
    while (value instanceof Array && value[0] === ',' && value[1].length === 1) { value = syntaxValue(value[1][0]) }
    return value
}

/** Final result regions share the containing lexical region. @type {(input: Block) => Block} */
const flatten = input => {
    let block = input
    /** @type {List<Statement>} */
    let before = null
    const target = input.exit[0] === 'return' ? input.exit[1] : null
    while (true) {
        const exit = block.exit
        const value = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : exit[0] === 'return' ? exit[2] : undefined
        if (!(value instanceof Array) || value[0] !== 'block') {
            return { statements: toArray({ head: before, tail: block.statements }), exit: target !== null && exit[0] === 'yield' ? ['return', target, exit[1][0]] : exit }
        }
        before = { head: before, tail: block.statements }
        block = value[1]
    }
}

/**
 * The call a block is where it defines one value and answers the call of
 * it, `const f = g(a); return f(b)`, and nothing else names the value:
 * `g(a)(b)`. The callee is evaluated before the arguments either way, so
 * the order is the block's, and the block needs no function made to hold
 * its one statement. `null` for every other block, and for two functions:
 * one retaining self, which is written under the name its definition
 * declares, and one of no parameters called with no arguments, `(()=>x)()`,
 * which is how a block is written and what the text would read back as.
 *
 * @type {(block: Block) => Value | null}
 */
const calledOnce = ({ statements, exit }) => {
    if (statements.length !== 1 || exit[0] !== 'yield' || exit[1].length !== 1) { return null }
    const [statement] = statements
    const [result] = exit[1]
    if (statement[0] !== 'define' || !(result instanceof Array) || result[0] !== '()') { return null }
    const [, binding, value] = statement
    const [, callee, items] = result
    if (!(callee instanceof Array) || callee[0] !== 'ref' || callee[1] !== binding) { return null }
    const defined = calleeValue(value)
    if (defined instanceof Array && defined[0] === 'function') {
        const { self, parameters, rest } = defined[1]
        if (self !== null || parameters.length === 0 && rest === null && items.length === 0) { return null }
    }
    // every binding the value and the arguments name, a capture of a nested
    // function and a demand included; more than a read only keeps the block
    return scan([['value', value], ['value', ['array', items]]]).bindings.includes(binding) ? null : ['()', value, items]
}

/** The binding a value is a read of. A demand is a call, and no read. @type {(value: Value) => readonly [BindingId] | null} */
const read = input => {
    const value = syntaxValue(input)
    return value instanceof Array && value[0] === 'ref' ? [value[1]] : null
}

/** The one value a block does nothing but yield. @type {(block: Block) => readonly [Value] | null} */
const only = input => {
    const { statements, exit } = flatten(input)
    return statements.length === 0 && exit[0] === 'yield' && exit[1].length === 1 ? [exit[1][0]] : null
}

/** Whether a block does nothing but answer a binding. @type {(block: Block, binding: BindingId) => boolean} */
const answers = (block, binding) => {
    const value = only(block)
    return value !== null && read(value[0])?.[0] === binding
}

/**
 * The binding a test asks of whether it is `null` or `undefined`, in the
 * one shape `??` is lowered to: `t === null ? true : t === undefined`.
 *
 * @type {(test: Value) => readonly [BindingId] | null}
 */
const nullish = input => {
    const test = syntaxValue(input)
    if (!(test instanceof Array) || test[0] !== 'if') { return null }
    const [, first, then, otherwise] = test
    const second = only(otherwise)
    const [a, b] = [syntaxValue(first), second === null ? null : syntaxValue(second[0])]
    if (!(a instanceof Array) || a[0] !== '===' || a[2] !== null || !(b instanceof Array) || b[0] !== '===' || b[2] !== undefined) { return null }
    const binding = read(a[1])
    return binding !== null && only(then)?.[0] === true && read(b[1])?.[0] === binding[0] ? binding : null
}

/**
 * The lazy operator a choice on a name is: `t ? t : b` is `t || b`,
 * `t ? b : t` is `t && b`, and `(t === null ? true : t === undefined) ? b : t`
 * is `t ?? b`. Each reads the one binding, so the operator, which reads it
 * once, means the same. Two expressions that are alike are no name:
 * `f() ? f() : b` calls twice.
 *
 * @type {(value: Extract<Value, readonly ['if', unknown, unknown, unknown]>) => readonly [BindingId, Lazy] | null}
 */
const lazyIf = ([, test, then, otherwise]) => {
    const name = read(test)
    if (name !== null) {
        const [binding] = name
        return answers(then, binding) ? [binding, ['||', test, ['block', otherwise]]]
            : answers(otherwise, binding) ? [binding, ['&&', test, ['block', then]]] : null
    }
    const binding = nullish(test)
    return binding !== null && answers(otherwise, binding[0]) ? [binding[0], ['??', ['ref', binding[0]], ['block', then]]] : null
}

/**
 * A lazy operator as a value. Prepared FAST has none: the writer makes one
 * for the text alone, and only its own functions meet it.
 *
 * @type {(lazy: Lazy) => Value}
 */
const lazyValue = lazy => /** @type {Value} */ (/** @type {unknown} */ (lazy))

/** The lazy operator a value is, where the writer made it one. @type {(value: Extract<Value, readonly unknown[]>) => Lazy | null} */
const lazyOperator = value => {
    /** @type {string} */
    const tag = value[0]
    return tag === '||' || tag === '&&' || tag === '??' ? /** @type {Lazy} */ (/** @type {unknown} */ (value)) : null
}

/** Whether evaluating a value does nothing: a leaf, a built-in, or a read of a name. @type {(value: Value) => boolean} */
const inert = input => {
    const value = syntaxValue(input)
    return !(value instanceof Array) || value[0] === 'ref' || value.length === 1
}

/**
 * Which operand an operator evaluates first, past the leaves and names
 * that nothing happens at: the first item of an array or of a call of a
 * name that is no spread, the first value of an object under a literal
 * key, the right operand of a binary operator whose left is one, and the
 * first operand of every other operator. `-1` where there is none. A
 * member is read, and a spread iterated, before what follows it, so
 * nothing is first past either.
 *
 * @type {(operator: Operator<Value>) => number}
 */
const first = operator => {
    const operands = operatorOperands(operator)
    const items = operator[0] === 'array' ? operator[1] : operator[0] === '()' && inert(operator[1]) ? operator[2] : null
    if (items !== null) {
        const index = items.findIndex(item => isSpread(item) || !inert(item))
        return index < 0 || isSpread(items[Number(index)]) ? -1 : operands.length - items.length + index
    }
    if (operator[0] === 'object') {
        const index = operator[1].findIndex(entry => entry[0] === '...' || typeof entry[1] !== 'string' || !inert(entry[2]))
        const entry = operator[1][Number(index)]
        return index < 0 || entry[0] === '...' || typeof entry[1] !== 'string' ? -1 : 2 * index + 1
    }
    return operands.length === 2 && binaryLevels.some(([tag]) => tag === operator[0]) && inert(operands[0]) ? 1 : operands.length === 0 ? -1 : 0
}

/**
 * The choice on a binding that a value evaluates before anything else,
 * as a lazy operator, and the way to it: each operator on it with the
 * index of the operand it is in. A definition of the binding right before
 * the value is then evaluated where the choice tests it.
 *
 * @type {(binding: BindingId, value: Value) => readonly [Lazy, List<readonly [Extract<Value, readonly unknown[]>, number]>] | null}
 */
const lazyIn = (binding, input) => {
    /** @type {List<readonly [Extract<Value, readonly unknown[]>, number]>} */
    let path = null
    let value = syntaxValue(input)
    while (true) {
        if (!(value instanceof Array) || ['ref', 'demand', 'function', 'block', 'memberPresent'].includes(value[0])) { return null }
        if (value[0] === 'if') {
            const lazy = lazyIf(value)
            if (lazy !== null) { return lazy[0] === binding ? [lazy[1], path] : null }
            path = { first: [value, 0], tail: path }
            value = syntaxValue(value[1])
            continue
        }
        const operator = /** @type {Operator<Value>} */ (value)
        const index = first(operator)
        if (index < 0) { return null }
        path = { first: [value, index], tail: path }
        value = syntaxValue(operatorOperands(operator)[Number(index)])
    }
}

/** A value with the operand at the end of a way into it replaced. @type {(path: List<readonly [Extract<Value, readonly unknown[]>, number]>, value: Value) => Value} */
const replaced = (path, value) => {
    let result = value
    let rest = next(path)
    while (rest !== null) {
        const [parent, index] = rest.first
        const operand = result
        result = parent[0] === 'if' ? ['if', operand, parent[2], parent[3]]
            : mapOperator((/** @type {Value} */ child, at) => at === index ? operand : child)(/** @type {Operator<Value>} */ (parent))
        rest = next(rest.tail)
    }
    return result
}

/** The value a block's exit answers, where it answers one. @type {(exit: Block['exit']) => Value} */
const answer = exit => exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : exit[0] === 'return' ? exit[2] : exit[0] === 'throw' ? exit[1] : undefined

/**
 * A flat block with each lazy operator on a definition written as one. A
 * definition named only by itself and by the choice on it, which the next
 * definition or the block's answer evaluates before anything else, is that
 * choice's left operand: `const t = a; return t ? t : b` is `return a || b`,
 * and `const t = a; return [t ? t : b]` is `return [a || b]`. The definition
 * is evaluated where the choice tests it either way, and nothing else reads
 * it: `||` and `&&` name it three times, `??` four. A function keeps its
 * definition, whose name it is written under. How often a binding is named
 * is the context's count over everything written, which is the block's
 * own: no other block can name it.
 *
 * `kept` for a block whose answer is a `return` statement: a choice that is
 * the whole answer there, whose other block it refuses, is written as an
 * `if` statement, which needs the definition.
 *
 * @type {(context: Context, block: Block, kept: ((context: Context, block: Block) => boolean) | null) => Block}
 */
const lazily = (context, { statements, exit }, kept) => {
    const last = answer(exit)
    /** @type {List<Statement>} */
    let result = null
    // the value the next definition has, or the block answers, with the
    // definition before it as the left operand of its choice
    /** @type {readonly [Value] | null} */
    let carried = null
    let index = 0
    for (const statement of statements) {
        index = index + 1
        if (statement[0] !== 'define') {
            result = { first: statement, tail: result }
            continue
        }
        const [, binding, own] = statement
        /** @type {Value} */
        const value = carried === null ? own : carried[0]
        const following = statements[Number(index)]
        const found = lazyIn(binding, index === statements.length ? last : following[0] === 'define' ? following[2] : undefined)
        const held = calleeValue(value)
        if (found !== null && !(held instanceof Array && held[0] === 'function')) {
            const [[tag, , right], path] = found
            if (mapGet(context.named, binding) === (tag === '??' ? 4 : 3)
                && (index !== statements.length || path !== null || kept === null || kept(context, right[1]))) {
                carried = [replaced(path, lazyValue([tag, value, right]))]
                continue
            }
        }
        result = { first: carried === null ? statement : ['define', binding, value], tail: result }
        carried = null
    }
    const before = toArray(reverse(result))
    if (carried === null) { return { statements: before, exit } }
    return { statements: before, exit: exit[0] === 'return' ? ['return', exit[1], carried[0]] : exit[0] === 'throw' ? ['throw', carried[0]] : ['yield', carried] }
}

/**
 * The values a flat block yields where it is written as them: no statement
 * of its own, or none that {@link lazily} leaves it.
 *
 * @type {(context: Context, block: Block) => readonly Value[] | null}
 */
const valued = (context, block) => {
    const { statements, exit } = lazily(context, block, null)
    return statements.length === 0 && exit[0] === 'yield' ? exit[1] : null
}

/** The value a value is written as: its own behind the blocks that are written as the one value they answer. @type {(context: Context, input: Value) => Value} */
const writtenValue = (context, input) => {
    let value = syntaxValue(input)
    while (value instanceof Array && value[0] === 'block') {
        const values = valued(context, flatten(value[1]))
        if (values === null) { break }
        value = syntaxValue(values[0])
    }
    return value
}

/** The value a callee is written as: its own behind such blocks and the parentheses of a comma of one, however they nest. @type {(context: Context, input: Value) => Value} */
const writtenCallee = (context, input) => {
    let value = writtenValue(context, input)
    while (value instanceof Array && value[0] === ',' && value[1].length === 1) { value = writtenValue(context, value[1][0]) }
    return value
}

/** @type {(context: Context, value: Value) => number} */
const precedence = (context, input) => {
    const value = syntaxValue(input)
    if (!(value instanceof Array)) { return typeof value === 'number' && (value < 0 || Object.is(value, -0)) || typeof value === 'bigint' && value < 0n ? 14 : 16 }
    const op = value[0]
    if (op === 'function' || isHelper(value)) { return 1 }
    // `??` takes neither `||` nor `&&` bare, nor they it: it is below both,
    // and only a conditional's test admits it as it stands
    const lazy = value[0] === 'if' ? lazyIf(value)?.[1] ?? null : lazyOperator(value)
    if (lazy !== null) { return lazy[0] === '??' ? 2.5 : lazy[0] === '||' ? 3 : 4 }
    if (op === 'if' || op === '?:') { return 2 }
    if (op === 'block') {
        // a block left with statements is a call, of itself or as its callee
        const values = valued(context, flatten(value[1]))
        return values === null ? 16 : precedence(context, values[0])
    }
    const binary = value.length === 3 ? binaryLevels.find(([tag]) => tag === op) : undefined
    if (binary !== undefined) { return binary[1] }
    if (op === '**') { return 13 }
    if (prefixTags.includes(op)) { return 14 }
    return 16
}

/**
 * Render ordinary expression trees postorder. The shallow syntax functions
 * read only already rendered immediate operands; depth does not use the host
 * stack. A block that is one value forwards it without adding syntax, a
 * lazy operator's left operand and the block of its right among them.
 * @type {(renderValue: Expression, context: Context, value: Value) => string}
 */
const expressionText = (renderValue, context, value) => {
    /** @type {List<ExpressionTask>} */
    let pending = [['value', value]]
    /** @type {List<string>} */
    let results = null
    while (true) {
        /** @type {NonEmpty<ExpressionTask> | null} */
        const task = next(pending)
        if (task === null) { return /** @type {NonNullable<ReturnType<typeof next<string>>>} */ (next(results)).first }
        pending = task.tail
        if (task.first[0] === 'value') {
            /** @type {Value} */
            const value = task.first[1]
            /** @type {readonly Value[] | null} */
            const values = value instanceof Array && value[0] === 'block' ? valued(context, flatten(value[1])) : null
            if (values !== null) {
                // the block is the value it yields
                pending = { first: ['value', values[0]], tail: pending }
                continue
            }
            /** @type {ReturnType<typeof lazyIf>} */
            const choice = value instanceof Array && value[0] === 'if' ? lazyIf(value) : null
            if (choice !== null) {
                // the choice on a name is its operator
                pending = { first: ['value', lazyValue(choice[1])], tail: pending }
                continue
            }
            if (!(value instanceof Array) || ['ref', 'demand', 'function', 'if', 'block'].includes(value[0])) {
                results = { first: renderValue(context, value), tail: results }
                continue
            }
            const lazy = lazyOperator(value)
            const children = lazy === null ? operatorOperands(/** @type {Operator<Value>} */ (value)) : [lazy[1], lazy[2]]
            pending = { head: children.map(child => /** @type {ExpressionTask} */ (['value', child])), tail: { first: ['finish', value, children], tail: pending } }
        } else {
            const [, value, children] = task.first
            /** @type {List<string>} */
            let rendered = null
            for (const _ of children) {
                const result = /** @type {NonNullable<ReturnType<typeof next<string>>>} */ (next(results))
                rendered = { first: result.first, tail: rendered }
                results = result.tail
            }
            const texts = toArray(rendered)
            const text = renderValue({ ...context, rendered: children.map((child, index) => [child, texts[Number(index)]]) }, value)
            results = { first: text, tail: results }
        }
    }
}

/** @type {(expression: Expression, context: Context, key: Key<Value>, optional?: boolean) => string} */
const keyText = (expression, context, key, optional = false) => key instanceof Array
    ? `${optional ? '?.' : ''}[Number(${expression(context, key[1])})]`
    : typeof key === 'string' && isIdentifier(key)
        ? `${optional ? '?.' : '.'}${key}`
        : `${optional ? '?.' : ''}[${context.spelling.primitive(key)}]`

/** @type {(expression: Expression, context: Context, values: readonly Item<Value>[]) => string} */
const itemText = (expression, context, values) => values.map(value => value instanceof Array && value[0] === '...'
    ? `...${expression(context, value[1])}` : expression(context, /** @type {Value} */ (value))).join(',')

/** @type {(expression: Expression, context: Context, text: string, step: Step<Value> | undefined) => string} */
const stepsText = (expression, context, text, step) => {
    let current = step
    let result = text
    while (current !== undefined) {
        if (current[0] === '|.') { result = `${result}${keyText(expression, context, current[1])}` }
        else if (current[0] === '|!()') { return `(${result})(${itemText(expression, context, current[1])})` }
        else { result = `${result}${current[0] === '|?.()' ? '?.' : ''}(${itemText(expression, context, current[1])})` }
        current = current[2]
    }
    return result
}

/** Parentheses close a native optional-chain region, of the value as it is written. @type {(context: Context, value: Value) => boolean} */
const optionalRegion = (context, input) => {
    const value = writtenValue(context, input)
    if (!(value instanceof Array)) { return false }
    if (value[0] === '?.' || value[0] === '?.()') { return true }
    return value[0] === '.' && value.length === 4 && value[3][0] === '|?.()'
}

/** @type {(expression: Expression, context: Context, operator: Operator<Value>) => string} */
const operatorText = (expression, context, operator) => {
    if (operator.length === 1) {
        const path = `helper${assertNotNullish(entry(context, 'values')).indexOf(operator)}`
        return isHelper(operator) ? context.spelling.helper(operator[0])(path) : operator[0]
    }
    switch (operator[0]) {
        case 'array': { return `[${itemText(expression, context, operator[1])}]` }
        case 'object': { return `{${operator[1].map(entry => entry[0] === '...'
            ? `...${expression(context, entry[1])}`
            : `${typeof entry[1] === 'string' && entry[1] !== '__proto__' ? context.spelling.primitive(entry[1]) : `[${expression(context, entry[1])}]`}:${expression(context, entry[2])}`).join(',')}}` }
        case 'tryFold': {
            const [, step, complete, source, initial] = operator
            const args = [step, complete, source, initial].map(value => expression(context, value)).join(',')
            return `(${context.spelling.tryFold()})(${args})`
        }
        case 'memberPresent': {
            const helper = context.spelling.memberPresent(`helper${assertNotNullish(entry(context, 'values')).indexOf(operator)}`)
            const key = operator[2]
            const converted = key instanceof Array ? `Number(${expression(context, key[1])})` : context.spelling.primitive(key)
            return `${helper}(${expression(context, operator[1])},${converted})`
        }
        case '.': case '?.': {
            const text = expression(context, operator[1], 15)
            const base = writtenValue(context, operator[1])
            const grouped = typeof base === 'number' || typeof base === 'bigint' || (operator[0] === '.' && optionalRegion(context, base))
            return stepsText(expression, context, `${grouped ? `(${text})` : text}${keyText(expression, context, operator[2], operator[0] === '?.')}`, /** @type {Step<Value> | undefined} */ (operator[3]))
        }
        case '()': {
            const callee = expression(context, operator[1], 15)
            const value = writtenCallee(context, operator[1])
            const detached = value instanceof Array && ['.', '?.'].includes(value[0])
            // a call after an optional call would continue its chain: `a?.(1)(2)`
            const grouped = detached ? `(${context.spelling.primitive(0)},${callee})` : optionalRegion(context, operator[1]) ? `(${callee})` : callee
            return `${grouped}(${itemText(expression, context, operator[2])})`
        }
        case '?.()': {
            const callee = expression(context, operator[1], 15)
            const value = writtenCallee(context, operator[1])
            // a member that is the callee's value is no method step: it is called without a receiver
            const detached = value instanceof Array && ['.', '?.'].includes(value[0]) ? `(${context.spelling.primitive(0)},${callee})` : callee
            return stepsText(expression, context, `${detached}?.(${itemText(expression, context, operator[2])})`, /** @type {Step<Value> | undefined} */ (operator[3]))
        }
        case ',': { return `(${operator[1].map(value => expression(context, value)).join(',') || context.spelling.primitive(undefined)})` }
        case '?:': { return `${expression(context, operator[1], 2.5)}?${expression(context, operator[2])}:${expression(context, operator[3])}` }
        case 'Boolean': case 'BigInt': case 'Number': case 'String': { return `${operator[0]}(${expression(context, operator[1])})` }
        case 'typeof': { return `${context.spelling.keyword('typeof')} ${expression(context, operator[1], 14)}` }
        case '~': case '!': { return `${operator[0]}${expression(context, operator[1], 14)}` }
        case '+': case '-': {
            if (operator[0] === '+' && operator.length === 3) { const right = expression(context, operator[2], 12); return `${expression(context, operator[1], 11)}+${context.spelling.visible(right).startsWith('+') ? ' ' : ''}${right}` }
            if (operator.length === 2) {
                const text = expression(context, operator[1], 14)
                return `${operator[0]}${context.spelling.visible(text).startsWith(operator[0]) ? ' ' : ''}${text}`
            }
            const right = expression(context, operator[2], 12)
            return `${expression(context, operator[1], 11)}-${context.spelling.visible(right).startsWith('-') ? ' ' : ''}${right}`
        }
        case 'instanceof': { return `${expression(context, operator[1], 9)} ${context.spelling.keyword('instanceof')} ${operator[2]}` }
        // the key is a string literal, the one left operand the language
        // admits; the right operand groups as `<`'s right operand would
        case 'in': { return `${context.spelling.primitive(operator[1])} ${context.spelling.keyword('in')} ${expression(context, operator[2], 10)}` }
        default: {
            const level = precedence(context, operator)
            const [tag, left, right] = operator
            const leftText = expression(context, left, level + (tag === '**' ? 1 : 0))
            const leftValue = writtenValue(context, left)
            const signedLeaf = typeof leftValue === 'number' && (leftValue < 0 || Object.is(leftValue, -0)) || typeof leftValue === 'bigint' && leftValue < 0n
            const unary = leftValue instanceof Array && prefixTags.includes(leftValue[0]) && leftValue.length === 2
            const l = tag === '**' && (signedLeaf || unary) ? `(${leftText})` : leftText
            const r = expression(context, right, level + (tag === '**' ? 0 : 1))
            return `${l}${tag}${r}`
        }
    }
}

/** @type {(expression: Expression, renderBlock: BlockText, context: Context, block: Block) => string} */
const blockExpression = (expression, renderBlock, context, input) => {
    const block = flatten(input)
    const values = valued(context, block)
    if (values !== null) { return expression(context, values[0]) }
    const call = calledOnce(block)
    // the call is no definition's own value: no function in it is named by one
    return call !== null ? expression({ ...context, binding: null }, call) : `(()=>{${renderBlock(context, block, 'return')}})()`
}

/**
 * Whether a block is written as one value, with no function made to hold
 * it: no statement and a yield of a value that is no choice, or of a choice
 * between two such blocks, as `a ? 1 : b ? 2 : 3` is all the way down; the
 * one definition and call that {@link calledOnce} writes as the call; or
 * the lazy operators that {@link lazily} leaves no statement of.
 *
 * @type {(context: Context, block: Block) => boolean}
 */
const plain = (context, input) => {
    let block = input
    while (true) {
        const flat = flatten(block)
        const { statements, exit } = flat
        if (statements.length !== 0 || exit[0] !== 'yield') { return calledOnce(flat) !== null || valued(context, flat) !== null }
        const [value] = exit[1]
        if (!(value instanceof Array) || value[0] !== 'if') { return true }
        // a choice on a name is as plain as its other operand, whichever arm that is
        const lazy = lazyIf(value)
        if (lazy !== null) {
            block = lazy[1][2][1]
            continue
        }
        // the chain runs down the arm not taken; the one taken is short
        const [, , then, otherwise] = value
        if (!plain(context, then)) { return false }
        block = otherwise
    }
}

/**
 * Whether a value a function answers is written as statements: a choice
 * between two blocks of which one is not {@link plain}. Such a choice
 * written as an expression puts that block in a function made and called
 * where it stands, at every call of the function that answers it; as a
 * statement each block returns for itself.
 *
 * @type {(context: Context, value: Value) => readonly [Value, Block, Block] | null}
 */
const chosen = (context, input) => {
    const value = syntaxValue(input)
    if (!(value instanceof Array) || value[0] !== 'if') { return null }
    const [, test, then, otherwise] = value
    return plain(context, then) && plain(context, otherwise) ? null : [test, then, otherwise]
}

/**
 * `return value;`, or the statement a choice between blocks is:
 * `if(test){…}` with the block taken returning for itself, then the other
 * block, in braces of its own where it declares anything. Each block of a
 * choice yields its one value, returns or throws, so the block taken never
 * runs on into the other.
 *
 * For a block whose `return` leaves the function the value is the answer
 * of: a function's body, or a block written as a function called in place.
 *
 * @type {(expression: Expression, renderBlock: BlockText, context: Context, value: Value) => string}
 */
const returnText = (expression, renderBlock, context, value) => {
    const choice = chosen(context, value)
    if (choice === null) { return `${context.spelling.keyword('return')} ${expression(context, value)};` }
    const [test, then, otherwise] = choice
    const rest = renderBlock(context, otherwise, 'return')
    return `${context.spelling.keyword('if')}(${expression(context, test)}){${renderBlock(context, then, 'return')}}${flatten(otherwise).statements.length === 0 ? rest : `${context.spelling.keyword('else')}{${rest}}`}`
}

/** @type {(expression: Expression, renderBlock: BlockText, context: Context, fn: PreparedFunction) => string} */
const functionText = (expression, renderBlock, context, fn) => {
    const references = fn.captures.flatMap(capture => capture.value instanceof Array && capture.value[0] === 'ref' ? [capture.value[1]] : [])
    const captured = !context.external && (references.length !== fn.captures.length || setSize(setFromValues(references)) !== references.length)
    const aliases = captured || context.external ? context.aliases : [
        ...context.aliases,
        ...fn.captures.map(capture => /** @type {const} */ ([capture.binding, /** @type {readonly ['ref', BindingId]} */ (capture.value)[1]]))
            .filter(([binding, source]) => binding !== source),
    ]
    const self = fn.self === null || context.binding === null || context.runtime || captured ? [] : [/** @type {const} */ ([fn.self, context.binding])]
    /** @type {Context} */
    const initial = { ...context, aliases: [...aliases, ...self], binding: null, external: false }
    const params = [...fn.parameters.map(id => declared(initial, id)), ...fn.rest === null ? [] : [`...${declared(initial, fn.rest)}`]].join(',')
    // A capture is read by the name it is captured under, where the body
    // reads it. The reader gives a function's capture slots the order its
    // text first refers to them in, so a text read back has its slots in
    // that order and not always the order they had: which slot holds a
    // capture is no part of what a function is.
    // statements that lazy operators leave none of are the value returned
    const answered = fn.body.statements.length === 0 ? fn.body : lazily(context, flatten(fn.body), plain)
    const returns = answered.statements.length === 0 && answered.exit[0] === 'return' && chosen(context, answered.exit[2]) === null
    const drafted = returns ? expression(initial, /** @type {Extract<Block['exit'], readonly ['return', unknown, Value]>} */ (answered.exit)[2]) : renderBlock(initial, fn.body, 'return')
    const link = context.sourceLinks.find(([owner]) => owner === fn)
    const read = link === undefined ? '' : `${context.spelling.keyword('const')} ${declared(initial, link[2])}=${name(initial, link[1])};`
    // a block's text for a body that only returns is its `return` statement
    const statements = returns ? `${context.spelling.keyword('return')} ${drafted};` : drafted
    const body = returns && read === '' && !drafted.startsWith('{') ? drafted : `{${read}${statements}}`
    const lambda = fn.self !== null && context.runtime
        ? `(${context.spelling.keyword('function')} ${declared(initial, fn.self)}(${params}){${read}${statements}})`
        : `(${params})=>${body}`
    if (!captured || fn.captures.length === 0) { return lambda }
    const input = !context.runtime && fn.captures.length > maxLength ? captureLocals(context, fn)[0] : null
    const capturedContext = initial
    const parameters = input === null ? fn.captures.map(capture => declared(capturedContext, capture.binding)).join(',') : declared(capturedContext, input)
    const initialize = input === null ? '' : fn.captures.map((capture, index) => `${context.spelling.keyword('const')} ${declared(capturedContext, capture.binding)}=${name(capturedContext, input)}[${context.spelling.primitive(index)}];`).join('')
    // Source recursion keeps the parser's direct const-arrow initializer.
    const returned = !context.runtime && fn.self !== null
        ? `${context.spelling.keyword('const')} ${declared(initial, fn.self)}=${lambda};${context.spelling.keyword('return')} ${name(initial, fn.self)};`
        : `${context.spelling.keyword('return')} (${lambda});`
    const wrapped = input !== null || !context.runtime && fn.self !== null ? `{${initialize}${returned}}` : `(${lambda})`
    const argumentsText = fn.captures.map(capture => expression(context, capture.value, 2)).join(',')
    return `((${parameters})=>${wrapped})(${input === null ? argumentsText : `[${argumentsText}]`})`
}

/** @type {(expression: Expression, renderBlock: BlockText, context: Context, value: Value) => string} */
const valueText = (expression, renderBlock, context, value) => {
    if (!(value instanceof Array)) { return context.spelling.primitive(value) }
    const lazy = lazyOperator(value)
    if (lazy !== null) {
        // a lazy operator of its own level to the right is its own operand;
        // an operand of `??` is another `??` to the left, or binds as `|` does
        const [tag, left, right] = lazy
        const level = precedence(context, value)
        return tag === '??' ? `${expression(context, left, precedence(context, left) === level ? 0 : 5)}??${expression(context, right, 5)}`
            : `${expression(context, left, level)}${tag}${expression(context, right, level + 1)}`
    }
    switch (value[0]) {
        case 'ref': { return name(context, value[1]) }
        case 'demand': { return `${name(context, value[1])}()` }
        case 'function': { return functionText(expression, renderBlock, context, value[1]) }
        case 'block': { return blockExpression(expression, renderBlock, context, value[1]) }
        case 'if': { return `${expression(context, value[1], 2.5)}?${blockExpression(expression, renderBlock, context, value[2])}:${blockExpression(expression, renderBlock, context, value[3])}` }
        default: { return operatorText(expression, context, value) }
    }
}

/**
 * Tie expression recursion to a supplied block renderer. The postorder
 * trampoline still renders ordinary operands before the shallow syntax pass.
 * @type {(renderBlock: BlockText) => Expression}
 */
const expressionWith = renderBlock => {
    /** @type {Expression} */
    const expression = (context, value, minimum = 0) => {
        const text = context.rendered?.find(([child]) => Object.is(child, value))?.[1]
            ?? expressionText((context, value) => valueText(expression, renderBlock, context, value), context, value)
        return minimum !== 0 && precedence(context, value) < minimum ? `(${text})` : text
    }
    return expression
}

/** @type {(expression: Expression, renderBlock: BlockText, context: Context, statement: Statement) => string} */
const statementText = (expression, renderBlock, context, statement) => {
    switch (statement[0]) {
        case 'define': { return `${context.spelling.keyword('const')} ${declared(context, statement[1])}=${expression({ ...context, binding: statement[1] }, statement[2])};` }
        case 'slot': { return `${context.spelling.keyword('let')} ${declared(context, statement[1])}=${expression(context, statement[2])};` }
        case 'write': { return `${name(context, statement[1])}=${expression(context, statement[2])};` }
        case 'memo': {
            const memo = statement[1]
            return `${context.spelling.keyword('const')} ${declared(context, memo.binding)}=(()=>{${context.spelling.keyword('let')} ${declared(context, memo.valueSlot)},${declared(context, memo.doneSlot)}=${context.spelling.primitive(false)};${context.spelling.keyword('return')}()=>{${context.spelling.keyword('if')}(!${name(context, memo.doneSlot)}){${name(context, memo.valueSlot)}=${blockExpression(expression, renderBlock, context, memo.initializer)};${name(context, memo.doneSlot)}=${context.spelling.primitive(true)};}${context.spelling.keyword('return')} ${name(context, memo.valueSlot)};};})();`
        }
        case 'block': { return `{${renderBlock(context, statement[1], 'none')}}` }
        case 'if': {
            const otherwise = renderBlock(context, statement[3], 'none')
            return `${context.spelling.keyword('if')}(${expression(context, statement[1])}){${renderBlock(context, statement[2], 'none')}}${otherwise === '' ? '' : `${context.spelling.keyword('else')}{${otherwise}}`}`
        }
        case 'loop': { return `${context.runtime ? `L${context.loops.indexOf(statement[1])}:` : ''}${context.spelling.keyword('while')}(${context.spelling.primitive(true)}){${renderBlock(context, statement[2], 'none')}}` }
        case 'while': {
            const loop = statement[1]
            // a loop whose block writes its variable nowhere writes it back
            // unchanged: the language's loop is over the variable its block
            // assigns, and refuses a block assigning none
            // ([spec: loops](../../../spec/control-flow/loops/README.md))
            const unchanged = loop.mutable ? '' : `${name(context, loop.slot)}=${name(context, loop.slot)};`
            return `${context.spelling.keyword('let')} ${declared(context, loop.slot)}=${expression(context, loop.initial)};${context.spelling.keyword('while')}(${expression(context, loop.condition)}){${renderBlock(context, loop.body, 'none')}${unchanged}}`
        }
        case 'for-of': {
            const { item, source, body } = statement[1]
            // `of` is a name to the tokenizer, and is marked as names are
            return `${context.spelling.keyword('for')}(${context.spelling.keyword('const')} ${declared(context, item)} of ${expression(context, source)}){${renderBlock(context, body, 'none')}}`
        }
        default: { throw ['not a statement', statement] }
    }
}

/** @type {BlockText} */
const blockText = (outer, input, normal) => {
    const expression = expressionWith(blockText)
    const flat = flatten(input)
    // an answer nothing writes takes no definition with it
    const block = lazily(outer, normal === 'none' && flat.exit[0] === 'yield' ? { ...flat, exit: ['yield', []] } : flat,
        flat.exit[0] !== 'throw' && (normal === 'return' || input.exit[0] === 'return') ? plain : null)
    const context = { ...outer, aliases: [...outer.aliases, ...block.statements.flatMap(statement => statement[0] === 'while' ? [/** @type {const} */ ([statement[1].result, statement[1].slot])] : [])] }
    const before = block.statements.map(statement => statementText(expression, blockText, context, statement)).join('')
    const exit = block.exit
    switch (exit[0]) {
        case 'yield': {
            return normal === 'none' || exit[1].length === 0 ? before
                : normal === 'return' ? `${before}${returnText(expression, blockText, context, exit[1][0])}`
                : `${before}${context.spelling.keyword('export')} ${context.spelling.keyword('default')} ${expression(context, exit[1][0])};`
        }
        case 'return': { return `${before}${returnText(expression, blockText, context, exit[2])}` }
        case 'throw': { return `${before}${context.spelling.keyword('throw')} ${expression(context, exit[1])};` }
        case 'loop': { return `${before}${statementText(expression, blockText, context, exit)}` }
        case 'break': case 'continue': { return `${before}${context.spelling.keyword(exit[0])}${context.runtime ? ` L${context.loops.indexOf(exit[1])}` : ''};` }
        default: { throw ['not an exit', exit] }
    }
}

const expression = expressionWith(blockText)

/** Render a prepared region with the requested JavaScript token spelling.
 * @type {(spelling: Spelling) => (block: Block, kind?: 'module' | 'factory' | 'expression', runtime?: boolean) => string} */
const write = spelling => (block, kind = 'module', runtime = false) => {
    const context = contextFor(spelling, scan([['block', block]]), runtime, false)
    const text = kind === 'expression' ? blockExpression(expression, blockText, context, block)
        : kind === 'factory' ? `${spelling.keyword('export')} ${spelling.keyword('default')}()=>{${blockText(context, block, 'return')}};`
            : blockText(context, block, 'export')
    return resolve(text)
}

/** Render a prepared region with token kinds for a marked display.
 * @type {(block: Block, kind?: 'module' | 'factory' | 'expression', runtime?: boolean) => string} */
export const render = write(markedSpelling)

/** Emit one prepared region as plain JavaScript source.
 * @type {(block: Block, kind?: 'module' | 'factory' | 'expression', runtime?: boolean) => string} */
export const stringify = write(plainSpelling)

/** A prepared module namespace becomes its original named exports.
 * @type {(spelling: Spelling) => (block: Block) => string} */
const writeModule = spelling => block => {
    if (block.exit[0] === 'loop') { return write(spelling)(block) }
    const context = contextFor(spelling, scan([['block', block]]), false, false)
    const value = /** @type {Extract<Block['exit'], readonly ['yield', readonly Value[]]>} */ (block.exit)[1][0]
    const entries = /** @type {Extract<Operator<Value>, readonly ['object', unknown]>} */ (value)[1]
    const members = /** @type {readonly (readonly [':', string, Value])[]} */ (entries)
    const before = blockText(context, block, 'none')
    const exports = [...members.filter(([, key]) => key !== 'default'), ...members.filter(([, key]) => key === 'default')]
        .map(([, key, value]) => `${spelling.keyword('export')} ${key === 'default' ? spelling.keyword('default') : `${spelling.keyword('const')} ${key}=`}${key === 'default' ? ' ' : ''}${expression(context, value)};`).join('')
    return resolve(before + exports, members.map(([, key]) => key))
}

/** Render a module with token kinds for a marked display.
 * @type {(block: Block) => string} */
export const renderModule = writeModule(markedSpelling)

/** Emit a module's declarations and named exports as plain JavaScript source.
 * @type {(block: Block) => string} */
export const stringifyModule = writeModule(plainSpelling)

/** Code-only text. Captures are external names in declared capture order. @type {(fn: PreparedFunction) => string} */
export const functionStringify = fn => {
    const context = contextFor(plainSpelling, scan([['value', ['function', fn]]]), true, true)
    const text = functionText(expression, blockText, context, fn)
    const external = fn.captures.map(capture => name(context, capture.binding))
    return resolve(text, [], external)
}
