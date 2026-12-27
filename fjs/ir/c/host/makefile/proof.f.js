import { assert } from '../../../../asserts/module.f.js'
import { makefile } from './module.f.js'

export const proof = {
    // A unit is an object, and any other file is what every object waits for.
    files: () => {
        const lines = makefile(['a.h', 'program.c', 'program.1.c', 'b.h']).split('\n')
        assert(lines.includes('OBJECTS = program.o program.1.o'))
        assert(lines.includes('HEADERS = a.h b.h'))
    },
    // the run that counts for PGO makes no copy of the process, which would count for nothing
    pgo: () => assert(makefile(['program.c']).split('\n').includes('\tFJS_JOBS=1 ./program $(PGO_ARGS)')),
}
