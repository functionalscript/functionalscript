/* The effect runner of the C host (c-backend.md, slice c5): see effects.h. */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include "copies.h"
#include "effects.h"

/* The boxes of `undefined`, `true` and `false`, as fjs/ir/runtime/box's. */
#define FJS_UNDEFINED UINT64_C(0x7ff0000000000020)
#define FJS_TRUE UINT64_C(0xfff0000000000010)
#define FJS_FALSE UINT64_C(0x7ff0000000000010)
/* The most bytes of one `Vec`, fjs/types/bit_vec's `maxVecBytes`. */
#define FJS_MAX_VEC_BYTES 131072

/* A growable run of bytes, which a command reads or a string's UTF-8 fills. */
typedef struct { uint8_t *p; size_t n, cap; } fjshost_bytes;

static void fjshost_put(fjshost_bytes *b, const void *p, size_t n) {
    if (b->n + n > b->cap) {
        size_t cap = b->cap == 0 ? 64 : b->cap;
        while (cap < b->n + n) { cap *= 2; }
        b->p = realloc(b->p, cap);
        if (b->p == NULL) { fjs_fail("effects: out of memory"); }
        b->cap = cap;
    }
    memcpy(b->p + b->n, p, n);
    b->n += n;
}

static void fjshost_put_byte(fjshost_bytes *b, uint8_t x) { fjshost_put(b, &x, 1); }

/* The room that `fjshost_encode` takes for a code point, the most that one has bytes. */
#define FJSHOST_UTF8_MOST 4

/* Writes the UTF-8 of the units `u`, `n` of them, from `*at` on to `out`, a lone surrogate as U+FFFD, while `most` bytes have the room for a code point: the count of the bytes, with the unit after the last one written in `*at`. */
static size_t fjshost_encode(const uint16_t *u, uint32_t n, uint32_t *at, uint8_t *out, size_t most) {
    size_t o = 0;
    uint32_t k = *at;
    while (k < n && o + FJSHOST_UTF8_MOST <= most) {
        uint32_t c = u[k++];
        if (c < 0x80) { out[o++] = (uint8_t)c; continue; }
        if (c < 0x800) { out[o++] = (uint8_t)(0xc0 | c >> 6); out[o++] = (uint8_t)(0x80 | (c & 0x3f)); continue; }
        if (c >= 0xd800 && c < 0xdc00 && k < n && u[k] >= 0xdc00 && u[k] < 0xe000) {
            c = 0x10000 + ((c - 0xd800) << 10) + (u[k++] - 0xdc00);
            out[o++] = (uint8_t)(0xf0 | c >> 18);
            out[o++] = (uint8_t)(0x80 | (c >> 12 & 0x3f));
        } else {
            if (c >= 0xd800 && c < 0xe000) { c = 0xfffd; }
            out[o++] = (uint8_t)(0xe0 | c >> 12);
        }
        out[o++] = (uint8_t)(0x80 | (c >> 6 & 0x3f));
        out[o++] = (uint8_t)(0x80 | (c & 0x3f));
    }
    *at = k;
    return o;
}

/* The UTF-8 of a string, NUL-terminated, a lone surrogate as U+FFFD, as Node names a file; or NULL where `v` is no string. Free it. A string with a null character, where a path would end, fails. */
static char *fjshost_utf8(uint64_t v) {
    uint16_t buffer[8];
    uint32_t n;
    const uint16_t *u = fjs_units(v, buffer, &n);
    if (u == NULL) { return NULL; }
    for (uint32_t k = 0; k < n; k++) {
        if (u[k] == 0) { fjs_fail("effects: a string with a null character, which the C host does not take"); }
    }
    fjshost_bytes b = { 0 };
    uint8_t chunk[256];
    for (uint32_t k = 0; k < n;) { fjshost_put(&b, chunk, fjshost_encode(u, n, &k, chunk, sizeof chunk)); }
    fjshost_put_byte(&b, 0);
    return (char *)b.p;
}

/*
 * Reads what the UTF-8 at `s`, of `len` bytes, starts with: whether it is a
 * well-formed sequence, with its code point in `c`, or U+FFFD where it is not,
 * and in `used` its bytes, or the longest start of a sequence that is there,
 * at least one, which Node decodes as one U+FFFD.
 */
static int fjshost_code_point(const uint8_t *s, size_t len, uint32_t *c, size_t *used) {
    uint8_t x = s[0];
    size_t m = x < 0x80 ? 1 : x >= 0xc2 && x < 0xe0 ? 2 : x >= 0xe0 && x < 0xf0 ? 3 : x >= 0xf0 && x < 0xf5 ? 4 : 0;
    // the second byte's bounds leave out the overlong forms, the surrogates and what is past U+10FFFF
    uint8_t low = x == 0xe0 ? 0xa0 : x == 0xf0 ? 0x90 : 0x80, high = x == 0xed ? 0x9f : x == 0xf4 ? 0x8f : 0xbf;
    uint32_t r = m == 1 ? x : m == 2 ? (uint32_t)(x & 0x1f) : m == 3 ? (uint32_t)(x & 0xf) : (uint32_t)(x & 7);
    size_t k = 1;
    for (; k < m && k < len && s[k] >= low && s[k] <= high; k++) {
        r = r << 6 | (s[k] & 0x3f);
        low = 0x80;
        high = 0xbf;
    }
    *used = k;
    *c = k == m ? r : 0xfffd;
    return k == m;
}

/* A string of the IR of UTF-8 text, what is not well-formed as U+FFFD, as Node decodes text. */
uint64_t fjs_string_utf8(const char *s) {
    size_t len = strlen(s);
    uint16_t *u = malloc((len + 1) * sizeof *u);
    if (u == NULL) { fjs_fail("effects: out of memory"); }
    uint32_t n = 0;
    for (size_t k = 0; k < len;) {
        uint32_t c;
        size_t m;
        fjshost_code_point((const uint8_t *)s + k, len - k, &c, &m);
        if (c >= 0x10000) { u[n++] = (uint16_t)(0xd800 + ((c - 0x10000) >> 10)); u[n++] = (uint16_t)(0xdc00 + ((c - 0x10000) & 0x3ff)); }
        else { u[n++] = (uint16_t)c; }
        k += m;
    }
    uint64_t r = fjs_string(u, n);
    free(u);
    return r;
}

