## A host that keeps functions of a program that holds a host value walks all it holds

**Priority:** P4
**Status:** open

`keepFunction`, `take` and `own` ask `reached` for the host's own values that a value of the IR reaches, to pin them. A host with no live cell answers with no walk. One live cell is enough for the walk to come back: every block that the value reaches is read, at each call. A program run as effects keeps one function at each step, so its cost is the steps times the live data, which is quadratic.

No program does this today: the compiler's inputs hold no function. Before one does, the walk should cost what the host's values cost, not what the program holds.
