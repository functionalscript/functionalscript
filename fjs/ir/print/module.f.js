/**
 * The code IR as text, the way a review reads it: a function per paragraph,
 * a `let`, a `block`, a `loop` and a `match` over lines of their own, and
 * every other term on one line where its parts fit there. An `if_` whose parts fit is
 * on one line too, and an `else` that is an `if_` continues it. A product is
 * its fields in braces, `{ i: 0.0, value: 0.0 }`, and a field of one reads
 * `r.value`.
 *
 * ```text
 * fn max(a: f64, b: f64) -> f64 =
 *     if lt(a, b) then b else a
 * ```
 *
 * An interface that the module imports comes first, as its binding, its
 * sealed types, its constants and its functions' signatures:
 *
 * ```text
 * import String from fjs:l0
 *     fn length(s: any.only(string)) -> u(31)
 * ```
 *
 * An interface that the target binds with instructions of its own, as L0's
 * `Memory`, says so after its ABI: `import Memory from fjs:l0, instructions`.
 *
 * The module's constants come next, each as its type and the term that
 * `init` evaluates, and a term reads a constant as its module and its name,
 * `self.k` or `Any.undefined`.
 *
 * A parameter that the callee owns reads `own v: any`, and a counted sealed
 * type names its counting functions after its tag's:
 * `kind: kind, carrier: i64, dup: dup, drop: drop`, and its copy variants:
 * `copy: undefined | null | boolean`. A type with string
 * literals names the variant that one holds and the function that makes it:
 * `literal: string by String.make_string`. A type that declares shapes
 * ([declared-shapes.md](../../../doc/sasha-gil/ir/declared-shapes.md))
 * lists them after that line, a line for each pattern as its mask and its
 * value: `owner: 0xffff000000000003/0x7ff9000000000002` for a word that
 * holds a count, `made: 0xffff000000000003/0x7ff9000000000002` for an
 * owner that a seal may make, `made: none` where it names none, which
 * is not the same as no such line, where a seal may make every owner, and `free string: 0xffffffffffffffff/0x7ff0000000000008`
 * for a word of a variant that holds no address. The tests that tell a
 * variant by its word follow, `test array: 0xffff000000000003/0x7ffb000000000002`,
 * and `not` before the mask where the word must differ. A type with no tag names its
 * carrier alone, and a function that gives back a parameter says so after
 * its result: `-> builder, gives back b`. A function of an interface that
 * may fail says so last, as definition.md marks it:
 * `fn throw(own v: any) -> never may fail`. A trap on misuse reads as the
 * builder that makes it: `misuse('count of 0')`.
 *
 * The text is for people and for golden proofs. Nothing reads it back: the
 * IR passes from one stage to the next as data.
 *
 * @module
 *
 * @import { ArmOf, Brand, Code, ConstantOf, Fn, Int, Interface, Module, Parts, Pattern, Sealed, SealedDef, Signature, Term, Trap, Type } from '../types.ts'
 */

import { encodeScalar } from '../../basen/base16/module.f.js'
import { codeUnitToString, stringToList } from '../../text/utf16/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { bool, definedBy, equal, never, unit } from '../module.f.js'

// types

/** `u(n)` and `i(n)` where a range is one of them, else `int(lo, hi)`. @type {(t: Int) => string} */
const showInt = ([, lo, hi]) => {
    const next = hi + 1n
    // `next` is a power of two
    const power = hi >= 0n && (next & hi) === 0n
    const width = next.toString(2).length
    return power && lo === 0n && hi > 0n ? `u(${width - 1})`
        : power && lo === -next ? `i(${width})`
        : `int(${lo}, ${hi})`
}

/** @type {(show: (t: Type) => string, parts: Parts) => string} */
const showParts = (show, parts) => parts.map(([name, t]) => `${name}: ${show(t)}`).join(', ')

/** A sealed type by its name, and the variants it keeps where it keeps some: `any`, `any.only(number)`. @type {(t: Sealed) => string} */
const showSealed = ([, , name, only]) => only === null ? name : `${name}.only(${only.join(', ')})`