/* Whether the string `v` is `s`, of ASCII. */
static int fjshost_is(uint64_t v, const char *s) {
    uint16_t buffer[8];
    uint32_t n;
    const uint16_t *u = fjs_units(v, buffer, &n);
    if (u == NULL || n != strlen(s)) { return 0; }
    for (uint32_t k = 0; k < n; k++) { if (u[k] != (uint8_t)s[k]) { return 0; } }
    return 1;
}

/* The value of the property `key` of the object `o`, a new owner, or `undefined` where it has none. */
static uint64_t fjshost_field(uint64_t o, const char *key) {
    if (fjs_kind(o) != 3) { return FJS_UNDEFINED; }
    uint32_t n = fjsx_any_2e_length(o);
    for (uint32_t k = 0; k < n; k++) {
        uint64_t name = fjsx_any_2e_host_5f_raw_5f_key(o, k);
        int found = fjshost_is(name, key);
        fjsx_any_2e_forget(name);
        if (found) { return fjsx_any_2e_host_5f_raw_5f_item(o, k); }
    }
    return FJS_UNDEFINED;
}

/* The item `k` of the array `a`, a new owner, or `undefined` past its end. */
uint64_t fjshost_item(uint64_t a, uint32_t k) {
    return fjs_kind(a) == 2 && k < fjsx_any_2e_length(a) ? fjsx_any_2e_host_5f_raw_5f_item(a, k) : FJS_UNDEFINED;
}

/* The UTF-8 of the item `k` of `a`, which must be a string. */
static char *fjshost_item_utf8(uint64_t a, uint32_t k, const char *what) {
    uint64_t v = fjshost_item(a, k);
    char *s = fjshost_utf8(v);
    fjsx_any_2e_forget(v);
    if (s == NULL) { fjs_fail(what); }
    return s;
}

/* The number that the item `k` of `a` is, which must be one. */
static double fjshost_item_number(uint64_t a, uint32_t k, const char *what) {
    uint64_t v = fjshost_item(a, k);
    double x;
    memcpy(&x, &v, sizeof x);
    if (fjs_kind(v) != 0 || !((v & UINT64_C(0x7ff0000000000000)) != UINT64_C(0x7ff0000000000000) || (v & UINT64_C(0x7ff00000000000ff)) == UINT64_C(0x7ff0000000000000))) {
        fjsx_any_2e_forget(v);
        fjs_fail(what);
    }
    return x;
}

/*
 * The bytes of a `Vec` (fjs/types/bit_vec): a bigint whose bit length is
 * the vector's, the top bit kept by a positive one and written as the sign of
 * a negative one, the bits most significant first. A vector of no whole bytes
 * fails.
 */
static fjshost_bytes fjshost_vec_bytes(uint64_t v) {
    uint32_t count;
    const uint8_t *limbs;
    uint32_t short_limbs[2];
    int negative;
    if (fjs_kind(v) == 5) {
        count = fjsx_any_2e_host_5f_big_5f_count(v);
        limbs = fjs_memory_base() + fjsx_any_2e_host_5f_big_5f_limbs(v);
        negative = fjsx_any_2e_host_5f_big_5f_sign(v) == 1;
    } else if ((v & UINT64_C(0x7ff0000000000001)) == UINT64_C(0x7ff0000000000001)) {
        uint64_t m = v >> 1 & UINT64_C(0x7ffffffffffff);
        short_limbs[0] = (uint32_t)m;
        short_limbs[1] = (uint32_t)(m >> 32);
        count = m == 0 ? 0 : 2;
        limbs = (const uint8_t *)short_limbs;
        negative = v >> 63 == 1;
    } else {
        fjs_fail("effects: a Vec that is no bigint");
    }
    uint32_t l;
    while (count > 0 && (memcpy(&l, limbs + 4 * (count - 1), 4), l == 0)) { count--; }
    fjshost_bytes b = { 0 };
    if (count == 0) { return b; }
    memcpy(&l, limbs + 4 * (count - 1), 4);
    uint32_t bits = 32 * (count - 1);
    while (l != 0) { bits++; l >>= 1; }
    if (bits % 8 != 0) { fjs_fail("effects: a Vec of no whole bytes"); }
    for (uint32_t k = bits / 8; k > 0; k--) {
        uint32_t i = k - 1, limb;
        memcpy(&limb, limbs + 4 * (i / 4), 4);
        uint8_t x = (uint8_t)(limb >> 8 * (i % 4));
        // a negative vector's top bit is its sign, not a 1
        if (negative && k == bits / 8) { x &= 0x7f; }
        fjshost_put_byte(&b, x);
    }
    return b;
}

/* The `Vec` of bytes: fjs/types/uint8array's `toVec`. */
static uint64_t fjshost_vec(const uint8_t *p, size_t n) {
    if (n == 0) { return fjs_bigint(0, NULL, 0); }
    uint32_t count = (uint32_t)((n + 3) / 4);
    uint32_t *limbs = calloc(count, sizeof *limbs);
    if (limbs == NULL) { fjs_fail("effects: out of memory"); }
    for (size_t k = 0; k < n; k++) { size_t i = n - 1 - k; limbs[i / 4] |= (uint32_t)p[k] << 8 * (i % 4); }
    int negative = (p[0] & 0x80) == 0;
    limbs[(n - 1) / 4] |= UINT32_C(0x80) << 8 * ((n - 1) % 4);
    uint64_t r = fjs_bigint(negative, limbs, count);
    free(limbs);
    return r;
}

/* The two-item array of a `Result`. */
static uint64_t fjshost_result(const char *tag, uint64_t v) {
    uint64_t items[2] = { fjs_string_ascii(tag), v };
    return fjs_array(2, items);
}

static uint64_t fjshost_ok(uint64_t v) { return fjshost_result("ok", v); }

