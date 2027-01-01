/** An aspect of `fjs/ir`: what a part of it is about ([aspects.md](../../../doc/sasha-gil/ir/aspects.md)). */
export type Aspect = 'language' | 'disciplines' | 'passes' | 'prepared' | 'emitters' | 'pipeline' | 'runtime' | 'source' | 'driver'

/** A name that a module imports, with the specifier that it is imported from. */
export type Import = readonly [specifier: string, name: string]

/** A module, by its path under `fjs/ir`, with what it imports. */
export type Source = readonly [path: string, imports: readonly Import[]]
