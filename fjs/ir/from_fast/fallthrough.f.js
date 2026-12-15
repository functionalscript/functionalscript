/**
 * `if` statements that give no value, where an arm goes on with what
 * follows the `if`: an `else if` whose arm ends in `continue`, as the
 * list's `next` writes it, and arms that may both go on. The
 * [host proof](./proof.mjs) runs these as WASM against the functions
 * themselves.
 *
 * @module
 */

/** Steps of 100 and of 50 off a number, counting the steps of 50. @type {(h: any) => unknown} */
export const drain = h => {
    let t = 0
    let x = h
    while (true) {
        if (x > 100 && x < 1000) {
            x = x - 100
        } else if (x > 50 && x < 1000) {
            t = t + 1
            x = x - 50
            continue
        }
        if (x > 10) { return [x, t] }
        return t
    }
}

/** Counts down to 0, by 2 from an even number and by 3 from an odd one, where both arms may go on. @type {(h: any) => unknown} */
export const count = h => {
    let n = 0
    let x = h
    while (true) {
        if (x % 2 === 0) {
            if (x > 0 && x < 1000) {
                n = n + 1
                x = x - 2
                continue
            }
        } else {
            if (x > 0 && x < 1000) {
                n = n + 10
                x = x - 3
                continue
            }
        }
        return [n, x]
    }
}