/**
 * A type as text: `unit`, `never` and `bool` by their names, a product as
 * its fields in braces, a sealed type as its interface names it, a code
 * type as `code([…], …)`, and any other sum as `sum({ … })`.
 *
 * @type {(t: Type) => string}
 */
export const show = t => {
    switch (t[0]) {
        case 'int': { return showInt(t) }
        case 'f64': case 'f64c': { return t[0] }
        case 'brand': { return t[1] }
        case 'product': { return equal(t, unit) ? 'unit' : `{ ${showParts(show, t[1])} }` }
        case 'sealed': { return showSealed(t) }
        case 'code': {
            const params = t[1].map(([mode, x]) => mode === 'own' ? `own ${show(x)}` : show(x))
            return `code([${params.join(', ')}], ${show(t[2])})`
        }
        default: { return equal(t, never) ? 'never' : equal(t, bool) ? 'bool' : `sum({ ${showParts(show, t[1])} })` }
    }
}

// terms

/** A float as a float: `1.0`, `-0.0`, `NaN`. @type {(v: number) => string} */
const showFloat = v => {
    const text = Object.is(v, -0) ? '-0' : `${v}`
    return [...text].every(c => c === '-' || (c >= '0' && c <= '9')) ? `${text}.0` : text
}

/** Whether a UTF-16 unit is a high surrogate, the first of a pair. @type {(u: number) => boolean} */
const isHigh = u => u >= 0xd800 && u <= 0xdbff

/** Whether a UTF-16 unit is a low surrogate, the second of a pair. @type {(u: number) => boolean} */
const isLow = u => u >= 0xdc00 && u <= 0xdfff

/** JSON's short escapes, by the unit that each spells. @type {readonly (readonly [number, string])[]} */
const shortEscapes = [[0x22, '\\"'], [0x5c, '\\\\'], [0x08, '\\b'], [0x0c, '\\f'], [0x0a, '\\n'], [0x0d, '\\r'], [0x09, '\\t']]

/**
 * A string as the IR's text spells a literal of it, which is how JSON
 * quotes it: a quote, a backslash and a control character escaped, the
 * short way where JSON has one, and a surrogate that is not one of a pair
 * as its `\u` escape. Every other unit is itself.
 *
 * @type {(s: string) => string}
 */
export const quote = s => {
    const units = toArray(stringToList(s))
    const spelled = units.map((u, k) => {
        const short = shortEscapes.find(([x]) => x === u)
        const lone = isHigh(u) ? !isLow(units[Number(k + 1)] ?? 0) : isLow(u) && !isHigh(units[Number(k - 1)] ?? 0)
        return short !== undefined ? short[1] : u < 0x20 || lone ? `\\u${encodeScalar(4)(u)}` : codeUnitToString(u)
    })
    return `"${spelled.join('')}"`
}

/**
 * A literal: an integer of the range that holds it alone, a float of
 * `f64c`, and a string of `any.only(string)`, [quoted](#quote), as their
 * values; any other with its type.
 *
 * @type {(type: Type, value: bigint | number | string) => string}
 */
const showLit = (type, value) => {
    const text = typeof value === 'bigint' ? `${value}` : typeof value === 'string' ? quote(value) : showFloat(value)
    const plain = type[0] === 'int' ? type[1] === value && type[2] === value
        : type[0] === 'sealed' ? type[1] === 'Any' && type[2] === 'any' && type[3]?.length === 1 && type[3][0] === 'string'
        : type[0] === 'f64c'
    return plain ? text : `${text} as ${show(type)}`
}

/** @type {(module: string, name: string) => string} */
const callee = (module, name) => module === 'self' ? name : `${module}.${name}`

/** @type {(label: string) => string} */
const transfer = label => label === 'return' ? 'return' : `br ${label}`

