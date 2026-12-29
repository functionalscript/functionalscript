import type { OrderedMap } from '../../types/ordered_map/types.ts'
import type { Interface, SealedDef, Signature } from '../types.ts'

/** An interface, with the types that it defines and its functions by their names. */
export type InterfaceView = Interface & {
    readonly definitions: OrderedMap<SealedDef>
    readonly signatures: OrderedMap<Signature>
}

/** The interfaces that a module's terms name, by their names there. */
export type Interfaces = OrderedMap<InterfaceView>

/** What a pass asks of a module besides its terms: its own functions' signatures by their names, and its interfaces. */
export type View = {
    readonly functions: OrderedMap<Signature>
    readonly imports: Interfaces
}
