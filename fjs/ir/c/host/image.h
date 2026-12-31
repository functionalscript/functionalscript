/*
 * The image of a program: its memory and its state as they are once its
 * constants are made, kept at the end of the program's own file, so that a
 * start reads them in place of making them again. What `fjs_start` and
 * `fjs_init` leave is the same in each process: constants are pure, an
 * address is an offset into the memory, and a function value holds an index
 * into the table of codes, so the image is right wherever the memory is.
 *
 * The build makes it: with `FJS_IMAGE` set to a path, `main` makes the
 * constants, writes there the program's own file with the image after it,
 * and ends. A program with no image, one that a machine cross compiled, one
 * that `strip` took it from, or one whose constants throw, makes its
 * constants as it starts. Linux alone has images.
 */
#ifndef FJS_IMAGE_H
#define FJS_IMAGE_H

/* Starts the program from its image, in place of `fjs_start` and `fjs_init`: 1, or 0 where its file has none, and nothing is done. */
int fjs_image_load(void);
/* Writes the program's file, with an image of what it holds now, to `path`: 0, or 1 where it can not. */
int fjs_image_write(const char *path);

#endif
