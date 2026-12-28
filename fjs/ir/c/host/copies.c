/* Work of a program in copies of its process: see copies.h. */
#define _GNU_SOURCE
#include <errno.h>
#include <poll.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include "copies.h"

/* The box of `undefined`, as fjs/ir/runtime/box's. */
#define FJS_UNDEFINED UINT64_C(0x7ff0000000000020)
/* The most processes that work at once, and the most where `FJS_JOBS` does not say. */
#define FJS_MOST_JOBS 64
#define FJS_USUAL_JOBS 8

static _Noreturn void fjshost_no_memory(void) { fjs_fail("copies: out of memory"); }

// ── the queue ─────────────────────────────────────────────────────────────────

/*
 * What the processes share. Without `graph`, `next` is the next task. With
 * it, `queue` has each task that was met, plus one, in the order of
 * meeting, `next` of them taken, and `met`, a byte for each task after
 * `queue`, says which were. A task is done after those that it leads to are
 * in the queue, so when as many are done as were met, none is left. `stop`
 * says that a copy failed, and that no one takes another task.
 */
typedef struct {
    _Atomic uint32_t next, tail, done, stop;
    uint32_t n;
    int graph;
    _Atomic uint32_t queue[];
} fjshost_queue;

/* The queue as a process sees it: a copy knows the process that made it, `maker`, and that process, whose `maker` is 0, where each copy says that it is done. */
typedef struct {
    fjshost_queue *queue;
    pid_t maker;
    struct pollfd ends[FJS_MOST_JOBS];
    nfds_t made;
} fjshost_worker;

static _Atomic uint8_t *fjshost_met(fjshost_queue *q) { return (_Atomic uint8_t *)(q->queue + q->n); }

/* Puts the tasks of the array `tasks` that were not met in the queue. */
static void fjshost_meet(fjshost_queue *q, uint64_t tasks) {
    uint32_t length = fjs_kind(tasks) == 2 ? fjsx_any_2e_length(tasks) : 0;
    for (uint32_t j = 0; j < length; j++) {
        uint64_t item = fjshost_item(tasks, j);
        double x;
        memcpy(&x, &item, sizeof x);
        if (fjs_kind(item) != 0 || !(x >= 0 && x < q->n) || x != (double)(uint32_t)x) { fjs_fail("copies: a task that there is not"); }
        uint32_t k = (uint32_t)x;
        if (atomic_exchange(&fjshost_met(q)[k], 1) == 0) { q->queue[q->tail++] = k + 1; }
    }
}

/* Whether a process that this one waits for is gone: for a copy, the one that made it, and for that one, a copy, which closes its end without a word. */
static int fjshost_left_alone(fjshost_worker *w) {
    if (w->maker != 0) { return getppid() != w->maker; }
    if (poll(w->ends, w->made, 0) <= 0) { return 0; }
    // macOS says of a closed end that it can be read too, so a copy's word is told by its byte
    for (nfds_t c = 0; c < w->made; c++) {
        int said;
        if (w->ends[c].revents != 0 && ioctl(w->ends[c].fd, FIONREAD, &said) == 0 && said == 0) { return 1; }
    }
    return 0;
}

/* The next task, or `n` where none is left to take. Of a graph, it waits where another process may still lead to one. */
static uint32_t fjshost_next(fjshost_worker *w) {
    fjshost_queue *q = w->queue;
    // a copy whose maker is gone has no one to answer
    if (w->maker != 0 && fjshost_left_alone(w)) { return q->n; }
    if (!q->graph) { return q->next < q->n ? q->next++ : q->n; }
    while (!q->stop) {
        // `done` is read first: as many met then as are done now is none left
        uint32_t done = q->done, head = q->next, tail = q->tail;
        if (head < tail) {
            if (!atomic_compare_exchange_strong(&q->next, &head, head + 1)) { continue; }
            // the task is on its way, unless the copy that met it was ended between the two
            for (uint32_t k; !q->stop;) {
                if ((k = q->queue[head]) != 0) { return k - 1; }
                if (fjshost_left_alone(w)) { q->stop = 1; }
            }
            break;
        }
        if (done == tail) { break; }
        if (fjshost_left_alone(w)) { q->stop = 1; }
        nanosleep(&(struct timespec){ 0, 50000 }, NULL);
    }
    return q->n;
}

