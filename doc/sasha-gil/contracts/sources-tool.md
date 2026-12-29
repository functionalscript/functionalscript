# Sources: the contracts prototype

The code of the prototype that [format.md](./format.md) describes, as it
stood on 2026-12-28 on a local branch over main `e373b9e0`. It is not on
`main`. It is kept here whole so that the notes do not depend on that
branch: writing each listing to the path in its heading restores the tool.

## The tool

### `fjs/dev/contracts/module.f.js`

````js
/**
 * Contracts of FunctionalScript functions, read from JSDoc. A spec is an FJS
 * function in a tag of the constant's own documentation:
 *
 * ```js
 * /**
 *  * @requires {b => b > 0n}
 *  * @requires {b => v => v >= 0n}
 *  * @ensures {b => v => r => (r - 1n) * b < v && v <= r * b}
 *  *\/
 * export const divUp = b => v => (v + b - 1n) / b
 * ```
 *
 * `@requires` takes the function's parameters, as many calls of them as it
 * needs. `@ensures` takes them all and then the answer. A spec sees the
 * module's scope and the names a `@spec { a } from './b.f.js'` line of the
 * module's documentation imports, which the module's own code never sees.
 *
 * {@link contracts} rewrites the text; the host half that runs the checks is
 * `register.mjs`. The text is read by the tokenizer, so a tag in a string or a
 * `//` comment is not one.
 *
 * @module
 *
 * @import { JsToken } from '../../ebnf/lib/js/types.ts'
 * @import { Contract, Contracts, Kind, Spec, _At, _Constant, _Insert, _Top } from './types.ts'
 * @import { StateScan } from '../../types/function/operator/types.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { isTrivia } from '../../ebnf/lib/js/module.f.js'
import { _positions, tokenize } from '../../js/tokenizer/module.f.js'
import { codePointListToString, stringToCodePointList } from '../../text/utf16/module.f.js'
import { stringifySorted as stringify } from '../../media/json/module.f.js'
import { stateScan } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { at as mapGet, fromEntries } from '../../types/ordered_map/module.f.js'

/** @type {(kind: string) => boolean} */
const isOpen = kind => ['(', '[', '{', 'templateHead'].includes(kind)

/** @type {(kind: string) => boolean} */
const isClose = kind => [')', ']', '}', 'templateTail'].includes(kind)

/** @type {(token: JsToken) => string} */
const valueOf = token => 'value' in token ? `${token.value}` : ''

/**
 * The tokens of `text`, whitespace dropped, each with the offset of its first
 * code point. Refuses a text that is not JavaScript.
 *
 * @type {(path: string) => (text: string) => readonly _At[]}
 */
const read = path => text => {
    const input = toArray(stringToCodePointList(text))
    const tokens = toArray(tokenize(input)(path))
    const offsets = fromEntries(_positions(path)(input).map(({ line, column }, i) => [`${line}:${column}`, i]))
    return tokens.flatMap(({ token, metadata: { line, column } }) => {
        assert(token.kind !== 'error', [`${path}:${line}:${column}`, token, text])
        const start = assertNotNullish(mapGet(`${line}:${column}`)(offsets), 'a token at no position')
        return token.kind === 'ws' || token.kind === 'nl' ? [] : [{ kind: token.kind, value: valueOf(token), start }]
    })
}

/**
 * The tokens at depth 0 of a text's brackets, each with its index in `tokens`.
 *
 * @type {(tokens: readonly _At[]) => readonly _Top[]}
 */
const topLevel = tokens => {
    /** @type {StateScan<_At, number, number>} */
    const step = ({ kind }, depth) => isClose(kind) ? [depth - 1, depth - 1] : [depth, isOpen(kind) ? depth + 1 : depth]
    const depths = toArray(stateScan(step)(0)(tokens))
    return tokens.flatMap((token, index) => depths[Number(index)] === 0 ? [{ ...token, index }] : [])
}

/**
 * The arrows a spec starts with: `a => ({ b }) => r => …` has three. At depth
 * 0 a parameter in brackets is its two brackets side by side.
 *
 * @type {(source: string) => number}
 */
const levelsOf = source => {
    const tokens = topLevel(read(source)(source))
    let count = 0
    let i = 0
    while (true) {
        const arrow = i + (tokens[Number(i)].kind === '(' ? 2 : 1)
        if (arrow >= tokens.length || tokens[Number(arrow)].kind !== '=>') { return count }
        count += 1
        i = arrow + 1
    }
}

/** A line of a documentation comment without its leading star. @type {(line: string) => string} */
const unstarred = line => {
    const text = line.trimStart()
    return text.startsWith('*') ? text.slice(1) : text
}

/**
 * The block tags of a documentation comment: a line that starts with `@` and
 * what follows it up to the next one.
 *
 * @type {(comment: string) => readonly string[]}
 */
const tagsOf = comment => {
    if (!comment.startsWith('*')) { return [] }
    const lines = comment.split('\n').map(line => {
        const text = unstarred(line)
        const trimmed = text.trimStart()
        return trimmed.startsWith('@') ? trimmed : text
    })
    return `\n${lines.join('\n')}`.split('\n@').slice(1)
}

/** @type {(kind: Kind) => (tag: string) => readonly Spec[]} */
const specOf = kind => tag => {
    if (!tag.startsWith(`${kind} `)) { return [] }
    const text = tag.slice(kind.length).trim()
    assert(text.startsWith('{') && text.endsWith('}'), [`@${kind} takes one function in braces`, tag])
    const source = text.slice(1, -1).trim()
    const levels = levelsOf(source)
    assert(levels > (kind === 'ensures' ? 1 : 0), [`@${kind} takes a function of the parameters${kind === 'ensures' ? ', then of the answer' : ''}`, tag])
    return [{ kind, levels, source }]
}

/** The preconditions, then the postconditions. @type {(comment: string) => readonly Spec[]} */
const specsOf = comment => {
    const tags = tagsOf(comment)
    return [...tags.flatMap(specOf('requires')), ...tags.flatMap(specOf('ensures'))]
}

/** @type {(comment: string) => readonly string[]} */
const importsOf = comment =>
    tagsOf(comment).flatMap(tag => tag.startsWith('spec ') ? [tag.slice(5).trim()] : [])

/** Whether a token starts a statement of a module. @type {(kind: JsToken['kind']) => boolean} */
const isStart = kind => kind === 'export' || kind === 'const' || kind === 'import' || kind === 'eof'

/** @type {(input: readonly number[]) => (inserts: readonly _Insert[]) => string} */
const insertAll = input => inserts => {
    const ends = [...inserts.slice(1).map(([at]) => at), input.length]
    return inserts.map(([at, text], i) => `${text}${codePointListToString(input.slice(at, ends[Number(i)]))}`).join('')
}

/**
 * The constant a documentation comment stands before, with where its value
 * starts and ends.
 *
 * @type {(path: string) => (tokens: readonly _At[]) => (comment: _At) => _Constant}
 */
