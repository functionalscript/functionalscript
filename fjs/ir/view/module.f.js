/**
 * What a module says of its types and its functions, for the stages that
 * ask it at each term: the definition of a sealed type, the signature of a
 * function that a call names, and whether a type holds a counted value. A
 * stage makes the view once and each question is a lookup in a map, not a
 * search of an interface's list.
 *
 * The answers are of a module that the checker took, so a name that the
 * module does not have is a defect of the caller, and asserted. The checker
 * itself reads the maps while it types a term, and says what is missing.
 *
 * @module
 *
 * @import { Interface, Sealed, SealedDef, Signature, Type } from '../types.ts'
 * @import { KindFact } from '../facts/types.ts'
 * @import { InterfaceView, View } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { fromEntries, lookup } from '../../types/ordered_map/module.f.js'
import { interfacesOf, isCopy } from '../module.f.js'

/** An interface, and what it says of its types, its functions and its constants, by their names. @type {(i: Interface) => InterfaceView} */
const interfaceView = i => ({ of: i, definitions: fromEntries(i.types), signatures: fromEntries(i.functions), constants: fromEntries(i.constants ?? []) })

/** The view of a module's functions and the interfaces that it sees. @type {(functions: readonly (readonly [string, Signature])[], interfaces: readonly (readonly [string, Interface])[]) => View} */
export const viewOf = (functions, interfaces) => ({
    functions: fromEntries(functions),
    imports: fromEntries(interfaces.map(([name, i]) => /** @type {const} */ ([name, interfaceView(i)]))),
})

/** A module's own functions, and the interfaces that its terms name, the one that it defines among them. @type {(m: Parameters<typeof interfacesOf>[0]) => View} */
export const moduleView = m => viewOf(m.functions, interfacesOf(m))

/** What the interface of a sealed type says of it. @type {(view: View, t: Sealed) => SealedDef} */
export const definitionOf = ({ imports }, [, module, name]) => assertNotNullish(lookup(name, assertNotNullish(lookup(module, imports)).definitions))

/** The function that is the kind of a sealed type, by its name in the interface of the type. @type {(view: View, kind: KindFact) => string} */
export const kindOf = (view, [, module, type]) => assertNotNullish(definitionOf(view, ['sealed', module, type, null]).kind)

/** The signature of a function that a call names, `self` for one of the module's own. @type {(view: View, module: string, name: string) => Signature} */
export const signatureOf = ({ functions, imports }, module, name) =>
    assertNotNullish(lookup(name, module === 'self' ? functions : assertNotNullish(lookup(module, imports)).signatures))

/**
 * Whether a type is counted: sealed, and not copy, so that a value of it is
 * consumed once on every path.
 *
 * @param {View} view
 * @param {Type} t
 * @returns {t is Sealed}
 */
export const isCounted = (view, t) => t[0] === 'sealed' && !isCopy(definitionOf(view, t), t)

/** Whether a value of a type holds a counted value: it is one, or a product with a field that holds one. @type {(view: View, t: Type) => boolean} */
export const holds = (view, t) => isCounted(view, t) || (t[0] === 'product' && t[1].some(([, x]) => holds(view, x)))
