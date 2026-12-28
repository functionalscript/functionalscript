/**
 * The LL(1) backend over the EBNF data {@link RuleSet}: a predictive parser
 * that builds the typed AST of `../ast/types.ts` and folds a rewrite set
 * into the parse.
 *
 * {@link firstMap} is the analysis: the symbols every rule may begin with,
 * refusing a grammar no one symbol of lookahead can decide — a rule that
 * reaches itself before consuming anything (`left recursion`), and a variant
 * whose branches begin with a symbol in common (`first/first conflict`) —
 * naming the rule. {@link parserRuleSet} and {@link parser} are the machine
 * over it: a rule is entered before its first symbol is consumed, so the
 * lookahead only ever selects a variant's branch or a repetition's next
 * round, and the tree is one node per rule invocation, in the shape
 * `Ast<R, I, O>` gives each form. A node whose rule is mapped is handed to
 * its mapping as it comes into existence, and the mapping's result stands
 * in its place. {@link mapping} is how a mapping is written. See
 * `./README.md` for the design and `./types.ts` for the type-level API.
 *
 * @module
 *
 * @import { RangeSet } from '../../types/range_set/types.ts'
 * @import { StringSet } from '../../types/string_set/types.ts'
 * @import { Ast, Children, Meta } from '../ast/types.ts'
 * @import { Rule } from '../types.ts'
 * @import { EmptyTagMap, RuleNameMap, RuleSet, RuleVisitor } from '../data/types.ts'
 * @import { FirstMap, Mapping, Parser, RewriteSet, Scanner } from './types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { _FirstSets, _FirstState, _Follow, _Follows, _FollowWalk, _Frame, _Mapper, _Mappers, _Names, _Prepared, _Reach, _Repeat, _ScanFrame, _Scanned, _Settled, _Shape } from './private.ts'
 */

import { assert, assertNotNullish } from '../../asserts/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { definedEntries, definedValues } from '../../types/object/module.f.js'
import { entry as ownEntry } from '../../types/object/entry/module.f.js'
import { contains, difference, empty, intersection, union } from '../../types/range_set/module.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { contains as visiting, empty as noNames, set as visit } from '../../types/string_set/module.f.js'
import { _nullable as nullable, emptyTagMap, eofSymbol, isSymbol, matchRule, toData, validate } from '../data/module.f.js'
import { bsearch } from '../../types/function/compare/module.f.js'
import { start as tokenStart } from '../token_symbol/module.f.js'
import { min as minNumber } from '../../types/number/min/module.f.js'
import { fromBottom } from '../../types/stack_walk/module.f.js'
import { empty as emptyMap, mapGet, mapHas, mapSet } from '../../types/map/module.f.js'
import { at, empty as emptyOrdered, fromEntries as fromEntriesMap, setReduce, setReplace } from '../../types/ordered_map/module.f.js'

/** The empty answer of a walk: one array, since most of what it asks gives none. @type {readonly never[]} */
const nothing = []

const { keys, fromEntries } = Object

/** @type {(name: string) => <T>(map: OrderedMap<T>) => T} */
const get = name => map => assertNotNullish(at(name)(map))

/** @type {(tail: _Names, name: string) => _Names} */
const pushName = (tail, name) => ({ first: name, tail })

/**
 * The names of a stack in the order they were pushed.
 *
 * @type {(names: _Names) => readonly string[]}
 */
const namesOf = names => toArray(names).toReversed()
const { isSafeInteger } = Number

/**
 * The first set of `name`, and the sets extended with every rule computed on
 * the way, each one step in an ordered map, with the order the rules were
 * completed in beside it. `current` holds the rules whose first sets are still being
 * computed: reaching one of them again is reaching it before any symbol was
 * consumed, which is left recursion.
 *
 * @type {(ruleSet: RuleSet, nullable: (name: string) => boolean) =>
 *  (current: StringSet) =>
 *  (map: _FirstSets, name: string) =>
 *  _FirstState}
 */
