/** The provider name determines the nominal identity. */
import type { Layout } from '../encoded-v2/types.ts'
export type Provider = readonly [name: string, layout: Layout]
