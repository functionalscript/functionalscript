# Prepared FAST to JavaScript

This serializer consumes the prepared model in [`prepare`](../prepare/README.md).
It chooses JavaScript grouping, lexical names, helper syntax and token marks.
Source logical operators have already become single-evaluation conditional
regions, and the prepared model has no logical or nullish tag. The serializer
writes such a region as `||`, `&&` or `??` again, by the rule below.
EDAG reachability, shared-value ownership, lazy memo lifetimes, loop slots and
simultaneous transfers have already been decided by the common passes.

`stringify` emits plain JavaScript and `render` attaches token kinds for display.
Their module, expression and factory forms share one emitter and resolve the same
symbolic names. `stringifyModule` and `renderModule` preserve named exports. Both modes can establish literal captures through a
capture factory; runtime mode also supports repeated capture values and labels
general loops and transfers with their exact
targets. Source mode (`runtime = false`) emits bare `break` and `continue`;
the source coordinator must first admit their nearest-loop targets and regions.
The renderer performs no transfer-admission analysis. Code-only
`functionStringify` treats capture slots as external
values with positional names, omitting the module wrapper and captured values.
The public compatibility APIs live in [`compiler/serializer`](../../../compiler/serializer/README.md).

An empty alternative has no `else` clause in either output mode. The condition
still appears once, and nonempty alternatives retain their braced scope. A
prepared terminating branch therefore uses the existing FJS guard spelling;
the renderer adds no join or completion analysis.

A value block that defines one value and yields the call of it, with nothing
else naming the value, is written as that call: `g(a)(b)` for
`const f = g(a); return f(b)`. The callee is evaluated before the arguments
either way. A callee that is a member is called detached, `(0,a.b)(c)`, and
one that is an optional call is grouped, `(a?.(b))(c)`. Two definitions keep
their block: a function retaining self, which is written under its
definition's name, and a function of no parameters called with no arguments,
since `(()=>x)()` is the spelling of a block and reads back as one. Every
other block in a value position is a function made and called in place.

A choice a function answers, between two blocks of which one would be such a
function, is written as the statement instead:
`if(a){const x=f(a);return [x,x];}return b;` for what as an expression is
`a?(()=>{const x=f(a);return [x,x];})():b`. Each block returns for itself, so
no function is made for it at every call. The block not taken follows the
`if`, behind `else` and in braces of its own where it has statements, and
directly where it has none, so a chain of early returns is a row of `if`s.
Every block of a choice yields its one value, returns or throws, so the block
taken never runs on into what follows it. The rule holds wherever `return`
leaves the function the choice is the answer of: a function's body, a factory's,
a return from inside a loop or a statement's block, and a block that is itself
a function called in place. Three choices keep the conditional. One between
values, `a?1:b?2:3`, a chain of them down either arm included, and with it a
block written as the call it is. One that is an operand, an argument or a
definition's value rather than the answer. And a module's export or an
expression's value, which no `return` may leave. A block that throws or
returns is no value, so a guard that throws is `if(a){throw b;}return c;`.

A choice on a name is its lazy operator: `a||b` for `a?a:b`, `a&&b` for
`a?b:a`, and `a??b` for `(a===null?true:a===undefined)?b:a`, the one test `??`
is lowered to. The test and the arm read the same binding, so the operator,
which reads it once, means the same, and an operator in the source comes back
as that operator. The same value is the same name and nothing less: two calls
that are alike are two calls, `f()?f():b`, and a demand of a memo is a call.

A definition that only the choice on it reads is that operator's left operand:
`a()||b` for `const t=a();return t?t:b;`. The choice is what the next
definition or the block's answer, returned, yielded or thrown, evaluates
before anything else, so the definition is evaluated where it stood, once, and
the other operand only where the choice takes it. The choice may be inside
that value, `[a()||b]`, `f(a()||b)`, `x+(a()||b)`: past a name, a leaf or a
built-in nothing happens, so the definition moves no call. Anything that does
happen first keeps the definition where it is: a call, `[g(),t||b]`, a member
read, `x.y+(t||b)`, a spread, a conditional's arm, a computed key. A chain is
written from the left, `a||b||c`.

`&&` binds tighter than `||`, both bind looser than every other operator and
tighter than the conditional, and an operator of its own level to the right
keeps its parentheses, `a||(b||c)`, which is another graph than `a||b||c`.
`??` stands bare beside neither of the two, as the language requires: an
operand of `??` is another `??` to its left or binds as `|` does, so
`(a??b)||c`, `a??(b||c)`, `(a||b)??c`, `a&&(b??c)` keep their parentheses,
`a??b??c` needs none and `a??(b??c)` keeps its own. A conditional's test and
its arms take all three as they stand, `a??b?1:2`. A block the operators leave
no statement of is a value wherever it stands, an operand, an argument or the
test of a conditional, with no function made to hold it.

Four definitions keep their name. One read anywhere else: in the other
operand, by a later statement, by a function that captures it. A function,
which is written under the name its definition declares. One whose choice is
the whole of what a function answers, with a block that is no value for the
other operand: that choice is the `if` statement above, which reads the
definition by name. And the last definition of a statement's block, whose
answer nothing writes. The operators are the writer's own: prepared FAST has
none, and the text reads back as the regions it was written from.

Binding and loop identities determine names; diagnostic indices are not keys.
A function reads a capture by the name it is captured under, where its body
reads it; no name of the function's own stands between them. The reader gives
a function's capture slots the order its text first refers to them in, so a
text read back has its slots in that order, which need not be the order they
had: which slot holds a capture is no part of what a function is.
The writer never adds text only so that a graph reads back as it was, so a
text need not read back to the graph it was written from. The reader numbers
capture slots by first reference in the text, and the writer places
definitions where the text needs them, which can put a later capture's first
reference ahead of an earlier one's: the graph read back then has those slots,
and the names and order of the captured definitions, the other way round. What
holds is that the texts settle: the text written from the graph a written text
reads back to is written the same again.
Literal captures use factory parameters in capture order. A wide source factory
receives one private array and establishes its slots in that same order, keeping
its parameter count within the source limit. A source function retaining self
is declared and returned inside the factory, where the parser recognizes its
direct recursive const-arrow initializer. External function text keeps its
positional capture names.
Scalar loops retain the source grammar's paired `let` and `while`, including a
loop whose transition keeps its parameter unchanged. Ordinary prepared memo
instructions render one lexical memo cell and demand function.

A `for…of` statement is spelled `for(const item of source){…}`: the item
is a round's own `const`, so a function of the round holds its round's
item, and the variables are the `let`s declared before the statement. `of`
is a name to the tokenizer and is marked as one.

A prepared terminal-loop exit uses the same loop syntax and target identities
as a loop statement. It ends its containing region with the loop itself;
the renderer adds no normal result, fallback return or synthetic throw.

Syntax scans, ordinary expression rendering and chain continuation rendering
use explicit immutable work stacks. Final result blocks are flattened into the
same lexical region, retaining their required definitions and final exit. A
lazy operator's operands, and a block that is one value, are rendered on the
same stack. How often each binding is named is counted once, where the names
are allocated, so no block is scanned again to decide an operator. The
proofs exercise 20,000-node unary, binary, property and result-block trees,
including result blocks with required definitions, chains of 20,000 lazy
operators and nests of them 20,000 deep, on definitions and on names. This is a prepared-model
depth guarantee; it does not expand the separate raw graph admission domain.