const firstOf = (ruleSet, nullable) => {
    /** @type {(current: StringSet) => (map: _FirstSets, name: string) => _FirstState} */
    const first = current => (map, name) => {
        const known = at(name)(map.sets)
        if (known !== null) { return [map, known] }
        assert(!visiting(name)(current), ['left recursion', name])
        const inner = first(visit(name)(current))
        /** @type {RuleVisitor<_FirstState>} */
        const v = {
            set: s => [map, s],
            // A sequence begins with what its items begin with, up to and
            // including the first item that cannot match empty. The items
            // after it are not in first position, so they are reached from
            // the top rather than from here.
            sequence: items => {
                const [m, f] = items.reduce(
                    /** @type {(acc: readonly [_FirstSets, RangeSet, boolean], item: string) => readonly [_FirstSets, RangeSet, boolean]} */
                    (([m, f, open], item) => {
                        if (!open) { return [m, f, open] }
                        const [next, itemFirst] = inner(m, item)
                        return [next, union(f)(itemFirst), nullable(item)]
                    }),
                    [map, empty, true])
                return [m, f]
            },
            // Two branches beginning with the same symbol are a choice the
            // lookahead cannot make, so the second is refused, naming the
            // symbols the two have in common.
            variant: branches => definedEntries(branches).reduce(
                /** @type {(acc: _FirstState, entry: readonly [string, string]) => _FirstState} */
                (([m, f], [tag, item]) => {
                    const [next, itemFirst] = inner(m, item)
                    const clash = intersection(f)(itemFirst)
                    assert(clash.length === 0, ['first/first conflict', name, tag, clash])
                    return [next, union(f)(itemFirst)]
                }),
                [map, empty]),
            // A repetition begins with its item, unless no round can ever
            // start: `max` of `0` matches empty and only empty, so its first
            // set is empty and its item is not in first position.
            repeat: (_min, max, item) => max === 0 ? [map, empty] : inner(map, item),
        }
        const [next, f] = matchRule(v)(assertNotNullish(ownEntry(ruleSet, name)))
        return [{ sets: setReplace(name)(f)(next.sets), order: pushName(next.order, name) }, f]
    }
    return first
}

/**
 * The first sets of the rules named, and of every rule they reach.
 *
 * @type {(ruleSet: RuleSet, nullable: (name: string) => boolean) => (names: readonly string[]) => _FirstSets}
 */
const firstMapOf = (ruleSet, nullable) => {
    const first = firstOf(ruleSet, nullable)(noNames)
    return names => names.reduce(
        /** @type {(map: _FirstSets, name: string) => _FirstSets} */
        ((map, name) => first(map, name)[0]),
        { sets: emptyOrdered, order: null })
}

/**
 * The first set of every rule in the set: the symbols a match of the rule may
 * begin with, EOF's `-1` among them. A set begins with its symbols, a
 * sequence with its items' up to and including the first that cannot match
 * empty, a variant with its branches', and a repetition with its item's —
 * unless its `max` is `0`, when no round can start and it begins with
 * nothing, so a rule that can only match empty has the empty set.
 *
 * The set is read as `validate` in `../data` certifies it. What is refused
 * here is what that layer leaves to a backend, because another backend may
 * accept it: a rule that reaches itself before consuming a symbol —
 * `left recursion`, which no lookahead can decide and a predictive match
 * would loop on — and a variant two of whose branches begin with a symbol
 * in common — `first/first conflict`, which one symbol cannot tell apart.
 * Each names the rule. This is the analysis of a whole set, every rule of
 * it; a parser analyses only what its entry reaches.
 *
 * @type {(ruleSet: RuleSet) => FirstMap}
 */
export const firstMap = ruleSet => {
    const { sets, order } = firstMapOf(ruleSet, nullable(emptyTagMap(ruleSet)))(keys(ruleSet))
    return fromEntries(namesOf(order).map(name => [name, get(name)(sets)]))
}

/**
 * The rules a rule enters: the ones it names, except the item of a
 * repetition of at most zero rounds, which no round ever enters.
 *
 * @type {RuleVisitor<readonly string[]>}
 */
const references = {
    set: () => [],
    sequence: items => items,
    variant: branches => definedValues(branches),
    repeat: (_min, max, item) => max === 0 ? [] : [item],
}

/**
 * The names `name` reaches, itself first, added to those already found: a
 * rule the entry does not reach is dead, not wrong, as `../data` says, so
 * a parser leaves it out of its analysis rather than refusing the set over
 * it.
 *
 * The names found so far are a set, to ask, and a stack, for their order,
 * so finding one more is a step in each rather than a scan and a copy.
 *
 * @type {(ruleSet: RuleSet) => (found: _Reach, name: string) => _Reach}
 */
const reach = ruleSet => (found, name) => visiting(name)(found.seen)
    ? found
    : matchRule(references)(assertNotNullish(ownEntry(ruleSet, name))).reduce(
        reach(ruleSet),
        { seen: visit(name)(found.seen), order: pushName(found.order, name) })

/**
 * What one rule says about the symbols that may follow the rules it names:
 * each item is followed by `symbols` and, where it `inherits`, by whatever
 * follows the rule itself. In a sequence, each item is followed by what the
 * items after it begin with, and inherits where those may all match empty; a
 * variant's branch inherits alone; a repetition's item inherits and, where a
 * round may follow, is followed by what the item begins with.
 *
 * A sequence is walked from its end, and its entries are consed on the way,
 * so building them costs one step per item rather than a copy per item.
 *
 * @type {(first: OrderedMap<RangeSet>, nullable: (name: string) => boolean) => RuleVisitor<_Follows>}
 */
