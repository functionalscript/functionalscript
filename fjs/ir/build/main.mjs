#!/usr/bin/env node

/** The IR's CLI on Node. @module */

import { run } from '../../effects/node/module.mjs'
import { main } from './main.f.js'

await run(main)
