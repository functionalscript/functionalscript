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
    // the link with a profile, and no other, tells lld to take no larger functions into a unit for a hot call
    link: () => {
        const lines = makefile(['program.c']).split('\n')
        assert(lines.includes('\t$(CC) $(FLAGS) $(PROFILE_LINK) $(OBJECTS) -o $@ -lm -lpthread'))
        assert(lines.includes('PROFILE_LINK ='))
        assert(lines.some(x => x.startsWith('\t$(MAKE) PROFILE=\'-DFJSH_LARGE= -fprofile-use=') && x.endsWith('-import-hot-multiplier=3)')))
    },
    // on Linux the program that is linked runs once, to keep its constants, and stays as it is where it can not
    image: () => {
        const lines = makefile(['program.c']).split('\n')
        assert(lines.includes('IMAGE = $(filter Linux,$(shell uname -s))'))
        assert(lines.includes('\t$(if $(IMAGE),if FJS_IMAGE=$@.image ./$@ 2>/dev/null; then mv $@.image $@; else rm -f $@.image; fi)'))
    },
    // Linux on x86-64 alone gets a constant place of the memory, and `make BASE=` leaves it out
    base: () => {
        const lines = makefile(['program.c']).split('\n')
        assert(lines.includes('BASE = $(if $(filter Linux-x86_64,$(shell uname -s)-$(shell uname -m)),-DFJSM_BASE=0x40000000)'))
        assert(lines.includes('\t$(CC) -std=gnu11 -ffp-contract=off -w $(BASE) $(FLAGS) -I. -c $< -o $@'))
    },
}