const constantAfter = path => tokens => {
    const top = topLevel(tokens)
    return comment => {
        const position = top.findIndex(({ start }) => start === comment.start)
        // nothing follows a comment that is not at module scope
        const after = position === -1 ? [] : top.slice(position + 1, position + 5)
        const statement = after.map(({ kind }) => kind).join(' ')
        const exported = statement.startsWith('export const id =')
        assert(exported || statement.startsWith('const id ='), [`${path}: a spec belongs to the documentation of a module-scope constant`, comment.value])
        const [name, equal] = after.slice(exported ? 2 : 1)
        const next = assertNotNullish(top.find(({ index, kind }) => index > equal.index && isStart(kind)))
        const last = assertNotNullish(top.filter(({ index, kind }) => index >= equal.index && index < next.index && !isTrivia(kind) && kind !== ';').at(-1))
        return {
            constant: name.value,
            start: tokens[Number(equal.index + 1)].start,
            end: tokens[Number(last.index + 1)].start,
        }
    }
}

/** @type {(path: string) => (contract: Contract) => string} */
const callOf = path => ({ constant, specs }) =>
    `$contract(${stringify(`${path}: ${constant}`)}, [${specs.map(({ kind, levels, source }) => `[${stringify(kind)}, ${levels}, ${source}, ${stringify(source)}]`).join(', ')}])(`

/** @type {(types: string) => (contract: Contract) => readonly string[]} */
const typedOf = types => ({ constant, specs }) =>
    specs.map(({ kind, levels, source }, i) =>
        `/** @type {import(${stringify(types)}).${kind === 'requires' ? 'Requires' : 'Ensures'}<typeof ${constant}, ${levels}>} */\nconst $${constant}${i} = ${source}\n`)

/**
 * What the tags of the module `text` say, and the module with them in force.
 * `runtime` is the specifier of the module that exports `contract`, `types`
 * of this directory's `types.ts`. Refuses a spec whose place or shape says
 * nothing, rather than dropping it.
 *
 * @type {(options: { readonly runtime: string, readonly types: string }) => (path: string) => (text: string) => Contracts}
 */
export const contracts = ({ runtime, types }) => path => text => {
    const input = toArray(stringToCodePointList(text))
    const tokens = read(path)(text)
    const comments = tokens.filter(({ kind }) => kind === '/*')
    const imports = comments.flatMap(({ value }) => importsOf(value))
    const constantOf = constantAfter(path)(tokens)
    const found = comments.flatMap(comment => {
        const specs = specsOf(comment.value)
        return specs.length === 0 ? [] : [{ specs, ...constantOf(comment) }]
    })
    const front = imports.map(clause => `import ${clause}; `).join('')
    /** @type {readonly _Insert[]} */
    const wraps = found.flatMap(({ constant, specs, start, end }) => [
        /** @type {const} */ ([start, callOf(path)({ constant, specs })]),
        /** @type {const} */ ([end, ');']),
    ])
    return {
        imports,
        contracts: found.map(({ constant, specs }) => ({ constant, specs })),
        checked: insertAll(input)([[0, `import { contract as $contract } from ${stringify(runtime)}; ${front}`], ...wraps]),
        typed: `${text}\n${front}\n${found.flatMap(typedOf(types)).join('')}`,
    }
}
````

### `fjs/dev/contracts/types.ts`

````ts
/**
 * Types for contracts on FunctionalScript functions: the specs read from
 * JSDoc, and what a spec's type is for a function's type.
 *
 * @module
 */

import type { JsToken } from '../../ebnf/lib/js/types.ts'

/** The two tags that hold a spec. */
export type Kind = 'requires' | 'ensures'

/** One spec: how many calls it takes to answer, and its source text. */
export type Spec = {
    readonly kind: Kind
    /** The arrows at the start of the source: `a => b => r => …` has 3. */
    readonly levels: number
    readonly source: string
}

/** A module-scope constant with specs, by its name. */
export type Contract = {
    readonly constant: string
    readonly specs: readonly Spec[]
}

/** What the tags of a module say. */
export type Contracts = {
    /** What follows `@spec`: import clauses for names only specs use. */
    readonly imports: readonly string[]
    readonly contracts: readonly Contract[]
    /** The module with each constant that has specs wrapped in its checks. */
    readonly checked: string
    /** The module with each spec as a typed constant at its end, for `tsc`. */
    readonly typed: string
}

/** The type of a precondition of `F`: `F`'s parameters, answering `boolean` after `N` calls. */
export type Requires<F, N extends number, D extends readonly 0[] = [0]> =
    F extends (...a: infer A extends readonly any[]) => infer R
        ? (...a: A) => D['length'] extends N ? boolean : Requires<R, N, readonly [...D, 0]>
        : never

/** The type of a postcondition of `F`: `N - 1` calls of parameters, then the answer. */
export type Ensures<F, N extends number, D extends readonly 0[] = [0]> =
    D['length'] extends N
        ? (r: F) => boolean
        : F extends (...a: infer A extends readonly any[]) => infer R
            ? (...a: A) => Ensures<R, N, readonly [...D, 0]>
            : never

/** A piece of text to insert, before the code point at an offset. */
export type _Insert = readonly [at: number, text: string]

/** A token as the reader needs it: its kind, its text value, and where it starts. */
export type _At = {
    readonly kind: JsToken['kind']
    readonly value: string
    readonly start: number
}

/** A token outside every bracket, with its index among all tokens. */
export type _Top = _At & { readonly index: number }

/** A constant's name, and where its value starts and ends. */
export type _Constant = {
    readonly constant: string
    readonly start: number
    readonly end: number
}
````

### `fjs/dev/contracts/runtime.mjs`

````js
/**
 * The host half of a contract: it counts calls and records what broke. It
 * imports nothing, so the demo page runs this same text in a browser.
 */

/** While a spec runs, the functions it calls are not checked. */
let inSpec = false

/** @type {Map<string, number>} */
export const calls = new Map()

/** @type {Error[]} */
export const violations = []

/** A broken contract. */
export class ContractError extends Error {
    /** @param {string} kind @param {string} message */
    constructor(kind, message) {
        super(message)
        this.kind = kind
    }
}

/** @type {(items: readonly string[]) => string} */
const listed = items => [...items.slice(0, 12), ...items.length > 12 ? ['…'] : []].join(', ')

