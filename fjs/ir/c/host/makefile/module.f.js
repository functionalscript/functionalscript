/**
 * The `Makefile` of a program that `emitUnits` of
 * [`fjs/ir/c`](../../module.f.js) wrote with the files of the C host beside
 * it: what [`build.mjs`](../build.mjs) does, for a machine with `make` and
 * a C compiler alone.
 *
 * @module
 */

/** Whether a file is a translation unit. @type {(name: string) => boolean} */
const isUnit = name => name.endsWith('.c')

/**
 * The `Makefile` for the files `names`. `make` builds `program`, with the
 * units optimized together (LTO); `make LTO=` leaves that out, `CC` picks
 * the compiler, gcc or clang, and `CFLAGS` replaces `-O2`. On Linux the
 * program then runs once, to keep its constants in its own file
 * ([image.h](../image.h)); `make IMAGE=` leaves that out. `make pgo
 * PGO_ARGS='...'` builds a program that counts what it runs, runs it with
 * those arguments, and builds `program` again, optimized for that.
 *
 * @type {(names: readonly string[]) => string}
 */
export const makefile = names => [
    '# Written by fjs/ir/c/host/makefile: make [CC=clang] [CFLAGS=-O2] [LTO=], or make pgo PGO_ARGS=\'...\'.',
    'CFLAGS = -O2',
    'CLANG := $(findstring clang,$(shell $(CC) --version))',
    'LTO = $(if $(CLANG),-flto=thin $(if $(filter Darwin,$(shell uname)),,-fuse-ld=lld),-flto=auto)',
    '# Where the memory of the program begins, a constant that x86-64 has room for in each access: Linux keeps the 4 GiB from',
    '# 1 GiB on free. `make BASE=` lets the system pick a place, as elsewhere, and as the address sanitizer needs.',
    'BASE = $(if $(filter Linux-x86_64,$(shell uname -s)-$(shell uname -m)),-DFJSM_BASE=0x40000000)',
    '# Whether the program keeps its constants, made once here, at the end of its file, in place of making them at each start',
    '# (image.h): on Linux. `make IMAGE=` leaves that out, as a build for another machine does by itself, since the program does',
    '# not run here.',
    'IMAGE = $(filter Linux,$(shell uname -s))',
    '# What the build that counts and the one after it add, which `pgo` sets.',
    'PROFILE =',
    'comma := ,',
    '# With a profile, clang by default takes ten times larger functions into each unit where a call is hot: three times is as',
    '# fast a program, and a third less time to link. `pgo` sets this for `lld` alone.',
    'PROFILE_LINK =',
    'FLAGS = $(CFLAGS) $(LTO) $(PROFILE)',
    `OBJECTS = ${names.filter(isUnit).map(x => `${x.slice(0, -2)}.o`).join(' ')}`,
    `HEADERS = ${names.filter(x => !isUnit(x)).join(' ')}`,
    '',
    'program: $(OBJECTS)',
    '\t$(CC) $(FLAGS) $(PROFILE_LINK) $(OBJECTS) -o $@ -lm -lpthread',
    '\t$(if $(IMAGE),if FJS_IMAGE=$@.image ./$@ 2>/dev/null; then mv $@.image $@; else rm -f $@.image; fi)',
    '',
    '%.o: %.c $(HEADERS)',
    '\t$(CC) -std=gnu11 -ffp-contract=off -w $(BASE) $(FLAGS) -I. -c $< -o $@',
    '',
    'pgo:',
    '\trm -rf counts $(OBJECTS) program',
    '# clang counts before the link, so its counting program needs no LTO. A profile tells what runs, so no function is made small.',
    '\t$(MAKE) $(if $(CLANG),LTO=) PROFILE=\'-DFJSH_LARGE= -fprofile-generate=$(CURDIR)/counts\'',
    '# A copy of the process ends without writing what it counted, so this run makes none.',
    '\tFJS_JOBS=1 ./program $(PGO_ARGS)',
    '\t$(if $(CLANG),$(shell $(CC) -print-prog-name=llvm-profdata) merge -o counts/merged.profdata counts/*.profraw)',
    '\trm -f $(OBJECTS) program',
    '\t$(MAKE) PROFILE=\'-DFJSH_LARGE= -fprofile-use=$(CURDIR)/counts$(if $(CLANG),/merged.profdata)\' PROFILE_LINK=$(if $(findstring lld,$(LTO)),-Wl$(comma)-mllvm$(comma)-import-hot-multiplier=3)',
    '',
    'clean:',
    '\trm -rf counts $(OBJECTS) program',
    '',
    '.PHONY: pgo clean',
    '',
].join('\n')
