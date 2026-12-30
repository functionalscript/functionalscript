# FunctionalScript — A smaller JavaScript, a more useful computation

**Internal manifesto · v0.2.1 · Candidate for approval**

**Purpose:** a durable statement of the design rationale and product positioning for FunctionalScript (FJS), prepared for the 1.0 release. It complements the language specification and the project vision; it is neither a normative specification nor a promise that every existing tool or research direction is stable.

**Review status:** consolidated from the independent reviews and subsequent responses of Claude, Cursor (Grok) and ChatGPT. The reviewers have agreed on the broad direction, not yet on this exact text. The language observation contract, numerical profiles, stable release surface and primary release audience remain decisions for Sasha and Sergey. This draft deliberately does not settle them.

## 1. Our proposition

**Write a functional core in JavaScript. Check it with FunctionalScript. Use the same admitted module in a compatible JavaScript environment, or evaluate it into data.**

FunctionalScript is a strict, validated functional subset of JavaScript. Its restrictions reduce hidden dependencies: changing shared data, arbitrary inherited behavior and ambient effects are excluded from admitted computation. The compiler checks the source and its resolved imports against the language's rules.

This is a deliberate exchange. Developers accept a narrower language in return for computation that is easier to reason about, test and transform. The same source can be an ordinary JavaScript module, a generator of data, or the input to other supported representations and execution methods.

The proposition has three inseparable levels:

1. **Practical capability:** use one module as JavaScript or evaluate it to representable data.
2. **Enabling contract:** validate a functional subset and its dependencies, with explicit input and host assumptions.
3. **Strategic value:** a smaller observable semantic surface makes alternative execution, efficient representations and, eventually, content-addressed computation possible.

Neither the ability to write a pure function nor compile JSON is new in itself. What matters is bringing these capabilities together in a checked language that remains actual JavaScript source.

## 2. Why we restrict JavaScript

A programmer can follow functional conventions in unrestricted JavaScript. But the meaning of a property read, function call or shared object may still depend on mutable state elsewhere. The compiler cannot rely solely on a team's intentions. FJS makes the admissible semantics an explicit contract rather than a matter of style.

| Restriction or discipline | What it buys | What it costs |
| --- | --- | --- |
| Immutable admitted object and array values | Easier reasoning about values across time and components; opportunities for safe sharing and reuse. | Some algorithms need rewriting; naive immutable updates can allocate and copy excessively. |
| No general prototype-chain semantics | A more tractable data and property model. Reads are of own properties; supported built-in/member calls have specified semantics. Own properties can shadow supported built-ins. | General prototype-based extension and arbitrary inherited behavior are not available in the functional core. |
| No ambient observable effects in validated computation | Dependencies and effect requests can be explicit; isolated tests and suitable transformations need not consult unrelated external state. | Calls into unrestricted hosts and effect execution must cross a defined boundary. |
| A whitelist of semantic patterns | A smaller surface for analysis, compatibility checking and alternative implementations. Unsupported source can be refused. | Valid JavaScript that is outside the admitted subset cannot simply be compiled as FJS. |
| A defined treatment of observations and failures | The optimizer may change execution details that the contract does not make observable. | Not all JavaScript diagnostics, execution details or representation-dependent observations are portable. |

The restriction concerns *observable semantics*, not a prohibition on physical mutation. Local bindings and loops are allowed. Protected internal mutation, reference counting, compact encodings and lifetime-aware storage reuse can implement immutable language values when they preserve the required observations.

Restrictions should pay their way. When proposing a new restriction, explain what harmful dependency, mistake or semantic obligation it removes and what useful capability follows. When adding a feature, consider what guarantees or implementation opportunities it weakens. Preserve harmless JavaScript conventions.

### What developers give up today

The current compiler does not accept the whole of JavaScript, or even every idiom commonly used in functional JavaScript. For example, general class or traditional function declarations, async functions, try/catch, arbitrary prototype operations, in-place array mutation, unrestricted dynamic property reads, a direct read of a property whose name is also a built-in member name (for example `user.name`, `o.values` or `o.keys`; an object may hold such a key, and the `entry` helper reads it) and bare npm package specifiers are not admitted by the examined compiler. Some have supported alternatives; others remain design or implementation questions. There is a limit of 16 fixed parameters, with rest parameters available. TypeScript-specific source syntax is not part of FJS; the project uses JSDoc and separate TypeScript type definitions as complementary static tooling.