const followsOf = (first, nullable) => ({
    set: () => [],
    sequence: items => toArray(items.reduceRight(
        /** @type {(acc: readonly [List<_Follow>, RangeSet, boolean], item: string) => readonly [List<_Follow>, RangeSet, boolean]} */
        (([follows, after, open], item) => [
            { first: [item, after, open], tail: follows },
            union(get(item)(first))(nullable(item) ? after : empty),
            open && nullable(item)]),
        [null, empty, true])[0]),
    variant: branches => definedValues(branches).map(item => [item, empty, true]),
    repeat: (_min, max, item) => max === 0 ? [] : [[item, max > 1 ? get(item)(first) : empty, true]],
})

/**
 * The rules that inherit what follows a rule, from what the rule says.
 *
 * @type {(said: _Follows) => readonly string[]}
 */
const heirsOf = said => said.filter(([, , inherits]) => inherits).map(([item]) => item)

/**
 * The follow sets with what one rule says outright about the rules it
 * names added in.
 *
 * @type {(m: OrderedMap<RangeSet>, said: readonly [string, _Follows]) => OrderedMap<RangeSet>}
 */
const addOutright = (m, [, said]) => said.reduce(
    /** @type {(m: OrderedMap<RangeSet>, follow: _Follow) => OrderedMap<RangeSet>} */
    ((m, [item, symbols]) => setReduce(union)(item)(symbols)(m)),
    m)

/**
 * The symbols that may come right after a match of each rule named: the
 * least sets that hold what every rule says about the rules it names, in
 * {@link followsOf}'s terms, over the rules the entry reaches — nothing is
 * required after the entry, since a match stops where its rule does.
 *
 * Every rule starts with the symbols it is followed by outright, and a
 * worklist then passes each rule's set on to the rules that inherit it, until
 * nothing grows. A rule is revisited only when its own set has grown, and
 * every update is one step in an ordered map, so the cost is bounded by the
 * number of inheritances times the growths of a set — not by rounds over the
 * whole grammar that copy every set at every update. A set only ever grows,
 * so the walk terminates, and the least solution is unique, so the order of
 * the walk does not change the result.
 *
 * @type {(ruleSet: RuleSet, first: OrderedMap<RangeSet>, nullable: (name: string) => boolean, names: readonly string[]) => OrderedMap<RangeSet>}
 */
const followMap = (ruleSet, first, nullable, names) => {
    const follows = followsOf(first, nullable)
    /** @type {readonly (readonly [string, _Follows])[]} */
    const said = names.map(name => [name, matchRule(follows)(assertNotNullish(ownEntry(ruleSet, name)))])
    /** @type {OrderedMap<readonly string[]>} */
    const heirs = fromEntriesMap(said.map(([name, f]) => [name, heirsOf(f)]))
    /** @type {_FollowWalk} */
    const start = {
        follow: said.reduce(addOutright, fromEntriesMap(names.map(name => [name, empty]))),
        pending: names.reduceRight(pushName, null),
    }
    let s = start
    while (s.pending !== null) {
        const { follow, pending } = s
        const own = get(pending.first)(follow)
        s = get(pending.first)(heirs).reduce(
            /** @type {(w: _FollowWalk, item: string) => _FollowWalk} */
            ((w, item) => {
                const old = get(item)(w.follow)
                return difference(own)(old).length === 0
                    ? w
                    : { follow: setReplace(item)(union(old)(own))(w.follow), pending: { first: item, tail: w.pending } }
            }),
            { follow, pending: pending.tail })
    }
    return s.follow
}

/**
 * What a rule's own optional decision is made on: the symbols that make the
 * lookahead take one more step here rather than leave the rule. A rule that
 * can match empty is entered on what it begins with, and a repetition with
 * a round left to spare starts that round on what its item begins with —
 * one decision or the other, or both, since a repetition from zero is
 * nullable and its two sets are one.
 *
 * A round below `min` is forced and a `max`th round impossible, so neither
 * is a decision; every other rule is entered by its parent, which is the
 * parent's decision and not this one's.
 *
 * @type {(first: OrderedMap<RangeSet>, nullable: (name: string) => boolean) => (name: string) => RuleVisitor<RangeSet>}
 */
const decisionOf = (first, nullable) => name => {
    const skip = nullable(name) ? get(name)(first) : empty
    return {
        set: () => skip,
        sequence: () => skip,
        variant: () => skip,
        repeat: (min, max, item) => union(skip)(max > min ? get(item)(first) : empty),
    }
}

/**
 * Refuses a rule whose own decision is made on a symbol that may also
 * follow it — a first/follow conflict, which one symbol cannot decide: the
 * lookahead takes the step where the grammar also allows the rule to end
 * and leave the symbol to what follows, so `[option('x'), 'x']` would never
 * match `x`, and neither would `[repeat(1, 2)('x'), 'x']` on `xx`. The
 * refusal names the rule and the symbols. Explicit continuation symbols
 * assign those overlaps to consumption; every other overlap is refused.
 *
 * @type {(ruleSet: RuleSet, first: OrderedMap<RangeSet>, nullable: (name: string) => boolean, names: readonly string[], greedy: RangeSet) => void}
 */