/** Whether a `match` is an `if_`: its arms are `true`, then `false`, and name nothing. @type {(arms: readonly ArmOf<Term>[]) => boolean} */
const isIf = arms => equal(arms.map(([variants, binder]) => [variants, binder]), [[['true'], null], [['false'], null]])

/** A trap as its builder writes it, the reason quoted: `trap('not number')`, or `misuse('count of 0')` for one on misuse, and `assumed('count of 0')` for one that a release build assumes away. @type {(t: Trap) => string} */
const showTrap = ([, reason, mark]) => {
    const quoted = [...reason].map(c => c === "'" || c === '\\' ? `\\${c}` : c).join('')
    return `${mark ?? 'trap'}('${quoted}')`
}

/** The range that `trunc_sat` saturates to or the type that `seal`, `code_at` or `as` makes, as the first of its parts, and nothing for any other operator. @type {(t: Int | Sealed | Code | Brand | undefined) => readonly string[]} */
const target = t => t === undefined ? [] : [show(t)]

/**
 * A term on one line, or `null` where a part of it needs lines of its own:
 * a `let`, a `block`, a `loop`, a `match` other than an `if_`, and an
 * `if_` whose `then` is a `match`, since `if a then if b then c else d
 * else e` reads as nothing.
 *
 * @type {(t: Term) => string | null}
 */
const flat = t => {
    /** @type {(head: string, parts: readonly Term[], lead?: readonly string[]) => string | null} */
    const apply = (head, parts, lead = []) => {
        const texts = parts.map(flat)
        return texts.includes(null) ? null : `${head}(${[...lead, ...texts].join(', ')})`
    }
    switch (t[0]) {
        case 'lit': { return showLit(t[1], t[2]) }
        case 'get': { return t[1] }
        case 'op': { return apply(t[1], t[2], target(t[3])) }
        case 'call': { return apply(callee(t[1], t[2]), t[3]) }
        case 'code': { return `code(${t[1]})` }
        case 'call_ref': { return apply('call_ref', [t[1], ...t[2]]) }
        case 'make': {
            const texts = t[1].map(([k, x]) => [k, flat(x)])
            return texts.some(([, x]) => x === null) ? null
                : texts.length === 0 ? '{}'
                : `{ ${texts.map(([k, x]) => `${k}: ${x}`).join(', ')} }`
        }
        case 'field': {
            const [, e, name] = t
            const text = flat(e)
            return text === null ? null : e[0] === 'match' || e[0] === 'br' ? `(${text}).${name}` : `${text}.${name}`
        }
        case 'variant': { return equal(t[3], ['make', []]) ? t[2] : apply(t[2], [t[3]]) }
        case 'match': {
            const [, e, arms] = t
            const texts = isIf(arms) && arms[0][2][0] !== 'match' ? [e, arms[0][2], arms[1][2]].map(flat) : [null]
            return texts.includes(null) ? null : `if ${texts[0]} then ${texts[1]} else ${texts[2]}`
        }
        case 'br': {
            const value = flat(t[2])
            return value === null ? null : `${transfer(t[1])} ${value}`
        }
        case 'trap': { return showTrap(t) }
        case 'constant': { return `${t[1]}.${t[2]}` }
        default: { return null }
    }
}

/** A head, then a term: on the same line where it fits there, else on lines of their own below. @type {(lines: (t: Term, pad: string) => readonly string[], pad: string, head: string, x: Term) => readonly string[]} */
const headed = (lines, pad, head, x) => {
    const text = flat(x)
    return text === null ? [`${pad}${head}`, ...lines(x, `${pad}    `)] : [`${pad}${head} ${text}`]
}

/** Lines, with a comma after the last where more follows. @type {(ls: readonly string[], more: boolean) => readonly string[]} */
const comma = (ls, more) => more ? [...ls.slice(0, -1), `${ls.at(-1)},`] : ls

/**
 * A loop's parameters, each with its type and its first value: on the line
 * of the label where every first value fits there, else a parameter to a
 * line, and a first value that needs lines below it.
 *
 * @type {(lines: (t: Term, pad: string) => readonly string[], pad: string, label: string, params: readonly (readonly [string, Type, Term])[]) => readonly string[]}
 */
