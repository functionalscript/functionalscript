/**
 * Native JavaScript spelling of the internal member-presence query. The
 * emitter has no represented-runtime parameter: its built-ins are the host's
 * implementations of the shared member inventory.
 *
 * @module
 * @import { Chunk } from '../../../../text/marked/types.ts'
 * @import { _Words } from '../private.ts'
 */

import { members } from '../../../members/module.f.js'
import { stringLiteral } from '../../../string_escape/module.f.js'
import { identity } from '../../../../types/function/module.f.js'
import { keyword, literal } from '../../../../text/marked/module.f.js'
import { _name as name, _binding as binding } from '../names/module.f.js'

const inventory = '{' + Object.entries(members).map(([kind, names]) => kind + ':['
    + Object.entries(names).map(([key]) => stringLiteral(key)).join(',') + ']').join(',') + '}'

/**
 * Inspect only represented own fields, indices and length before the native
 * method inventory. Unsupported host prototype values never become present.
 * Descriptor lookup also retains the nullish-receiver failure.
 *
 * @type {<T>(words: _Words<T>) => (path: string) => readonly (string | T)[]}
 */
const parts = ({ keyword, literal }) => path => {
    const receiver = name(`${path}/receiver`)
    const key = name(`${path}/key`)
    const descriptor = name(`${path}/descriptor`)
    return [
        `((${binding(receiver)},${binding(key)})=>{`,
        keyword('const'),
        ` ${binding(descriptor)}=Object.getOwnPropertyDescriptor(${receiver},${key});`,
        keyword('if'),
        `(${descriptor}?.enumerable===`, literal('true'), '){', keyword('return'),
        ` ${descriptor}.value!==`, literal('null'), `&&${descriptor}.value!==`, literal('undefined'), ';}',
        keyword('if'), `(${key}===`, literal('"length"'), '&&(', keyword('typeof'),
        ` ${receiver}===`, literal('"string"'), '||', keyword('typeof'),
        ` ${receiver}===`, literal('"function"'), `||${receiver} `, keyword('instanceof'), ' Array)){',
        keyword('return'), ' ', literal('true'), ';}',
        keyword('return'), ` (${inventory})[${receiver} `, keyword('instanceof'),
        ' Array?', literal('"array"'), ':', keyword('typeof'), ` ${receiver}]?.includes(${key})===`, literal('true'), ';})',
    ]
}

/** The member-presence helper with marked words. @type {(path: string) => readonly Chunk[]} */
export const _memberPresentChunks = parts({ keyword, literal })

const plainParts = parts({ keyword: identity, literal: identity })

/** The member-presence helper as plain JavaScript source. @type {(path: string) => string} */
export const _memberPresentText = path => plainParts(path).join('')