These are current boundaries, not a declaration that every one is permanent. The [register of refused constructs][refused] distinguishes unsupported constructs from design restrictions. A developer should be able to discover those limits before committing to FJS.

## 3. What developers can do

### Check and reuse application logic

A useful starting point is a calculation, validator, rule, generator or other computation that already has well-defined inputs.

    // cart.f.js
    export const total = items =>
        items.reduce((sum, { price, count }) => sum + price * count, 0);

    export default total([{ price: 3, count: 2 }, { price: 5, count: 1 }]);

    // app.mjs
    import { total } from "./cart.f.js";
    console.log(total([{ price: 10, count: 3 }])); // 30

With compatible ES-module configuration and dependencies, the application imports the FJS source without a transpilation step. The computation can also generate JSON:

    fjs compile cart.f.js cart.json

The result is 11.

The example is intentionally ordinary JavaScript. Its significance is not the syntax of a pure function, but the compiler's ability to refuse unsupported behavior across the admitted dependency graph. Put a clock read in an imported module:

    // clock.f.js
    export default Date.now();

    // input.f.js
    import now from "./clock.f.js";
    export default now;

Compiling input.f.js is refused at the unsupported operation in clock.f.js. This refusal is a feature. The functional core cannot silently regain ambient effects through that import.

Validation is separate from native execution. A JavaScript engine does not run the FJS checker merely because a filename ends in .f.js; the project or its CI must check the source it actually uses. The current compile command supports checking authored .f.js modules without writing output when invoked without arguments.

There is an important asymmetry: eligible FJS source can be used in a compatible JavaScript application, but FJS cannot import arbitrary JavaScript packages or assume that arbitrary host values, callbacks and getters are pure. The admitted dependency environment and host conventions are part of the contract. Valid ES-module syntax is not a guarantee that every module-loading environment resolves or accepts every import.

Inside admitted FJS evaluation, language values are immutable. Native JavaScript callers receive ordinary objects and can mutate them. A caller that participates in FJS computation must honor immutability and input assumptions. FJS validation is not automatic freezing, copying, validation of foreign objects or isolation of the surrounding JavaScript environment.

### Make external dependencies explicit

Applications still need files, clocks, networks and interaction. FJS does not remove I/O from software; it separates the pure computation from the interpretation of an effect.

The project's [effects library][effects] represents requests and their continuations as data. A host runner performs the requested operation and supplies its response. A test can supply controlled results, including a failure, instead of depending on the actual outside world.

This is a library and execution architecture, not a magical property of every FJS module. The interpreter's supported operations, authority and error contract matter. Passing an impure JavaScript callback to an exported function is also not equivalent to admitting that callback as a pure FJS dependency.

The practical benefit is a smaller and more explicit set of dependencies to reason about and test. We do not claim measured reductions in defects or testing effort without evidence.

### Treat computation as more than executable source

FJS's output contracts make a meaningful distinction between a program and the value produced by executing it:

| Output | Meaning |
| --- | --- |
| JSON | Initialize the module and serialize the selected default value as a tree, when representable. |
| DataJS | Initialize the module and write the selected representable data graph; supported sharing and richer values can be retained. |
| FunctionalScript code output | Initialize the module, retain supported functions and evaluate eligible input-independent work ahead of execution. |
| EDAG | Represent the program as a graph of expressions, calls and other nodes, rather than evaluate it as a data output. |
| Generated Rust | A compiler artifact for the associated runtime; not by itself a promise of a stable application target. |

For example, a code output can compute an exported constant while retaining an exported function that depends on future input:

    const scale = n => n * 3;
    export const run = x => scale(x);
    export default scale(2);

The output's default value is 6, and its retained run function applied to 4 returns 12. A data output selects only the default value, but refuses a callable remaining within the selected data. JSON cannot preserve graph identity or encode every FJS value. DataJS, code outputs and program graphs have their own supported forms.

