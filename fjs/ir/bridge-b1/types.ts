/**
 * Types of the B1 composition-private bridge experiment
 * ([spec at 887bca52](https://github.com/functionalscript/functionalscript/blob/887bca52288a21f44146486b38bfd4bb834fe8da/doc/sasha-gil/ir/composition-private-bridge-experiment.md)).
 *
 * @module
 */

import type { Interface, Module } from '../types.ts'
import type { Layout } from '../encoded-v2/types.ts'
import type { Module as WasmModule } from '../../media/wasm/types.ts'
import type { StringMap } from '../../types/object/types.ts'

/**
 * A definition that the trusted registry selects: its exact source, the
 * interface that ordinary IR clients may import, and for a provider the
 * private carrier bridge and the physical layout it was selected with. A
 * composition names the providers whose bridge it may import.
 */
export type Definition = {
    readonly module: Module
    readonly public: Interface
    readonly bridge?: Interface
    readonly layout?: Layout
    readonly bridges?: readonly string[]
}

/** The exact registry of selected definitions, by identity. Trusted. */
export type Registry = readonly (readonly [id: string, Definition])[]

/** A node of an assembly request: its identity and its IR source. */
export type Node = readonly [id: string, module: Module]

/** A binding: the import `name` of `importer` is bound to the node `provider`. */
export type Link = readonly [importer: string, name: string, provider: string]

/** An assembly request. Untrusted: the gate validates it. */
export type Graph = {
    readonly nodes: readonly Node[]
    readonly links: readonly Link[]
}

/** The WASM module that the pipeline emitted for each node. */
export type Emitted = readonly (readonly [id: string, WasmModule])[]

/** What a node's instance imports: for each import module, its provider and the functions it is given. */
export type Binding = readonly (readonly [abi: string, provider: string, functions: readonly string[]])[]

/** A validated plan: emitted modules in instantiation order, their bindings, and what is published. */
export type Plan = {
    readonly order: readonly (readonly [id: string, WasmModule, Binding])[]
    readonly published: readonly (readonly [id: string, exports: readonly string[]])[]
}

/** A WASM import or export as `WebAssembly.Module.imports` and `.exports` reflect it. */
export type Reflected = {
    readonly imports: readonly { readonly module: string, readonly name: string, readonly kind: string }[]
    readonly exports: readonly { readonly name: string, readonly kind: string }[]
}

/**
 * A function that an instance exports, as JavaScript calls it: a WASM
 * `i64` is a `bigint` there, and every other number a `number`.
 */
export type Exported = (...args: readonly (number | bigint)[]) => number | bigint

/** Instances' exports, by node and name. */
export type Instances = StringMap<StringMap<Exported>>
