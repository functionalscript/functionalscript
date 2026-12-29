/**
 * Programs whose normalized FAST defines a value lazily: a `const` of an
 * `else if` arm after an arm that leaves, which an early exit and two
 * variables of the loop's state read, so the same test is asked twice and
 * the value is evaluated where it is first read
 * ([`lazies`](./lazies/module.f.js)). The [host proof](./proof.mjs) runs
 * these as WASM against the functions themselves.
 *
 * @module
 */

/** @type {(x: unknown) => unknown} */
const refuse = x => [x]

/**
 * The texts of the items of a list: a line `x` is counted, the fourth line
 * after three of them and an item `q` end the list, and any other item is
 * kept with its length.
 *
 * @type {(b: any) => unknown}
 */
export const items = b => {
    /** @type {unknown} */
    let u = null
    let v = 0
    let n = 0
    for (let i = 0; i < b.length; i += 1) {
        const s = b[Number(i)]
        if (s === 'x') {
            n = n + 1
        } else if (n === 3) {
            return refuse(s)
        } else if (s.startsWith('- ')) {
            const x = s.slice(2)
            if (x === 'q') { return refuse(x) }
            u = [x, u]
            v = x.length
        }
    }
    return [u, v, n]
}

/**
 * The same, where what is evaluated lazily is an array: the two variables
 * that hold it hold one array, and a line that is no item ends the list.
 *
 * @type {(b: any) => unknown}
 */
export const shared = b => {
    /** @type {unknown} */
    let u = null
    /** @type {unknown} */
    let v = 0
    let n = 0
    for (let i = 0; i < b.length; i += 1) {
        const s = b[Number(i)]
        if (s === 'x') {
            n = n + 1
        } else if (n === 3) {
            return refuse(s)
        } else if (s.startsWith('- ')) {
            const x = [s]
            if (s === '- q') { return refuse(x) }
            u = x
            v = x
        } else {
            return refuse(s)
        }
    }
    return [u === v, u, v, n]
}

/**
 * A loop whose next round is a call that a lazy definition holds: the
 * rounds of a long list take no stack.
 *
 * @type {(a: any, b: any) => unknown}
 */
export const rounds = (a, b) => {
    /** @type {unknown} */
    let u = null
    let n = 0
    for (let i = 0; i < b.length; i += 1) {
        const s = b[Number(i)]
        if (s === 'x') { u = [s, s] }
        if (s.length > 2) {
            u = [s, s]
        } else if (i > a) {
            const c = [...s, 'w']
            if (c[0] === 'q') { return [s] }
        } else if (s.endsWith('d')) {
            if (s !== 'd') { n = n + 2 }
        }
    }
    return [u, n]
}
