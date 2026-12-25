/** The walk of a region's arms. @module */

/** An arm while the arms are walked in turn. */
export type _Walking = {
    readonly root: number
    readonly pending: _Pending
    readonly nodes: _Pending
}

export type _Pending = { readonly top: number, readonly rest: _Pending } | null

/** The places of a node met so far, and the one arm they are in, or `null` for more. */
export type _Met = { readonly count: number, readonly arm: number | null }