/* The errors of a file's calls, each with its name and libuv's words for it, which Node's messages use. */
static const struct { int number; const char *name, *text; } fjshost_errnos[] = {
    { E2BIG, "E2BIG", "argument list too long" },
    { EACCES, "EACCES", "permission denied" },
    { EAGAIN, "EAGAIN", "resource temporarily unavailable" },
    { EBADF, "EBADF", "bad file descriptor" },
    { EBUSY, "EBUSY", "resource busy or locked" },
    { EEXIST, "EEXIST", "file already exists" },
    { EFAULT, "EFAULT", "bad address in system call argument" },
    { EFBIG, "EFBIG", "file too large" },
    { EILSEQ, "EILSEQ", "illegal byte sequence" },
    { EINTR, "EINTR", "interrupted system call" },
    { EINVAL, "EINVAL", "invalid argument" },
    { EIO, "EIO", "i/o error" },
    { EISDIR, "EISDIR", "illegal operation on a directory" },
    { ELOOP, "ELOOP", "too many symbolic links encountered" },
    { EMFILE, "EMFILE", "too many open files" },
    { EMLINK, "EMLINK", "too many links" },
    { ENAMETOOLONG, "ENAMETOOLONG", "name too long" },
    { ENFILE, "ENFILE", "file table overflow" },
    { ENODEV, "ENODEV", "no such device" },
    { ENOENT, "ENOENT", "no such file or directory" },
    { ENOMEM, "ENOMEM", "not enough memory" },
    { ENOSPC, "ENOSPC", "no space left on device" },
    { ENOSYS, "ENOSYS", "function not implemented" },
    { ENOTDIR, "ENOTDIR", "not a directory" },
    { ENOTEMPTY, "ENOTEMPTY", "directory not empty" },
    { ENOTSUP, "ENOTSUP", "operation not supported on socket" },
    { ENOTTY, "ENOTTY", "inappropriate ioctl for device" },
    { ENXIO, "ENXIO", "no such device or address" },
    { EOVERFLOW, "EOVERFLOW", "value too large for defined data type" },
    { EPERM, "EPERM", "operation not permitted" },
    { EPIPE, "EPIPE", "broken pipe" },
    { EROFS, "EROFS", "read-only file system" },
    { ESPIPE, "ESPIPE", "invalid seek" },
    { ETIMEDOUT, "ETIMEDOUT", "connection timed out" },
    { ETXTBSY, "ETXTBSY", "text file is busy" },
    { EXDEV, "EXDEV", "cross-device link not permitted" },
};

/* The `IoError` of a failed call, as Node's: `{ code, message }`, the message `CODE: words, syscall 'path'`. */
static uint64_t fjshost_io_error(const char *code, const char *message) {
    const char *keys[2] = { "code", "message" };
    uint64_t values[2] = { fjs_string_utf8(code), fjs_string_utf8(message) };
    uint64_t info = fjs_object(2, keys, values);
    uint64_t tagged[2] = { fjs_string_ascii("ioError"), info };
    return fjshost_result("error", fjs_array(2, tagged));
}

/* The `IoError` of the errno `e` that `syscall` left, of the path `path` or, where it is NULL, of an open file. An errno that has no row ends the run. */
static uint64_t fjshost_errno_error(int e, const char *syscall, const char *path) {
    size_t k = 0, count = sizeof fjshost_errnos / sizeof *fjshost_errnos;
    while (k < count && fjshost_errnos[k].number != e) { k++; }
    if (k == count) {
        fprintf(stderr, "effects: %s: %s\n", syscall, strerror(e));
        fjs_fail("effects: an error of the system that the C host has no name for");
    }
    const char *code = fjshost_errnos[k].name, *text = fjshost_errnos[k].text;
    size_t n = strlen(code) + strlen(text) + strlen(syscall) + (path == NULL ? 0 : strlen(path)) + 16;
    char *m = malloc(n);
    if (m == NULL) { fjs_fail("effects: out of memory"); }
    if (path == NULL) { snprintf(m, n, "%s: %s, %s", code, text, syscall); }
    else { snprintf(m, n, "%s: %s, %s '%s'", code, text, syscall, path); }
    uint64_t r = fjshost_io_error(code, m);
    free(m);
    return r;
}

/* An error with a message and no code, as `toIoError` makes of an `Error` that has none. */
static uint64_t fjshost_message_error(const char *message) {
    const char *keys[1] = { "message" };
    uint64_t values[1] = { fjs_string_utf8(message) };
    uint64_t tagged[2] = { fjs_string_ascii("ioError"), fjs_object(1, keys, values) };
    return fjshost_result("error", fjs_array(2, tagged));
}

/* Closes an open file: 0, or -1 with errno set, as where a file system tells only then that a write failed. An interrupted close is done, as Node takes it. */
static int fjshost_close(int fd) {
    return close(fd) == 0 || errno == EINTR || errno == EINPROGRESS ? 0 : -1;
}

/* Ends what wrote to the open file `fd`, `written` being 0 where it took every byte: the command's result. */
static uint64_t fjshost_written(int fd, int written, int *ok) {
    *ok = 0;
    if (written != 0) {
        uint64_t r = fjshost_errno_error(errno, "write", NULL);
        close(fd);
        return r;
    }
    if (fjshost_close(fd) != 0) { return fjshost_errno_error(errno, "close", NULL); }
    *ok = 1;
    return fjshost_ok(FJS_UNDEFINED);
}

/* The bytes of the file at `path`, all of them or, past `most`, some more than `most`; or -1 with errno set and `syscall` the call that failed: `open` of the path, or `read` or `close` of the open file. */
static int fjshost_read_all(const char *path, size_t most, fjshost_bytes *b, const char **syscall) {
    *syscall = "open";
    int fd = open(path, O_RDONLY);
    if (fd < 0) { return -1; }
    uint8_t chunk[65536];
    *syscall = "read";
    while (b->n <= most) {
        ssize_t n = read(fd, chunk, sizeof chunk);
        if (n < 0) { if (errno == EINTR) { continue; } int e = errno; close(fd); errno = e; return -1; }
        if (n == 0) { break; }
        fjshost_put(b, chunk, (size_t)n);
    }
    *syscall = "close";
    return fjshost_close(fd);
}

/* The `IoError` of `fjshost_read_all`. */
static uint64_t fjshost_read_error(const char *syscall, const char *path) {
    return fjshost_errno_error(errno, syscall, strcmp(syscall, "open") == 0 ? path : NULL);
}

/* Writes all of `p` at `offset`, or at the cursor where `offset` is -1. */
static int fjshost_write_all(int fd, const uint8_t *p, size_t n, off_t offset) {
    size_t done = 0;
    while (done < n) {
        ssize_t w = offset < 0 ? write(fd, p + done, n - done) : pwrite(fd, p + done, n - done, offset + (off_t)done);
        if (w < 0) {
            if (errno == EINTR) { continue; }
            // a stream that does not block, as a pipe that Node shares, takes the rest once it has room
            if (errno == EAGAIN) { struct pollfd room = { .fd = fd, .events = POLLOUT }; poll(&room, 1, -1); continue; }
            return -1;
        }
        done += (size_t)w;
    }
    return 0;
}

