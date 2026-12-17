# V1 experiment in pure packed construction

Baseline `be0699752dda401abfe7c2331929fa86975baf3c` was the original head of [the critical review](https://github.com/functionalscript/functionalscript/pull/4485). The [prototype](../../../fjs/ir/packed-v1/module.f.js) constructs ordinary IR. Its [proofs](../../../fjs/ir/packed-v1/proof.f.js) exercise both candidate type spellings and the existing seal boundary. The experiment adds zero production compiler passes or IR cases.

## Result

Use A for pure construction inside an existing abstraction. A checked function signature, a complete layout and ordinary scalar operations suffice for these two witnesses. Keep the decision about first-class physical types open. The generated code gives P2 and P3 identical scores on these witnesses. The prototype exposes a reason to consider P2 first if a later use needs physical types in signatures: today's Product already has observable multi-value calling semantics.

## Impact of current main

The original local prototype, proof suite, measurement program and report were recovered intact. The resumed branch descends from the claim at `816a78e9ec1056a2f92c3f5af8d718fa62462227` and incorporates main `ff88ef37730db8c4e825c798d01bb4bc767ab8fd`. The clean review of the claim covered only its TODO edit.

After 7e5, the host can read IR-managed values in place. S1 verified the exit conditions and refreshed the roadmap. S2 removed the temporary crossing and composition paths. Neither witness uses a host crossing or the old NaNVM differential runner. Both feed the checked scalar IR directly to the current WASM emitter. Running the documented reproduction again produced all six expected words, all twelve projections, and the module sizes below. The new singleton-valued input proof still emits both calls, in source order. No runtime golden or production pass is part of the diff. See [the post-step-7 plan](./after-step-7.md#s6x-representation-experiments-v1-v5-v1-now-decision-10-v2-v5-each-need-sasha).

The experimental identity checks end before carrier erasure. Locals, block and loop results, direct and indirect call signatures still use ordinary production IR types. General signature enforcement for a physical type, and migration away from the existing String and ShortBigInt seal recognizers, require a separate design decision.

## What was executed

Each layout specifies a 32- or 64-bit carrier and fields in evaluation order, each with an LSB offset and width. A singleton constant can explicitly fill padding. The constructor rejects empty or incomplete coverage, overlapping fields, negative offsets, zero or excessive widths, constants outside their field, repeated parameter names, sealed resources and parameters whose static range would require truncation. Its result contains folded constant bits and each dynamic parameter exactly once. The enclosing IR checker enforces parameter types on calls. Named projection validates the layout, rejects an unknown field and returns unsigned bits. A caller needing physical type identity must check it before erasure.

- **Protocol.** The high nibble is `0xa`, the next twelve bits are the sequence, and the low sixteen bits are the payload. Executing the emitted WASM at both-field minima, the example, and both-field maxima returned `0xa000_0000`, `0xa123_4567`, and `0xafff_ffff`. Both projections returned their original input in all three cases. The checker refused a caller passing sequence `0x1000`.
- **ShortString.** The runtime's [tag pattern and unpacker](../../../fjs/ir/runtime/string/short.f.js) and [IR shift table](../../../fjs/ir/runtime/string/ir.f.js) agree on the 24-bit prefix, first CodeUnit at bit 8, second at bit 24, and suffix `0x28`. Calling the existing runtime packer on `[65, 66]` returned `0x7ff0_0000_4200_4128` and unpacked to the same pair. Executing the prototype WASM on two zeros, “AB”, and two `0xffff` units returned `0x7ff0_0000_0000_0028`, `0x7ff0_0000_4200_4128`, and `0x7ff0_00ff_ffff_ff28`. Both projections round-tripped each pair. Host calls in this measurement supplied valid inputs to functions whose IR signatures require branded parameters. Host values provide no evidence of IR brand authority.
- **Single evaluation.** The inline proof uses a singleton-valued sequence import and a separate payload import as arguments, then reads only the payload. After inlining and lifetime elaboration the body contains `call $Input.seq; local.set; call $Input.payload; local.set`, in that order, once each. The emitter keeps the shift, both ORs and the final mask. Eliminating unused field arithmetic would be a separate optimization. Dropping the first call would change observable behavior.

## Baseline and authority

The [checker](../../../fjs/ir/check/module.f.js) already distinguishes a range fitting a field, a closed leaf brand, and an address-free introduction of a counted abstract value. The prototype reuses `asInt` for the range proof and retains each leaf's original typed term. A numeric literal fitting 16 bits fails at a CodeUnit call boundary. Projection returns an integer and grants no introduction authority.

The generated ShortString term passes the defining module's existing String seal check, [lifetime elaboration](../../../fjs/ir/lifetime/module.f.js), and the [owned checker](../../../fjs/ir/check/owned/module.f.js). The same seal rejects both a valid protocol literal and the exact raw “AB” bit pattern. Only the existing seal boundary authorizes the abstract result. There is no prototype operation that constructs an owner from bits. The production checker still recognizes String tags and branded shifts. Its separate ShortBigInt recognizer checks the magnitude chunks and the zero-normalized sign. Layout coverage alone cannot replace either role. Existing sealed copy, release and addressless proofs continue to exercise the production rules.

An early attempt widened a sequence to the entire carrier before shifting. The checker inferred `u(48)` for the 32-bit constructor and rejected it. Keeping the original leaf preserves both the range and, for ShortString, the closed brand visible to the recognizer. Passing a packed scalar through an opaque helper before sealing would likewise hide the expression shape. A embeds the validated constructor body where the defining module seals it.

## Alternatives

| Question | A, checked constructor | P2, separate Packed | P3, physical Product |
| --- | --- | --- | --- |
| Executed API | Layout generates a typed scalar function. The defining module may seal its body. | `['packed', layout]` validates and lowers through the same function. | `['product', parts, layout]` also checks logical fields against physical fields. The packed lowerer declines flat products. |
| Identity experiment | Existing sealed types carry nominal identity. Two raw protocol layouts erased to i32 have identical signatures. | Structural comparison rejects swapped offsets before erasure. | Structural comparison rejects swapped offsets and flat/packed mismatch before erasure. |
| Measured lowering | Baseline-equivalent bytes for both constructions. | Same bytes as A. | Same bytes as A. |
| Production work estimate | No new carrier, local, signature or inlining rule for scalar construction. Generalizing authorization for a counted seal still needs a defining-module binding. | A first-class former must survive type checking, calls and refinement until scalar lowering. Existing flat Product paths can stay flat. | Make, field, compatibility, signature flattening, locals, blocks, loops and field offsets all need to distinguish physical form or consume an earlier lowering. |
| Existing Product and regression risk | Existing semantics suffice. | Can share layout and field checks without overloading the flat carrier. | Existing field access and multi-value ABI use flattened parts. Equal logical fields can have incompatible physical carriers. |
| Trust and extensions | Existing seals control abstract identity. Numeric bits alone cannot distinguish layouts or justify future sum injection. | Layout facts could support a future disjointness proof. Carrier equality alone proves neither layout compatibility nor provenance. | Same obligations as P2. The extra identity component also affects existing Product consumers. |

P2/P3 compatibility here is a prototype check on signatures before erasure. It has not been integrated into module linking, indirect calls, subtyping or cross-module ABI enforcement. The comparison is conservatively syntactic and can refuse equivalent field declarations in different orders. Neither whole-compiler edit counts nor future encoded-sum performance were measured.

## Emission

The binary proof constructs identically named single-export modules and compares every byte from the existing WASM writer against hand-authored IR. Function body sizes below are the code-section body payload including local declarations and the final end opcode. Module sizes include the emitter's metadata. The engine instantiated the binaries and ran each projection separately.

| Operation | Instruction sequence (operands in evaluation order) | Body bytes | Module bytes |
| --- | --- | ---: | ---: |
| Protocol construction | i32.const -1610612736, local.get 0, i32.const 16, i32.shl, i32.or, local.get 1, i32.or | 17 | 73 |
| Sequence | local.get 0, i32.const 16, i32.shr_u, i32.const 4095, i32.and | 11 | 63 |
| Payload | local.get 0, i32.const 65535, i32.and | 9 | 61 |
| ShortString construction | i64.const 9218868437227405352, local.get 0, i32.const 8, i32.shl, i64.extend_i32_u, i64.or, local.get 1, i64.extend_i32_u, i64.const 24, i64.shl, i64.or | 27 | 83 |
| Each CodeUnit | local.get 0, i64.const 8 or 24, i64.shr_u, i64.const 65535, i64.and, i32.wrap_i64 | 13 | 65 |

All five direct bodies have zero extra locals. ShortString's two constant fields fold to one i64 constant. Its first shift fits i32 and its second requires extension before shifting.

The [current emitter](../../../fjs/ir/wasm/module.f.js) lowers Product into consecutive scalar locals and multi-value signatures. Routing the protocol fields through an ordinary `let(pair, make(...), ...field(pair, ...))` before packing produced the same word with **two extra i32 locals**, two parameter reads and two stores before the same seven packing instructions. Its body was **27 bytes**, its complete module **107 bytes**. This measures one existing Product lowering path. The general layout-driven data-lowering stage in [the design](./definition.md) is a proposed stage. The existing FAST-to-IR lowering and records pass serve different inputs. Neither needs modification for this experiment.

## Owner decisions

The experiment supports scalar lowering for these constructors. Making A a public IR operation would require specifying how the defining module binds a layout to one authorized address-free seal. Making either physical former public would require specifying equivalence, conversion and enforcement across module signatures. These decisions remain open. V2 has separate proof obligations.


## Reproduce the WASM measurements

From the repository root in PowerShell, the following command prints WAT and module sizes, instantiates each binary and checks the examples and boundaries. It exited 0 with `6 expected words and 12 projections passed`.

```powershell
$witness = @'
import { fn, codeUnit, u } from './fjs/ir/module.f.js'
import { constructorOf, project } from './fjs/ir/packed-v1/module.f.js'
import { check } from './fjs/ir/check/module.f.js'
import { emit } from './fjs/ir/wasm/module.f.js'
import { write } from './fjs/media/wasm/binary/write/module.f.js'
import { functions } from './fjs/media/wasm/wat/module.f.js'

function instantiate(f) {
    const result = check({ imports: [], functions: [['f', f]], exports: ['f'] })
    if (result[0] === 'error') throw Error(result[1])
    const module = emit(result[1])
    const bytes = Uint8Array.from(write(module))
    console.log(functions(module)[0], bytes.length)
    return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.f
}

const protocol = [32, [[28n, 4n, 0xan], [16n, 12n, ['s', u(12)]], [0n, 16n, ['p', u(16)]]]]
const short = [64, [[40n, 24n, 0x7ff000n], [8n, 16n, ['a', codeUnit]],
    [24n, 16n, ['b', codeUnit]], [0n, 8n, 0x28n]]]
for (const [layout, cases] of [
    [protocol, [[0, 0, 0xa000_0000n], [0x123, 0x4567, 0xa123_4567n], [0xfff, 0xffff, 0xafff_ffffn]]],
    [short, [[0, 0, 0x7ff0_0000_0000_0028n], [65, 66, 0x7ff0_0000_4200_4128n],
        [0xffff, 0xffff, 0x7ff0_00ff_ffff_ff28n]]],
]) {
    const [bits, fields] = layout
    const pack = instantiate(constructorOf(...layout))
    const read = fields.filter(([, , v]) => typeof v !== 'bigint').map(([, width, [name]]) =>
        instantiate(fn([['w', u(bits)]], u(Number(width)), w => project(layout, name, w))))
    for (const [first, second, expected] of cases) {
        const word = pack(first, second)
        if (BigInt.asUintN(bits, BigInt(word)) !== expected ||
            read[0](word) !== first || read[1](word) !== second) throw Error('round trip')
    }
}
console.log('6 expected words and 12 projections passed')
'@
.\dev.ps1 node --input-type=module -e $witness
```

## Original baseline validation

All commands used the repository mise environment on Windows with Node v26.15.0.

| Working directory | Command | Exit | Observed summary |
| --- | --- | ---: | --- |
| Repository root | `.\dev.ps1 npm ci` | 0 | Added two locked packages, zero vulnerabilities. |
| `fjs/ir` | `..\..\dev.ps1 npm start test` | 0 | 660 passed, zero failed. |
| `fjs/ir/packed-v1` | `..\..\..\dev.ps1 npm start test` | 0 | Six proof groups passed, zero failed. |
| `fjs/ir/packed-v1` | `..\..\..\dev.ps1 npm start cov node` | 0 | One module passed, zero failed, zero cached. The runner enforces 100% line, branch and function coverage. |
| `fjs/ir/packed-v1` | `..\..\..\dev.ps1 npm start compile` | 0 | Two authored files checked. |
| Repository root | `.\dev.ps1 tsc --pretty false --diagnostics` | 0 | 2,301 files, zero diagnostics. |

## Validation on current main

| Working directory | Command | Exit | Observed summary |
| --- | --- | ---: | --- |
| Repository root | `.\dev.ps1 npm start compile` | 0 | .f.js: 1423 checked |
| Repository root | `.\dev.ps1 tsc --diagnostics --pretty false` | 0 | Files:              2314 |
| fjs/ir | `..\..\dev.ps1 npm start test` | 0 | Number of tests: pass: 673, fail: 0, total: 673 |
| fjs/ir/packed-v1 | `..\..\..\dev.ps1 npm start cov node` | 0 | Coverage: 1 passed, 0 failed, 1 total (0 cached) |
Running the reproduction command on this checkout also exited 0 with `6 expected words and 12 projections passed`.
