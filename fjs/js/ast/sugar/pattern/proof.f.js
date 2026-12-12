/**
 * Structural expansion remains independent of source name and key policy.
 *
 * @import { BindingProperty, BindingTarget } from '../../../../compiler/parser/syntax/types.ts'
 * @import { ModuleTokenWithMetadata } from '../../../../compiler/tokenizer/types.ts'
 * @import { Policy } from './types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../../asserts/module.f.js'
import { error, ok } from '../../../../types/result/module.f.js'
import { generate } from '../../../../types/array/generate/module.f.js'
import { planPattern, sourceBinding } from './module.f.js'

/** @type {(value: string, column?: number) => ModuleTokenWithMetadata} */
const token = (value, column = 1) => ({ token: { kind: 'id', value }, metadata: { path: 'pattern', line: 1, column }, newline: false })

/** @type {(value: ModuleTokenWithMetadata) => string} */
const word = value => { assert(value.token.kind === 'id'); return value.token.value }

/** @type {Policy} */
const policy = {
    bindingName: value => word(value) === 'badName' ? error({ message: 'name policy', metadata: value.metadata }) : ok(word(value)),
    key: value => word(value) === 'badKey' ? error({ message: 'key policy', metadata: value.metadata }) : ok(word(value) === '7' ? 7 : word(value)),
    namespaceMember: (namespace, key) => word(namespace) === 'Object' && word(key) === 'is' ? ok(['Object.is']) : error({ message: 'namespace policy', metadata: namespace.metadata }),
    refused: (reason, value) => ({ message: reason, metadata: value.metadata }),
}

const plan = planPattern(policy)