/* `write(stream, data)`: the bytes to `stdout` or `stderr`. A stream that takes them not ends the run, as Node ends on a stream's error. */
static uint64_t fjshost_command_write(uint64_t payload) {
    char *stream = fjshost_item_utf8(payload, 0, "effects: write takes a stream name");
    uint64_t data = fjshost_item(payload, 1);
    fjshost_bytes b = fjshost_vec_bytes(data);
    fjsx_any_2e_forget(data);
    int fd = strcmp(stream, "stdout") == 0 ? 1 : strcmp(stream, "stderr") == 0 ? 2 : -1;
    free(stream);
    if (fd < 0) { fjs_fail("effects: write to a stream that is neither stdout nor stderr"); }
    if (fjshost_write_all(fd, b.p, b.n, -1) != 0) { fjs_fail(fd == 1 ? "effects: write to stdout failed" : "effects: write to stderr failed"); }
    free(b.p);
    return fjshost_ok(FJS_UNDEFINED);
}

/* `readFile(path)`: the whole file as one `Vec`, refused past its bound as Node's runner refuses it. */
static uint64_t fjshost_command_read_file(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: readFile takes a path");
    struct stat st;
    uint64_t r;
    if (stat(path, &st) != 0) { r = fjshost_errno_error(errno, "stat", path); free(path); return r; }
    if (st.st_size > FJS_MAX_VEC_BYTES) {
        char m[PATH_MAX + 128];
        snprintf(m, sizeof m, "File size %lld exceeds maximum allowed size of %d bytes: '%s'", (long long)st.st_size, FJS_MAX_VEC_BYTES, path);
        free(path);
        return fjshost_message_error(m);
    }
    fjshost_bytes b = { 0 };
    const char *syscall;
    // `stat` tells no size of a pipe, and a file may grow after it
    r = fjshost_read_all(path, FJS_MAX_VEC_BYTES, &b, &syscall) != 0 ? fjshost_read_error(syscall, path)
        : b.n > FJS_MAX_VEC_BYTES ? fjshost_message_error("the array is too big")
        : fjshost_ok(fjshost_vec(b.p, b.n));
    free(b.p);
    free(path);
    return r;
}

/* `readWhole(path)`: a regular file as `Vec`s of 128 KiB each, the last shorter, none for an empty file. */
static uint64_t fjshost_command_read_whole(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: readWhole takes a path");
    struct stat st;
    uint64_t r;
    if (stat(path, &st) != 0) { r = fjshost_errno_error(errno, "stat", path); free(path); return r; }
    if (!S_ISREG(st.st_mode)) {
        char m[PATH_MAX + 64];
        snprintf(m, sizeof m, "%s is not a regular file", path);
        free(path);
        return fjshost_io_error("ERR_NOT_A_FILE", m);
    }
    fjshost_bytes b = { 0 };
    const char *syscall;
    if (fjshost_read_all(path, SIZE_MAX, &b, &syscall) != 0) { r = fjshost_read_error(syscall, path); free(b.p); free(path); return r; }
    uint32_t n = (uint32_t)((b.n + FJS_MAX_VEC_BYTES - 1) / FJS_MAX_VEC_BYTES);
    uint64_t *chunks = malloc((n + 1) * sizeof *chunks);
    if (chunks == NULL) { fjs_fail("effects: out of memory"); }
    for (uint32_t k = 0; k < n; k++) {
        size_t at = (size_t)k * FJS_MAX_VEC_BYTES, len = b.n - at < FJS_MAX_VEC_BYTES ? b.n - at : FJS_MAX_VEC_BYTES;
        chunks[k] = fjshost_vec(b.p + at, len);
    }
    r = fjshost_ok(fjs_array(n, chunks));
    free(chunks);
    free(b.p);
    free(path);
    return r;
}

/* `writeFile(path, data)`: the file replaced by the bytes. */
static uint64_t fjshost_command_write_file(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: writeFile takes a path");
    uint64_t data = fjshost_item(payload, 1);
    fjshost_bytes b = fjshost_vec_bytes(data);
    fjsx_any_2e_forget(data);
    int ok;
    int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0666);
    uint64_t r = fd < 0 ? fjshost_errno_error(errno, "open", path) : fjshost_written(fd, fjshost_write_all(fd, b.p, b.n, -1), &ok);
    free(b.p);
    free(path);
    return r;
}

/* `writeUtf8File(path, text)`: the file replaced by the text's UTF-8, encoded a buffer at a time. A failure once a regular file is open removes it, so that none is left with a part of the text. */
static uint64_t fjshost_command_write_utf8_file(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: writeUtf8File takes a path");
    uint64_t text = fjshost_item(payload, 1);
    uint16_t units[8];
    uint32_t n;
    const uint16_t *u = fjs_units(text, units, &n);
    if (u == NULL) { fjs_fail("effects: writeUtf8File takes a string"); }
    int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0666);
    uint64_t r;
    if (fd < 0) {
        r = fjshost_errno_error(errno, "open", path);
    } else {
        struct stat st;
        int regular = fstat(fd, &st) == 0 && S_ISREG(st.st_mode);
        uint8_t chunk[65536];
        int failed = 0;
        for (uint32_t k = 0; k < n && failed == 0;) {
            size_t len = fjshost_encode(u, n, &k, chunk, sizeof chunk);
            failed = fjshost_write_all(fd, chunk, len, -1);
        }
        int ok;
        r = fjshost_written(fd, failed, &ok);
        if (!ok && regular) { unlink(path); }
    }
    fjsx_any_2e_forget(text);
    free(path);
    return r;
}

/* `writeBytes(path, offset, data)`: the bytes written at the offset of a file that exists, as Node's `r+` open. */
static uint64_t fjshost_command_write_bytes(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: writeBytes takes a path");
    double offset = fjshost_item_number(payload, 1, "effects: writeBytes takes an offset");
    uint64_t data = fjshost_item(payload, 2);
    fjshost_bytes b = fjshost_vec_bytes(data);
    fjsx_any_2e_forget(data);
    if (!(offset >= 0) || offset != (double)(off_t)offset) { fjs_fail("effects: writeBytes takes an offset of a whole count of bytes"); }
    int ok;
    int fd = open(path, O_RDWR);
    uint64_t r = fd < 0 ? fjshost_errno_error(errno, "open", path) : fjshost_written(fd, fjshost_write_all(fd, b.p, b.n, (off_t)offset), &ok);
    free(b.p);
    free(path);
    return r;
}