/* The answer of the task `k`, a new owner; of a graph, the tasks that it leads to are met. */
static uint64_t fjshost_answer(uint64_t f, uint32_t k, fjshost_queue *q) {
    uint64_t args[1] = { fjs_number(k) };
    uint64_t r = fjshost_call(f, fjs_array(1, args));
    if (!q->graph) { return r; }
    uint64_t x = fjshost_item(r, 0), next = fjshost_item(r, 1);
    fjshost_meet(q, next);
    fjsx_any_2e_forget(next);
    fjsx_any_2e_forget(r);
    q->done++;
    return x;
}

// ── a copy's answers ──────────────────────────────────────────────────────────

/*
 * A copy's buffer: `blocks` blocks, and after them `answers` pairs of a
 * task's number and its box. A block is a word, its size above its type's
 * byte, and then its bytes. In a box, a block that the copy made is its
 * number, above bit 3 as an address is, with bit 32 set.
 */
typedef struct { uint64_t blocks, bytes, answers; uint8_t data[]; } fjshost_packet;
#define FJSHOST_PACKET (UINT64_C(1) << 32)
#define FJSHOST_NEW (UINT64_C(1) << 32)

static uint32_t fjshost_load32(uint32_t p) { uint32_t v; memcpy(&v, fjs_memory_base() + p, 4); return v; }
static uint32_t fjshost_address(uint64_t b) { return (uint32_t)b & 0xfffffff8; }
/* The bits of the box `b` that are no address. */
static uint64_t fjshost_kind_bits(uint64_t b) { return b & UINT64_C(0xffff000000000007); }
/* Whether a box names a block of the heap, and whether a block of a type holds boxes, as the heap's `isIrRef` and `holdsRefs` say. */
static int fjshost_is_block(uint64_t b) {
    uint32_t kind = (uint32_t)(b >> 48) & 15;
    return (b & UINT64_C(0xfff0000000000003)) == UINT64_C(0x7ff0000000000002) && kind >= 9 && kind <= 13;
}
static int fjshost_holds(uint8_t type) { return type >> 5 == 3 || type >> 4 == 8; }

/*
 * A block's header, the 8 bytes before it: its count, its class's byte, its
 * type's and two that the heap leaves at 0. A copy ends after it wrote its
 * packet, so it keeps the walk's marks there: `FJSHOST_MET` in the class
 * and `FJSHOST_WRITTEN` in the byte after the type, with the block's number
 * then in place of its count.
 */
static uint8_t *fjshost_class(uint32_t p) { return fjs_memory_base() + p - 4; }
static uint8_t fjshost_type(uint32_t p) { return fjs_memory_base()[p - 3]; }
static uint8_t *fjshost_mark(uint32_t p) { return fjs_memory_base() + p - 2; }
#define FJSHOST_MET 0x80
#define FJSHOST_WRITTEN 0x80

/* A walk of blocks: each one that is open, and which of its items is next. */
typedef struct { uint32_t p, at; } fjshost_open;
typedef struct { fjshost_open *p; size_t n, cap; } fjshost_walk;

static void fjshost_enter(fjshost_walk *s, uint32_t p) {
    if (s->n == s->cap) {
        s->cap = s->cap == 0 ? 1024 : s->cap * 2;
        s->p = realloc(s->p, s->cap * sizeof *s->p);
        if (s->p == NULL) { fjshost_no_memory(); }
    }
    *fjshost_class(p) |= FJSHOST_MET;
    s->p[s->n++] = (fjshost_open){ p, 0 };
}