export const proof = {
    identitiesAndDiscard: () => {
        const name = token('value')
        const first = assertOk(plan(['name', name], null))
        const second = assertOk(plan(['name', name], token('Object')))
        assertStructurallySame(first.reads, [{ source: null, spread: false }])
        assertStructurallySame(first.names, [[name, 0]])
        assertEq(first.metadata, name.metadata)
        // planned twice, the name is one binding: its number is its place
        assertEq(first.ids[0], second.ids[0])
        const discard = assertOk(plan(['discard', name], null))
        assertStructurallySame(discard.reads, [{ source: null, spread: false }])
        assertEq(discard.names.length, 0)
        assertEq(discard.ids.length, 1)
        assertStructurallySame(discard.ids, [sourceBinding(name)])
    },
    orderedPatternReads: () => {
        const opening = token('opening')
        const inner = token('opening', 8)
        const a = token('a', 2)
        const b = token('b', 4)
        const c = token('c', 9)
        const array = assertOk(plan(['array', opening, [
            ['name', a], ['elision', token('comma', 3)], ['name', b], ['array', inner, [['name', c]]],
        ]], null))
        assertStructurallySame(array.reads, [
            { source: null, spread: true }, { source: [0, 0], spread: false },
            { source: [0, 2], spread: false }, { source: [0, 3], spread: true }, { source: [3, 0], spread: false },
        ])
        assertStructurallySame(array.names, [[a, 1], [b, 2], [c, 4]])
        // each read's binding is numbered by where the read's token stands
        assertStructurallySame(array.ids.map(id => id), [1, 2, 4, 8, 9].map(column => -(0x1_0000_0000 + column)))
        assertStructurallySame(array.ids, [opening, a, b, inner, c].map(at => sourceBinding(at)))
        const object = assertOk(plan(['object', opening, [
            { key: token('7'), target: ['name', a] },
            { key: token('nested'), target: ['object', opening, [{ key: token('key'), target: ['name', b] }]] },
        ]], null))
        assertStructurallySame(object.reads, [
            { source: null, spread: false }, { source: [0, 7], spread: false },
            { source: [0, 'nested'], spread: false }, { source: [2, 'key'], spread: false },
        ])
        assertStructurallySame(object.names, [[a, 1], [b, 3]])
    },
    defaultsStayOnTheirSelectedReads: () => {
        const opening = token('opening')
        const equals = token('=', 7)
        const name = token('a')
        const fallback = /** @type {const} */ (['primitive', 5])
        const named = assertOk(plan(['=', ['name', name], equals, fallback], null))
        assertStructurallySame(named.reads, [{ source: null, spread: false, default: { value: fallback } }])
        assertStructurallySame(named.names, [[name, 0]])
        assertEq(named.metadata, equals.metadata)
        const array = assertOk(plan(['=', ['array', opening, [['=', ['name', name], equals, fallback]]], equals, ['array', []]], null))
        assertStructurallySame(array.reads, [
            { source: null, spread: true, default: { value: ['array', []] } },
            { source: [0, 0], spread: false, default: { value: fallback } },
        ])
        const object = assertOk(plan(['object', opening, [{ key: name, target: ['=', ['object', opening, []], equals, ['object', []]] }]], null))
        assertStructurallySame(object.reads, [
            { source: null, spread: false },
            { source: [0, 'a'], spread: false, default: { value: ['object', []] } },
            { source: [1, 'length'], spread: false },
        ])
        assertEq(object.ids.length, 3)
    },
    restSlicesAfterElisionsAndSupportsNestedTargets: () => {
        const opening = token('opening')
        const a = token('a')
        const tail = token('tail')
        const rest = token('rest')
        const array = assertOk(plan(['array', opening, [
            ['name', a], ['elision', token('comma')], ['...', rest, ['name', tail]],
        ]], null))
        assertStructurallySame(array.reads, [
            { source: null, spread: true }, { source: [0, 0], spread: false },
            { source: ['slice', 0, 2], spread: false },
        ])
        assertStructurallySame(array.names, [[a, 1], [tail, 2]])
        const nested = assertOk(plan(['array', opening, [
            ['...', rest, ['array', opening, [['name', a], ['...', rest, ['name', tail]]]]],
        ]], null))
        assertStructurallySame(nested.reads, [
            { source: null, spread: true }, { source: ['slice', 0, 0], spread: true },
            { source: [1, 0], spread: false }, { source: ['slice', 1, 1], spread: false },
        ])
        const object = assertOk(plan(['array', opening, [
            ['...', rest, ['object', opening, [{ key: token('length'), target: ['name', a] }]]],
        ]], null))
        assertStructurallySame(object.reads, [
            { source: null, spread: true }, { source: ['slice', 0, 0], spread: false },
            { source: [1, 'length'], spread: false },
        ])
    },
    emptyPatternsAndNamespaces: () => {
        const opening = token('opening')
        assertStructurallySame(assertOk(plan(['array', opening, []], null)).reads, [{ source: null, spread: true }])
        const object = assertOk(plan(['object', opening, []], null))
        assertStructurallySame(object.reads, [{ source: null, spread: false }, { source: [0, 'length'], spread: false }])
        assertEq(object.names.length, 0)
        assertEq(object.ids.length, 2)
        // the emptiness check stands in the place after the brace
        assertStructurallySame(object.ids, [sourceBinding(opening), sourceBinding(opening, 1)])
        const namespace = token('Object')
        const member = assertOk(plan(['object', opening, [{ key: token('is'), target: ['name', token('same')] }]], namespace))
        assertStructurallySame(member.reads, [{ source: ['Object.is'], spread: false }])
        assertEq(member.ids.length, 1)
        assertEq(assertOk(plan(['object', opening, []], namespace)).ids.length, 0)
    },
    objectRestExcludesSourceKeysAfterTheirBindings: () => {
        const opening = token('opening')
        const a = token('a')
        const b = token('b')
        const tail = token('tail')
        const rest = token('rest')
        const result = assertOk(plan(['object', opening, [
            { key: token('7'), target: ['name', a] },
            { key: token('7'), target: ['name', b] },
            ['...', rest, ['name', tail]],
        ]], null))
        assertStructurallySame(result.reads, [
            { source: null, spread: false },
            { source: [0, 7], spread: false },
            { source: [0, 7], spread: false },
            { source: ['object-rest', 0, ['7', '7']], spread: false },
        ])
        assertStructurallySame(result.names, [[a, 1], [b, 2], [tail, 3]])
        const alone = assertOk(plan(['object', opening, [['...', rest, ['name', tail]]]], null))
        assertStructurallySame(alone.reads, [
            { source: null, spread: false },
            { source: ['object-rest', 0, []], spread: false },
        ])
    },
    nestedObjectRestKeepsEachSourceAndDefaultOrder: () => {
        const opening = token('opening')
        const inside = token('inside')
        const selected = token('selected')
        const inner = token('inner')
        const outer = token('outer')
        const equals = token('=')
        const result = assertOk(plan(['object', opening, [
            { key: inside, target: ['object', opening, [
                { key: selected, target: ['=', ['name', selected], equals, ['primitive', 5]] },
                ['...', token('rest'), ['name', inner]],
            ]] },
            ['...', token('rest'), ['name', outer]],
        ]], null))
        assertStructurallySame(result.reads, [
            { source: null, spread: false },
            { source: [0, 'inside'], spread: false },
            { source: [1, 'selected'], spread: false, default: { value: ['primitive', 5] } },
            { source: ['object-rest', 1, ['selected']], spread: false },
            { source: ['object-rest', 0, ['inside']], spread: false },
        ])
        assertStructurallySame(result.names, [[selected, 2], [inner, 3], [outer, 4]])
    },
    structuralRefusals: () => {
        const opening = token('opening')
        const first = token('same', 2)
        const second = token('same', 9)
        assertStructurallySame(assertError(plan(['array', opening, [['name', first], ['name', second]]], null)), { message: 'duplicate', metadata: second.metadata })
        const invalid = token('invalid')
        assertStructurallySame(assertError(plan(['invalid', invalid], null)), { message: 'invalid', metadata: invalid.metadata })
        const rest = token('rest')
        const name = /** @type {const} */ (['name', first])
        const comma = token('comma', 10)
        assertStructurallySame(assertError(plan(['array', opening, [['...', rest, name, comma]]], null)), { message: 'restComma', metadata: comma.metadata })
        assertStructurallySame(assertError(plan(['object', opening, [['...', rest, name, comma]]], null)), { message: 'restComma', metadata: comma.metadata })
        assertStructurallySame(assertError(plan(['object', opening, [['...', rest, ['array', opening, []]]]], null)), { message: 'invalid', metadata: opening.metadata })
        assertStructurallySame(assertError(plan(['object', opening, [['...', rest, name]]], token('Object'))), { message: 'namespaceRest', metadata: rest.metadata })
        const computed = token('computed')
        assertStructurallySame(assertError(plan(['object', opening, [{ key: ['[]', ['primitive', 1], computed], target: name }]], null)), { message: 'computed', metadata: computed.metadata })
    },
    policyAndDiagnosticOrder: () => {
        const opening = token('opening')
        const badName = token('badName')
        assertStructurallySame(assertError(plan(['name', badName], null)), { message: 'name policy', metadata: badName.metadata })
        const badKey = token('badKey')
        const target = /** @type {const} */ (['invalid', token('invalid')])
        assertStructurallySame(assertError(plan(['object', opening, [{ key: badKey, target }]], null)), { message: 'key policy', metadata: badKey.metadata })
        const namespace = token('Unknown')
        assertStructurallySame(assertError(plan(['object', opening, [{ key: token('member'), target }]], namespace)), { message: 'namespace policy', metadata: namespace.metadata })
        // An earlier nested binding is checked before a later sibling key.
        assertStructurallySame(assertError(plan(['object', opening, [
            { key: token('first'), target: ['object', opening, [{ key: token('nested'), target: ['name', badName] }]] },
            { key: badKey, target: ['name', token('later')] },
            ['...', token('rest'), ['name', token('tail')]],
        ]], null)), { message: 'name policy', metadata: badName.metadata })
    },
    deepPatterns: () => {
        const opening = token('opening')
        /** @type {BindingTarget} */
        let target = ['name', token('last')]
        for (let depth = 0; depth < 20_000; depth += 1) { target = ['array', opening, [target]] }
        const result = assertOk(plan(target, null))
        assertEq(result.reads.length, 20_001)
        assertStructurallySame(result.reads[20_000], { source: [19_999, 0], spread: false })
        assertEq(result.names[0][1], 20_000)
    },
    deepAndWideObjectRestKeepsItsParentsAndKeyOrder: () => {
        const opening = token('opening')
        const tail = token('tail')
        /** @type {BindingTarget} */
        let nested = ['object', opening, [['...', token('rest'), ['name', tail]]]]
        for (let depth = 0; depth < 20_000; depth += 1) {
            nested = ['object', opening, [{ key: token('inside'), target: nested }]]
        }
        const deep = assertOk(plan(nested, null))
        assertEq(deep.reads.length, 20_002)
        assertStructurallySame(deep.reads[20_001], { source: ['object-rest', 20_000, []], spread: false })
        const count = /** @type {const} */ (20_000)
        const fields = generate(count, index => /** @type {BindingProperty} */ ({
            key: token(`field${index}`), target: ['name', token(`local${index}`)],
        }))
        const wide = assertOk(plan(['object', opening, [...fields, ['...', token('rest'), ['name', tail]]]], null))
        const source = wide.reads[Number(count + 1)].source
        assert(source instanceof Array && source[0] === 'object-rest')
        assertEq(source[1], 0)
        assertEq(source[2].length, count)
        assertEq(source[2][0], 'field0')
        assertEq(source[2][Number(count - 1)], `field${count - 1}`)
    },
}