const checkFollow = (ruleSet, first, nullable, names, greedy) => {
    const follow = followMap(ruleSet, first, nullable, names)
    const decision = decisionOf(first, nullable)
    for (const name of names) {
        const clash = difference(intersection(matchRule(decision(name))(assertNotNullish(ownEntry(ruleSet, name))))(assertNotNullish(at(name)(follow))))(greedy)
        assert(clash.length === 0, ['first/follow conflict', name, clash])
    }
    return undefined
}

/** @type {_Mappers} */
const noMappers = emptyMap

/**
 * The rewrite set keyed by name, through the map `toData` returns, refused
 * before any input where the machine refuses everything else: a rule the
 * grammar does not hold has no name, and a rule mapped twice would let the
 * later entry win — the set is assembled from several sources, so the
 * output would depend on assembly order.
 *
 * @type {(names: RuleNameMap) => (set: readonly Mapping<unknown, unknown>[]) => _Mappers}
 */
const mappersOf = names => set => set.reduce(
    /** @type {(m: _Mappers, mapping: Mapping<unknown, unknown>) => _Mappers} */
    ((m, [rule, f]) => {
        const name = mapGet(names, rule)
        assert(name !== undefined, ['a rule the grammar does not hold', rule])
        assert(!mapHas(m, name), ['a rule mapped twice', name])
        return mapSet(m, name, f)
    }),
    noMappers)

/**
 * Which branch of a variant a symbol selects: the first sets of its branches
 * cut the symbols into runs, and each run has one answer, so a selection is
 * one search however many branches there are. No symbol begins two branches,
 * or the variant is refused as a conflict, so the run's answer is the one
 * branch that begins there, and `otherwise` where none does.
 *
 * @type {(firsts: readonly (readonly [RangeSet, number])[], otherwise: number) => (symbol: number) => number}
 */
const selection = (firsts, otherwise) => {
    // Each boundary of a set opens a run of its branch or closes one. Where one closes as another opens, the opening
    // comes last, which is the one the search finds.
    const bounds = firsts
        .flatMap(([f, i]) => f.map((cut, k) => /** @type {const} */ ([cut, k % 2 === 0, i])))
        .toSorted(([a, opens], [b, other]) => a === b ? Number(opens) - Number(other) : a < b ? -1 : 1)
    const cuts = bounds.map(([cut]) => cut)
    /** @type {readonly number[]} */
    const runs = [otherwise, ...bounds.map(([, opens, i]) => opens ? i : otherwise)]
    const search = bsearch(cuts.length)
    return symbol => runs[Number(search(mid => symbol < cuts[Number(mid)] ? -1 : 1))]
}

/** How many code points ASCII has, each less than that. */
const asciiSize = /** @type {const} */ (0x80)

/**
 * `f` of a symbol, its answers read from a table for the ASCII code points,
 * which are most of what a machine reads from a text, and for as many token
 * symbols (`../token_symbol`), which are what it reads from a token stream:
 * each symbol asks several times. The end of input is `-1`, which no table
 * holds.
 *
 * @type {<T>(f: (symbol: number) => T) => (symbol: number) => T}
 */
const tabled = f => {
    const table = generate(asciiSize, f)
    const tokens = generate(asciiSize, i => f(tokenStart + i))
    return symbol => symbol >= 0 && symbol < asciiSize ? table[Number(symbol)]
        : symbol >= tokenStart && symbol < tokenStart + asciiSize ? tokens[Number(symbol - tokenStart)]
            : f(symbol)
}

/**
 * The rules the machine enters, each read once: what it holds in place of
 * the names a rule spells are the rules' numbers in `names`, and what a
 * lookahead is asked is prepared, so entering a rule looks nothing up by
 * name. A repetition of at most zero rounds never enters its item, which
 * `names` may leave out; `-1` stands there.
 *
 * @type {(ruleSet: RuleSet, isNullable: (name: string) => boolean, first: OrderedMap<RangeSet>, names: readonly string[], mappers: _Mappers) => readonly _Prepared[]}
 */
