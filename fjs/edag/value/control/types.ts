/**
 * The result type of EDAG value operations.
 *
 * @module
 */

import type { EdagValue } from '../types.ts'
import type { Result } from '../../../types/result/types.ts'

export type ValueResult = Result<EdagValue, EdagValue>