This gives a practical reason to use FJS instead of maintaining separate descriptions of the same computation in an app, a generator and an unrelated configuration language. It does not promise that arbitrary JavaScript can be transformed, every closure can be serialized, or every target implements the entire language.

The [output specification][output] defines these distinctions and limits.

## 4. Why this is a foundation, not just a data generator

A language that controls what a program can observe gives implementers more opportunity to change its representation without changing its allowed meaning.

- **Execution and representation.** The expression DAG (EDAG) represents program structure explicitly. The lower-level IR, ownership and lifetime checks, and alternative execution backends show a path from a small functional semantics to efficient concrete implementations. The compiler's tested JavaScript, C and WebAssembly self-build paths provide substantial implementation evidence: each specified self-build comparison checks its generated artifacts byte for byte. This is evidence for particular configurations, not universal cross-backend equivalence or stable user-facing support for all targets.
- **Efficiency.** Input-independent computation can be evaluated before execution. Immutable data can permit reuse, and representations can be specialized where the observation contract allows. None of these opportunities proves that FJS will outperform an optimized JavaScript engine on an arbitrary workload.
- **Parallelism.** Work with independent dependencies and no required connecting observation may be eligible for independent scheduling. This is an architectural opportunity, not a promise of automatic parallel execution or multi-core speedups.
- **Reliability.** A checked functional subset and explicit effect boundaries narrow some sources of accidental interaction. They do not prove program correctness, termination, bounded resource use, isolation or safety against untrusted code. Security requires a separate boundary and threat model.

These are different opportunities arising from a shared design principle. The constraint is meaningful only if it produces demonstrable benefits; each optimization or execution technique must obey the relevant compatibility, failure and observation contract.

### Computation by content

The longer-term ambition is to identify data and computation by content and make reusable results easier to discover and verify. Explicit dependencies and stable semantics are prerequisites for that direction. A result cache would need identities for the computation, its actual inputs, relevant dependencies and the applicable semantics and execution profile.

A content hash of a representation is not a general proof that two programs have the same meaning. A byte store, a program graph, an evaluated value and a content-addressable VM are distinct layers. The project has concrete CAS and EDAG components; that does not mean that general content-addressed computation or shared cross-run evaluation is already a supported feature.

The [project vision][vision] and [content-addressable language design][capl] explain this direction in detail. The manifesto retains the connection without duplicating those designs.

## 5. A promise of a contract, not an unlimited promise of sameness

The language's value depends on knowing what is preserved when a computation is moved, evaluated ahead of time or represented differently. Validated source, admitted inputs, a dependency environment, an execution profile and an observation contract must all be considered.

The published compatibility principles promise agreement with JavaScript for successful results under the corresponding environment, subject to specified exceptions. Failure semantics deliberately equate execution failures while preserving required failures and the non-execution of untaken branches. Function text can differ. Allocation identity, equality-sensitive operations, function identity and reference maps require reconciliation with the documented portability exception and the implemented behavior. Approximate Number operations such as exponentiation and Math.log2 can vary in native JavaScript execution.

We have concrete evidence that current compiler precomputation can change an identity-dependent result inside a single JSON output. The result can even vary with the precomputation step budget. The compiler's current Number exponentiation also relies on the JavaScript host. These findings cannot be dismissed as concerns about a future VM.

We therefore do not claim unconditionally that “the same input always gives the same output,” or that all supported executors produce identical results. Such a statement must be scoped to an approved profile and the actual observations it preserves.

The design choices concerning identity and numerical reproducibility are open at the time of this draft. The manifesto neither adopts a new identity exception nor requires a particular compiler implementation fix. The normative specification and executable conformance evidence must settle those choices before the public release language relies on them.

## 6. Positioning alongside other approaches

The goal is not to replace every useful tool or to claim that the individual ideas were invented here.

