import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { SealedDef, Signature } from '../types.ts'

/** The types that an interface defines, and its functions, by their names. */
export type InterfaceView = {
    readonly definitions: OrderedMap<SealedDef>
    readonly signatures: OrderedMap<Signature>
}

/** What a pass asks of a module besides its terms: its own functions' signatures by their names, and the interfaces that its terms name, by their names there. */
export type View = {
    readonly functions: OrderedMap<Signature>
    readonly imports: OrderedMap<InterfaceView>
}
