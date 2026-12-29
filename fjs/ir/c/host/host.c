/* The C host of a program that fjs/ir/c writes: see host.h. Its statics are `fjshost_`, which no export's name starts
 * with: an export of program.h is `fjs_` or `fjsx_`. */
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include "host.h"

/* The one NaN of a number's box, as the JavaScript host's `numberBox` gives it. */
#define FJS_NAN UINT64_C(0x7ff8000000000000)
/* A short bigint: its tag, and the largest magnitude that it holds, 2^51 - 1, as fjs/ir/runtime/box's. */
#define FJS_SHORT_BIGINT UINT64_C(0x7ff0000000000001)
#define FJS_SHORT_MOST UINT64_C(0x7ffffffffffff)
/* A reference: its tag bits and value, and the nibble of its kind, 9 to 13 for a value of the IR heap. */
#define FJS_REF_TAG UINT64_C(0xfff0000000000003)
#define FJS_DYN_REF UINT64_C(0x7ff0000000000002)
#define FJS_STATIC_STRING UINT64_C(0xfff9000000000002)

uint64_t fjs_number(double x) {
    uint64_t b;
    if (x != x) { return FJS_NAN; }
    memcpy(&b, &x, sizeof b);
    return b;
}

/* The bytes of each unit of a string whose units lie at `p`, which Any's `host_units` answered: one at a multiple of 8, two at 4 past one, and no string has its units at another address (host-contract.md, R9). */
static uint32_t fjshost_unit_bytes(uint32_t p) {
    if (p % 8 == 0) { return 1; }
    if (p % 8 == 4) { return 2; }
    fjs_fail("host: units at an address that tells no width");
}

/* Where the host writes the units of `s`, which `host_string` answered: two bytes each. */
static uint8_t *fjshost_admitted(uint64_t s) {
    uint32_t p = fjsx_any_2e_host_5f_units(s);
    if (fjshost_unit_bytes(p) != 2) { fjs_fail("host: an admitted string whose units are not of two bytes"); }
    return fjs_memory_base() + p;
}

uint64_t fjs_string(const uint16_t *units, uint32_t n) {
    uint64_t s = fjsx_any_2e_host_5f_string(n);
    memcpy(fjshost_admitted(s), units, (size_t)n * 2);
    return s;
}

uint64_t fjs_string_ascii(const char *s) {
    uint32_t n = (uint32_t)strlen(s);
    uint64_t r = fjsx_any_2e_host_5f_string(n);
    uint8_t *p = fjshost_admitted(r);
    for (uint32_t k = 0; k < n; k++) { p[2 * k] = (uint8_t)s[k]; p[2 * k + 1] = 0; }
    return r;
}

uint64_t fjs_bigint(int negative, const uint32_t *limbs, uint32_t count) {
    while (count > 0 && limbs[count - 1] == 0) { count--; }
    uint64_t m = count == 0 ? 0 : count == 1 ? limbs[0] : count == 2 ? ((uint64_t)limbs[1] << 32 | limbs[0]) : UINT64_MAX;
    if (m <= FJS_SHORT_MOST) { return (negative && m != 0 ? UINT64_C(1) << 63 : 0) | FJS_SHORT_BIGINT | m << 1; }
    uint64_t r = fjsx_any_2e_big_5f_alloc(count);
    memcpy(fjs_memory_base() + fjsx_any_2e_host_5f_big_5f_limbs(r), limbs, (size_t)count * 4);
    return fjsx_any_2e_big_5f_finish(r, negative ? 1 : 0, count);
}

uint64_t fjs_bigint_i64(int64_t v) {
    uint64_t m = v < 0 ? (uint64_t)0 - (uint64_t)v : (uint64_t)v;
    uint32_t limbs[2] = { (uint32_t)m, (uint32_t)(m >> 32) };
    return fjs_bigint(v < 0, limbs, 2);
}

uint64_t fjs_array(uint32_t n, const uint64_t *items) {
    uint64_t b = fjsx_any_2e_array_5f_begin(n);
    for (uint32_t k = 0; k < n; k++) { b = fjsx_any_2e_array_5f_push(b, items[k]); }
    return fjsx_any_2e_array_5f_seal(b);
}

