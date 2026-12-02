# `for(...of...)`

The `for(...of...)` can be converted into this function call:

```ts
type IterationResult = readonly[stop: boolean, result: unknown]

const tryFold = (
    f: (i: unknown, state: unknown) => IterationResult,
    c: (result: unknown) => unknown,
    it0: unknown,
    state: unknown
): unknown => {
    const it = it0 instanceof Array ? it0 : [...it0]
    const { length } = it
    let i = 0
    while (i < length) {
        const [stop, result] = f(it[Number(i)], state)
        if (stop) {
            return result
        }
        state = result
        i += 1
    }
    return c(state)
}
```

If the `for-of` has `return`, it can be converted into the terminated statement with continuation embedded into the function `f`.
