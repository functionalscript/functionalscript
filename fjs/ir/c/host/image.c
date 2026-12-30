/* The image of a program: see image.h. In the file, after the program: zeros up to a multiple of 64 KiB, the memory
 * without the zeros that it ends with, the state, and a `fjshost_trailer`. */
#include "image.h"
#ifdef __linux__
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include "program.h"

/* What ends a file that has an image: where the memory lies in the file and its bytes there, its pages of 64 KiB, and the bytes of the state after it. */
typedef struct { uint64_t at, bytes; uint32_t pages, state; char mark[16]; } fjshost_trailer;

static const char fjshost_mark[16] = "fjs image 1";

/* Reads `n` bytes at `at`: 1, or 0 where the file has fewer or can not be read. */
static int fjshost_read_at(int fd, void *to, size_t n, off_t at) {
    for (size_t done = 0; done < n;) {
        ssize_t k = pread(fd, (uint8_t *)to + done, n - done, at + (off_t)done);
        if (k < 0 && errno == EINTR) { continue; }
        if (k <= 0) { return 0; }
        done += (size_t)k;
    }
    return 1;
}

/* Writes `n` bytes at `at`: 1, or 0 where it can not. */
static int fjshost_write_at(int fd, const void *from, size_t n, off_t at) {
    for (size_t done = 0; done < n;) {
        ssize_t k = pwrite(fd, (const uint8_t *)from + done, n - done, at + (off_t)done);
        if (k < 0 && errno == EINTR) { continue; }
        if (k <= 0) { return 0; }
        done += (size_t)k;
    }
    return 1;
}

int fjs_image_load(void) {
    int fd = open("/proc/self/exe", O_RDONLY | O_CLOEXEC);
    if (fd < 0) { return 0; }
    struct stat s;
    fjshost_trailer t;
    uint32_t size = fjss_size();
    uint8_t *state = malloc(size);
    int found = state != NULL && fstat(fd, &s) == 0 && s.st_size > (off_t)sizeof t
        && fjshost_read_at(fd, &t, sizeof t, s.st_size - (off_t)sizeof t)
        && memcmp(t.mark, fjshost_mark, sizeof t.mark) == 0
        && t.state == size && t.bytes <= (uint64_t)t.pages << 16 && t.at + t.bytes + size + sizeof t == (uint64_t)s.st_size
        && fjshost_read_at(fd, state, size, (off_t)(t.at + t.bytes));
    if (found) {
        fjss_load(t.pages, state);
        if (!fjshost_read_at(fd, fjs_memory_base(), t.bytes, (off_t)t.at)) { fjs_fail("the program's image can not be read"); }
    }
    free(state);
    close(fd);
    return found;
}

/* Copies the program's own file to `fd`: its bytes, or -1. */
static off_t fjshost_copy_self(int fd) {
    int self = open("/proc/self/exe", O_RDONLY | O_CLOEXEC);
    if (self < 0) { return -1; }
    static uint8_t buffer[1 << 16];
    off_t at = 0;
    for (;;) {
        ssize_t k = pread(self, buffer, sizeof buffer, at);
        if (k < 0 && errno == EINTR) { continue; }
        if (k < 0 || !fjshost_write_at(fd, buffer, (size_t)k, at)) { at = -1; }
        if (k <= 0 || at < 0) { break; }
        at += k;
    }
    close(self);
    return at;
}

int fjs_image_write(const char *path) {
    uint32_t size = fjss_size();
    uint8_t *state = malloc(size);
    if (state == NULL) { return 1; }
    fjshost_trailer t = { .state = size };
    memcpy(t.mark, fjshost_mark, sizeof t.mark);
    t.pages = fjss_save(state);
    const uint8_t *memory = fjs_memory_base();
    t.bytes = (uint64_t)t.pages << 16;
    while (t.bytes > 0 && memory[t.bytes - 1] == 0) { t.bytes--; }
    int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0777);
    if (fd < 0) { free(state); return 1; }
    off_t end = fjshost_copy_self(fd);
    t.at = ((uint64_t)end + 0xffff) & ~UINT64_C(0xffff);
    int written = end >= 0
        && fjshost_write_at(fd, memory, t.bytes, (off_t)t.at)
        && fjshost_write_at(fd, state, size, (off_t)(t.at + t.bytes))
        && fjshost_write_at(fd, &t, sizeof t, (off_t)(t.at + t.bytes + size));
    written = close(fd) == 0 && written;
    free(state);
    return written ? 0 : 1;
}
#else
int fjs_image_load(void) { return 0; }
int fjs_image_write(const char *path) { (void)path; return 1; }
#endif