uint64_t fjs_object(uint32_t n, const char *const *keys, const uint64_t *values) {
    uint64_t b = fjsx_any_2e_object_5f_begin(n);
    for (uint32_t k = 0; k < n; k++) { b = fjsx_any_2e_object_5f_push(b, fjs_string_ascii(keys[k]), values[k]); }
    return fjsx_any_2e_object_5f_seal(b);
}

/* Whether bits are a reference to a block of the IR heap, of kind 9 to 13, which its counts and roots keep. */
static int fjshost_of_heap(uint64_t b) {
    if ((b & FJS_REF_TAG) != FJS_DYN_REF) { return 0; }
    uint64_t k = (b >> 48) & 0xf;
    return k >= 9 && k <= 13;
}

/* Whether bits are a value of the IR's, as the JavaScript host's `isIrValueBits`: one of the heap, or a static string, which no root keeps. */
static int fjshost_of_ir(uint64_t b) { return (b & UINT64_C(0xffffffff00000007)) == FJS_STATIC_STRING || fjshost_of_heap(b); }

uint32_t fjs_root(uint64_t v) { return fjshost_of_heap(v) ? fjsx_heap_2e_root(v) : UINT32_MAX; }

const fjs_owners *fjs_owned = NULL;

int fjs_thrown(uint64_t *v) {
    if (fjsx_heap_2e_has_5f_thrown() == 0) { return 0; }
    uint64_t t = fjsx_heap_2e_take_5f_thrown();
    const fjs_owners first = { &t, 1, fjs_owned };
    size_t n = 0, k = 0;
    for (const fjs_owners *o = &first; o != NULL; o = o->before) { n += o->n; }
    uint32_t *roots = malloc(n * sizeof *roots);
    if (roots == NULL) { fjs_fail("host: out of memory"); }
    /* The recover frees what no root holds, so a value of the heap waits in a root that no call owns. */
    for (const fjs_owners *o = &first; o != NULL; o = o->before) {
        for (uint32_t j = 0; j < o->n; j++) { if (fjshost_of_heap(o->values[j])) { roots[k++] = fjsx_heap_2e_hold(o->values[j]); } }
    }
    fjsx_heap_2e_recover_5f_to(0);
    while (k > 0) { fjsx_heap_2e_unroot(roots[--k]); }
    free(roots);
    *v = t;
    return 1;
}

/* Each pattern of a short string, as fjs/ir/runtime/string/short's: its mask, its value, its count of units, their width and where they start. */
static const struct { uint64_t mask, value; int n, width, shift; } fjshost_shorts[] = {
    { UINT64_C(0xffffffffffffffff), UINT64_C(0x7ff0000000000008), 0, 0, 0 },
    { UINT64_C(0xffffffffff0000ff), UINT64_C(0x7ff0000000000018), 1, 16, 8 },
    { UINT64_C(0xffffff00000000ff), UINT64_C(0x7ff0000000000028), 2, 16, 8 },
    { UINT64_C(0xfffffff0000000ff), UINT64_C(0x7ff0000000000048), 4, 7, 8 },
    { UINT64_C(0xfffff800000000ff), UINT64_C(0x7ff0000000000058), 5, 7, 8 },
    { UINT64_C(0xfffc0000000000ff), UINT64_C(0x7ff0000000000068), 6, 7, 8 },
    { UINT64_C(0xfff000000000000f), UINT64_C(0x7ff0000000000004), 3, 16, 4 },
    { UINT64_C(0xfff000000000000f), UINT64_C(0x7ff000000000000c), 8, 6, 4 },
    { UINT64_C(0xfff0000000000007), UINT64_C(0xfff0000000000004), 7, 7, 3 },
};

/* The 6-bit alphabet of a short string of 8 units: `$`, digits, capitals, `_`, small letters. */
static const char fjshost_alphabet[] = "$0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";

/* The units of a short string, into `u`, and their count, or -1 where the bits are none. */
static int fjshost_short_units(uint64_t b, uint16_t u[8]) {
    if ((b & UINT64_C(0x7ff0000000000003)) != UINT64_C(0x7ff0000000000000) || (b & 0xc) == 0) { return -1; }
    for (size_t k = 0; k < sizeof fjshost_shorts / sizeof fjshost_shorts[0]; k++) {
        if ((b & fjshost_shorts[k].mask) != fjshost_shorts[k].value) { continue; }
        int n = fjshost_shorts[k].n, w = fjshost_shorts[k].width;
        for (int j = 0; j < n; j++) {
            uint16_t c = (uint16_t)((b >> (fjshost_shorts[k].shift + j * w)) & ((UINT64_C(1) << w) - 1));
            u[j] = w == 6 ? (uint16_t)fjshost_alphabet[c] : c;
        }
        return n;
    }
    return -1;
}