- **JavaScript with TypeScript, functional libraries, lint rules and code review** remains a strong general-purpose option. FJS adds a defined accepted language and execution contract, including supported output transformations; static types and functional style are complementary, not equivalent to that contract.
- **Elm and PureScript** offer functional languages and explicit effect disciplines; FJS's adoption path starts with directly executable JavaScript source. It is not a claim of feature or type-system parity.
- **Jsonnet, Dhall, Starlark, CUE, Nickel and Pkl** offer different approaches to programmable data and configuration. FJS's proposed bargain is reusable valid JavaScript modules as well as data generation. Other languages may provide stronger guarantees in particular domains, including totality or hermetic evaluation.
- **Jessie and SES** illustrate related but different efforts around JavaScript subsets, authority and isolation. FJS is primarily about functional semantics and computation transformations; it does not claim equivalent security containment.
- **React Compiler, Futhark, AssemblyScript, Javy and Unison** illustrate different ways of exploiting restricted observations, parallel programming models, alternative execution targets or content-based definitions. These are useful architectural neighbors, rather than interchangeable products.

The distinctive proposition is the combination: a meaningful checked functional subset of actual JavaScript, usable directly as source under the corresponding environment, with existing program and value transformations and a path toward more explicit execution models. We do not claim this combination is uniquely available without a broader comparative study.

## 7. Adoption and the 1.0 message

Two natural ways to start are:

- Extract suitable rules, calculations, validators and transformations into a functional core that an existing JavaScript application imports.
- Generate data or configuration with computation written in ordinary JavaScript syntax, using the output contract that suits the intended result.

Compiler and infrastructure contributors have a related but deeper reason to care: the same constrained computational model can support alternative representations, checked runtime components and content-based execution research.

The order in which these audiences are addressed in the launch remains an owner decision. A team that needs unrestricted npm dependencies, asynchronous orchestration, arbitrary plugins, mutable object graphs or stable allocation identity in a profile that does not promise it may reasonably decline FJS. Adoption should be incremental and justified by real work, not an insistence that every line of an application become FJS.

For 1.0, show working source, actual validation, useful output and a refusal. Explain the costs alongside the benefits. Give the self-hosting compiler its proper weight as evidence of substantial implementation, and show the wider architecture as a direction.

Public material should identify the actual stable language, CLI, library APIs and execution targets, separately from preview or research capabilities. It should not promise universal repeatability, faster execution, automatic parallelism, a sandbox, arbitrary cross-backend portability or completed content-addressed computation without the corresponding contracts and evidence.

**In short:** FJS asks developers to accept disciplined computation in exchange for meaningful additional ways of using and transforming it. Familiar JavaScript source is the entry point; a checked functional execution contract is the foundation; the ability to work with computation itself is the lasting objective.

---

### Technical anchors

These references are to the review baseline, not a release-candidate certification. Review-date evidence, unresolved owner decisions, runnable counterexamples and publication checks are recorded separately from this durable statement. The normative specification and owner-approved decision records take precedence over this manifesto.

- [Compatibility][compat]; [failure][failure]; [function text][fntext]; [function names and identity][fnidentity]; [value-identity design][identity]; [module imports][imports].
- [Refused constructs][refused]; [built-in property access][properties]; [design principles][design]; [output specification][output].
- [Effects library][effects]; [EDAG execution models][models]; [IR][ir]; [self-build instructions][agents].
- [Vision][vision]; [CAPL][capl]; [CAS][cas].

[compat]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/principles/compatibility/README.md
[failure]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/principles/failure/README.md
[fntext]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/principles/function-text/README.md
[fnidentity]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/functions/names-and-identity/README.md
[identity]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/todo/value-identity.md
[imports]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/modules/imports/README.md
[refused]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/todo/refused-constructs.md
[properties]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/property-access/built-in-names/README.md
[design]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/doc/DESIGN.md
[output]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/spec/command-line/output/README.md
[effects]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/fjs/effects/README.md
[models]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/fjs/edag/execution-models.md
[ir]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/fjs/ir/README.md
[agents]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/AGENTS.md
[vision]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/doc/plan/vision.md
[capl]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/doc/plan/capl.md
[cas]: https://github.com/functionalscript/functionalscript/blob/1cbe91bd591ffc8a7bf9a8b4ca99496b4fcb3f16/fjs/cas/README.md