/* Makes one directory of a path, `last` where it is the path itself: 0 where it is there now, or the errno that Node's recursive `mkdir` gives. */
static int fjshost_mkdir_part(const char *path, int last) {
    if (mkdir(path, 0777) == 0) { return 0; }
    int e = errno;
    struct stat st;
    int there = stat(path, &st) == 0;
    if (there && S_ISDIR(st.st_mode)) { return 0; }
    if (e != EEXIST) { return e; }
    return !last ? ENOTDIR : there ? EEXIST : errno;
}

/*
 * Makes the directory `path` and the parents that it lacks: 0, or the errno,
 * with `path` cut to the part that failed. As Node does, it tries the path
 * itself first, then each parent up to one that is there, and then goes back.
 */
static int fjshost_mkdir_all(char *path) {
    size_t n = strlen(path);
    int e = fjshost_mkdir_part(path, 1);
    while (e == ENOENT) {
        size_t k = strlen(path);
        while (k > 0 && path[k - 1] == '/') { k--; }
        while (k > 0 && path[k - 1] != '/') { k--; }
        while (k > 0 && path[k - 1] == '/') { k--; }
        if (k == 0) { return e; }
        path[k] = 0;
        e = fjshost_mkdir_part(path, 0);
    }
    // each cut was at a slash
    for (size_t k = strlen(path); e == 0 && k < n; k = strlen(path)) {
        path[k] = '/';
        e = fjshost_mkdir_part(path, strlen(path) == n);
    }
    return e;
}

/* `mkdir(path, { recursive? })`: as Node's, which, recursive, makes the parents and takes a directory that is there. */
static uint64_t fjshost_command_mkdir(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: mkdir takes a path");
    uint64_t options = fjshost_item(payload, 1);
    uint64_t recursive = fjshost_field(options, "recursive");
    fjsx_any_2e_forget(options);
    int e = recursive == FJS_TRUE ? fjshost_mkdir_all(path) : mkdir(path, 0777) == 0 ? 0 : errno;
    uint64_t r = e == 0 ? fjshost_ok(FJS_UNDEFINED) : fjshost_errno_error(e, "mkdir", path);
    free(path);
    return r;
}

/*
 * `rm(path)`: a file or a link removed; a directory is refused, as Node's `rm`
 * refuses one. The removal comes first, since `unlink` refuses a directory too,
 * and what the path is only words the refusal: nothing can change between a
 * test and the removal.
 */
static uint64_t fjshost_command_rm(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: rm takes a path");
    struct stat st;
    uint64_t r;
    int e = unlink(path) == 0 ? 0 : errno;
    if (e == 0) { r = fjshost_ok(FJS_UNDEFINED); }
    else if (lstat(path, &st) != 0) { r = fjshost_errno_error(errno, "lstat", path); }
    else if (S_ISDIR(st.st_mode)) {
        char m[PATH_MAX + 64];
        snprintf(m, sizeof m, "Path is a directory: rm returned EISDIR (is a directory) %s", path);
        r = fjshost_io_error("ERR_FS_EISDIR", m);
    }
    else { r = fjshost_errno_error(e, "unlink", path); }
    free(path);
    return r;
}

/* The path `p`, whose first `base` bytes are its root, with its empty and dot segments folded: `..` leaves no root, and no slash ends it. */
static char *fjshost_fold(const char *p, size_t base) {
    size_t n = strlen(p), o = base, k = base;
    char *out = malloc(n + 2);
    if (out == NULL) { fjs_fail("effects: out of memory"); }
    memcpy(out, p, base);
    while (k < n) {
        while (k < n && p[k] == '/') { k++; }
        size_t s = k;
        while (k < n && p[k] != '/') { k++; }
        size_t len = k - s;
        if (len == 0 || (len == 1 && p[s] == '.')) { continue; }
        if (len == 2 && p[s] == '.' && p[s + 1] == '.') {
            size_t last = o;
            while (last > base && out[last - 1] != '/') { last--; }
            int dots = o - last == 2 && out[last] == '.' && out[last + 1] == '.';
            if (o > base && !dots) { o = last > base ? last - 1 : base; continue; }
            if (base > 0) { continue; }
        }
        if (o > base) { out[o++] = '/'; }
        memcpy(out + o, p + s, len);
        o += len;
    }
    out[o] = 0;
    return out;
}

/* `normalize` of fjs/path: `\\` as `/`, and the root `/`, `//`, `C:/` or none. */
static char *fjshost_normalize(const char *path) {
    char *p = strdup(path);
    if (p == NULL) { fjs_fail("effects: out of memory"); }
    for (char *q = p; *q != 0; q++) { if (*q == '\\') { *q = '/'; } }
    size_t slashes = strspn(p, "/");
    int drive = ((p[0] >= 'a' && p[0] <= 'z') || (p[0] >= 'A' && p[0] <= 'Z')) && p[1] == ':' && p[2] == '/';
    char *r = fjshost_fold(p, drive ? 3 : slashes == 2 ? 2 : slashes > 0 ? 1 : 0);
    free(p);
    return r;
}

/* A directory's entry: its name, and whether it is a file and whether a directory, a link not followed. */
typedef struct { char *name; int file, directory; } fjshost_dirent;

/*
 * The order of Node's runner: that of the names' UTF-8, what is not
 * well-formed as U+FFFD (`_compareNames`). Names that decode to the
 * same text go by their bytes, as libuv lists them.
 */
static int fjshost_name_order(const void *a, const void *b) {
    const char *x = ((const fjshost_dirent *)a)->name, *y = ((const fjshost_dirent *)b)->name;
    size_t nx = strlen(x), ny = strlen(y), i = 0, j = 0;
    while (i < nx && j < ny) {
        // the order of code points is that of their UTF-8
        uint32_t cx, cy;
        size_t mx, my;
        fjshost_code_point((const uint8_t *)x + i, nx - i, &cx, &mx);
        fjshost_code_point((const uint8_t *)y + j, ny - j, &cy, &my);
        if (cx != cy) { return cx < cy ? -1 : 1; }
        i += mx;
        j += my;
    }
    int r = (i < nx) - (j < ny);
    return r != 0 ? r : strcmp(x, y);
}

