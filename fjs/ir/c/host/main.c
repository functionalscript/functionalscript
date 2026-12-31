/*
 * The `main` of a CLI program that fjs/ir/c writes (c-backend.md, slice c5):
 * it runs the program on a thread of its own, whose stack is
 * `FJS_STACK_MIB` MiB, 4096 by default, since a deep recursion of the
 * compiler needs more than a process's usual 8 MiB. A fault in the guard
 * page below that stack is a stack overflow, said so before the process
 * ends. A value that the program throws and nothing catches is written to
 * `stderr`, and the exit code is 1. The program's
 * `packageRoot` is `FJS_PACKAGE_ROOT`, else the working directory. Where
 * the program has an image (image.h), its constants are read, not made.
 */
#include <pthread.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include "effects.h"
#include "image.h"

extern char **environ;

static int fjshost_argc;
static char **fjshost_argv;
static int fjshost_code = 1;
static uintptr_t fjshost_stack_low;
static uint8_t fjshost_alt[1 << 16];

/* A fault that the program's handler passes on: a stack overflow where it is just below the thread's stack. */
static void fjshost_overflow(int s, siginfo_t *info, void *context) {
    (void)context;
    uintptr_t a = (uintptr_t)info->si_addr;
    if (a + (UINT64_C(1) << 16) >= fjshost_stack_low && a < fjshost_stack_low) {
        static const char text[] = "fjs: stack overflow; FJS_STACK_MIB sets the stack's size\n";
        (void)!write(2, text, sizeof text - 1);
        _exit(134);
    }
    signal(s, SIG_DFL);
    raise(s);
}

static void *fjshost_body(void *stack) {
    stack_t alt = { .ss_sp = fjshost_alt, .ss_size = sizeof fjshost_alt, .ss_flags = 0 };
    sigaltstack(&alt, NULL);
    fjshost_stack_low = (uintptr_t)stack;
    static sigjmp_buf top;
    fjs_catch = &top;
    if (sigsetjmp(top, 1) != 0) {
        fjs_owned = NULL;
        // a value that the program threw, as Node writes an uncaught one, else the trap's text
        uint64_t v;
        if (sigsetjmp(top, 1) == 0 && fjs_thrown(&v)) { fprintf(stderr, "fjs: uncaught "); fjs_write(stderr, v); fprintf(stderr, "\n"); }
        else { fprintf(stderr, "fjs: trap: %s\n", fjs_trap_reason); }
        fjshost_code = 1;
        return NULL;
    }
    const char *image = getenv("FJS_IMAGE");
    if (image != NULL || !fjs_image_load()) {
        fjs_start();
        fjs_init();
    }
    if (image != NULL) { fjshost_code = fjs_image_write(image); return NULL; }
    char cwd[4096];
    const char *root = getenv("FJS_PACKAGE_ROOT");
    if (root == NULL) { root = getcwd(cwd, sizeof cwd); }
    uint64_t options = fjs_options(fjshost_argc, fjshost_argv, environ, root == NULL ? "." : root);
    uint32_t held = fjs_root(options);
    uint64_t effect = fjs_main(options);
    fjsx_any_2e_forget(fjsx_heap_2e_unroot(held));
    fjshost_code = fjs_exit_code(fjs_run_effect(effect));
    return NULL;
}

int main(int argc, char **argv) {
    fjshost_argc = argc - 1;
    fjshost_argv = argv + 1;
    const char *mib = getenv("FJS_STACK_MIB");
    size_t size = (size_t)(mib == NULL ? 4096 : atol(mib)) << 20;
    size_t page = (size_t)sysconf(_SC_PAGESIZE);
    // the stack, reserved and touched as it grows, past a guard page that no access may reach
    uint8_t *reserved = mmap(NULL, size + page, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
    if (reserved == MAP_FAILED || mprotect(reserved, page, PROT_NONE) != 0) { fprintf(stderr, "fjs: no stack of %zu bytes\n", size); return 1; }
    void *stack = reserved + page;
    struct sigaction a;
    memset(&a, 0, sizeof a);
    a.sa_sigaction = fjshost_overflow;
    a.sa_flags = SA_SIGINFO | SA_ONSTACK;
    sigaction(SIGSEGV, &a, NULL);
    sigaction(SIGBUS, &a, NULL);
    pthread_attr_t attr;
    pthread_attr_init(&attr);
    pthread_attr_setstack(&attr, stack, size);
    pthread_t t;
    if (pthread_create(&t, &attr, fjshost_body, stack) != 0) { fprintf(stderr, "fjs: no thread\n"); return 1; }
    pthread_join(t, NULL);
    fflush(stdout);
    return fjshost_code;
}