/* The address of the block that the box `b` names, where the copy made it and the walk has not met it, else 0. */
static uint32_t fjshost_unmet(uint64_t b, uint32_t low) {
    if (!fjshost_is_block(b)) { return 0; }
    uint32_t p = fjshost_address(b);
    return p < low || (*fjshost_class(p) & FJSHOST_MET) != 0 ? 0 : p;
}

/* The box `b` as the packet has it: a block that was there before the copy, below `low`, by its address. */
static uint64_t fjshost_packed(uint64_t b, uint32_t low) {
    if (!fjshost_is_block(b) || fjshost_address(b) < low) { return b; }
    return fjshost_kind_bits(b) | FJSHOST_NEW | (uint64_t)fjshost_load32(fjshost_address(b) - 8) << 3;
}

/*
 * Whether the block at `p` is a reference map: a function, whose type has
 * L0's kind 8 in its high nibble, of the code that program.h names, which
 * its second item, the word after its text, keeps in its low half. A map finds a key by the
 * key's address, and a block that a copy made has another address here, so
 * a map that a copy made would not find such a key again.
 */
#ifndef FJS_CODE_REF_MAP
#error "program.h names no FJS_CODE_REF_MAP: the C emitter's header takes the host's codes"
#endif
static int fjshost_is_ref_map(uint32_t p) {
    return fjshost_type(p) >> 4 == 8 && fjshost_load32(p) >= 2 && fjshost_load32(p + 16 + 8) == FJS_CODE_REF_MAP;
}

/* Writes the block at `p`, whose items' blocks are written. A reference map fails the copy, whose tasks the program's own process then does. */
static void fjshost_write_block(fjshost_packet *out, uint32_t p, uint32_t low) {
    uint8_t type = fjshost_type(p);
    if (fjshost_is_ref_map(p)) { fjs_fail("copies: an answer with a reference map that the copy made"); }
    *fjshost_class(p) &= (uint8_t)~FJSHOST_MET;
    uint64_t size = fjsx_heap_2e_copy_5f_size(p);
    *fjshost_class(p) |= FJSHOST_MET;
    uint32_t length = fjshost_holds(type) ? fjshost_load32(p) : 0;
    uint64_t used = fjshost_holds(type) ? 16 + 8 * (uint64_t)length : size;
    if (out->bytes + 8 + used > FJSHOST_PACKET - sizeof *out) { fjs_fail("copies: more answers than a buffer holds"); }
    uint8_t *to = out->data + out->bytes;
    uint64_t head = size << 8 | type;
    memcpy(to, &head, 8);
    memcpy(to + 8, fjs_memory_base() + p, used);
    for (uint32_t k = 0; k < length; k++) {
        uint64_t x;
        memcpy(&x, to + 24 + 8 * (uint64_t)k, 8);
        x = fjshost_packed(x, low);
        memcpy(to + 24 + 8 * (uint64_t)k, &x, 8);
    }
    uint32_t number = (uint32_t)out->blocks++;
    memcpy(fjs_memory_base() + p - 8, &number, 4);
    *fjshost_mark(p) = FJSHOST_WRITTEN;
    out->bytes += 8 + used;
}

/* Writes the block of the box `b` and those under it that the packet has not, each after the ones that it names. */
static void fjshost_pack(fjshost_packet *out, fjshost_walk *s, uint64_t b, uint32_t low) {
    uint32_t top = fjshost_unmet(b, low);
    if (top == 0) { return; }
    fjshost_enter(s, top);
    while (s->n != 0) {
        fjshost_open *f = &s->p[s->n - 1];
        uint32_t length = fjshost_holds(fjshost_type(f->p)) ? fjshost_load32(f->p) : 0, under = 0;
        while (under == 0 && f->at < length) {
            uint64_t x;
            memcpy(&x, fjs_memory_base() + f->p + 16 + 8 * (uint64_t)f->at++, 8);
            under = fjshost_unmet(x, low);
        }
        if (under != 0) { fjshost_enter(s, under); continue; }
        fjshost_write_block(out, f->p, low);
        s->n--;
    }
}

