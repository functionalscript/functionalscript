/**
 * A program of strings for the builds of the two representations of a long
 * string (declared-shapes.md, step 8): literals whose units all fit a byte
 * and literals with a unit that does not, of a letter past Latin-1 and of
 * a lone surrogate of each half; strings that the program makes of them,
 * by `+`, `slice` and `join`, and of its arguments, which the host admits;
 * each one's units, read one by one; `===` and `<` of strings of the same
 * units in two forms; a
 * property by a key of one form in an object whose key is of another; and
 * each text written, which the host reads as UTF-16 units, twice, with
 * other strings made and written between. Its first argument is
 * `a narrow literal` and its second ` of a wide \u0100 kind`. Node and each
 * build must write the same.
 *
 * @module
 */

import { errorExit, errorMessage, log } from '../../../effects/node/module.f.js'
import { pureError, resultStep, step } from '../../../effects/module.f.js'
import { generate } from '../../../types/array/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'

/** @type {string} */
const narrow = 'a narrow literal'
/** @type {string} */
const wide = 'a narrow literal of a wide \u0100 kind'
const latin = /** @type {const} */ ('the last byte \u00fe\u00ff of a unit')
/** @type {string} */
const high = 'a lone \ud800 high half'
/** @type {string} */
const low = 'a lone \udc00 low half'

/** The units of `text` as numbers, a space after each. @type {(text: string) => string} */
const unitsOf = text => generate(text.length, i => `${text.charCodeAt(i)} `).join('')

/** A line of a text's count of units and its units. @type {(label: string, text: string) => string} */
const line = (label, text) => `${label}: ${text.length}: ${unitsOf(text)}`

/** The properties that the keys of three forms name. @type {{ readonly [k in string]: number }} */
const table = { 'a narrow literal': 1, 'a narrow literal of a wide \u0100 kind': 2, 'the last byte \u00fe\u00ff of a unit': 3 }

/** The exit code of a run that wrote every line. @type {number} */
const done = 5

/**
 * @type {import('../../../effects/node/types.ts').NodeProgram}
 */
export const main = ({ args }) => {
    const [first, rest] = args
    // the host admitted the arguments: the first has the units of `narrow`, and with the second those of `wide`
    const joined = first + rest
    const made = `${narrow.slice(0, 8)}${first.slice(8)}`
    const cut = wide.slice(0, narrow.length)
    const lines = [
        line('narrow', narrow), line('wide', wide), line('latin', latin), line('high', high), line('low', low),
        line('admitted', first), line('joined', joined), line('made', made), line('cut', cut),
        line('narrow join', [narrow, made, latin, first].join(', ')), line('wide join', [narrow, wide, cut].join(latin)), line('wide separator', [first, narrow].join(wide)),
        line('high and low', high + low), line('latin and wide', latin + wide),
        `same: ${first === narrow} ${made === narrow} ${cut === narrow} ${joined === wide} ${cut === first} ${narrow === wide} ${high === low}`,
        `before: ${narrow < wide} ${first < joined} ${wide < narrow} ${cut < first} ${high < low} ${low < high} ${latin < wide}`,
        `keys: ${[narrow, first, made, cut, wide, joined, latin, `${latin.slice(0, 5)}${latin.slice(5)}`, high].map(k => entry(table, k)).join(' ')}`,
    ]
    const told = log(lines.join('\n'))
    // each text, which the host reads; then other strings, and each text again
    const read = step(told, () => log([narrow, wide, latin, first, joined, made, cut].join('\n')))
    const between = step(read, () => log(`${joined}${made}${latin}`.length > 0 ? `${cut} and ${latin} between` : ''))
    const again = step(between, () => log([cut, made, joined, first, latin, wide, narrow].join('\n')))
    return resultStep(again, ([tag, e]) => tag === 'ok' ? pureError(done) : errorExit(errorMessage(e)))
}
