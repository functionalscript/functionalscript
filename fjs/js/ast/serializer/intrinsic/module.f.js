/** JavaScript syntax for EDAG intrinsic function values. @module
 * @import { HelperId, IntrinsicId } from '../../../../edag/types.ts'
 * @import { Chunk } from '../../../../text/marked/types.ts'
 * @import { _Words } from '../private.ts'
 */

import { structEqSource } from '../../../../types/object/struct_eq/source.f.js'
import { identity } from '../../../../types/function/module.f.js'
import { keyword, literal } from '../../../../text/marked/module.f.js'
import { helperLength } from '../../../../edag/module.f.js'
import { _name as name, _binding as binding, _arg as argName } from '../names/module.f.js'

/** @type {_Words<Chunk>} */
const taggedWords = { keyword, literal }
/** @type {_Words<string>} */
const plainWords = { keyword: identity, literal: identity }

/** @type {(parts: (path: string) => readonly string[]) => (path: string) => string} */
const join = parts => path => parts(path).join('')

/**
 * {@link _entryText} as chunks: its keywords carry their kind, so the one
 * text has one spelling for the plain and the marked writer.
 *
 * @type {<T>(words: _Words<T>) => (path: string) => readonly (string | T)[]}
 */
const entryParts = ({ keyword, literal }) => path => {
    const a = argName(path, 0)
    const b = argName(path, 1)
    const x = name(`${path}/descriptor`)
    return [
        `(${binding(a)},${binding(b)})=>{`,
        keyword('const'),
        ` ${binding(x)}=Object.getOwnPropertyDescriptor(${a},${b});`,
        keyword('return'),
        ` ${x}?.enumerable?${x}.value:`,
        literal('undefined'),
        ';}',
    ]
}

/** The entry helper with marked words. @type {(path: string) => readonly Chunk[]} */
export const _entryChunks = entryParts(taggedWords)

/**
 * The `entry` helper's text, the one spelling of `['entry']` — the
 * FunctionalScript writer's and this renderer's alike, so that `String(f)`
 * and the source output agree — over the symbolic names of its three
 * bindings at `path`: the two parameters, named as every function's are,
 * and the descriptor `const`.
 *
 * ```js
 * ($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}
 * ```
 *
 * @type {(path: string) => string}
 */
export const _entryText = join(entryParts(plainWords))

/** {@link _hasEntryText} as chunks, as {@link _entryChunks}. @type {<T>(words: _Words<T>) => (path: string) => readonly (string | T)[]} */
const hasEntryParts = ({ keyword, literal }) => path => {
    const a = argName(path, 0)
    const b = argName(path, 1)
    const x = name(`${path}/descriptor`)
    return [
        `(${binding(a)},${binding(b)})=>{`,
        keyword('const'),
        ` ${binding(x)}=Object.getOwnPropertyDescriptor(${a},${b});`,
        keyword('return'),
        ` ${x}?.enumerable===`,
        literal('true'),
        ';}',
    ]
}

/** The hasEntry helper with marked words. @type {(path: string) => readonly Chunk[]} */
export const _hasEntryChunks = hasEntryParts(taggedWords)

/**
 * The `hasEntry` helper's text, the one spelling of `['hasEntry']`, as
 * {@link _entryText} is of `['entry']`: the same descriptor, the presence
 * returned.
 *
 * ```js
 * ($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable===true;}
 * ```
 *
 * @type {(path: string) => string}
 */
export const _hasEntryText = join(hasEntryParts(plainWords))