/** A value as short text, near the source that writes it. @type {(value: unknown) => string} */
export const show = value => {
    if (typeof value === 'bigint') {
        const text = `${value}n`
        return text.length > 40 ? `${text.slice(0, 20)}…(${text.length - 1} digits)` : text
    }
    if (typeof value === 'function') { return value.name === '' ? '(function)' : value.name }
    if (value instanceof Array) { return `[${listed(value.map(show))}]` }
    if (typeof value === 'object' && value !== null) { return `{ ${listed(Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`))} }` }
    return typeof value === 'string' ? JSON.stringify(value.length > 80 ? `${value.slice(0, 80)}…` : value) : Object.is(value, -0) ? '-0' : String(value)
}

/** @type {(f: () => unknown) => unknown} */
const quietly = f => {
    inSpec = true
    try { return f() } finally { inSpec = false }
}

/** @type {(name: string, spec: any, args: readonly unknown[][], answer: readonly unknown[]) => void} */
const hold = (name, [kind, , , source, partial], args, answer) => {
    const ok = quietly(() => partial(...(answer.length === 0 ? args[args.length - 1] : answer)))
    if (ok === true) { return }
    const at = args.map(a => `(${a.map(show).join(', ')})`).join('')
    const error = new ContractError(kind, `${name}${at}${answer.length === 0 ? '' : ` = ${show(answer[0])}`} breaks @${kind} {${source}}${ok === false ? '' : `, which answered ${show(ok)}`}`)
    violations.push(error)
    throw error
}

/**
 * `f` with its specs checked at each call. `level` is the call it takes next.
 *
 * @type {(name: string, f: any, specs: readonly any[], level: number, before: readonly unknown[][]) => any}
 */
const wrap = (name, f, specs, level, before) => {
    /** @type {(...args: unknown[]) => unknown} */
    const checked = (...args) => {
        if (inSpec) { return f(...args) }
        const all = [...before, args]
        if (level === 1) { calls.set(name, (calls.get(name) ?? 0) + 1) }
        for (const spec of specs) { if (spec[0] === 'requires' && spec[1] === level) { hold(name, spec, all, []) } }
        const answer = f(...args)
        /** @type {any[]} */
        const rest = []
        for (const spec of specs) {
            const [kind, levels, , source, partial] = spec
            if (levels <= level) { continue }
            const next = [kind, levels, null, source, quietly(() => partial(...args))]
            if (kind === 'ensures' && levels === level + 1) { hold(name, next, all, [answer]) } else { rest.push(next) }
        }
        return rest.length === 0 ? answer : wrap(name, answer, rest, level + 1, all)
    }
    return Object.defineProperties(checked, { name: { value: f.name }, length: { value: f.length } })
}

/** What an instrumented module calls. @type {(name: string, specs: readonly any[]) => (f: any) => any} */
export const contract = (name, specs) => {
    calls.set(name, 0)
    return f => wrap(name, f, specs.map(([kind, levels, spec, source]) => [kind, levels, null, source, spec]), 1, [])
}

/** The combinations of one list per call. @type {(calls: readonly (readonly unknown[][])[]) => readonly unknown[][][]} */
const product = calls => calls.reduce(
    (/** @type {unknown[][][]} */ before, lists) => before.flatMap(path => lists.map(args => [...path, args])),
    [[]])

/**
 * Calls each function of `module` that `inputs` names on every combination of
 * its inputs. One that its own `@requires` refuses is `outside`; any other
 * throw is a failure, as is a broken `@ensures`. The shortest comes first.
 *
 * @type {(module: any, inputs: Readonly<Record<string, readonly (readonly unknown[][])[]>>) =>
 *  readonly { readonly name: string, readonly held: number, readonly outside: number, readonly broken: readonly string[] }[]}
 */
export const explore = (module, inputs) => Object.entries(inputs).map(([name, calls]) => {
    let held = 0
    let outside = 0
    /** @type {string[]} */
    const broken = []
    for (const path of product(calls)) {
        try {
            path.reduce((f, args) => f(...args), module[name])
            held += 1
        } catch (error) {
            // only the function's own precondition excuses a call; one it breaks inside is its bug
            if (error instanceof ContractError && error.kind === 'requires' && error.message.includes(`: ${name}(`)) { outside += 1 } else {
                broken.push(error instanceof ContractError ? error.message : `${name}${path.map(args => `(${args.map(show).join(', ')})`).join('')} throws ${error}`)
            }
        }
    }
    return { name, held, outside, broken: broken.toSorted((a, b) => a.length - b.length) }
})
````

### `fjs/dev/contracts/register.mjs`

````js
/**
 * Loads every `.f.js` module with specs with its checks in force:
 *
 * ```sh
 * node --import ./fjs/dev/contracts/register.mjs <program>
 * ```
 *
 * A broken contract throws where it breaks. It is reported at the exit too,
 * and fails the process, since the program may expect a throw there.
 */

import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calls, violations } from './runtime.mjs'

// The tool reads modules with modules it may itself have to check, so its own
// graph is loaded apart, under `?contracts`, and never checked.
const own = '?contracts'

const runtime = new URL('./runtime.mjs', import.meta.url).href

registerHooks({
    resolve: (specifier, context, next) => {
        const result = next(specifier, context)
        return context.parentURL?.endsWith(own) && result.url.startsWith('file:')
            ? { ...result, url: `${result.url}${own}` }
            : result
    },
})

const { contracts } = await import(`./module.f.js${own}`)
const read = contracts({ runtime, types: './types.ts' })

registerHooks({
    load: (url, context, next) => {
        if (!url.endsWith('.f.js')) { return next(url, context) }
        const path = fileURLToPath(url)
        const text = readFileSync(path, 'utf8')
        // only to save the reading: whether a tag is a spec is the reader's answer
        if (!text.includes('@requires') && !text.includes('@ensures')) { return next(url, context) }
        const found = read(relative(process.cwd(), path))(text)
        return found.contracts.length === 0
            ? next(url, context)
            : { format: 'module', source: found.checked, shortCircuit: true }
    },
})

process.on('exit', () => {
    const counted = [...calls].map(([name, count]) => `  ${count} ${name}`)
    if (process.env.FJS_CONTRACTS_CALLS !== undefined) { console.error(`contracts, calls checked:\n${counted.join('\n')}`) }
    if (violations.length === 0) { return }
    console.error(`${violations.length} broken contracts:`)
    for (const { message } of violations.slice(0, 20)) { console.error(`  ${message}`) }
    process.exitCode = 1
})
````

### `fjs/dev/contracts/check.mjs`

````js
/**
 * Calls each function with contracts on every combination of its inputs:
 *
 * ```sh
 * node --import ./fjs/dev/contracts/register.mjs ./fjs/dev/contracts/check.mjs fjs/types/bigint
 * ```
 *
 * A directory's `inputs.f.js` exports `inputs`: for a function by its name,
 * the argument lists of each of its calls.
 */

import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { explore, violations } from './runtime.mjs'

let failed = false
for (const directory of process.argv.slice(2)) {
    const url = pathToFileURL(resolve(directory)).href
    const module = await import(`${url}/module.f.js`)
    const { inputs } = await import(`${url}/inputs.f.js`)
    for (const { name, held, outside, broken } of explore(module, inputs)) {
        failed ||= broken.length > 0 || held === 0
        console.log(`${broken.length > 0 ? 'BROKEN' : held === 0 ? 'NEVER CALLED' : 'ok'} ${directory} ${name}: held ${held}, outside @requires ${outside}, broken ${broken.length}`)
        for (const message of broken.slice(0, 3)) { console.log(`    ${message}`) }
    }
}
// reported above already
violations.length = 0
process.exitCode = failed ? 1 : 0
````

### `fjs/dev/contracts/proof.f.js`

````js
import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { contracts } from './module.f.js'

const read = contracts({ runtime: 'run', types: './types.ts' })('m')

const front = 'import { contract as $contract } from "run"; '

const divUp = [
    '/**',
    ' * The quotient, rounded up.',
    ' *',
    " * @spec { near } from './spec.f.js'",
    ' * @type {(b: bigint) => (v: bigint) => bigint}',
    ' * @requires {b => b > 0n}',
    ' * @ensures {b => (v) =>',
    ' *     r => near(b, v, r)}',
    ' */',
    'export const divUp = b => {',
    '    const m = b - 1n',
    '    return v => (v + m) / b',
    '}',
].join('\n')

export const proof = {
    reads: () => {
        const { imports, contracts } = read(`${divUp}\n`)
        assertStructurallySame(imports, ["{ near } from './spec.f.js'"])
        assertStructurallySame(contracts, [{
            constant: 'divUp',
            specs: [
                { kind: 'requires', levels: 1, source: 'b => b > 0n' },
                { kind: 'ensures', levels: 3, source: 'b => (v) =>\n     r => near(b, v, r)' },
            ],
        }])
    },
    // the value alone is wrapped: what stands before and after it stays
    checks: () => {
        const { checked } = read('/** @requires {(a, { b }) => a} */\nconst f = (a, { b }) => [a, b]; // end\nexport const g = f\n')
        assertEq(checked, `${front}/** @requires {(a, { b }) => a} */\nconst f = $contract("m: f", [["requires", 1, (a, { b }) => a, "(a, { b }) => a"]])((a, { b }) => [a, b]);; // end\nexport const g = f\n`)
    },
    checksTheLast: () => {
        const { checked } = read('/** @ensures {() => r => r === `}${1}`} */\nexport const f = () => `}${1}`')
        assertEq(checked, `${front}/** @ensures {() => r => r === \`}\${1}\`} */\nexport const f = $contract("m: f", [["ensures", 2, () => r => r === \`}\${1}\`, "() => r => r === \`}\${1}\`"]])(() => \`}\${1}\`);`)
    },
    types: () => {
        const { typed } = read(divUp)
        assert(typed.startsWith(`${divUp}\nimport { near } from './spec.f.js'; \n`), typed)
        assert(typed.includes('/** @type {import("./types.ts").Requires<typeof divUp, 1>} */\nconst $divUp0 = b => b > 0n\n'), typed)
        assert(typed.includes('/** @type {import("./types.ts").Ensures<typeof divUp, 3>} */\nconst $divUp1 = '), typed)
    },
    // a tag in a string, in another comment or inside a line is not one
    ignores: () => {
        const text = "// @requires {a => a}\n/* @requires {a => a} */\n/** Says `@requires {a => a}`. */\nexport const a = '/** @requires {a => a} */'\n"
        const { imports, contracts, checked } = read(text)
        assertStructurallySame([imports, contracts], [[], []])
        assertEq(checked, front + text)
    },
    throw: {
        noBraces: () => read('/** @requires a => a */\nconst f = a => a\n'),
        notAFunction: () => read('/** @requires {a} */\nconst f = a => a\n'),
        noAnswer: () => read('/** @ensures {r => r} */\nconst f = a => a\n'),
        notJavaScript: () => read('/** @requires {a => "} */\nconst f = a => a\n'),
        noConstant: () => read('/** @requires {a => a} */\nimport "a"\n'),
        aPattern: () => read('/** @requires {a => a} */\nconst [f] = [a => a]\n'),
        inside: () => read('const g = () => {\n/** @requires {a => a} */\nconst f = a => a\nreturn f }\n'),
    },
}
````