/* The type of a directory's entry, as `d_type` names it: the directory's own record, which needs no right to search the directory; where the file system keeps none, `lstat`'s, and a failure of that ends the run. */
static unsigned char fjshost_entry_type(const char *path, const struct dirent *e) {
    if (e->d_type != DT_UNKNOWN) { return e->d_type; }
    size_t len = strlen(path) + strlen(e->d_name) + 2;
    char *full = malloc(len);
    if (full == NULL) { fjs_fail("effects: out of memory"); }
    snprintf(full, len, "%s/%s", path, e->d_name);
    struct stat st;
    if (lstat(full, &st) != 0) { fjs_fail("effects: readdir cannot tell the type of an entry"); }
    free(full);
    return S_ISREG(st.st_mode) ? DT_REG : S_ISDIR(st.st_mode) ? DT_DIR : DT_UNKNOWN;
}

/* The next entry of an open directory, or NULL: with errno 0 at its end, else the errno that stopped the read. */
static struct dirent *fjshost_next_entry(DIR *d) {
    errno = 0;
    return readdir(d);
}

/* `readdir(path, options)`: the entries of one directory, in the order of their names; `recursive` is refused. */
static uint64_t fjshost_command_readdir(uint64_t payload) {
    char *path = fjshost_item_utf8(payload, 0, "effects: readdir takes a path");
    uint64_t options = fjshost_item(payload, 1);
    uint64_t recursive = fjshost_field(options, "recursive");
    fjsx_any_2e_forget(options);
    if (recursive == FJS_TRUE) { fjs_fail("effects: a recursive readdir is not in the C host yet"); }
    DIR *d = opendir(path);
    uint64_t r;
    if (d == NULL) { r = fjshost_errno_error(errno, "scandir", path); free(path); return r; }
    fjshost_dirent *entries = NULL;
    size_t n = 0, cap = 0;
    for (struct dirent *e = fjshost_next_entry(d); e != NULL; e = fjshost_next_entry(d)) {
        if (strcmp(e->d_name, ".") == 0 || strcmp(e->d_name, "..") == 0) { continue; }
        unsigned char type = fjshost_entry_type(path, e);
        if (n == cap) {
            cap = cap == 0 ? 16 : cap * 2;
            entries = realloc(entries, cap * sizeof *entries);
            if (entries == NULL) { fjs_fail("effects: out of memory"); }
        }
        entries[n].name = strdup(e->d_name);
        if (entries[n].name == NULL) { fjs_fail("effects: out of memory"); }
        entries[n].file = type == DT_REG;
        entries[n].directory = type == DT_DIR;
        n++;
    }
    int failed = errno;
    closedir(d);
    if (failed != 0) {
        for (size_t k = 0; k < n; k++) { free(entries[k].name); }
        free(entries);
        r = fjshost_errno_error(failed, "scandir", path);
        free(path);
        return r;
    }
    qsort(entries, n, sizeof *entries, fjshost_name_order);
    char *parent = fjshost_normalize(path);
    uint64_t *items = malloc((n + 1) * sizeof *items);
    if (items == NULL) { fjs_fail("effects: out of memory"); }
    for (size_t k = 0; k < n; k++) {
        const char *keys[4] = { "name", "parentPath", "isFile", "isDirectory" };
        uint64_t values[4] = { fjs_string_utf8(entries[k].name), fjs_string_utf8(parent), entries[k].file ? FJS_TRUE : FJS_FALSE, entries[k].directory ? FJS_TRUE : FJS_FALSE };
        items[k] = fjs_object(4, keys, values);
        free(entries[k].name);
    }
    r = fjshost_ok(fjs_array((uint32_t)n, items));
    free(items);
    free(entries);
    free(parent);
    free(path);
    return r;
}

/* Whether a byte stays as it is in a file URL's path, as Node's `pathToFileURL` and the URL parser leave it. */
static int fjshost_url_plain(uint8_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("-._/!$&'()*+,;=:@", c) != NULL;
}

/* The file URL of an absolute path, of the text that Node reads it as: what is no UTF-8 in it is U+FFFD. */
static char *fjshost_file_url(const char *path) {
    fjshost_bytes b = { 0 };
    fjshost_put(&b, "file://", 7);
    size_t n = strlen(path);
    for (size_t k = 0; k < n;) {
        const uint8_t *p = (const uint8_t *)path + k;
        uint32_t c;
        size_t m;
        if (!fjshost_code_point(p, n - k, &c, &m)) { fjshost_put(&b, "%EF%BF%BD", 9); }
        else {
            for (size_t j = 0; j < m; j++) {
                if (fjshost_url_plain(p[j])) { fjshost_put_byte(&b, p[j]); }
                else { char h[4]; snprintf(h, sizeof h, "%%%02X", p[j]); fjshost_put(&b, h, 3); }
            }
        }
        k += m;
    }
    fjshost_put_byte(&b, 0);
    return (char *)b.p;
}

/* A segment of a URL's path, its escapes as written, and whether the specifier has it rather than its parent. */
typedef struct { const char *p; size_t n; int named; } fjshost_segment;

/* The dots that a segment stands for, 1 or 2, `%2e` as `.`, or 0 where it is a name. */
static int fjshost_dots(const char *p, size_t n) {
    int dots = 0;
    for (size_t k = 0; k < n; dots++) {
        if (p[k] == '.') { k++; }
        else if (n - k >= 3 && p[k] == '%' && p[k + 1] == '2' && (p[k + 2] == 'e' || p[k + 2] == 'E')) { k += 3; }
        else { return 0; }
    }
    return dots <= 2 ? dots : 0;
}

/* The value of a hexadecimal digit, or -1. */
static int fjshost_hex(char c) {
    return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
}

