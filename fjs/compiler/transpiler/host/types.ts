import type { Effect } from '../../../effects/types.ts'
import type { ReadWhole, ResolveFileModule } from '../../../effects/node/types.ts'
import type { Object } from '../../../edag/host/types.ts'
import type { SourceError } from '../types.ts'

/**
 * Supplies the runtime for module interpretation, as a host value:
 * [`RuntimeLoad`](../../types.ts) of the host stack.
 */
export type RuntimeLoad = Effect<ReadWhole | ResolveFileModule, Object | undefined, SourceError>