/** {@link _refMapText} as chunks, as {@link _entryChunks}. @type {<T>(words: _Words<T>) => (path: string) => readonly (string | T)[]} */
const refMapParts = ({ keyword, literal }) => path => {
    /** @type {(key: string) => string} */
    const local = key => name(`${path}/${key}`)
    const self = local('self')
    const key = argName(path, 0)
    const value = argName(path, 1)
    const ids = local('ids')
    const next = local('next')
    const get = local('get')
    const getNode = local('get/node')
    const getId = local('get/id')
    const set = local('set')
    const setNode = local('set/node')
    const setId = local('set/id')
    const setValue = local('set/value')
    const nodeValue = local('set/node/value')
    const zero = local('set/node/zero')
    const one = local('set/node/one')
    const make = local('make')
    const root = local('make/root')
    const map = local('map')
    const mapKey = local('map/key')
    const mapValue = local('map/value')
    const existing = local('map/existing')
    const old = local('map/old')
    const id = local('map/id')
    const constant = keyword('const')
    const returns = keyword('return')
    const absent = literal('undefined')
    return [
        '(()=>{', constant, ` ${binding(self)}=(${binding(key)},${binding(value)})=>{`,
        constant, ` ${binding(ids)}=`, keyword('new'), ' WeakMap();',
        keyword('let'), ` ${binding(next)}=1n;`,
        constant, ` ${binding(get)}=(${binding(getNode)},${binding(getId)})=>{`,
        keyword('while'), '(', literal('true'), '){',
        keyword('if'), `(${getNode}===`, absent, '){', returns, ' ', absent, ';}',
        keyword('if'), `(${getId}===1n){`, returns, ` ${getNode}.value;}`,
        `${getNode}=${getId}&1n?${getNode}.one:${getNode}.zero;${getId}>>=1n;}};`,
        constant, ` ${binding(set)}=(${binding(setNode)},${binding(setId)},${binding(setValue)})=>{`,
        constant, ` {value:${binding(nodeValue)},zero:${binding(zero)},one:${binding(one)}}=${setNode}??{};`,
        returns, ` ${setId}===1n?{value:${setValue},zero:${zero},one:${one}}`,
        `:${setId}&1n?{value:${nodeValue},zero:${zero},one:${set}(${one},${setId}>>1n,${setValue})}`,
        `:{value:${nodeValue},zero:${set}(${zero},${setId}>>1n,${setValue}),one:${one}};};`,
        constant, ` ${binding(make)}=${binding(root)}=>{`,
        constant, ` ${binding(map)}=(${binding(mapKey)},${binding(mapValue)})=>{`,
        constant, ` ${binding(existing)}=${ids}.get(${mapKey});`,
        constant, ` ${binding(old)}=${existing}===`, absent, '?', absent, `:${get}(${root},${existing});`,
        keyword('if'), `(${mapValue}===`, absent, '){', returns, ` [${old},${map}];}`,
        constant, ` ${binding(id)}=${existing}??${next};`,
        keyword('if'), `(${existing}===`, absent, `){${next}+=1n;}`,
        `${ids}.set(${mapKey},${id});`,
        returns, ` [${old},${make}(${set}(${root},${id},${mapValue}))];};`,
        returns, ` ${map};};`,
        returns, ` ${value}===`, absent, '?[', absent, `,${self}]:${make}(`, absent, `)(${key},${value});};`,
        returns, ` ${self};})()`,
    ]
}

/** The refMap helper with marked words. @type {(path: string) => readonly Chunk[]} */
export const _refMapChunks = refMapParts(taggedWords)

/**
 * The empty reference map's text, the one spelling of `['refMap']`
 * ([reference map](../../../../../spec/built-ins/reference-map/README.md)), as
 * {@link _entryText} is of `['entry']`. The body names itself, so that a
 * read of the empty map answers the empty map, and a helper is written
 * wherever a value stands, so the text binds that name itself: a `const`
 * inside an arrow called at once, the form the writer gives every function
 * that refers to itself.
 *
 * ```js
 * (()=>{const $0=($1,$2)=>{…return $2===undefined?[undefined,$0]:$10(undefined)($1,$2);};return $0;})()
 * ```
 *
 * @type {(path: string) => string}
 */
export const _refMapText = join(refMapParts(plainWords))

/** `0` to `n - 1`, in order. @type {(n: number) => readonly number[]} */
const indices = n => n <= 0 ? [] : [...indices(n - 1), n - 1]

/** {@link _intrinsicText} as chunks, as {@link _entryChunks}: one, since the text holds no keyword and no literal. @type {(id: IntrinsicId) => (path: string) => readonly string[]} */
export const _intrinsicChunks = id => path => {
    const names = indices(helperLength(id)).map(k => argName(path, k))
    const [receiver, ...rest] = names
    return [`(${names.map(binding).join(',')})=>${receiver}.${id}(${rest.join(',')})`]
}

/**
 * An intrinsic's helper's text, the one spelling of its node, `['slice']`,
 * as {@link _entryText} is of `['entry']`: the member call of the name on
 * the first parameter with the rest, over the parameters' symbolic names
 * at `path`, as many as the intrinsic's `length`.
 *
 * ```js
 * ($0,$1,$2)=>$0.slice($1,$2)
 * ```
 *
 * @type {(id: IntrinsicId) => (path: string) => string}
 */
export const _intrinsicText = id => join(_intrinsicChunks(id))

/** The portable structEq definition binds its own name. */
const structEqText = `(()=>{${structEqSource};return structEq;})()`

/**
 * A helper's text by its tag, {@link _entryChunks}, {@link _hasEntryChunks},
 * {@link _refMapChunks} or {@link _intrinsicChunks}: the one dispatch from a helper node to its
 * spelling, which every writer asks.
 *
 * @type {<T>(entry: (path: string) => T, hasEntry: (path: string) => T, refMap: (path: string) => T, structEq: (path: string) => T, intrinsic: (id: IntrinsicId) => (path: string) => T) => (id: HelperId) => (path: string) => T}
 */
const select = (entry, hasEntry, refMap, structEq, intrinsic) => id =>
    id === 'entry' ? entry : id === 'hasEntry' ? hasEntry : id === 'structEq' ? structEq : id === 'refMap' ? refMap : intrinsic(id)

/** A helper's marked chunks by its tag. @type {(id: HelperId) => (path: string) => readonly Chunk[]} */
export const _helperChunks = select(_entryChunks, _hasEntryChunks, _refMapChunks, () => [structEqText], _intrinsicChunks)

/** A helper's plain source by its tag. @type {(id: HelperId) => (path: string) => string} */
export const _helperText = select(_entryText, _hasEntryText, _refMapText, () => structEqText, _intrinsicText)