/* Adds `/` and the segment to the path `b`, its escapes decoded: whether it is UTF-8 that names a file, with none of the characters that `fjs/path/import` refuses in a specifier. */
static int fjshost_put_segment(fjshost_bytes *b, fjshost_segment s) {
    fjshost_put_byte(b, '/');
    size_t start = b->n;
    for (size_t k = 0; k < s.n; k++) {
        uint8_t x = (uint8_t)s.p[k];
        if (x == '%') {
            int high = k + 2 < s.n ? fjshost_hex(s.p[k + 1]) : -1, low = k + 2 < s.n ? fjshost_hex(s.p[k + 2]) : -1;
            if (high < 0 || low < 0) { return 0; }
            x = (uint8_t)(high << 4 | low);
            k += 2;
        }
        if (x == 0 || x == '/' || (s.named && (x == '\\' || x == ':'))) { return 0; }
        fjshost_put_byte(b, x);
    }
    for (size_t k = start; k < b->n;) {
        uint32_t c;
        size_t m;
        if (!fjshost_code_point(b->p + k, b->n - k, &c, &m)) { return 0; }
        k += m;
    }
    return 1;
}

/*
 * The path of the file that the specifier `name` names from the file URL
 * `parent`, or NULL where it names none. As a URL does, it takes the dots
 * away first, so that an escape that they cancel is not read, and then
 * decodes the escapes of what is left; an empty segment stays.
 */
static char *fjshost_url_resolve(const char *parent, const char *name) {
    const char *from = parent + 7;
    size_t length = strcspn(from, "?#"), size = strlen(name);
    fjshost_segment *segments = malloc((length + size + 2) * sizeof *segments);
    if (segments == NULL) { fjs_fail("effects: out of memory"); }
    size_t count = 0;
    // the parent's path, then the specifier's: an empty one is the parent, a rooted one leaves the parent out
    for (int named = name[0] == '/'; named < 2; named++) {
        const char *p = named ? name : from, *end = p + (named ? size : length);
        if (named && size == 0) { break; }
        if (named && name[0] != '/' && count > 0) { count--; }
        if (*p == '/') { p++; }
        for (;; p++) {
            const char *stop = memchr(p, '/', (size_t)(end - p));
            size_t n = (size_t)((stop == NULL ? end : stop) - p);
            int dots = fjshost_dots(p, n);
            if (dots == 2 && count > 0) { count--; }
            if (dots == 0) { segments[count++] = (fjshost_segment){ p, n, named }; }
            else if (stop == NULL) { segments[count++] = (fjshost_segment){ p, 0, named }; }
            if (stop == NULL) { break; }
            p = stop;
        }
    }
    fjshost_bytes b = { 0 };
    int good = 1;
    for (size_t k = 0; good && k < count; k++) { good = fjshost_put_segment(&b, segments[k]); }
    free(segments);
    if (!good) { free(b.p); return NULL; }
    fjshost_put_byte(&b, 0);
    return (char *)b.p;
}

/* The absolute path of `path`, as Node's `pathToFileURL` makes it: from the working directory, folded, a slash at its end kept. */
static char *fjshost_absolute(const char *path) {
    char cwd[PATH_MAX];
    if (path[0] == '/') { cwd[0] = 0; }
    else if (getcwd(cwd, sizeof cwd) == NULL) { fjs_fail("effects: no working directory"); }
    size_t len = strlen(cwd) + strlen(path) + 2;
    char *joined = malloc(len);
    if (joined == NULL) { fjs_fail("effects: out of memory"); }
    snprintf(joined, len, "%s/%s", cwd, path);
    char *folded = fjshost_fold(joined, 1);
    free(joined);
    size_t n = strlen(folded), m = strlen(path);
    // fjshost_fold leaves room for it
    if (m > 0 && path[m - 1] == '/' && folded[n - 1] != '/') { folded[n] = '/'; folded[n + 1] = 0; }
    return folded;
}

/*
 * `resolveFileModule(name, parent)`: the module that `name` names, from the
 * file URL `parent`, or the path `name` where `parent` is `null`, as Node's
 * runner resolves it: the URL resolved, then its real path, answered as
 * `{ id, path }`. A specifier that `fjs/path/import`'s `decode` refuses is
 * refused with its message. A tab, a line feed or a carriage return, and a
 * space or a control character at either end, which a URL drops, fail the run.
 */
static uint64_t fjshost_command_resolve(uint64_t payload) {
    char *name = fjshost_item_utf8(payload, 0, "effects: resolveFileModule takes a specifier");
    uint64_t parent = fjshost_item(payload, 1);
    char *from = fjshost_utf8(parent);
    fjsx_any_2e_forget(parent);
    char *loading;
    if (from == NULL) {
        loading = fjshost_absolute(name);
    } else {
        size_t n = strlen(name);
        if (n > 0 && (strpbrk(name, "\t\n\r") != NULL || (uint8_t)name[0] <= ' ' || (uint8_t)name[n - 1] <= ' ')) { fjs_fail("effects: resolveFileModule of a specifier with a space that a URL drops"); }
        int file = strncmp(from, "file:///", 8) == 0;
        int refused = strpbrk(name, ":\\?#") != NULL || (strncmp(name, "//", 2) == 0 && name[2] != '/');
        // three slashes and more are an empty host and the path from the root
        loading = file && !refused ? fjshost_url_resolve(from, strncmp(name, "///", 3) == 0 ? name + 2 : name) : NULL;
        free(from);
        if (loading == NULL) { free(name); return fjshost_message_error(file || refused ? "invalid module specifier" : "only file modules are supported"); }
    }
    char real[PATH_MAX];
    uint64_t r;
    if (realpath(loading, real) == NULL) {
        r = fjshost_errno_error(errno, "realpath", loading);
    } else {
        char *id = fjshost_file_url(real);
        const char *keys[2] = { "id", "path" };
        uint64_t values[2] = { fjs_string_utf8(id), fjs_string_utf8(real) };
        r = fjshost_ok(fjs_object(2, keys, values));
        free(id);
    }
    free(loading);
    free(name);
    return r;
}

/* Calls the function `f` of the IR with the arguments `args`, an array that the call borrows: its answer, a new owner. */
uint64_t fjshost_call(uint64_t f, uint64_t args) {
    uint32_t held = fjs_root(args);
    uint64_t r = fjsx_any_2e_host_5f_call(f, args);
    fjsx_any_2e_forget(fjsx_heap_2e_unroot(held));
    return r;
}

static uint64_t fjshost_perform(uint64_t command, uint64_t payload);