const prepare = (ruleSet, isNullable, first, names, mappers) => {
    const numbers = fromEntriesMap(names.map((name, i) => [name, i]))
    /** @type {(name: string) => number} */
    const number = name => at(name)(numbers) ?? -1
    /** @type {RuleVisitor<_Shape>} */
    const shape = {
        set: s => ({ kind: 'set', accepts: tabled(contains(s)) }),
        sequence: items => ({ kind: 'sequence', items: items.map(number) }),
        // The branch the lookahead selects, else the one that matches
        // empty — the last such, as `emptyTagMap` in `../data` names it.
        variant: branches => {
            const all = definedEntries(branches)
            const otherwise = all.findLastIndex(([, item]) => isNullable(item))
            return {
                kind: 'variant',
                branches: all.map(([tag, item]) => /** @type {const} */ ([tag, number(item)])),
                select: tabled(selection(all.map(([, item], i) => [get(item)(first), i]), otherwise)),
                otherwise,
            }
        },
        repeat: (min, max, item) => ({ kind: 'repeat', min, max, item: number(item), starts: tabled(contains(max === 0 ? empty : get(item)(first))) }),
    }
    return names.map(name => ({ shape: matchRule(shape)(assertNotNullish(ownEntry(ruleSet, name))), mapper: mapGet(mappers, name) }))
}

/**
 * A node as it comes into existence: its rule's mapping applied where the
 * rule has one, the node itself where it has none. What a mapping takes was
 * typed from its rule where the mapping was made; the cast is that typing's
 * receipt, since the machine builds nodes untyped.
 *
 * @type {(mapper: _Mapper | undefined, node: unknown) => unknown}
 */
const emit = (mapper, node) => mapper === undefined ? node : mapper(/** @type {never} */ (node))

/** In place of a rule's number: no rule is to be entered, a node has been built. */
const matched = /** @type {const} */ (-1)

/**
 * The rules a machine enters, and the entry's number, for a set already
 * validated.
 *
 * @type {(ruleSet: RuleSet, empty: EmptyTagMap, entry: string, mappers: _Mappers, greedy: RangeSet) => readonly [readonly _Prepared[], number]}
 */
const analysed = (ruleSet, empty, entry, mappers, greedy) => {
    const isNullable = nullable(empty)
    const names = namesOf(reach(ruleSet)({ seen: noNames, order: null }, entry).order)
    const first = firstMapOf(ruleSet, isNullable)(names).sets
    checkFollow(ruleSet, first, isNullable, names, greedy)
    return [prepare(ruleSet, isNullable, first, names, mappers), names.indexOf(entry)]
}

/**
 * The machine, for a set already validated. A match is a walk over an
 * explicit stack rather than a recursion: nesting depth grows with the
 * input, not the grammar, so a recursive matcher would overflow the JS
 * stack on a few thousand nested brackets, where this one's stack grows on
 * the heap. It is a loop of its own and not `../../types/stack_walk`'s: a
 * tokenizer takes several steps per character, and this loop builds no
 * value to say what the next step is.
 *
 * A node comes into existence where a set's leaf is read, where a sequence
 * ends, an empty one as it is entered, where a variant wraps its branch and
 * where a repetition closes — and each hands it to `emit` first, so a frame
 * only ever holds mapped values and the only structure that exists is the
 * unmapped region between a mapping and the mappings below it.
 *
 * @type {(ruleSet: RuleSet, empty: EmptyTagMap, entry: string, mappers: _Mappers, greedy: RangeSet) => Parser<unknown, unknown>}
 */
