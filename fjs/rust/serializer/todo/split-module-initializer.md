## One function for the whole module initializer

**Priority:** P2
**Status:** wip

### Problem

`renderScope` in [`module.f.js`](../module.f.js) spells every module-level
binding of a program as a `let` of one Rust function, `pub fn module() -> Any`.
A linked program is one module, so the function grows with the program.

The compiler compiled by itself is a 10.7 MB source file, and its initializer
holds 5,281 `let _bN: Any = …;` statements: 1,799 that load a static function,
1,754 a static array, 368 a static object, and 1,277 that build a closure over
earlier locals. Every one of them is alive to the end of the function, and is
dropped there and on every unwinding path before it.

The machine code of that one function is 4.8 MB of the 23.2 MB the program
has. On the 16-byte value of
[the Any128 prototype](https://github.com/functionalscript/functionalscript/pull/4731)
it is 7.4 MB, because a drop there is an ownership test and a conditional call
in line, where today it is one call.

LLVM's cost for a function of this size is far from linear in it. Measured on
a four-core machine, release profile, the whole build of the compiled compiler:

| Value | As generated | Initializer left unoptimized |
| --- | --- | --- |
| today's | 22 min 50 s | 2 min 46 s |
| 16-byte | 48 min 42 s | 2 min 55 s |

The second column marks `module()` alone with the unstable
`#[optimize(none)]`. It is a measurement, not a fix: the attribute is not in
stable Rust. The program runs as fast either way, since the initializer runs
once. So eight to sixteen times the build is spent optimizing code whose speed
does not matter, and nothing else in the generated program is slow to build.
`#[cold]` changes nothing.

### Proposal

Cut the initializer into parts that each compile as a function of their own,
so that no function grows with the program. The statements keep their
spelling; a part hands the locals it defines back to the initializer.

Small modules stay as they are: one function, no parts.

### Tasks

- [ ] Split the module-level statements in the Rust writer.
- [ ] Rebuild the compiled compiler and record the build time, the run time
  and that its output is unchanged.
