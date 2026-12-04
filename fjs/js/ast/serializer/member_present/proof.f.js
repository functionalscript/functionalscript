import { assert, assertEq } from '../../../../asserts/module.f.js'
import { chunksText } from '../../../../text/marked/module.f.js'
import { _memberPresentChunks, _memberPresentText } from './module.f.js'

export const proof = {
    helper: () => {
        const text = chunksText(_memberPresentChunks('query'))
        assertEq(_memberPresentText('query'), text)
        assert(text.includes('Object.getOwnPropertyDescriptor'))
        assert(text.includes('"startsWith"'))
        assertEq(text.includes('"constructor"'), false)
        assertEq(chunksText(_memberPresentChunks('other')).includes('Object.getOwnPropertyDescriptor'), true)
    },
}