const loopHead = (lines, pad, label, params) => {
    const heads = params.map(([k, x]) => `${k}: ${show(x)} =`)
    const firsts = params.map(([, , first]) => flat(first))
    return !firsts.includes(null) ? [`${pad}loop ${label} (${heads.map((h, j) => `${h} ${firsts[Number(j)]}`).join(', ')})`] : [
        `${pad}loop ${label} (`,
        ...params.flatMap(([, , first], j) => comma(headed(lines, `${pad}    `, heads[Number(j)], first), j < params.length - 1)),
        `${pad})`,
    ]
}

/** @type {(t: Term, pad: string) => readonly string[]} */
const lines = (t, pad) => {
    const inner = `${pad}    `
    /** @type {(head: string, x: Term) => readonly string[]} */
    const after = (head, x) => headed(lines, pad, head, x)
    /** An application on one line, or its parts on lines of their own, separated by commas. @type {(head: string, parts: readonly Term[], lead?: readonly string[]) => readonly string[]} */
    const apply = (head, parts, lead = []) => {
        const texts = parts.map(flat)
        return !texts.includes(null) ? [`${pad}${head}(${[...lead, ...texts].join(', ')})`] : [
            `${pad}${head}(`,
            ...lead.map(x => `${inner}${x},`),
            ...parts.flatMap((x, k) => comma(lines(x, inner), k < parts.length - 1)),
            `${pad})`,
        ]
    }
    switch (t[0]) {
        case 'lit': { return [`${pad}${showLit(t[1], t[2])}`] }
        case 'get': { return [`${pad}${t[1]}`] }
        case 'let': {
            const [, name, e, body] = t
            return [...after(`let ${name} =`, e), ...lines(body, pad)]
        }
        case 'op': { return apply(t[1], t[2], target(t[3])) }
        case 'call': { return apply(callee(t[1], t[2]), t[3]) }
        case 'code': { return [`${pad}code(${t[1]})`] }
        case 'call_ref': { return apply('call_ref', [t[1], ...t[2]]) }
        case 'make': {
            const one = flat(t)
            return one !== null ? [`${pad}${one}`] : [
                `${pad}{`,
                ...t[1].flatMap(([k, x], j) => comma(headed(lines, inner, `${k}:`, x), j < t[1].length - 1)),
                `${pad}}`,
            ]
        }
        case 'field': {
            const one = flat(t)
            return one !== null ? [`${pad}${one}`] : [`${pad}(`, ...lines(t[1], inner), `${pad}).${t[2]}`]
        }
        case 'variant': { return equal(t[3], ['make', []]) ? [`${pad}${t[2]}`] : apply(t[2], [t[3]]) }
        case 'match': {
            const [, e, arms] = t
            const one = flat(t)
            if (one !== null) { return [`${pad}${one}`] }
            if (isIf(arms)) {
                return [...after('if', e), `${pad}then`, ...lines(arms[0][2], inner), `${pad}else`, ...lines(arms[1][2], inner)]
            }
            return [...after('match', e), ...arms.flatMap(([variants, binder, body]) => [
                `${pad}  ${variants === null ? 'else' : variants.join(' | ')}${binder === null ? '' : ` as ${binder}`} =>`,
                ...lines(body, inner),
            ])]
        }
        case 'block': { return [`${pad}block ${t[1]}: ${show(t[2])}`, ...lines(t[3], inner)] }
        case 'loop': { return [...loopHead(lines, pad, t[1], t[2]), ...lines(t[3], inner)] }
        case 'br': { return after(transfer(t[1]), t[2]) }
        case 'constant': { return [`${pad}${t[1]}.${t[2]}`] }
        default: { return [`${pad}${showTrap(t)}`] }
    }
}