## The demo page

`build.mjs` puts the compiled tool, the runtime and the examples into
`template.html`:

```sh
npm start compile ./fjs/dev/contracts/module.f.js /tmp/tool.js
node fjs/dev/contracts/page/build.mjs /tmp/tool.js /tmp/contracts.html
```

### `fjs/dev/contracts/page/build.mjs`

````js
/**
 * Writes the demo page as one HTML file:
 *
 * ```sh
 * npm start compile ./fjs/dev/contracts/module.f.js /tmp/tool.js
 * node fjs/dev/contracts/page/build.mjs /tmp/tool.js /tmp/contracts.html
 * ```
 *
 * The page runs the same `contracts` and `runtime.mjs` as the command line.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { examples } from './examples.mjs'

const [tool, out] = process.argv.slice(2)

/** @type {(path: string) => string} */
const near = path => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Text that a script element may hold. @type {(text: string) => string} */
const inScript = text => text.replaceAll('</', '<\\/').replaceAll('<!--', '<\\!--')

// the runtime in a scope of its own, so that a module may use any name
const runtime = `const $runtime = (() => {\n${near('../runtime.mjs').replaceAll('\nexport ', '\n')}\nreturn { contract, explore } })();`

// the compiled module declares its one export; a scope of its own answers it
const contracts = `const contracts = (() => {${readFileSync(tool, 'utf8').replace('export const contracts=', 'const contracts=')}\nreturn contracts })()`

const page = near('./template.html')
    .replace('/*TOOL*/', () => inScript(contracts))
    .replace("/*RUNTIME*/''", () => inScript(JSON.stringify(runtime)))
    .replace('/*EXAMPLES*/[]', () => inScript(JSON.stringify(examples)))
writeFileSync(out, page)
````

### `fjs/dev/contracts/page/examples.mjs`

````js
/** The demo page's examples: a module, and the inputs it is called on. */

/** @type {(partial: string, first: string) => string} */
const factorialOf = (partial, first) => `/**
 * b! / a!
 *
 * @requires {a => a >= 0n}
 * @requires {a => b => b >= a}
 * @ensures {a => b => r =>
 *     r === (b === a
 *         ? 1n
 *         : b * partialFactorial(a)(b - 1n))}
 */
export const partialFactorial = a => b => {
${partial}
}

/**
 * @requires {b => b >= 0n}
 * @ensures {b => r =>
 *     r === (b === 0n ? 1n : b * factorial(b - 1n))}
 */
export const factorial = partialFactorial(${first})
`

const factorialInputs = `{
    partialFactorial: [
        [[-1n], [0n], [1n], [2n], [3n], [4n]],
        [[0n], [1n], [2n], [3n], [4n], [5n]],
    ],
    factorial: [[[-1n], [0n], [1n], [2n], [3n], [10n]]],
}`

export const examples = [
    {
        name: 'Factorial with a bug',
        hint: 'This is the code the trial found in the repository. Its proofs passed, because they tried only 3! and 5!.',
        code: factorialOf(`    let result = b
    while (true) {
        b -= 1n
        if (b <= a) { return result }
        result *= b
    }`, '1n'),
        inputs: factorialInputs,
    },
    {
        name: 'Factorial, fixed',
        hint: 'The same contract, and the corrected body.',
        code: factorialOf(`    let result = 1n
    while (b > a) {
        result *= b
        b -= 1n
    }
    return result`, '0n'),
        inputs: factorialInputs,
    },
    {
        name: 'Division, rounded up',
        hint: 'Delete the second @requires: some negative values of v are rounded too far up.',
        code: `/**
 * v / b, rounded up.
 *
 * @requires {b => b > 0n}
 * @requires {b => v => v >= 0n}
 * @ensures {b => v => r => (r - 1n) * b < v && v <= r * b}
 */
export const divUp = b => v => (v + b - 1n) / b
`,
        inputs: `{
    divUp: [
        [[-2n], [0n], [1n], [2n], [3n], [8n]],
        [[-9n], [-3n], [-1n], [0n], [1n], [7n], [8n], [9n], [16n]],
    ],
}`,
    },
    {
        name: 'Binary search',
        hint: 'The contract is the slow, obvious search. Delete @requires to see which unsorted arrays break the fast one.',
        code: `const isSorted = a =>
    a.every((v, i) => i === 0 || a[Number(i - 1)] <= v)

/**
 * Whether the sorted array has the value.
 *
 * @requires {array => isSorted(array)}
 * @ensures {array => value => r => r === array.includes(value)}
 */
export const has = array => value => {
    let b = 0
    let e = array.length
    while (b < e) {
        const mid = b + (e - b >> 1)
        const v = array[Number(mid)]
        if (v === value) { return true }
        if (v < value) { b = mid + 1 } else { e = mid }
    }
    return false
}
`,
        inputs: `{
    has: [
        // every array of up to three numbers of three
        [
            [[]],
            ...[0, 1, 2].map(a => [[a]]),
            ...[0, 1, 2].flatMap(a => [0, 1, 2].map(b => [[a, b]])),
            ...[0, 1, 2].flatMap(a => [0, 1, 2].flatMap(b =>
                [0, 1, 2].map(c => [[a, b, c]]))),
        ],
        [[-1], [0], [1], [2], [3]],
    ],
}`,
    },
]
````

