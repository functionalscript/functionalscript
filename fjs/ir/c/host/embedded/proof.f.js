import { assert, assertEq } from '../../../../asserts/module.f.js'
import { hostFiles } from './module.f.js'

export const proof = {
    files: () => {
        assertEq(hostFiles.map(([name]) => name).join(), 'host.h,effects.h,copies.h,image.h,host.c,effects.c,copies.c,image.c,main.c')
        assert(hostFiles.every(([, text]) => text.startsWith('/*')))
    },
}
