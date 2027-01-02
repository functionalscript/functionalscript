import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Interface, SealedDef, Signature, Type } from '../types.ts'

/** An interface, and the types that it defines, its functions and its constants' types, by their names. */
export type InterfaceView = {
    readonly of: Interface
    readonly definitions: OrderedMap<SealedDef>
    readonly signatures: OrderedMap<Signature>
    readonly constants: OrderedMap<Type>
}

/** What a pass asks of a module besides its terms: its own functions' signatures by their names, and the interfaces that its terms name, by their names there. */
export type View = {
    readonly functions: OrderedMap<Signature>
    readonly imports: OrderedMap<InterfaceView>
}