const build = (ruleSet, empty, entry, mappers, greedy) => {
    const [rules, root] = analysed(ruleSet, empty, entry, mappers, greedy)
    return (symbols, start = 0) => {
        const { length } = symbols
        assert(isSafeInteger(start) && start >= 0 && start <= length, ['start outside the input', start, length])

        /**
         * The symbol at a cursor: one read out of the input, and the end of
         * input at its end. Only meaningful while `pos <= length`.
         *
         * A symbol outside the domain of `../data` is refused: `-1` would
         * read as the end of input, which is synthesized and not spelled,
         * and anything else could match no set.
         *
         * A symbol is checked where it is read rather than by a scan of the
         * whole input up front: a parser resumed at an index reads from
         * there, and a token layer that resumes it once per token would pay
         * the scan once per token — quadratic in the input. What the parse
         * never reads is never checked, and never matters.
         *
         * @type {(pos: number) => number}
         */
        const symbolAt = pos => {
            if (pos >= length) { return eofSymbol }
            const { symbol } = symbols[Number(pos)]
            if (!isSymbol(symbol)) { throw ['not a symbol', pos, symbols[Number(pos)]] }
            return symbol
        }

        /**
         * Consuming a symbol contributes the symbol as it arrived, its
         * metadata with it; the end of input has no element to contribute,
         * so its node is empty.
         *
         * @type {(pos: number) => unknown}
         */
        const leafAt = pos => pos < length ? symbols[Number(pos)] : nothing

        /**
         * Whether a repetition that has matched `count` rounds starts one
         * more at `pos`. A round is forced while fewer than `min` have
         * matched, and optional until `max`: one more starts exactly when the
         * lookahead is in the item's first set. An optional round therefore
         * consumes at least one symbol, so an unbounded repetition always
         * terminates; a forced one may match empty, which is how
         * `times(3)([])` matches empty three times.
         *
         * Past the consumed end of input there is no symbol, so no
         * optional round starts there.
         *
         * @type {(shape: _Repeat, count: number, pos: number) => boolean}
         */
        const another = ({ min, max, starts }, count, pos) =>
            count < min || (count < max && pos <= length && starts(symbolAt(pos)))

        /**
         * The public index of a cursor: consuming the end of input moves the
         * cursor past the physical end, and both report the length.
         *
         * @type {(pos: number) => number}
         */
        const physical = pos => minNumber(pos, length)

        let pos = start
        /** The suspended rules, the innermost first. @type {_Frame | null} */
        let stack = null
        // the rule to enter at `pos`, or `matched`: `node` has been built and goes to the innermost frame
        let rule = root
        /** @type {unknown} */
        let node = null
        while (true) {
            if (rule !== matched) {
                // A rule is entered before its first symbol is consumed, so the lookahead only ever selects — a
                // variant's branch, a repetition's next round — and every invocation builds a node of its own. Past the
                // consumed end of input there is no symbol: nothing accepts it, and a variant is left the branch that
                // matches empty.
                const { mapper, shape } = rules[Number(rule)]
                if (shape.kind === 'set') {
                    if (pos > length || !shape.accepts(symbolAt(pos))) { return error(physical(pos)) }
                    node = emit(mapper, leafAt(pos))
                    pos = pos + 1
                    rule = matched
                    continue
                }
                if (shape.kind === 'variant') {
                    const branch = pos <= length ? shape.select(symbolAt(pos)) : shape.otherwise
                    if (branch === -1) { return error(physical(pos)) }
                    const [tag, item] = shape.branches[Number(branch)]
                    stack = { kind: 'variant', mapper, tag, rest: stack }
                    rule = item
                    continue
                }
                if (shape.kind === 'sequence') {
                    const { items } = shape
                    if (items.length === 0) {
                        node = emit(mapper, nothing)
                        rule = matched
                        continue
                    }
                    // most sequences of a token grammar begin with a symbol, which is read here without a frame to wait in
                    const { mapper: leafMapper, shape: leaf } = rules[Number(items[0])]
                    if (leaf.kind === 'set' && items.length > 1) {
                        if (pos > length || !leaf.accepts(symbolAt(pos))) { return error(physical(pos)) }
                        stack = { kind: 'sequence', mapper, items, index: 1, done: [emit(leafMapper, leafAt(pos))], rest: stack }
                        pos = pos + 1
                        rule = items[1]
                        continue
                    }
                    stack = { kind: 'sequence', mapper, items, index: 0, done: nothing, rest: stack }
                    rule = items[0]
                    continue
                }
                if (another(shape, 0, pos)) {
                    stack = { kind: 'repeat', mapper, shape, rounds: null, count: 0, rest: stack }
                    rule = shape.item
                    continue
                }
                node = emit(mapper, nothing)
                rule = matched
                continue
            }
            if (stack === null) { return ok([node, physical(pos)]) }
            /** @type {_Frame} */
            const top = stack
            const { mapper } = top
            /** @type {_Frame | null} */
            const rest = top.rest
            if (top.kind === 'variant') {
                node = emit(mapper, [top.tag, node])
                stack = rest
                continue
            }
            if (top.kind === 'sequence') {
                const { items } = top
                const done = [...top.done, node]
                const index = top.index + 1
                if (index < items.length) {
                    stack = { kind: 'sequence', mapper, items, index, done, rest }
                    rule = items[Number(index)]
                    continue
                }
                node = emit(mapper, done)
                stack = rest
                continue
            }
            const { shape } = top
            const rounds = { top: node, rest: top.rounds }
            const count = top.count + 1
            if (another(shape, count, pos)) {
                stack = { kind: 'repeat', mapper, shape, rounds, count, rest }
                rule = shape.item
                continue
            }
            node = emit(mapper, fromBottom(rounds))
            stack = rest
        }
    }
}

/**
 * A parser for a rule set at its entry. The set is validated as `../data`
 * validates it, then the rules the entry reaches are analysed as
 * {@link firstMap} analyses a set, and their follow sets beside, so a set
 * that is no grammar and a grammar that is not LL(1) — left recursion, a
 * first/first conflict, a first/follow conflict — are refused by default,
 * before any input, naming the rule; a rule the entry does not reach is
 * dead, not wrong, and is left alone. The tree it builds is the one
 * `Ast<R, I>` gives the rule the set was lowered from — the input symbol
 * for a set, an empty node for EOF, an array for a sequence, `[tag, node]`
 * for a variant, and one flat array for a repetition whatever its bounds.
 * Nothing is mapped: a hand-written set holds no rule an author can key a
 * mapping by. Explicit `greedy` symbols permit FIRST/FOLLOW overlaps,
 * preferring consumption; all other checks remain in force.
 *
 * @type {(ruleSet: RuleSet, entry: string, greedy?: RangeSet) => Parser<unknown, unknown>}
 */