### `fjs/dev/contracts/page/template.html`

````html
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Contracts for FunctionalScript</title>
<meta name="claude:search" content="A live demo of contracts for FunctionalScript: @requires and @ensures written in JSDoc as functions. Edit a function, its contract or its inputs, and the page calls it on every combination and lists the calls that break the contract. A code editor on the left, results as bars on the right.">
<meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Overpass:wght@400;700;800&family=Overpass+Mono:wght@400;600&display=swap">
<style>
:root{color-scheme:light dark;--sea:light-dark(#bfe3ee,#12303d);--bg:light-dark(#fbfbf2,#0d1c24);--ink:light-dark(#13242e,#eaf3f2);--soft:light-dark(#46606c,#a5bcc4);--brown:light-dark(#a8551b,#eaa16c);--bad:light-dark(#d6127e,#ff6db8);--line:light-dark(#c9cfc0,#2c4450);--ok:light-dark(#2f7f9b,#79c4dc);--field:light-dark(#fff,#091419)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Overpass,system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(24px,3.5vw,48px) max(5vw,16px)}.in{max-width:1240px;margin:auto}
.sea{background:var(--sea)}
h1{font-size:clamp(32px,4.6vw,50px);line-height:1.05;font-weight:800;margin:0 0 10px;text-wrap:balance}
h2{font-size:26px;line-height:1.15;font-weight:800;margin:0 0 14px}
h3{font-size:18px;margin:0 0 4px}
p{margin:0 0 12px;max-width:68ch}
code,textarea,pre{font-family:"Overpass Mono",ui-monospace,Consolas,monospace}
code{font-size:.92em;overflow-wrap:anywhere}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}
button{font:700 16px/1.2 Overpass,system-ui,sans-serif;min-height:44px;padding:8px 16px;border:2px solid var(--ink);background:transparent;color:var(--ink);border-radius:4px;cursor:pointer}
button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
:focus-visible{outline:3px solid var(--bad);outline-offset:2px}
.work{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:20px;align-items:start}
label{display:block;font-weight:700;margin:0 0 6px}
.ed{background:var(--field);border:2px solid var(--ink);border-radius:4px;overflow-x:auto;margin-bottom:16px}
.ed pre,.ed textarea{margin:0;padding:12px;font-size:16px;line-height:1.5;white-space:pre;tab-size:4;border:0}
.ed div{display:grid;width:max-content;min-width:100%}.ed div>*{grid-area:1/1}
.ed textarea{width:100%;height:100%;background:transparent;color:transparent;caret-color:var(--ink);resize:none;overflow:hidden;outline:0}
.ed:focus-within{outline:3px solid var(--bad);outline-offset:2px}
.c{color:var(--soft)}.t{color:var(--brown);font-weight:600}
.out{background:var(--bg);border-radius:4px;padding:18px}
.fn{padding:0 0 16px;margin:0 0 16px;border-bottom:1px solid var(--line)}.fn:last-child{border:0;margin:0;padding:0}
.bar{display:flex;height:22px;margin:8px 0;border-radius:3px;overflow:hidden;background:var(--line)}
.bar i{min-width:3px}.held{background:var(--ok)}.broken{background:var(--bad)}
.n{display:flex;flex-wrap:wrap;gap:2px 18px;font-size:15px}.n b{font-weight:800}.red{color:var(--bad)}
.fn ul{list-style:none;margin:10px 0 0;padding:0}.fn li{font:15px/1.45 "Overpass Mono",ui-monospace,monospace;overflow-wrap:anywhere;padding:8px 0;border-top:1px dashed var(--line)}
.fn li span{display:block;color:var(--soft)}
#state{font-weight:700;margin:0 0 14px}
.cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px}
.cols strong.k{display:block;font-size:40px;line-height:1;font-weight:800;margin-bottom:8px}
dl{display:grid;grid-template-columns:minmax(0,15ch) minmax(0,1fr);gap:12px 24px;margin:0}dt{font-weight:700}dd{margin:0;max-width:70ch}
details pre{overflow-x:auto;font-size:14px;background:var(--field);padding:12px;border-radius:4px}summary{cursor:pointer;font-weight:700;min-height:44px;padding:10px 0}
@media(max-width:820px){.work,.cols,dl{grid-template-columns:minmax(0,1fr)}dl{gap:2px}dd{margin-bottom:14px}}
</style></head><body>
<section class="band sea"><div class="in">
<h1>A contract finds the input that breaks a function</h1>
<p>Conditions are plain functions in JSDoc. <code>@requires</code> says what may go in, <code>@ensures</code> what must come out. Edit the code or the contract, and it runs again on every combination of the inputs.</p>
<div class="tabs" id="tabs"></div>
<p id="hint"></p>
<div class="work">
<div>
<label for="code">Module</label><div class="ed"><div><pre id="codeView" aria-hidden="true"></pre><textarea id="code" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></div></div>
<label for="inputs">Inputs: for each function, the argument lists of each call</label><div class="ed"><div><pre id="inputsView" aria-hidden="true"></pre><textarea id="inputs" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></div></div>
</div>
<div class="out"><p id="state" role="status">Running…</p><div id="rows"></div>
<details><summary>What the tool turns the module into</summary><pre id="checked"></pre></details></div>
</div></div></section>

<section class="band"><div class="in"><h2>What the trial found in this repository</h2>
<div class="cols">
<div><strong class="k">1 bug</strong><p>In <code>types/bigint</code>, <code>factorial(0n)</code> was <code>0n</code>, and <code>combination(2n, 0n)</code> divided by zero. The first example above is that code.</p></div>
<div><strong class="k">1 unwritten rule</strong><p><code>merge</code> of <code>types/range_map</code> is right only if a union with <code>def</code> changes no value. Nothing said so.</p></div>
<div><strong class="k">22 of 24</strong><p>planted mistakes were caught. The existing proofs catch the same 22, and the other two change no answer. Where proofs are dense, contracts add little as tests.</p></div>
</div>
<p style="margin-top:18px">18 functions in three modules have contracts. With every call checked, 6,947 existing tests pass, and the tests of <code>fjs/types</code> take 4.7 s instead of 3.6 s. This checks the inputs it is given and proves nothing about the others.</p>
</div></section>

<section class="band sea"><div class="in"><h2>To decide together</h2>
<dl>
<dt>Is it worth having?</dt><dd>As tests alone the gain is small. The larger one may be that a contract is already a theorem to prove for all inputs, in Lean for example.</dd>
<dt>Notation</dt><dd><code>@ensures</code> takes the answer in a call of its own, <code>b =&gt; v =&gt; r =&gt; …</code>, so that curried functions and rest parameters fit. JSDoc keeps it out of the language.</dd>
<dt>Helpers</dt><dd>A name that only contracts use comes from <code>@spec { isSorted } from './spec.f.js'</code>, so the module itself never imports it.</dd>
<dt>Types</dt><dd><code>tsc</code> ignores the tags. It does check them on a generated copy of the module, which no command makes yet.</dd>
<dt>Not covered</dt><dd>Loop invariants and termination, which a proof would need.</dd>
</dl></div></section>

