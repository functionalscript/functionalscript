/*
 * The C host of a program that fjs/ir/c writes (c-backend.md, slice c4):
 * what the JavaScript host of fjs/ir/host/js does for a WASM program, over
 * the program's own `any.*` and `heap.*` exports, which `program.h`
 * declares as `fjsx_` names.
 *
 * - Admission makes a value of the IR heap of C data, as the JavaScript
 *   host's admission does: a number is its bits, with every NaN the one
 *   NaN; a string is UTF-16 units copied into a string of the IR heap; a
 *   bigint is a short one where its magnitude fits, else 32-bit limbs,
 *   low first, in a block of the heap; an array and an object are built
 *   by Any's builders, an object's keys in their order.
 * - `fjs_root` keeps an admitted value in the Heap's root table, as the
 *   JavaScript host roots each input, so that a recover after a trap keeps
 *   it.
 * - `fjs_write` writes a value as text that two hosts can compare: its
 *   units, for a string, short or of the heap; its sign and limbs, for a
 *   bigint of the heap; else its bits, which a number and a short bigint
 *   are.
 * - `fjs_thrown` reads, after a trap, the value that the program threw,
 *   where it threw one.
 * - Host functions (`fn_*`, choice C10 A) trap: this host hands the program
 *   none.
 *
 * Every function here calls into the program, so call it with a catch
 * point set (`fjs_catch`).
 */
#ifndef FJS_HOST_H
#define FJS_HOST_H
#include <stdio.h>
#include "program.h"

uint64_t fjs_number(double x);
uint64_t fjs_string(const uint16_t *units, uint32_t n);
uint64_t fjs_string_ascii(const char *s);
uint64_t fjs_bigint(int negative, const uint32_t *limbs, uint32_t count);
uint64_t fjs_bigint_i64(int64_t v);
uint64_t fjs_array(uint32_t n, const uint64_t *items);
uint64_t fjs_object(uint32_t n, const char *const *keys, const uint64_t *values);
uint32_t fjs_root(uint64_t v);
/*
 * After a trap: whether the program threw a value, which waits in the Heap,
 * as a module constant that throws while `fjs_init` runs does. Where it did,
 * `*v` is that value, a new owner, and the Heap is recovered to its top, as
 * the JavaScript loader does (#4924): a host reports the value, not the
 * trap's text, as Node's import of the module throws it.
 */
int fjs_thrown(uint64_t *v);
/*
 * The values that a function of the host owns while it calls the program,
 * `n` of them at `values`, and the functions that called it, by `before`.
 * The recover of `fjs_thrown` frees what no root holds, so it holds these:
 * a host that catches a throw and goes on lists what its frames own in
 * `fjs_owned`, and a catch point sets that back to what it was when the
 * point was set, since the frames past it are gone. A value there that is
 * given up is 0 from then on.
 */
typedef struct fjs_owners { uint64_t *values; uint32_t n; const struct fjs_owners *before; } fjs_owners;
extern const fjs_owners *fjs_owned;
void fjs_write(FILE *out, uint64_t v);
/* The kind of a value: 0 where it is none of the IR's, else Any's `host_kind` (1 a string, short ones too, 2 an array, 3 an object, 5 a long bigint), and 13 for a function of the IR heap. */
uint32_t fjs_kind(uint64_t v);
int fjs_is_function(uint64_t v);
/* The units of a string where they lie, `n` of them: of two bytes each at `wide`, or of one byte each at `narrow`, which is NULL where they are of two. */
typedef struct {
    const uint16_t *wide;
    const uint8_t *narrow;
    uint32_t n;
} fjshost_text;
/* The UTF-16 units of the string `v` in `*t`, held in `buffer` where it is short: 1, or 0 where `v` is no string. */
int fjs_units(uint64_t v, uint16_t buffer[8], fjshost_text *t);
/* The unit `k` of a string. */
static inline uint16_t fjshost_unit(const fjshost_text *t, uint32_t k) { return t->narrow != NULL ? t->narrow[k] : t->wide[k]; }

#endif
