import { assert } from '../../../../asserts/module.f.js'
import { makefile } from './module.f.js'

export const proof = {
    // A unit is an object, and any other file is what every object waits for.
    files: () => {
        const lines = makefile(['a.h', 'program.c', 'program.1.c', 'b.h']).split('\n')
        assert(lines.includes('OBJECTS = program.o program.1.o'))
        assert(lines.includes('HEADERS = a.h b.h'))
    },
}