<script type="module">
/*TOOL*/
const runtime = /*RUNTIME*/''
const examples = /*EXAMPLES*/[]
const $ = id => document.getElementById(id)
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const front = 'import { contract as $contract } from "x"; '

/** Comments grey, contract tags brown: only colour, the tool reads the text itself. */
const paint = text => {
    let inTag = false
    let inDoc = false
    return text.split('\n').map(line => {
        const t = line.trimStart()
        if (t.startsWith('/**')) { inDoc = true }
        const doc = inDoc
        if (doc) { inTag = /@(requires|ensures|spec)\b/.test(line) || (inTag && !t.startsWith('*/') && !t.startsWith('* @')) }
        const kind = doc ? inTag ? 't' : 'c' : t.startsWith('//') ? 'c' : ''
        if (line.includes('*/')) { inDoc = false; inTag = false }
        return kind === '' ? esc(line) : `<span class="${kind}">${esc(line)}</span>`
    }).join('\n') + '\n'
}

let worker
let timer
const stop = () => { worker?.terminate(); worker = undefined; clearTimeout(timer) }
const say = (text, bad) => { $('state').textContent = text; $('state').className = bad ? 'red' : '' }
const messageOf = e => e instanceof Error ? e.message : Array.isArray(e) ? e.flatMap(x => typeof x === 'string' ? [x] : x?.message ? [x.message] : []).slice(0, 2).join(' ') : String(e)

const show = rows => {
    const bad = rows.reduce((n, r) => n + r.broken.length, 0)
    const idle = rows.filter(r => r.held === 0 && r.broken.length === 0)
    say(bad > 0 ? `${bad.toLocaleString('en')} ${bad === 1 ? 'call breaks' : 'calls break'} a contract` : idle.length > 0 ? `No input gets past @requires: ${idle.map(r => r.name).join(', ')}` : 'Every contract holds on these inputs', bad > 0 || idle.length > 0)
    $('rows').innerHTML = rows.map(({ name, held, outside, broken }) => {
        const all = held + outside + broken.length || 1
        return `<div class="fn"><h3><code>${esc(name)}</code></h3><div class="bar" aria-hidden="true">${held ? `<i class="held" style="flex:${held / all}"></i>` : ''}${broken.length ? `<i class="broken" style="flex:${broken.length / all}"></i>` : ''}${outside ? `<i style="flex:${outside / all}"></i>` : ''}</div><div class="n"><span><b>${held}</b> hold</span><span class="${broken.length ? 'red' : ''}"><b>${broken.length}</b> break</span><span><b>${outside}</b> refused by @requires</span></div>${broken.length ? `<ul>${broken.slice(0, 4).map(m => {
            const [call, why] = m.replace(/^module: /, '').split(' breaks ')
            return `<li>${esc(call)}${why ? `<span>breaks ${esc(why)}</span>` : ''}</li>`
        }).join('')}</ul>` : ''}</div>`
    }).join('')
}

const run = () => {
    stop()
    let read
    try {
        read = contracts({ runtime: 'x', types: 'x' })('module')($('code').value)
        if (read.imports.length > 0) { throw new Error('@spec imports a file, and this page has none: define the helper in the module') }
        if (read.contracts.length === 0) { throw new Error('No contract yet: add @requires or @ensures above a function') }
    } catch (e) { say(messageOf(e), true); $('rows').textContent = ''; $('checked').textContent = ''; return }
    const body = read.checked.slice(front.length)
    $('checked').textContent = body
    // a module may export what it likes, so the names to call are the ones with a contract
    const names = read.contracts.map(c => c.constant).join(', ')
    // a classic worker, since a page opened from a file may not start a module one
    const source = `'use strict';\n${runtime}\nconst $contract = $runtime.contract;\n${body.replace(/^export (?=const )/gm, '')}\n;const $inputs = (\n${$('inputs').value}\n);\npostMessage($runtime.explore({ ${names} }, $inputs));`
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    say('Running…', false)
    const mine = worker = new Worker(url)
    const end = f => e => { if (mine === worker) { stop(); URL.revokeObjectURL(url); f(e) } }
    mine.onmessage = end(e => show(e.data))
    mine.onerror = end(e => { e.preventDefault(); say(e.message || 'This module does not run', true); $('rows').textContent = '' })
    timer = setTimeout(end(() => { say('Stopped after 5 seconds: a loop may not end, or there are too many inputs', true); $('rows').textContent = '' }), 5000)
}

