/**
 * `if` statements that give no value, where an arm goes on with what
 * follows the `if`: an `else if` whose arm ends in `continue`, as the
 * list's `next` writes it, arms that may both go on, and an arm that
 * may `break` its loop where the `if` gives a value. The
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

/** Doubles the positive numbers of an array, up to the first over 100, and counts 1 for the rest. @type {(xs: any) => unknown} */
export const sumUntil = xs => {
    let acc = 0
    for (const x of xs) {
        let y = 0
        if (x > 0) {
            if (x > 100) { break }
            y = x * 2
        } else {
            y = 1
        }
        acc = acc + y
    }
    return acc
}

/**
 * The list's `next` loop: an `if` that gives the head a value where it is an
 * array, and an `else if` arm that goes on with `continue` past it, so the
 * `if` binds its result after a `continue` that stays in the loop's tail.
 *
 * @type {(start: any) => unknown}
 */
const walk = start => {
    let head = start
    let tail = null
    while (true) {
        if (head instanceof Array) {
            head = { first: head.length }
        } else if (head !== null && typeof head === 'object' && 'head' in head) {
            tail = [head.tail, tail]
            head = head.head
            continue
        }
        if (head !== null) { return [head, tail] }
        if (tail === null) { return null }
        head = tail
        tail = null
    }
}

/** `walk` of a value, and of it nested twice under `head`. @type {(v: any) => unknown} */
export const walked = v => [walk(v), walk({ head: { head: v, tail: 'a' }, tail: 'b' })]

/**
 * A `break` in an arm of an `if` whose arms both go on: what follows the
 * `if` is lowered once, after it, and the `break` leaves the loop from
 * before the end of its body.
 *
 * @type {(h: number) => number}
 */
export const leftEarly = h => {
    let x = h
    let n = 0
    while (true) {
        if (x > 100) {
            if (x > 1000) {
                break
            }
            n = n + 1
        } else {
            n = n + 2
        }
        x = x + 7
        if (n > 50) {
            break
        }
    }
    return n + x
}
