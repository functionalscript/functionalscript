/**
 * Converts an rtti schema to a JSON Schema (draft 2020-12) object.
 *
 * {@link toJsonSchema} routes through the serializable RTTI data form
 * (`fjs/rtti/data`): `thunk RTTI → toData → dataToJsonSchema`. The data
 * form is a finite graph, so recursive schemas — which the thunk graph
 * represents as self-referencing functions with no leaves — terminate:
 * every named rule is emitted exactly once under `$defs` and every graph
 * edge becomes a local `$ref`.
 *
 * Graph discovery, canonical identity, and definition naming belong to the
 * RTTI data layer; this module only translates the finite graph, so the
 * output is deterministic for equal canonical data: `anyOf` members follow
 * the data form's kind order (`null`, `undefined`, booleans, numbers,
 * strings, bigints, arrays, objects), and `properties`/`required` follow
 * its sorted key order.
 *
 * @module
 *
 * @import { Type as RttiType } from '../../../rtti/types.ts'
 * @import { ArraySet, Data, Node, ObjectSet, RuleSet, UnionAlgebra, UnionSet } from '../../../rtti/data/types.ts'
 * @import { Ts } from '../../../rtti/ts/types.ts'
 * @import { Phantom } from '../../../types/phantom/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 */

import { assert } from '../../../asserts/module.f.js'
import { definedEntries } from '../../../types/object/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { encodeUriComponent } from '../../../text/percent/module.f.js'
import { array, number, option, or, record, string } from '../../../rtti/module.f.js'
import {
    admitsAbsence,
    requiredPrefix,
    toData,
    undefinedBit,
    unionFold,
    withoutUnits,
} from '../../../rtti/data/module.f.js'
import { unknown as jsonUnknown } from '../rtti/module.f.js'

// Every field may be omitted: JSON Schema documents carry only the keywords
// they need. Expansion builds fresh field wrappers around the same recursive
// schema identity, as `media/json/rtti` does for its container branches.
/** @param {typeof unknown} self */
const unknownConst = self => /** @type {const} */ ({
    $schema: or(option, string),
    $ref: or(option, string),
    $defs: or(option, record(self)),
    type: or(option, 'boolean', 'number', 'string', 'integer', 'array', 'object'),
    const: or(option, jsonUnknown),
    not: or(option, self),
    anyOf: or(option, array(self)),
    items: or(option, self, false),
    prefixItems: or(option, array(self)),
    minItems: or(option, number),
    properties: or(option, record(self)),
    required: or(option, array(string)),
    additionalProperties: or(option, self),
})

/** @type {() => readonly ['const', ReturnType<typeof unknownConst>]} */
export const _unknownThunk = () => ['const', unknownConst(_unknownThunk)]

/**
 * rtti schema for a JSON Schema (draft 2020-12) document.
 *
 * The `$out` half of the `Phantom` is hand-written. The `?` markers spell what
 * `or(option, …)` says in the schema: every field may be absent, and `Ts<>`
 * renders such a member optional with absence stripped from its type, so each
 * field here is `?:` over the member's present part. JSON Schema objects only
 * include the keywords they need. `$defs` is an *open* map — an absent entry
 * types as `undefined`, so missing-reference handling cannot be skipped.
 * `./types.ts` checks this hand-written type against the un-annotated
 * `_unknownThunk`, so a wrong field here is caught instead of silently trusted
 * via the `Phantom` lie.
 *
 * @type {Phantom<typeof _unknownThunk, {
 *   readonly $schema?: Ts<ReturnType<typeof unknownConst>['$schema']>
 *   readonly $ref?: Ts<ReturnType<typeof unknownConst>['$ref']>
 *   readonly $defs?: Ts<ReturnType<typeof unknownConst>['$defs']>
 *   readonly type?: Ts<ReturnType<typeof unknownConst>['type']>
 *   readonly const?: Ts<ReturnType<typeof unknownConst>['const']>
 *   readonly not?: Ts<ReturnType<typeof unknownConst>['not']>
 *   readonly anyOf?: Ts<ReturnType<typeof unknownConst>['anyOf']>
 *   readonly items?: Ts<ReturnType<typeof unknownConst>['items']>
 *   readonly prefixItems?: Ts<ReturnType<typeof unknownConst>['prefixItems']>
 *   readonly minItems?: Ts<ReturnType<typeof unknownConst>['minItems']>
 *   readonly properties?: Ts<ReturnType<typeof unknownConst>['properties']>
 *   readonly required?: Ts<ReturnType<typeof unknownConst>['required']>
 *   readonly additionalProperties?: Ts<ReturnType<typeof unknownConst>['additionalProperties']>
 * }>}
 */
export const unknown = _unknownThunk

/**
 * Encodes a definition name for use inside a local `$ref` URI fragment:
 * JSON Pointer escaping first (`~` → `~0`, `/` → `~1`), then
 * percent-encoding of the remaining code points for the URI-fragment path
 * segment. The order matters: a literal name `%2F` must encode to `%252F`,
 * so URI decoding restores the literal `%2F` segment instead of a `/` that
 * JSON Pointer evaluation would then misread as a separator.
 *
 * @type {(name: string) => string}
 */