/* The packet's box `b` here, one more owner of its block. */
static uint64_t fjshost_unpacked(uint64_t b, const uint32_t *placed) {
    if (!fjshost_is_block(b)) { return b; }
    if ((b & FJSHOST_NEW) != 0) { b = fjshost_kind_bits(b) | placed[(uint32_t)b >> 3]; }
    uint32_t p = fjshost_address(b), count = fjshost_load32(p - 8) + 1;
    memcpy(fjs_memory_base() + p - 8, &count, 4);
    return b;
}

/* Places the packet's blocks in the heap, and its answers in `results`. */
static void fjshost_unpack(const fjshost_packet *in, uint64_t *results, uint8_t *answered) {
    uint32_t *placed = malloc((in->blocks + 1) * sizeof *placed);
    if (placed == NULL) { fjshost_no_memory(); }
    const uint8_t *from = in->data;
    for (uint64_t k = 0; k < in->blocks; k++) {
        uint64_t head;
        memcpy(&head, from, 8);
        from += 8;
        uint8_t type = (uint8_t)head;
        uint32_t size = (uint32_t)(head >> 8), length = 0;
        uint32_t p = placed[k] = fjsx_heap_2e_copy_5f_place(type, size);
        // its owners are the boxes that name it, which come after it
        memset(fjs_memory_base() + p - 8, 0, 4);
        if (fjshost_holds(type)) { memcpy(&length, from, 4); size = 16 + 8 * length; }
        memcpy(fjs_memory_base() + p, from, size);
        from += size;
        for (uint32_t j = 0; j < length; j++) {
            uint8_t *at = fjs_memory_base() + p + 16 + 8 * (uint64_t)j;
            uint64_t x;
            memcpy(&x, at, 8);
            x = fjshost_unpacked(x, placed);
            memcpy(at, &x, 8);
        }
    }
    for (uint64_t k = 0; k < in->answers; k++, from += 16) {
        uint64_t pair[2];
        memcpy(pair, from, 16);
        results[pair[0]] = fjshost_unpacked(pair[1], placed);
        answered[pair[0]] = 1;
    }
    free(placed);
}

// ── the copies ────────────────────────────────────────────────────────────────

/* A copy's whole life: tasks as long as there are any, then its packet, then a byte that says so. */
static _Noreturn void fjshost_copy(uint64_t f, fjshost_worker *w, fjshost_packet *out, int said) {
    static sigjmp_buf top;
    fjs_catch = &top;
    if (sigsetjmp(top, 1) != 0) { w->queue->stop = 1; _exit(1); }
    // a stack overflow is said by the process that made this one, where the task overflows again
    signal(SIGSEGV, SIG_DFL);
    signal(SIGBUS, SIG_DFL);
    // no block of this copy is placed among those that were there before it
    uint32_t n = w->queue->n, low = fjsx_heap_2e_copy_5f_start();
    uint64_t (*pairs)[2] = malloc((n + (size_t)1) * sizeof *pairs);
    if (pairs == NULL) { fjshost_no_memory(); }
    size_t answers = 0;
    for (uint32_t k; (k = fjshost_next(w)) < n; answers++) {
        pairs[answers][0] = k;
        pairs[answers][1] = fjshost_answer(f, k, w->queue);
    }
    fjshost_walk s = { NULL, 0, 0 };
    for (size_t k = 0; k < answers; k++) {
        fjshost_pack(out, &s, pairs[k][1], low);
        pairs[k][1] = fjshost_packed(pairs[k][1], low);
    }
    if (out->bytes + answers * sizeof *pairs > FJSHOST_PACKET - sizeof *out) { _exit(1); }
    memcpy(out->data + out->bytes, pairs, answers * sizeof *pairs);
    out->answers = answers;
    _exit(write(said, "", 1) == 1 ? 0 : 1);
}

/* How many processes work at once on `n` tasks. */
static long fjshost_jobs(uint32_t n) {
    const char *asked = getenv("FJS_JOBS");
    long most = asked == NULL ? FJS_USUAL_JOBS : FJS_MOST_JOBS;
    long jobs = asked == NULL ? sysconf(_SC_NPROCESSORS_ONLN) : atol(asked);
    if (jobs > most) { jobs = most; }
    return jobs > n ? n : jobs;
}

