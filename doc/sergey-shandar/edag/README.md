# EDAG

Operations

- `+A`, `A+A`, `-A`, `A-A`, `*`, `/`, `%`, `**`
- `===`, `!==`, `<`, `<=`, `>`, `>=`
- `&`, `|`, `^`, `~`, `<<`, `>>`, `>>>`
- `String`, `Number`, `BigInt`, `!`, `typeof`, `instanceof`
- `?:`, `,`, `throw`
- `[]`, `{}`, `=>`
- `.`, `?.`, `()`, `?.()`, `in`, `memberPresent`
- `undefined`, `args`, `rest`, `self`, `arg`, `frame`
- `entry`, `hasEntry`, `slice`, `charCodeAt`
- `String.fromCharCode`, `Object.is`, `Object.entries`, `Object.fromEntries`, `Number.isInteger`, `Number.isSafeInteger`, `Number.isNaN`, `Number.isFinite`
- `&&`, `||`, `??`, `?:`, `==`, `!=`.

## Control Flow

```ts
type WhileResult<T> = readonly['continue', T] | readonly['break', T]
const while_ = <T>(init: T, f: (value: T) => WhileResult<T>): T => {
    while (true) {
        const [t, v] = f(init)
        if (t === 'break') {
            return v
        }
        init = v
    }
}
```
