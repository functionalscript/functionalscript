/**
 * PacketB owns its type and wire layout.
 * @module
 * @import { Provider } from './types.ts'
 */
import { endpoint } from './endpoint.f.js'

/** @type {Provider} */
export const descriptor = ['PacketB', ['B', 32, 0xbn, 4, 20, 8]]
export const provider = endpoint(descriptor)