/** A signature after `fn` and its name. @type {(name: string, s: Signature) => string} */
const showSignature = (name, { params, result, returns, fails, counts }) =>
    `fn ${name}(${params.map(([k, t, mode]) => `${mode === 'own' ? 'own ' : ''}${k}: ${show(t)}`).join(', ')}) -> ${show(result)}${returns === undefined ? '' : `, gives back ${returns}`}${fails === true ? ' may fail' : ''}${counts === undefined ? '' : ` counts ${counts}`}`

/** A function as its inline hint, if it has one, its signature and body. @type {(name: string, f: Fn) => readonly string[]} */
const showFn = (name, f) => [`${f.inline === undefined ? '' : `inline ${f.inline} `}${showSignature(name, f)} =`, ...lines(f.body, '    ')]

/** A constant as its type and its term. @type {(name: string, c: ConstantOf<Term>) => readonly string[]} */
const showConstant = (name, { type, value, guarded }) => [`${guarded === true ? 'guarded ' : ''}const ${name}: ${show(type)} =`, ...lines(value, '    ')]

/** A pattern of a word's bits, as its mask and the value under it: `0xfff0000000000003/0x7ff0000000000002`. @type {(p: Pattern) => string} */
const showPattern = ([mask, value]) => `0x${mask.toString(16)}/0x${value.toString(16)}`

/** The sealed types of an interface or of a module that defines them, a line for each and one for its parts. @type {(types: readonly (readonly [string, SealedDef])[]) => readonly string[]} */
const showTypes = types => types.flatMap(([type, { variants, kind, carrier, dup, drop, copy, literal, shapes, tests = [] }]) => [
    `    type ${type} = ${variants.join(' | ')}`,
    `        ${kind === undefined ? '' : `kind: ${kind}, `}carrier: ${carrier}${dup === undefined ? '' : `, dup: ${dup}`}${drop === undefined ? '' : `, drop: ${drop}`}${copy === undefined ? '' : `, copy: ${copy.join(' | ')}`}${literal === undefined ? '' : `, literal: ${literal.variant} by ${literal.module}.${literal.member}`}`,
    ...(shapes === undefined ? [] : [
        ...shapes.owners.map(p => `        owner: ${showPattern(p)}`),
        ...(shapes.made === undefined ? [] : shapes.made.length === 0 ? ['        made: none'] : shapes.made.map(p => `        made: ${showPattern(p)}`)),
        ...shapes.free.map(([variant, mask, value]) => `        free ${variant}: ${showPattern([mask, value])}`),
    ]),
    ...tests.map(([variant, mask, value, same]) => `        test ${variant}: ${same ? '' : 'not '}${showPattern([mask, value])}`),
])

/** An interface as its binding, whether the target binds it, its sealed types, its constants and its functions' signatures. @type {(name: string, i: Interface) => readonly string[]} */
const showInterface = (name, { abi, instructions, types, constants = [], functions }) => [
    `import ${name} from ${abi}${instructions === true ? ', instructions' : ''}`,
    ...showTypes(types),
    ...constants.map(([k, t]) => `    const ${k}: ${show(t)}`),
    ...functions.map(([k, s]) => `    ${showSignature(k, s)}`),
]

/**
 * A module as text: the interfaces it imports, the types it defines, then
 * its constants and its functions, in their order, each after a blank line
 * but the first, and its exports last.
 *
 * @type {(m: Module) => string}
 */
export const print = m => [
    ...[
        ...m.imports.map(([name, i]) => showInterface(name, i)),
        ...(m.defines === undefined ? [] : [[`define ${definedBy(m)}`, ...showTypes(m.defines.types)]]),
        ...(m.constants ?? []).map(([name, c]) => showConstant(name, c)),
        ...m.functions.map(([name, f]) => showFn(name, f)),
    ].flatMap((paragraph, k) => [...(k === 0 ? [] : ['']), ...paragraph]),
    ...(m.exports.length === 0 ? [] : ['', `export ${m.exports.join(', ')}`]),
].map(line => `${line}\n`).join('')
