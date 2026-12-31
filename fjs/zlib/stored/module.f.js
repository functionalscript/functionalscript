/**
 * A zlib stream of stored blocks: bytes framed as RFC 1950 frames a stream
 * and RFC 1951 frames a block that compresses nothing, which is what a
 * writer needs when it has to produce a stream and has no deflater — a Git
 * loose object is one zlib stream, and Git inflates a stored one as it
 * inflates any other.
 *
 * The stream is the two-byte header `0x78 0x01` — deflate with a 32 KiB
 * window and the fastest level, the header Git itself writes at level 1 —
 * then one stored block per 65 535 bytes, each `BFINAL BTYPE=00` as a byte,
 * `LEN` and `NLEN` little-endian, then the bytes, and after the last block
 * the Adler-32 of the data, most significant byte first. No bytes is one
 * empty final block, since a stream has at least one block.
 *
 * The inverse is [`fjs/zlib/inflate`](../inflate/module.f.js), which reads
 * this as it reads a stream a deflater made.
 *
 * @module
 *
 * @import { List } from '../../types/list/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 */

import { byteLength, u8ListToVecMsb, vecChunksMsb } from '../../types/bit_vec/module.f.js'
import { run } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { adler32 } from '../adler32/module.f.js'

/** The most bytes a stored block holds: `LEN` is sixteen bits. */
const blockBytes = /** @type {const} */ (0xffff)

/** The bytes in blocks of as many as a block holds, the last one shorter. */
const blocksOf = vecChunksMsb(blockBytes)

/**
 * The zlib header: CM 8, CINFO 7, FLEVEL fastest, FCHECK making the pair a
 * multiple of 31.
 */
const header = u8ListToVecMsb([0x78, 0x01])

/**
 * A stored block's header: its final flag, then `LEN` and its one's complement
 * `NLEN`, each little-endian.
 *
 * @type {(final: boolean, len: number) => Vec}
 */
const blockHeader = (final, len) => u8ListToVecMsb([final ? 1 : 0, len & 0xff, len >> 8, ~len & 0xff, ~len >> 8 & 0xff])

/**
 * The bytes of a list of `Vec`s as a zlib stream of stored blocks, itself in
 * `Vec`s: the headers and the checksum are short ones between the blocks. The
 * bytes are cut into blocks and held so; a stream the inflater reads back to
 * the same bytes, as its proof shows.
 *
 * @throws If `chunks` are not whole bytes in all.
 *
 * @type {(chunks: List<Vec>) => readonly Vec[]}
 */
export const stored = chunks => {
    const blocks = toArray(blocksOf(chunks))
    const last = blocks.length - 1
    const body = blocks.length === 0
        ? [blockHeader(true, 0)]
        : blocks.flatMap((block, i) => [blockHeader(i === last, Number(byteLength(block))), block])
    return [header, ...body, run(adler32)(blocks)]
}