/* A buffer that the copies share with this process, or NULL. Its pages are taken as they are written. */
static void *fjshost_shared(size_t size) {
    void *p = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
    return p == MAP_FAILED ? NULL : p;
}

/* Makes a copy, which works on the queue of `w`: whether it could. */
static int fjshost_make(uint64_t f, fjshost_worker *w, pid_t *copy, fjshost_packet **packet) {
    int ab[2];
    fjshost_packet *out = fjshost_shared(FJSHOST_PACKET);
    if (out == NULL) { return 0; }
    if (pipe(ab) != 0) { munmap(out, FJSHOST_PACKET); return 0; }
    pid_t self = getpid(), pid = fork();
    if (pid == 0) {
        // the ends of the copies before this one are theirs and this process's
        for (nfds_t c = 0; c < w->made; c++) { close(w->ends[c].fd); }
        close(ab[0]);
        w->maker = self;
        fjshost_copy(f, w, out, ab[1]);
    }
    close(ab[1]);
    if (pid < 0) { close(ab[0]); munmap(out, FJSHOST_PACKET); return 0; }
    *copy = pid;
    *packet = out;
    w->ends[w->made++] = (struct pollfd){ ab[0], POLLIN, 0 };
    return 1;
}

/* Computes here what no copy answered. A graph's are those that were met, since a task without an answer may have led to none yet, and then those that they lead to. */
static void fjshost_rest(uint64_t f, fjshost_queue *q, uint64_t *results, uint8_t *answered) {
    uint32_t tail = q->tail;
    for (uint32_t k = 0; k < q->n; k++) {
        if (answered[k]) { continue; }
        // a task that these lead to may be met before its turn comes, or after, when the queue has it
        results[k] = q->graph && !fjshost_met(q)[k] ? FJS_UNDEFINED : fjshost_answer(f, k, q);
        answered[k] = !q->graph || fjshost_met(q)[k];
    }
    for (; tail < q->tail; tail++) {
        uint32_t k = q->queue[tail] - 1;
        if (!answered[k]) { results[k] = fjshost_answer(f, k, q); answered[k] = 1; }
    }
}

uint64_t fjshost_tasks(uint64_t f, uint32_t n, uint64_t roots) {
    size_t size = sizeof(fjshost_queue) + (size_t)n * (sizeof(uint32_t) + 1);
    fjshost_queue *q = fjshost_shared(size);
    uint64_t *results = malloc((n + (size_t)1) * sizeof *results);
    uint8_t *answered = calloc(n + (size_t)1, 1);
    if (q == NULL || results == NULL || answered == NULL) { fjshost_no_memory(); }
    q->n = n;
    q->graph = fjs_kind(roots) == 2;
    fjshost_meet(q, roots);
    fjshost_worker w = { .queue = q };
    pid_t copies[FJS_MOST_JOBS];
    fjshost_packet *packets[FJS_MOST_JOBS];
    for (long left = fjshost_jobs(n) - 1; left > 0 && fjshost_make(f, &w, &copies[w.made], &packets[w.made]); left--) {}
    for (uint32_t k; (k = fjshost_next(&w)) < n;) { results[k] = fjshost_answer(f, k, q); answered[k] = 1; }
    for (nfds_t c = 0; c < w.made; c++) {
        uint8_t byte;
        ssize_t got;
        do { got = read(w.ends[c].fd, &byte, 1); } while (got < 0 && errno == EINTR);
        if (got == 1) { fjshost_unpack(packets[c], results, answered); }
        close(w.ends[c].fd);
        munmap(packets[c], FJSHOST_PACKET);
        while (waitpid(copies[c], NULL, 0) < 0 && errno == EINTR) {}
    }
    fjshost_rest(f, q, results, answered);
    munmap(q, size);
    uint64_t r = fjs_array(n, results);
    free(answered);
    free(results);
    return r;
}
