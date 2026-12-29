/**
 * What a module says of its types and its functions, for the stages that
 * ask it at each term: the definition of a sealed type, the signature of a
 * function that a call names, and whether a type holds a counted value. A
 * stage makes the view once and each question is a lookup in a map, not a
 * search of an interface's list.
 *
 * The answers are of a module that the checker took, so a name that the
 * module does not have is a defect of the caller, and asserted. The checker
 * itself reads the maps, and says what is missing.
 *
 * @module
 *
 * @import { Interface, Sealed, SealedDef, Signature, Type } from '../types.ts'
 * @import { InterfaceView, Interfaces, View } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { interfacesOf, isCopy } from '../module.f.js'

/** An interface with its types and its functions by their names. @type {(i: Interface) => InterfaceView} */
const interfaceView = i => ({ ...i, definitions: fromEntries(i.types), signatures: fromEntries(i.functions) })

/** Interfaces by the names that a module calls them by. @type {(imports: readonly (readonly [string, Interface])[]) => Interfaces} */
export const interfacesView = imports => fromEntries(imports.map(([name, i]) => /** @type {const} */ ([name, interfaceView(i)])))

/** A module's own functions, and the interfaces that its terms name, the one that it defines among them. @type {(m: Parameters<typeof interfacesOf>[0]) => View} */
export const moduleView = m => ({ functions: fromEntries(m.functions), imports: interfacesView(interfacesOf(m)) })

/** What the interface of a sealed type says of it. @type {(imports: Interfaces, t: Sealed) => SealedDef} */
export const definitionOf = (imports, [, module, name]) => assertNotNullish(at(name)(assertNotNullish(at(module)(imports)).definitions))

/** The signature of a function that a call names, `self` for one of the module's own. @type {(view: View, module: string, name: string) => Signature} */
export const signatureOf = ({ functions, imports }, module, name) =>
    assertNotNullish(at(name)(module === 'self' ? functions : assertNotNullish(at(module)(imports)).signatures))

/**
 * Whether a type is counted: sealed, and not copy, so that a value of it is
 * consumed once on every path.
 *
 * @param {Interfaces} imports
 * @param {Type} t
 * @returns {t is Sealed}
 */
export const isCounted = (imports, t) => t[0] === 'sealed' && !isCopy(definitionOf(imports, t), t)

/** Whether a value of a type holds a counted value: it is one, or a product with a field that holds one. @type {(imports: Interfaces) => (t: Type) => boolean} */
export const holds = imports => {
    /** @type {(t: Type) => boolean} */
    const go = t => isCounted(imports, t) || (t[0] === 'product' && t[1].some(([, x]) => go(x)))
    return go
}