const refEncode = name => {
    // the pieces, newest first, joined once
    /** @type {List<string>} */
    let pieces = null
    for (const c of name) {
        pieces = { first: c === '~' ? '~0' : c === '/' ? '~1' : encodeUriComponent(c), tail: pieces }
    }
    return toArray(pieces).toReversed().join('')
}

/**
 * A local `$ref` to a named definition. A reference must name an existing
 * definition — a dangling name is malformed data and panics. The lookup is
 * own-property only, so a name inherited from `Object.prototype`
 * (`toString`, `constructor`, …) is still rejected.
 *
 * @type {(rules: RuleSet) => (name: string) => Ts<typeof unknown>}
 */
const refSchema = rules => name => {
    assert(entry(rules, name) !== undefined, `missing definition: ${name}`)
    return { $ref: `#/$defs/${refEncode(name)}` }
}

/** @type {(v: boolean | number | string | null) => Ts<typeof unknown>} */
const constSchema = v => ({ const: v })

/** bigint consts are represented as numbers (lossy for |value| > MAX_SAFE_INTEGER) */
/** @type {(v: bigint) => Ts<typeof unknown>} */
const bigintConstSchema = v => ({ const: Number(v) })

/**
 * A unit member: `null` and `undefined` are their own singletons — no JSON
 * value is `undefined`, hence `{ "not": {} }` — and both boolean bits
 * together are the `boolean` type with no special-case rule.
 *
 * @type {UnionAlgebra<Ts<typeof unknown>>['unit']}
 */
const unitSchema = name =>
    name === 'null' ? constSchema(null)
    : name === 'undefined' ? { not: {} }
    : name === 'boolean' ? { type: 'boolean' }
    : name === 'false' ? constSchema(false)
    : constSchema(true)

/**
 * The node with `undefined` removed — asking what JSON can **carry**, so it
 * stays keyed on the `undefined` bit while `required`/`minItems` moved to
 * the absent one. A key of `or(number, undefined)` is required and renders
 * as `number`: JSON has no way to write the `undefined` case, so the
 * rendering under-approximates — the same corner this module already
 * documents for `NaN` and `-0`. A reference is kept as-is: its definition is
 * shared, and the extra `{ "not": {} }` member it may carry matches no JSON
 * value anyway.
 *
 * @type {(n: Node) => Node}
 */
const stripUndefined = n =>
    typeof n === 'string' ? n : withoutUnits(undefinedBit)(n)

/**
 * A set of arrays: `prefixItems` for the declared positions, `items` for what
 * may follow — `false` when nothing may, which is what makes the exact-length
 * pattern exact. `prefixItems` alone constrains only elements that exist
 * (draft 2020-12 implies no minimum length), so the required length is
 * `minItems` — one past the last position excluding absence
 * (`requiredPrefix`) — and a position past it has `undefined` stripped from
 * its schema, JSON spelling an unfilled position as `null`-less truncation
 * rather than a written `undefined`. Both are the object side's `required` /
 * {@link stripUndefined} pair, one kind over.
 *
 * @type {(render: (n: Node) => Ts<typeof unknown>, rules: RuleSet) => (p: ArraySet) => Ts<typeof unknown>}
 */
const arraySetSchema = (render, rules) => p => {
    const minItems = requiredPrefix(rules)(p.prefix)
    return {
        type: 'array',
        ...(p.prefix.length === 0 ? {} : {
            prefixItems: p.prefix.map(
                (n, i) => render(i < minItems ? n : stripUndefined(n))),
        }),
        ...(minItems === 0 ? {} : { minItems }),
        items: p.rest === undefined ? false : render(p.rest),
    }
}

/**
 * A set of objects: `properties` for the declared keys — a key admitting
 * **absence** is left out of `required`, every key has `undefined` stripped
 * from its printed schema ({@link stripUndefined}, JSON carrying no
 * `undefined`) — and `additionalProperties` for the rest. No `rest` leaves
 * the other keys unconstrained (lenient), matching rtti's open-struct
 * validation semantics.
 *
 * @type {(render: (n: Node) => Ts<typeof unknown>, rules: RuleSet) => (p: ObjectSet) => Ts<typeof unknown>}
 */
const objectSetSchema = (render, rules) => p => {
    const ents = definedEntries(p.props)
    const required = ents.filter(([, n]) => !admitsAbsence(rules)(n)).map(([k]) => k)
    return {
        type: 'object',
        ...(ents.length === 0 ? {} : {
            properties: Object.fromEntries(ents.map(
                ([k, n]) => /** @type {const} */ ([k, render(stripUndefined(n))]))),
        }),
        ...(required.length === 0 ? {} : { required }),
        ...(p.rest === undefined ? {} : { additionalProperties: render(p.rest) }),
    }
}