export const parserRuleSet = (ruleSet, entry, greedy = empty) => {
    validate(ruleSet, entry)
    return build(ruleSet, emptyTagMap(ruleSet), entry, noMappers, greedy)
}

/**
 * A parser for a front-end rule, folding a rewrite set: the rule lowered by
 * `toData` in `../data` and matched by {@link parserRuleSet}, with each
 * mapped rule's node replaced by what its mapping returns as the node is
 * built. The set is keyed by rule identity, as the lowering shares rules —
 * the mapping applies to the rule the author holds, and to a look-alike
 * spelled elsewhere not at all — and refused before any input where it
 * names a rule the grammar does not hold or names one twice. The empty set
 * is the identity, by definition: `Ast<R, I>` is `Ast<R, I, never>`.
 *
 * @template {Rule} const R
 * @template [I=unknown]
 * @template [O=never]
 * @param {R} rule
 * @param {RewriteSet<I, O>} [set]
 * @param {RangeSet} [greedy] Explicit FIRST/FOLLOW continuation symbols; consumption wins.
 * @returns {Parser<Ast<R, I, O>, I>}
 */
export const parser = (rule, set = [], greedy = empty) => {
    const [ruleSet, entry, names] = toData(rule)
    return /** @type {Parser<any, any>} */ (build(ruleSet, emptyTagMap(ruleSet), entry, mappersOf(names)(set), greedy))
}

/**
 * What a scan does with one symbol where a variant or a repetition stands,
 * when that symbol settles it alone: `f` of the branch the symbol selects,
 * or `-1` where there is more to do than to take the symbol. A branch is
 * selected by a symbol it begins with, so a set there accepts it: the only
 * branch selected otherwise matches empty, and none asked about here does.
 *
 * @type {(shapes: readonly _Shape[], f: (shape: _Shape) => number) => (variant: number) => (symbol: number) => number}
 */
const settledBy = (shapes, f) => variant => {
    const shape = shapes[Number(variant)]
    if (shape.kind !== 'variant') { return () => -1 }
    const { select } = shape
    const answers = shape.branches.map(([, item]) => f(shapes[Number(item)]))
    return symbol => {
        const branch = select(symbol)
        return branch === -1 ? -1 : answers[Number(branch)]
    }
}

/**
 * The answers for the ASCII code points beside the function they are of, for
 * a loop that reads them itself. There is none for `0`: `-0`, which is no
 * symbol, would read it, so both are left to the check of a symbol.
 *
 * @type {(f: (symbol: number) => number) => _Settled}
 */
const answersOf = f => ({ ascii: generate(asciiSize, symbol => symbol === 0 ? undefined : f(symbol)), other: f })

/**
 * The rules as a scan reads them. Beside the machine's shape: of a variant,
 * the rule left to match once a symbol is taken, for the branches that are a
 * symbol and one more rule; of a repetition, `1` for a symbol that is a
 * round by itself.
 *
 * @type {(shapes: readonly _Shape[]) => readonly _Scanned[]}
 */
const scanned = shapes => {
    const rest = settledBy(shapes, shape => {
        if (shape.kind !== 'sequence' || shape.items.length !== 2) { return -1 }
        return shapes[Number(shape.items[0])].kind === 'set' ? shape.items[1] : -1
    })
    const alone = settledBy(shapes, shape => shape.kind === 'set' ? 1 : -1)
    return shapes.map((shape, rule) => {
        if (shape.kind === 'variant') { return { shape, settled: answersOf(rest(rule)) } }
        if (shape.kind !== 'repeat' || shape.max === 0) { return { shape, settled: null } }
        const item = shapes[Number(shape.item)]
        if (item.kind !== 'set') { return { shape, settled: answersOf(alone(shape.item)) } }
        const { accepts } = item
        return { shape, settled: answersOf(symbol => accepts(symbol) ? 1 : -1) }
    })
}

/**
 * {@link parser} without the tree: which branch a match of the rule took and
 * where it ends, for a caller that reads what it matched from the input. It
 * accepts what the parser accepts and fails where the parser fails.
 *
 * Nothing is built for a symbol, and the last item of a sequence is matched
 * in the sequence's own place, so a rule that names itself last — the
 * content of a comment, a symbol and then more content — is a loop with
 * nothing kept, where the tree of it is as deep as the comment is long. A
 * symbol of such a content, and one that is a whole round of a repetition,
 * costs one look into a table.
 *
 * @type {(rule: Rule, greedy?: RangeSet) => Scanner}
 */
