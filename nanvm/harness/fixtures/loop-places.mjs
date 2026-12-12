// Loops that are not their function's last operation, each compiled to a Rust
// loop where it stands, with no closure made for it
// ([a loop helper as a loop of its caller](../../../fjs/js/ast/prepare/inline/README.md)).
// `tests/loop_places.rs` calls each with arguments the compiler never saw.

// two loops in a row: the second stands at the exit of the first
/** @type {(n: number) => readonly number[]} */
export const row = n => {
    let a = 0;
    while (a < n) { a = a + 1; }
    let b = 0;
    while (b < a) { b = b + 2; }
    return [a, b];
};
// a loop in the body of a loop, read after it by the rest of the round
/** @type {(n: number, m: number) => readonly number[]} */
export const nested = (n, m) => {
    let i = 0;
    let s = 0;
    while (i < n) {
        let j = 0;
        while (j < m) { s = s + i * j; j = j + 1; }
        i = i + 1;
    }
    return [s, i];
};
// a `return` out of the inner loop leaves the function
/** @type {(n: number, m: number) => readonly number[] | null} */
export const found = (n, m) => {
    let i = 0;
    while (i < n) {
        let j = 0;
        while (j < m) {
            if (i * j > 6) { return [i, j]; }
            j = j + 1;
        }
        i = i + 1;
    }
    return null;
};
// a loop in one branch, with code after it in that branch
/** @type {(n: number, c: boolean) => readonly number[]} */
export const branch = (n, c) => {
    if (c) {
        let r = 0;
        while (r < n) { r = r + 1; }
        return [r, r];
    }
    return [n];
};
// a loop in one arm of a conditional that joins after it
/** @type {(n: number, c: boolean) => readonly number[]} */
export const arm = (n, c) => {
    let r = 0;
    if (c) { r = 5; } else { while (r < n) { r = r + 1; } }
    return [r];
};
// two breaks reach the same code after the loop
/** @type {(n: number, m: number) => readonly number[]} */
export const breaks = (n, m) => {
    let r = 0;
    while (r < n) {
        if (r === m) { break; }
        r = r + 1;
    }
    return [r, r * 2];
};
// a loop in a function that calls itself in tail position: a loop in a loop
/** @type {(n: number, acc: number) => number} */
export const rounds = (n, acc) => {
    let i = 0;
    while (i < n) { i = i + 1; }
    return i === 0 ? acc : rounds(n - 1, acc + i);
};
// a loop that reads what a `for…of` before it left
/** @type {(xs: readonly number[]) => readonly number[]} */
export const folded = xs => {
    let s = 0;
    for (const x of xs) { s = s + x; }
    let r = 0;
    while (r < s) { r = r + 2; }
    return [r, s];
};
// more state values than a function has parameters
/** @type {(n: number) => readonly number[]} */
export const wide = n => {
    let v0 = 0; let v1 = 1; let v2 = 2; let v3 = 3; let v4 = 4; let v5 = 5; let v6 = 6; let v7 = 7; let v8 = 8;
    let v9 = 9; let v10 = 10; let v11 = 11; let v12 = 12; let v13 = 13; let v14 = 14; let v15 = 15; let v16 = 16;
    while (v0 < n) {
        v0 = v1 + 1; v1 = v2 + 1; v2 = v3 + 1; v3 = v4 + 1; v4 = v5 + 1; v5 = v6 + 1; v6 = v7 + 1; v7 = v8 + 1; v8 = v9 + 1;
        v9 = v10 + 1; v10 = v11 + 1; v11 = v12 + 1; v12 = v13 + 1; v13 = v14 + 1; v14 = v15 + 1; v15 = v16 + 1; v16 = v0 + 1;
    }
    return [v0, v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, v13, v14, v15, v16];
};
export default [
    row(5), nested(3, 4), found(9, 9), found(2, 2), branch(3, true), branch(3, false), arm(3, true), arm(3, false),
    breaks(5, 2), breaks(2, 9), rounds(4, 1), folded([1, 2, 3]), wide(40),
];