uint64_t fjs_run_effect(uint64_t e) {
    for (;;) {
        if (fjs_is_function(e)) {
            uint64_t r = fjshost_call(e, fjs_array(0, NULL));
            fjsx_any_2e_forget(e);
            return r;
        }
        uint64_t command = fjshost_field(e, "command");
        uint64_t payload = fjshost_field(e, "payload");
        uint64_t continuation = fjshost_field(e, "continuation");
        if (!fjs_is_function(continuation)) { fjs_fail("effects: an effect that is neither a function nor a command"); }
        uint64_t answer = fjshost_perform(command, payload);
        fjsx_any_2e_forget(command);
        fjsx_any_2e_forget(payload);
        uint64_t args[1] = { answer };
        uint64_t next = fjshost_call(continuation, fjs_array(1, args));
        fjsx_any_2e_forget(continuation);
        // the step before gives back what it held: one step lives at a time, as compiler-wasm.run.mjs's `stepped` (#4801)
        fjsx_any_2e_forget(e);
        e = next;
    }
}

/* `all(...effects)`: each run in turn, its `Result` the item of the array that the command answers. */
static uint64_t fjshost_command_all(uint64_t payload) {
    uint32_t n = fjsx_any_2e_length(payload);
    uint64_t *results = malloc((n + 1) * sizeof *results);
    if (results == NULL) { fjs_fail("effects: out of memory"); }
    for (uint32_t k = 0; k < n; k++) { results[k] = fjs_run_effect(fjshost_item(payload, k)); }
    uint64_t r = fjshost_ok(fjs_array(n, results));
    free(results);
    return r;
}

/* The count of tasks that the item `k` of `payload` is. */
static uint32_t fjshost_item_count(uint64_t payload, uint32_t k) {
    static const char what[] = "effects: a count of tasks that is no whole number";
    double n = fjshost_item_number(payload, k, what);
    if (!(n >= 0 && n <= UINT32_MAX) || n != (double)(uint32_t)n) { fjs_fail(what); }
    return (uint32_t)n;
}

/* `parallel(f, n)`: what `f` answers to each number below `n`, computed in copies of the process (copies.h). */
static uint64_t fjshost_command_parallel(uint64_t payload) {
    uint32_t n = fjshost_item_count(payload, 1);
    uint64_t f = fjshost_item(payload, 0);
    if (!fjs_is_function(f)) { fjs_fail("effects: parallel takes a function"); }
    uint64_t r = fjshost_tasks(f, n, FJS_UNDEFINED);
    fjsx_any_2e_forget(f);
    return fjshost_ok(r);
}

/* `reach(f, roots, n)`: what `f` answers to each number below `n` that `roots` lead to, computed so too. */
static uint64_t fjshost_command_reach(uint64_t payload) {
    uint32_t n = fjshost_item_count(payload, 2);
    uint64_t f = fjshost_item(payload, 0), roots = fjshost_item(payload, 1);
    if (!fjs_is_function(f) || fjs_kind(roots) != 2) { fjs_fail("effects: reach takes a function and an array"); }
    uint64_t r = fjshost_tasks(f, n, roots);
    fjsx_any_2e_forget(roots);
    fjsx_any_2e_forget(f);
    return fjshost_ok(r);
}

static uint64_t fjshost_perform(uint64_t command, uint64_t payload) {
    if (fjs_kind(payload) != 2) { fjs_fail("effects: a payload that is no array"); }
    if (fjshost_is(command, "write")) { return fjshost_command_write(payload); }
    if (fjshost_is(command, "readFile")) { return fjshost_command_read_file(payload); }
    if (fjshost_is(command, "readWhole")) { return fjshost_command_read_whole(payload); }
    if (fjshost_is(command, "readdir")) { return fjshost_command_readdir(payload); }
    if (fjshost_is(command, "writeFile")) { return fjshost_command_write_file(payload); }
    if (fjshost_is(command, "writeUtf8File")) { return fjshost_command_write_utf8_file(payload); }
    if (fjshost_is(command, "writeBytes")) { return fjshost_command_write_bytes(payload); }
    if (fjshost_is(command, "rm")) { return fjshost_command_rm(payload); }
    if (fjshost_is(command, "mkdir")) { return fjshost_command_mkdir(payload); }
    if (fjshost_is(command, "resolveFileModule")) { return fjshost_command_resolve(payload); }
    if (fjshost_is(command, "reach")) { return fjshost_command_reach(payload); }
    if (fjshost_is(command, "parallel")) { return fjshost_command_parallel(payload); }
    if (fjshost_is(command, "all")) { return fjshost_command_all(payload); }
    char *name = fjshost_utf8(command);
    fprintf(stderr, "effects: the command %s is not in the C host\n", name == NULL ? "(no string)" : name);
    free(name);
    fjs_fail("effects: a command that the C host does not perform");
}

int fjs_exit_code(uint64_t result) {
    uint64_t code = fjshost_item(result, 1);
    double x;
    memcpy(&x, &code, sizeof x);
    // NaN is in no range, and a cast from outside the range of `int` has no value in C.
    if (fjs_kind(code) != 0 || !(x >= INT_MIN && x <= INT_MAX) || x != (double)(int)x) { fjs_fail("effects: a program that answers no exit code"); }
    fjsx_any_2e_forget(code);
    fjsx_any_2e_forget(result);
    return (int)x;
}

uint64_t fjs_options(int argc, char **argv, char **envp, const char *package_root) {
    uint64_t *args = malloc(((size_t)argc + 1) * sizeof *args);
    if (args == NULL) { fjs_fail("effects: out of memory"); }
    for (int k = 0; k < argc; k++) { args[k] = fjs_string_utf8(argv[k]); }
    size_t n = 0;
    while (envp[n] != NULL) { n++; }
    uint64_t b = fjsx_any_2e_object_5f_begin((uint32_t)n);
    for (size_t k = 0; k < n; k++) {
        char *eq = strchr(envp[k], '=');
        if (eq == NULL) { continue; }
        *eq = 0;
        uint64_t key = fjs_string_utf8(envp[k]);
        *eq = '=';
        b = fjsx_any_2e_object_5f_push(b, key, fjs_string_utf8(eq + 1));
    }
    const char *keys[5] = { "args", "env", "std", "packageRoot", "engine" };
    uint64_t values[5] = { fjs_array((uint32_t)argc, args), fjsx_any_2e_object_5f_seal(b), fjs_object(0, NULL, NULL), fjs_string_utf8(package_root), fjs_string_ascii("node") };
    free(args);
    return fjs_object(5, keys, values);
}
