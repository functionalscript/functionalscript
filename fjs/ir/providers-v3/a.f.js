/**
 * PacketA owns its type and wire layout.
 * @module
 * @import { Provider } from './types.ts'
 */
import { endpoint } from './endpoint.f.js'

/** @type {Provider} */
export const descriptor = ['PacketA', ['A', 32, 0xan, 4, 12, 16]]
export const provider = endpoint(descriptor)