export const scanner = (rule, greedy = empty) => {
    const [ruleSet, entry] = toData(rule)
    const [prepared, root] = analysed(ruleSet, emptyTagMap(ruleSet), entry, noMappers, greedy)
    const rules = scanned(prepared.map(({ shape }) => shape))
    return (symbols, start = 0) => {
        const { length } = symbols
        assert(isSafeInteger(start) && start >= 0 && start <= length, ['start outside the input', start, length])
        /** @type {(pos: number) => number} */
        const symbolAt = pos => {
            if (pos >= length) { return eofSymbol }
            const symbol = symbols[Number(pos)]
            if (!isSymbol(symbol)) { throw ['not a symbol', pos, symbol] }
            return symbol
        }
        let pos = start
        /** What is left to match after the rule being matched, the innermost first. @type {_ScanFrame | null} */
        let stack = null
        /** @type {string | null} */
        let tag = null
        let rule = root
        while (true) {
            const { shape, settled } = rules[Number(rule)]
            if (shape.kind === 'variant') {
                if (tag !== null && settled !== null && pos < length) {
                    const { ascii, other } = settled
                    const symbol = symbols[Number(pos)]
                    const next = ascii[Number(symbol)] ?? other(symbolAt(pos))
                    if (next !== -1) {
                        pos += 1
                        // content that goes on as itself is read to its end here
                        if (next === rule) {
                            while (pos < length && ascii[Number(symbols[Number(pos)])] === rule) { pos += 1 }
                        }
                        rule = next
                        continue
                    }
                }
                const branch = pos <= length ? shape.select(symbolAt(pos)) : shape.otherwise
                if (branch === -1) { return error(minNumber(pos, length)) }
                const [name, item] = shape.branches[Number(branch)]
                if (tag === null) { tag = name }
                rule = item
                continue
            }
            if (shape.kind === 'set') {
                if (pos > length || !shape.accepts(symbolAt(pos))) { return error(minNumber(pos, length)) }
                pos += 1
            } else if (shape.kind === 'sequence') {
                if (shape.items.length !== 0) { stack = { rule, index: 0, rest: stack } }
            } else {
                stack = { rule, index: 0, rest: stack }
            }
            // the next rule to match, out of the innermost frame that has one
            rule = matched
            while (rule === matched) {
                if (stack === null) { return ok([tag, minNumber(pos, length)]) }
                /** @type {_ScanFrame} */
                const { rule: suspended, index, rest } = stack
                const { shape, settled } = rules[Number(suspended)]
                if (shape.kind === 'sequence') {
                    const { items } = shape
                    let at = index
                    // a symbol of the sequence is read here, with no rule to enter
                    while (at < items.length) {
                        const { shape: item } = rules[Number(items[Number(at)])]
                        if (item.kind !== 'set') { break }
                        if (pos > length || !item.accepts(symbolAt(pos))) { return error(minNumber(pos, length)) }
                        pos += 1
                        at += 1
                    }
                    if (at < items.length) { rule = items[Number(at)] }
                    stack = at + 1 < items.length ? { rule: suspended, index: at + 1, rest } : rest
                    continue
                }
                assert(shape.kind === 'repeat', shape)
                const { min, max } = shape
                let count = index
                // as are the rounds that are one symbol each
                if (settled !== null && tag !== null) {
                    const { ascii } = settled
                    while (count < max && pos < length && ascii[Number(symbols[Number(pos)])] === 1) {
                        pos += 1
                        count += 1
                    }
                }
                const more = count < min || (count < max && pos <= length && shape.starts(symbolAt(pos)))
                if (more) { rule = shape.item }
                stack = more ? { rule: suspended, index: count + 1, rest } : rest
            }
        }
    }
}

/**
 * A mapping of the rule the author holds: the function is applied to what
 * the rule matches, the rules under it already mapped, and returns one
 * symbol — a `Meta<O>` — that stands in the node's place. Its value goes in
 * `meta`, its kind in `symbol`: a symbol of the next grammar, or of this
 * one. A mapping reports no errors: it is a transformation from one alphabet
 * to another, and what can fail belongs to the layer above.
 *
 * Bind it once per layer, annotated with the layer's metadata types, and
 * every mapping's function is typed from its rule under them:
 *
 * ```js
 * const tok = mapping   // annotated `Mappings<Cp, Tok>`
 * const set = [tok(digit, d => …), tok(digits, ds => …)]
 * ```
 *
 * Called unbound, it types nothing: `I` has no candidate and `O` is fixed
 * before the function's return is seen, so the mapping is one over
 * `unknown` metadata rather than a refusal.
 *
 * @template {Rule} const R
 * @template I
 * @template O
 * @param {R} rule
 * @param {(children: Children<R, I, O>) => Meta<O>} f
 * @returns {Mapping<I, O>}
 */
export const mapping = (rule, f) => /** @type {const} */ ([rule, f])
