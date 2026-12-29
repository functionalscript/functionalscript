/*
 * The effect runner of the C host (c-backend.md, slice c5): what
 * fjs/effects/node's runner does for a CLI program of FunctionalScript, for
 * a program that fjs/ir/c writes.
 *
 * - `fjs_options` admits the program's options as the JavaScript runner
 *   gives them: `args`, `env`, `std` (whether each stream is a terminal),
 *   `packageRoot` and `engine`, which is `node`, the command set that this host performs.
 * - `fjs_run_effect` runs an effect that the program answered, which it
 *   owns, to its `Result`: a function is called for it; a command is
 *   performed, its answer admitted, and the continuation called with it.
 *   Each step gives back the one before it as the next one starts, so a run
 *   holds one step at a time (#4801). `all` runs its effects in turn.
 * - The commands are the ones that the compiler, `cas` and the test runner
 *   use: `write`,
 *   `readFile`, `readWhole`, `readBytes`, `readdir`, `access`, `stat`,
 *   `writeFile`, `writeUtf8File`, `writeBytes`, `createExclusive`,
 *   `writeExclusive`, `rename`, `rm`, `mkdir`, `resolveFileModule`, `now`,
 *   `randomInt`, `homedir`, `spawn`, `childWait` and
 *   `availableParallelism`, POSIX calls each, failing as Node's runner
 *   fails: an `IoError` with Node's code and message; `parallel` and
 *   `reach`, which copies of the process perform (copies.h); and `sandbox`
 *   and `catch`, which call a function and answer what it throws. Any other
 *   command fails the run.
 * - `fjs_exit_code` reads the exit code of a program's `Result`.
 *
 * Each function calls into the program, so call it with a catch point set.
 */
#ifndef FJS_EFFECTS_H
#define FJS_EFFECTS_H
#include "host.h"

uint64_t fjs_string_utf8(const char *s);
uint64_t fjs_options(int argc, char **argv, char **envp, const char *package_root);
uint64_t fjs_run_effect(uint64_t effect);
int fjs_exit_code(uint64_t result);

#endif