uint32_t fjs_kind(uint64_t v) {
    if (fjs_is_function(v)) { return 13; }
    if (fjshost_of_ir(v)) { return fjsx_any_2e_host_5f_kind(v); }
    uint16_t u[8];
    return fjshost_short_units(v, u) >= 0 ? 1 : 0;
}

int fjs_is_function(uint64_t v) { return (v & FJS_REF_TAG) == FJS_DYN_REF && ((v >> 48) & 0xf) == 13; }

int fjs_units(uint64_t v, uint16_t buffer[8], fjshost_text *t) {
    int k = fjshost_short_units(v, buffer);
    if (k >= 0) { *t = (fjshost_text){ buffer, NULL, (uint32_t)k }; return 1; }
    if (!fjshost_of_ir(v) || fjsx_any_2e_host_5f_kind(v) != 1) { return 0; }
    uint32_t p = fjsx_any_2e_host_5f_units(v), n = fjsx_any_2e_host_5f_units_5f_length(v);
    const uint8_t *units = fjs_memory_base() + p;
    *t = fjshost_unit_bytes(p) == 1 ? (fjshost_text){ NULL, units, n } : (fjshost_text){ (const uint16_t *)units, NULL, n };
    return 1;
}

void fjs_write(FILE *out, uint64_t v) {
    uint16_t buffer[8];
    fjshost_text t;
    if (fjs_units(v, buffer, &t)) {
        fprintf(out, "string");
        for (uint32_t k = 0; k < t.n; k++) { fprintf(out, " %04x", fjshost_unit(&t, k)); }
        return;
    }
    uint32_t kind = fjshost_of_ir(v) ? fjsx_any_2e_host_5f_kind(v) : 0;
    const uint8_t *m = fjs_memory_base();
    switch (kind) {
    case 0: fprintf(out, "bits %016llx", (unsigned long long)v); break;
    case 5: {
        uint32_t n = fjsx_any_2e_host_5f_big_5f_count(v), p = fjsx_any_2e_host_5f_big_5f_limbs(v);
        fprintf(out, "bigint %s", fjsx_any_2e_host_5f_big_5f_sign(v) == 1 ? "-" : "+");
        for (uint32_t k = n; k > 0; k--) { uint32_t l; memcpy(&l, m + p + 4 * (k - 1), 4); fprintf(out, " %08x", l); }
        break;
    }
    default: fprintf(out, "kind %u", kind);
    }
}

/* `a ** b` as JavaScript has it (host-contract.md, the row `pow`): C's `pow` answers 1 for 1 ** NaN and for 1 or -1 to an infinite power, JavaScript NaN. */
double fjsi_11_fjs_3a_host_pow(double a, double b) {
    return isnan(b) || (isinf(b) && fabs(a) == 1) ? NAN : pow(a, b);
}

/* Host functions: this host gives none (c-backend.md, choice C10 A). */
uint64_t fjsi_11_fjs_3a_host_fn_5f_dup(uint64_t b) { (void)b; fjs_fail("no host functions in this host"); }
void fjsi_11_fjs_3a_host_fn_5f_drop(uint64_t b) { (void)b; fjs_fail("no host functions in this host"); }
uint32_t fjsi_11_fjs_3a_host_fn_5f_length(uint64_t f) { (void)f; fjs_fail("no host functions in this host"); }
uint64_t fjsi_11_fjs_3a_host_fn_5f_call(uint64_t f, uint64_t args) { (void)f; (void)args; fjs_fail("no host functions in this host"); }
uint64_t fjsi_11_fjs_3a_host_fn_5f_text(uint64_t f) { (void)f; fjs_fail("no host functions in this host"); }
uint32_t fjsi_11_fjs_3a_host_fn_5f_same(uint64_t a, uint64_t b) { (void)a; (void)b; fjs_fail("no host functions in this host"); }
uint32_t fjsi_11_fjs_3a_host_kind_5f_ref(uint64_t b) { (void)b; fjs_fail("no host functions in this host"); }