/**
 * The JSON Schema leaves of a union. A whole kind is its `type`, with
 * `bigint` as `integer`. No members is the always-false `{ "not": {} }`, one
 * member stands alone, and more are an `anyOf`.
 *
 * @type {(render: (n: Node) => Ts<typeof unknown>, rules: RuleSet) => UnionAlgebra<Ts<typeof unknown>>}
 */
const schemaAlgebra = (render, rules) => ({
    top: {},
    unit: unitSchema,
    whole: kind => ({ type: kind === 'bigint' ? 'integer' : kind }),
    number: constSchema,
    string: constSchema,
    bigint: bigintConstSchema,
    array: arraySetSchema(render, rules),
    object: objectSetSchema(render, rules),
    join: members =>
        members.length === 0 ? { not: {} }
        : members.length === 1 ? members[0]
        : { anyOf: members },
})

/**
 * The absent bit is masked before rendering, by `unionFold`: absence is not
 * a JSON value — it is spelled by a key's omission from `required`, or by
 * `minItems` — so it contributes no schema member, and `or(option, unknown)`
 * is the always-true `{}` like plain `unknown`.
 *
 * @type {(render: (n: Node) => Ts<typeof unknown>, rules: RuleSet) => (u: UnionSet) => Ts<typeof unknown>}
 */
const unionSchemaWith = (render, rules) => unionFold(schemaAlgebra(render, rules))

/** @type {(rules: RuleSet) => (n: Node) => Ts<typeof unknown>} */
const nodeSchema = rules => n =>
    typeof n === 'string' ? refSchema(rules)(n) : unionSchemaWith(nodeSchema(rules), rules)(n)

/** @type {(rules: RuleSet) => (u: UnionSet) => Ts<typeof unknown>} */
const unionSchema = rules => unionSchemaWith(nodeSchema(rules), rules)

/**
 * Converts a serializable RTTI {@link Data} (from `toData`) to a JSON Schema
 * (draft 2020-12) object.
 *
 * Every named rule is emitted exactly once under `$defs` and each reference
 * becomes a local `$ref` — self- and mutual recursion terminate, and the
 * root itself is a `$ref` when the entry is a named definition. Definition
 * names come from the data form (deterministic for equal canonical data)
 * and are JSON Pointer-escaped, then percent-encoded, for the `$ref`
 * fragment. A reference naming a missing definition panics.
 *
 * @type {(data: Data) => Ts<typeof unknown>}
 */
export const dataToJsonSchema = ([rules, entry]) => {
    const ruleEntries = definedEntries(rules)
    const root = nodeSchema(rules)(entry)
    return ruleEntries.length === 0 ? root : {
        ...root,
        $defs: Object.fromEntries(ruleEntries.map(
            ([name, u]) => /** @type {const} */ ([name, unionSchema(rules)(u)]))),
    }
}

/**
 * Converts an rtti `Type` to a JSON Schema (draft 2020-12) object, through
 * the canonical data form: `toData` first, then {@link dataToJsonSchema}.
 *
 * | rtti                                          | JSON Schema                                                                         |
 * |-----------------------------------------------|-------------------------------------------------------------------------------------|
 * | `boolean` / `number` / `string`               | `{ "type": "..." }`                                                                 |
 * | `bigint`                                      | `{ "type": "integer" }` (lossy; JSON integers are IEEE-754 doubles)                 |
 * | `unknown`                                     | `{}` (always-true schema)                                                           |
 * | `never` / `or()`                              | `{ "not": {} }` (no JSON value satisfies this)                                      |
 * | primitive const (`42`, `'x'`, `null`)         | `{ "const": <value> }`                                                              |
 * | `or(true, false)`                             | `{ "type": "boolean" }` (the union normalizes to the whole kind)                    |
 * | `bigint` const                                | `{ "const": Number(value) }` (lossy for \|value\| > MAX_SAFE_INTEGER)               |
 * | `undefined` const                             | `{ "not": {} }`                                                                     |
 * | struct `{ a: T, … }`                          | `{ "type": "object", "properties": { "a": …T… }, "required": [non-optional keys] }` |
 * | tuple `[A, B]`                                | `{ "type": "array", "prefixItems": […A…, …B…], "minItems": 2, "items": {} }`        |
 * | `array(T)`                                    | `{ "type": "array", "items": …T… }`                                                 |
 * | `record(T)`                                   | `{ "type": "object", "additionalProperties": …T… }`                                 |
 * | `or(...types)`                                | `{ "anyOf": […each…] }`, normalized and in canonical kind order                     |
 * | recursive schema                              | `{ "$ref": "#/$defs/<name>", "$defs": { "<name>": … } }`                            |
 *
 * The union rows follow the data form's normalization: operands are merged
 * kind-wise, literals covered by their whole kind are absorbed
 * (`or(42, number)` is all numbers), subsumed patterns are dropped, and
 * duplicates collapse — so structurally different but equivalent thunk
 * schemas produce the same JSON Schema.
 *
 * @type {(rtti: RttiType) => Ts<typeof unknown>}
 */
export const toJsonSchema = rtti => dataToJsonSchema(toData(rtti))
