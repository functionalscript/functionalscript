// Functions that are used only once, each compiled to its body where its one
// call stood, with no closure made and nothing called
// ([a function used once in its caller](../../../fjs/js/ast/prepare/inline/README.md)).
// `tests/inline_once.rs` calls each export with arguments the compiler never
// saw.

// used by every export that throws, so it stays a function
/** @type {(message: string) => never} */
const fail = message => { throw message; };

// a body that returns early, and reads an argument of its caller
/** @type {(n: number, o: string) => readonly unknown[]} */
export const early = (n, o) => {
    /** @type {(x: number) => unknown} */
    const pick = x => {
        if (x > 5) { return "big"; }
        const y = x * 2;
        if (y > 5) { return [y]; }
        return o;
    };
    return [pick(n), n];
};
// the arguments are computed in their order before the body, read or not
/** @type {(a: boolean, b: boolean) => number} */
export const order = (a, b) => {
    /** @type {(x: number, y: number) => number} */
    const second = (x, y) => y;
    return second(a ? 1 : fail("first"), b ? 2 : fail("second"));
};
// a parameter no argument was given for is undefined
/** @type {(n: number) => readonly number[]} */
export const fewer = n => {
    /** @type {(a: number, b?: number) => number} */
    const f = (a, b) => b === undefined ? a : a + b;
    return [f(n)];
};
// an argument one arm of the body reads is computed for the other too
/** @type {(c: boolean, b: boolean) => readonly number[]} */
export const eager = (c, b) => {
    /** @type {(x: boolean, y: number) => number} */
    const f = (x, y) => x ? y : 0;
    return [f(c, b ? 2 : fail("argument"))];
};
// a call in one arm runs its body in that arm alone
/** @type {(c: boolean, b: boolean) => readonly number[]} */
export const arm = (c, b) => {
    /** @type {(x: boolean) => number} */
    const f = x => x ? 1 : fail("body");
    return [c ? f(b) : 0];
};
// a function made outside a loop and called in its body
/** @type {(n: number) => readonly number[]} */
export const round = n => {
    /** @type {(x: number) => number} */
    const f = x => x * 2 + 1;
    let s = 0;
    let i = 0;
    while (i < n) { s = s + f(i); i = i + 1; }
    return [s, i];
};
// a function used once that defines a function used once
/** @type {(n: number) => readonly number[]} */
export const nested = n => {
    /** @type {(x: number) => number} */
    const f = x => {
        /** @type {(y: number) => number} */
        const g = y => y + x;
        return g(x * 2);
    };
    return [f(n)];
};
// one function used once is the argument of another
/** @type {(n: number) => readonly number[]} */
export const chain = n => {
    /** @type {(x: number) => number} */
    const f = x => x + 1;
    /** @type {(y: number) => number} */
    const g = y => y * 3;
    return [g(f(n))];
};
// a body that is a loop and the code after it
/** @type {(n: number) => readonly number[]} */
export const looped = n => {
    /** @type {(m: number) => number} */
    const f = m => {
        let i = 0;
        while (i < m) { i = i + 1; }
        return i * 2;
    };
    return [f(n), n];
};
// a value its caller computes, which the body reads in one arm
/** @type {(c: boolean, n: number) => readonly number[]} */
export const captured = (c, n) => {
    const v = n * 2;
    /** @type {(x: number) => number} */
    const f = x => c ? v + x : x;
    return [c ? f(1) : 2];
};
// a function handed to a function used once is called by name once that
// one's body stands in its caller, and is written there in its turn
/** @type {(n: number) => readonly number[]} */
export const handed = n => {
    /** @type {(f: (x: number) => number, x: number) => number} */
    const apply = (f, x) => f(x) + 1;
    /** @type {(x: number) => number} */
    const double = x => x * 2;
    return [apply(double, n)];
};
// functions of the module, each used once by the next, are one function
/** @type {(x: number) => number} */
const first = x => x + 1;
/** @type {(x: number) => number} */
const second = x => first(x) * 2;
/** @type {(x: number) => number} */
const third = x => second(x) - 3;
/** @type {(n: number) => readonly number[]} */
export const constants = n => [third(n), n];
// a function that reads a built-in brings it to the one function that holds
// it: a function of the module, and one made where its holder is made
/** @type {(x: number) => number} */
const magnitude = x => Math.abs(x);
/** @type {(n: number) => readonly number[]} */
export const builtin = n => {
    /** @type {(x: number) => number} */
    const distance = x => Math.abs(x - n);
    /** @type {(k: number) => number} */
    const f = k => distance(k) + 1;
    return [f(1), f(2), magnitude(0 - n)];
};
// what stays a function: two uses, a call of itself, and a default
/** @type {(n: number) => readonly number[]} */
export const twice = n => {
    /** @type {(x: number) => number} */
    const f = x => x + 1;
    return [f(n), f(n + 1)];
};
/** @type {(n: number) => readonly number[]} */
export const recursive = n => {
    /** @type {(k: number) => number} */
    const factorial = k => k <= 1 ? 1 : k * factorial(k - 1);
    return [factorial(n)];
};
/** @type {(n: number) => readonly number[]} */
export const defaulted = n => {
    /** @type {(a: number, b?: number) => number} */
    const f = (a, b = a * 2) => a + b;
    return [f(n), n];
};

export default [
    early(1, "o"), early(3, "o"), early(9, "o"), order(true, true), fewer(1), eager(true, true), eager(false, true),
    arm(false, false), arm(true, true), round(10), nested(4), chain(5), looped(3), captured(true, 3), captured(false, 3),
    handed(4), constants(4), builtin(4), twice(4), recursive(5), defaulted(4),
];