let wait
const draw = () => { $('codeView').innerHTML = paint($('code').value); $('inputsView').innerHTML = paint($('inputs').value) }
const edited = () => { draw(); clearTimeout(wait); wait = setTimeout(run, 350) }
let current = 0
const mark = () => { document.querySelectorAll('#tabs button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === current))); $('hint').textContent = examples[current].hint }
const pick = i => { current = i; $('code').value = examples[i].code; $('inputs').value = examples[i].inputs; mark(); draw(); clearTimeout(wait); run() }
$('tabs').innerHTML = examples.map(e => `<button type="button">${esc(e.name)}</button>`).join('')
document.querySelectorAll('#tabs button').forEach((b, i) => b.addEventListener('click', () => pick(i)))
for (const id of ['code', 'inputs']) { $(id).addEventListener('input', edited) }
const start = d => { if (typeof d?.code === 'string' && examples[d.current]) { current = d.current; $('code').value = d.code; $('inputs').value = d.inputs; mark(); draw(); run() } else { pick(0) } }
const hot = window.claude?.hot
hot?.snapshot?.(() => ({ current, code: $('code').value, inputs: $('inputs').value }))
if (hot?.ready) { hot.ready(start) } else { start(hot?.data) }
</script></body></html>
````

## The small modules

The specs and inputs of the [first trial](./trial-small-modules.md), and
the tags it added, as differences from main `e373b9e0`.

### `fjs/types/bigint/inputs.f.js`

````js
/**
 * The inputs the contracts of `./module.f.js` are checked on: small numbers
 * and the ones beside a power of two.
 */

const small = [-3n, -2n, -1n, 0n, 1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n]

const edges = [31n, 32n, 53n, 64n, 0x3ffn, 0x400n, 0x401n, 0x4000n]
    .flatMap(i => [(1n << i) - 1n, 1n << i, (1n << i) + 1n])

const some = [...small, ...edges, ...edges.map(v => -v)].map(v => [v])

const few = small.map(v => [v])

const lists = [[], ...few, ...small.flatMap(a => small.map(b => [a, b])), ...small.flatMap(a => small.map(b => [a, 2n, b]))]

export const inputs = {
    abs: [some],
    sign: [some],
    serialize: [some],
    log2: [some],
    bitLength: [some],
    mask: [few],
    partialFactorial: [few, few],
    factorial: [few],
    combination: [lists],
    xor: [some, some],
    divUp: [some, some],
    roundUp: [some, some],
}
````

### `fjs/types/sorted_list/spec.f.js`

````js
/**
 * What the specs of `./module.f.js` say: plain, slow definitions its answers
 * are held to.
 *
 * @module
 *
 * @import { Cmp, Sign } from '../function/compare/types.ts'
 * @import { SortedList } from './types.ts'
 */

import { bsearch } from '../function/compare/module.f.js'
import { toArray } from '../list/alt/module.f.js'

const { max, min } = Math

/** @type {<T>(cmp: Cmp<T>) => (list: SortedList<T>) => boolean} */
export const isSorted = cmp => list => {
    const array = toArray(list)
    return array.every((v, i) => i === 0 || cmp(array[Number(i - 1)])(v) <= 0)
}

/**
 * How many elements of the sorted `array` equal a value.
 *
 * @type {<T>(cmp: Cmp<T>) => (array: readonly T[]) => (value: T) => number}
 */
const count = cmp => array => value => {
    const search = bsearch(array.length)
    /** @type {(least: Sign) => number} */
    const bound = least => search(i => cmp(value)(array[Number(i)]) >= least ? 1 : -1)
    return bound(0) - bound(1)
}

/**
 * @type {(times: (a: number, b: number) => number) =>
 *  <T>(cmp: Cmp<T>) => (a: SortedList<T>, b: SortedList<T>) => (r: SortedList<T>) => boolean}
 */
const counted = times => cmp => (a, b) => r => {
    const [x, y, z] = [toArray(a), toArray(b), toArray(r)]
    const [inX, inY, inZ] = [count(cmp)(x), count(cmp)(y), count(cmp)(z)]
    return isSorted(cmp)(z) && [...x, ...y, ...z].every(v => inZ(v) === times(inX(v), inY(v)))
}

/**
 * Whether `r` is what `a` and `b` have together: sorted, with an element as
 * many times as the list that has it more often.
 *
 * @type {<T>(cmp: Cmp<T>) => (a: SortedList<T>, b: SortedList<T>) => (r: SortedList<T>) => boolean}
 */
export const isUnion = counted((a, b) => max(a, b))

/**
 * Whether `r` is what `a` and `b` share: sorted, with an element as many
 * times as the list that has it less often.
 *
 * @type {<T>(cmp: Cmp<T>) => (a: SortedList<T>, b: SortedList<T>) => (r: SortedList<T>) => boolean}
 */
export const isIntersection = counted((a, b) => min(a, b))
````

### `fjs/types/sorted_list/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on: every list of up to three numbers of three, sorted or not. */

import { cmp } from '../number/module.f.js'

const values = [0, 1, 2]

const lists = [
    [],
    ...values.map(a => [a]),
    ...values.flatMap(a => values.map(b => [a, b])),
    ...values.flatMap(a => values.flatMap(b => values.map(c => [a, b, c]))),
].map(list => [list])

export const inputs = {
    merge: [[[cmp]], lists, lists],
    intersect: [[[cmp]], lists, lists],
    find: [[[cmp]], [-1, 0, 1, 2, 3].map(v => [v]), lists],
}
````

### `fjs/types/range_map/spec.f.js`

````js
/**
 * What the specs of `./module.f.js` say: plain, slow definitions its answers
 * are held to.
 *
 * @module
 *
 * @import { Properties, RangeEntry, RangeMap, RangeMapArray } from './types.ts'
 */

import { toArray } from '../list/alt/module.f.js'

/** Whether each range ends after the one before it. @type {<T>(rm: RangeMap<T>) => boolean} */
export const ascends = rm => {
    const array = toArray(rm)
    return array.every(([, max], i) => i === 0 || array[Number(i - 1)][1] < max)
}

/**
 * Whether a union with the default leaves each value of `rm` as it is. Where
 * one map has ended the other's values are taken unjoined, so without this a
 * merge is not the union.
 *
 * @type {<T>(op: Properties<T>) => (rm: RangeMap<T>) => boolean}
 */
export const keeps = ({ union, equal, def }) => rm =>
    toArray(rm).every(([v]) => equal(union(v)(def))(v) && equal(union(def)(v))(v))

/**
 * The value of the first range that `value` is not past.
 *
 * @type {<T>(def: T) => (rm: RangeMapArray<T>) => (value: number) => T}
 */
export const valueAt = def => rm => value => {
    /** @type {RangeEntry<typeof def> | undefined} */
    const entry = rm.find(([, max]) => value <= max)
    return entry === undefined ? def : entry[0]
}

/**
 * Whether `r` has the union of `a` and `b` at each bound and past it, and no
 * two neighbours with equal values where `a` and `b` have none.
 *
 * @type {<T>(op: Properties<T>) => (a: RangeMap<T>, b: RangeMap<T>) => (r: RangeMap<T>) => boolean}
 */
export const isMerged = ({ union, equal, def }) => (a, b) => r => {
    const [x, y, z] = [toArray(a), toArray(b), toArray(r)]
    /** @type {(rm: RangeMapArray<typeof def>) => (value: number) => typeof def} */
    const at = valueAt(def)
    const points = [...x, ...y, ...z].flatMap(([, max]) => [max, max + 1])
    /** @type {(rm: RangeMapArray<typeof def>) => boolean} */
    const isShort = rm => rm.every(([v], i) => i === 0 || !equal(rm[Number(i - 1)][0])(v))
    return ascends(z)
        && points.every(p => equal(at(z)(p))(union(at(x)(p))(at(y)(p))))
        && (isShort(z) || !isShort(x) || !isShort(y))
}
````

### `fjs/types/range_map/inputs.f.js`

````js
/** The inputs the contracts of `./module.f.js` are checked on: maps of up to two ranges, and joins that do and do not keep the default. */

import { strictEqual } from '../function/operator/module.f.js'

/** @type {(a: number) => (b: number) => number} */
const or = a => b => a | b

const values = [0, 1, 2]
const bounds = [0, 1, 3]

const entries = values.flatMap(v => bounds.map(max => [v, max]))

const maps = [[], ...entries.map(a => [a]), ...entries.flatMap(a => entries.map(b => [a, b]))].map(map => [map])

export const inputs = {
    merge: [[0, 1].map(def => [{ union: or, equal: strictEqual, def }]), maps, maps],
    get: [[[0]], maps, [-1, 0, 1, 2, 3, 4].map(v => [v])],
    fromRange: [[[0]], [[1]], [-1, 0, 1, 2, 0.5].flatMap(a => [-1, 0, 1, 2, 0.5].map(b => [[a, b]]))],
}
````

### `fjs/types/bigint/module.f.js`

````diff
@@ -30,6 +30,7 @@ import { fold } from '../../common/monoid/module.f.js'
  *
  * @param {bigint} a - The bigint value.
  * @returns {bigint} The absolute value of the input bigint.
+ * @ensures {a => r => r >= 0n && (r === a || r === -a)}
  */
 export const abs = a => a >= 0 ? a : -a
 
@@ -37,6 +38,7 @@ export const abs = a => a >= 0 ? a : -a
  * Determines the sign of a `bigint`.
  * @param {bigint} a - The bigint value.
  * @returns {Sign} `1` if positive, `-1` if negative, and `0` if zero.
+ * @ensures {a => r => r === (a > 0n ? 1 : a < 0n ? -1 : 0)}
  */
 export const sign = a => cmp(a)(0n)
 
@@ -45,6 +47,7 @@ export const sign = a => cmp(a)(0n)
  *
  * @param {bigint} a - The bigint value.
  * @returns {string} A string representation of the bigint (e.g., '123n').
+ * @ensures {a => r => r.endsWith('n') && BigInt(r.slice(0, -1)) === a}
  */
 export const serialize = a => `${a}n`
 
@@ -76,6 +79,7 @@ const pow0x4000 = 1n << 0x4000n
  *    A shift by more than the value's bits costs nothing, and each other one leaves half of the value
  *    or less, so that all of them together read the value about once.
  * 3. **Remainder Phase:** Using `Math.log2`.
+ * @ensures {v => r => v <= 0n ? r === -1n : v >> r === 1n}
  */
 export const log2 = v => {
     if (v <= 0n) { return -1n }
@@ -141,6 +145,7 @@ export const log2 = v => {
  * @remark
  * The function uses the `log2` function to calculate the position of the most significant bit (MSB)
  * and adds `1n` to account for the MSB itself. For negative numbers, the absolute value is used.
+ * @ensures {v => r => abs(v) >> r === 0n && (v === 0n ? r === 0n : abs(v) >> (r - 1n) === 1n)}
  */
 export const bitLength = v => log2(abs(v)) + 1n
 
@@ -189,6 +194,8 @@ export const product = fold({ identity: 1n, operation: multiple, weight: bits })
  * ```js
  * const result = mask(3n) // 7n
  * ```
+ * @requires {len => len >= 0n}
+ * @ensures {len => r => r === (1n << len) - 1n}
  */
 export const mask = len => {
     // we compute this way to avoid overflowing in Bun when len === maxLength.
@@ -208,6 +215,9 @@ export const max = mask(maxLength)
  *
  * @param {bigint} a - The starting bigint value.
  * @returns {Unary} A function that takes `b` and computes `b!/a!`.
+ * @requires {a => a >= 0n}
+ * @requires {a => b => b >= a}
+ * @ensures {a => b => r => r === (b === a ? 1n : b * partialFactorial(a)(b - 1n))}
  */
 export const partialFactorial = a => b => {
     let result = 1n
@@ -223,6 +233,8 @@ export const partialFactorial = a => b => {
  *
  * @param {bigint} b - The bigint value.
  * @returns {bigint} The factorial of the input.
+ * @requires {b => b >= 0n}
+ * @ensures {b => r => r === (b === 0n ? 1n : b * factorial(b - 1n))}
  */
 export const factorial = partialFactorial(0n)
 
@@ -231,6 +243,8 @@ export const factorial = partialFactorial(0n)
  *
  * @param {readonly bigint[]} k - A list of bigint values.
  * @returns {bigint} The number of combinations.
+ * @requires {(...k) => k.every(i => i >= 0n)}
+ * @ensures {(...k) => r => k.reduce((p, i) => p * factorial(i), r) === factorial(sum(k))}
  */
 export const combination = (...k) => {
     let s = 0n
@@ -253,16 +267,27 @@ export const combination = (...k) => {
  * TODO: It should be combined with `number`.
  *
  * @type {Reduce}
+ * @ensures {a => b => r => r === (a | b) - (a & b)}
  */
 export const xor = a => b => a ^ b
 
-/** @type {Reduce} */
+/**
+ * @type {Reduce}
+ * @requires {b => b > 0n}
+ * @requires {b => v => v >= 0n}
+ * @ensures {b => v => r => (r - 1n) * b < v && v <= r * b}
+ */
 export const divUp = b => {
     const m = b - 1n
     return v => (v + m) / b
 }
 
-/** @type {Reduce} */
+/**
+ * @type {Reduce}
+ * @requires {b => b > 0n}
+ * @requires {b => v => v >= 0n}
+ * @ensures {b => v => r => r % b === 0n && r >= v && r - v < b}
+ */
 export const roundUp = b => {
     const d = divUp(b)
     return v => d(v) * b
````

### `fjs/types/sorted_list/module.f.js`

````diff
@@ -3,6 +3,8 @@
  *
  * @module
  *
+ * @spec { isSorted, isUnion, isIntersection } from './spec.f.js'
+ *
  * @import { Cmp, Sign } from '../function/compare/types.ts'
  * @import { List } from '../list/types.ts'
  * @import { Nullable } from '../nullable/types.ts'
@@ -83,6 +85,13 @@ const dropTail = () => () => null
 
 const intersectReduce = cmpReduceBy((sign, a) => sign === 0 ? a : null)
 
+/**
+ * The union of two sorted lists, in order: an element of both is taken once, from `a`.
+ *
+ * @requires {cmp => a => isSorted(cmp)(a)}
+ * @requires {cmp => a => b => isSorted(cmp)(b)}
+ * @ensures {cmp => a => b => r => isUnion(cmp)(a, b)(r)}
+ */
 export const merge =
     /**
      * @template T
@@ -91,6 +100,13 @@ export const merge =
      */
     cmp => genericMerge({ reduceOp: cmpReduce(cmp), tailReduce: keepTail })(null)
 
+/**
+ * The elements of `a` that `b` has too, in order.
+ *
+ * @requires {cmp => a => isSorted(cmp)(a)}
+ * @requires {cmp => a => b => isSorted(cmp)(b)}
+ * @ensures {cmp => a => b => r => isIntersection(cmp)(a, b)(r)}
+ */
 export const intersect =
     /**
      * @template T
@@ -99,6 +115,12 @@ export const intersect =
      */
     cmp => genericMerge({ reduceOp: intersectReduce(cmp), tailReduce: dropTail })(null)
 
+/**
+ * `value` if the sorted `array` has an element equal to it, or `null`.
+ *
+ * @requires {cmp => value => array => isSorted(cmp)(array)}
+ * @ensures {cmp => value => array => r => r === (array.some(x => cmp(value)(x) === 0) ? value : null)}
+ */
 export const find =
     /**
      * @template T
````

### `fjs/types/range_map/module.f.js`

````diff
@@ -3,6 +3,8 @@
  *
  * @module
  *
+ * @spec { ascends, keeps, valueAt, isMerged } from './spec.f.js'
+ *
  * @example
  *
  * ```js
@@ -76,6 +78,14 @@ const tailReduce =
         return { first: state, tail: tailResult }
     }
 
+/**
+ * The union of two range maps: at each point, the union of their values there.
+ *
+ * @requires {op => a => ascends(a)}
+ * @requires {op => a => b => ascends(b)}
+ * @requires {op => a => b => keeps(op)(a) && keeps(op)(b)}
+ * @ensures {op => a => b => r => isMerged(op)(a, b)(r)}
+ */
 export const merge =
     /**
      * @template T
@@ -84,6 +94,12 @@ export const merge =
      */
     op => genericMerge({ reduceOp: reduceOp(op), tailReduce: tailReduce(op.equal) })(null)
 
+/**
+ * The value at a point, `def` past the last range.
+ *
+ * @requires {def => rm => ascends(rm)}
+ * @ensures {def => rm => value => r => r === valueAt(def)(rm)(value)}
+ */
 export const get =
     /**
      * @template T
@@ -101,6 +117,13 @@ export const get =
             }
         }
 
+/**
+ * The map with `v` from `a` to `b`, both included, and `def` elsewhere.
+ *
+ * @requires {def => v => ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a <= b}
+ * @ensures {def => v => ([a, b]) => r => valueAt(def)(r)(a) === v && valueAt(def)(r)(b) === v}
+ * @ensures {def => v => ([a, b]) => r => valueAt(def)(r)(a - 1) === def && valueAt(def)(r)(b + 1) === def}
+ */
 export const fromRange =
     /**
      * @template T
````
