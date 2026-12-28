use super::{String, create::create};
use crate::{
    common::sized_index::SizedIndex,
    vm::{Any, Array, Number, ToAny, ToArray, ToString, VAny, Values, ViewFunction},
};

/// What a match is replaced with: a function called for each match, or the
/// template `GetSubstitution` reads, parsed once into its [`Part`]s. Which of
/// the two is decided, and a template converted by `ToString`, before any
/// match is looked for, as the algorithms order it.
pub(crate) enum Replacement<'a> {
    Function(ViewFunction<'a>),
    Template(Vec<Part>),
}

/// A piece of the text that replaces one match, which is always a run of
/// code units already held: a template's literal text, or a slice of the
/// receiver, or a function's answer.
#[derive(Debug, PartialEq)]
pub(crate) enum Part {
    Literal(Vec<u16>),
    /// `$&`, the match.
    Matched,
    /// `` $` ``, what precedes the match.
    Before,
    /// `$'`, what follows the match.
    After,
    /// The replacement function's answer for this match.
    Answer,
}

/// A run of a replacement's result: code units already held, or a
/// replacement function's answer, read only once the result's length is
/// known to fit, so answers sharing one string are never copied to count
/// them.
enum Piece<'a> {
    Units(&'a [u16]),
    Answer(&'a String),
}

impl<'a> Piece<'a> {
    fn length(&self) -> u64 {
        match self {
            Piece::Units(units) => units.len() as u64,
            Piece::Answer(answer) => u64::from(answer.length()),
        }
    }

    fn units(self) -> Box<dyn Iterator<Item = u16> + 'a> {
        match self {
            Piece::Units(units) => Box::new(units.iter().copied()),
            Piece::Answer(answer) => Box::new((0..answer.length()).map(move |i| answer.item(i))),
        }
    }
}

impl<'a> Replacement<'a> {
    /// A function is called; anything else is `ToString`ed to a template.
    pub(crate) fn new(v: VAny<'a>) -> Self {
        match v.try_function() {
            Some(f) => Self::Function(f),
            None => Self::Template(parts(&v.as_text())),
        }
    }
}

/// `GetSubstitution` (<https://tc39.es/ecma262/#sec-getsubstitution>) for a
/// string pattern, which has no captures and no named groups, as parts: `$$`
/// is `$`, `$&` the match, `` $` `` what precedes it and `$'` what follows
/// it. Every other `$` — `$1`, `$<name>` among them — stays as written, which
/// is what JavaScript answers when there is no capture to refer to.
fn parts(template: &String) -> Vec<Part> {
    let t: Vec<u16> = (0..template.length()).map(|i| template.item(i)).collect();
    let mut parts = Vec::new();
    let mut literal = Vec::new();
    let mut i = 0;
    while i < t.len() {
        let reference = (t[i] == u16::from(b'$'))
            .then(|| t.get(i + 1).copied())
            .flatten()
            .and_then(|c| match u8::try_from(c) {
                Ok(b'$') => Some(None),
                Ok(b'&') => Some(Some(Part::Matched)),
                Ok(b'`') => Some(Some(Part::Before)),
                Ok(b'\'') => Some(Some(Part::After)),
                _ => None,
            });
        match reference {
            None => {
                literal.push(t[i]);
                i += 1;
                continue;
            }
            Some(None) => literal.push(u16::from(b'$')),
            Some(Some(part)) => {
                if !literal.is_empty() {
                    parts.push(Part::Literal(std::mem::take(&mut literal)));
                }
                parts.push(part);
            }
        }
        i += 2;
    }
    if !literal.is_empty() {
        parts.push(Part::Literal(literal));
    }
    parts
}

impl String {
    /// The receiver with the matches of `pattern` at `positions` replaced, in
    /// order, the rest kept. A replacement function is called once per match,
    /// in order, until it throws or there are no more matches. Read the
    /// receiver once and check the length limit before building the result.
    fn replace_at(
        &self,
        pattern: &String,
        positions: &[u32],
        replacement: &Replacement<'_>,
    ) -> String {
        let units: Vec<u16> = (0..self.length()).map(|i| self.item(i)).collect();
        let (template, answers): (&[Part], Vec<String>) = match replacement {
            Replacement::Template(parts) => (parts, Vec::new()),
            Replacement::Function(f) => {
                let answer = |p: u32| -> String {
                    f.call_args(Values::new(&[
                        pattern.0.view(),
                        Number::from(f64::from(p)).to_any().view(),
                        self.0.view(),
                    ]))
                    .to_string()
                };
                let answers: Vec<String> = positions.iter().map(|&p| answer(p)).collect();
                (&[Part::Answer], answers)
            }
        };
        let (units, answers, m) = (&units, &answers, pattern.length() as usize);
        let pieces = || {
            let ends = std::iter::once(0).chain(positions.iter().map(|&p| p as usize + m));
            positions
                .iter()
                .zip(ends.clone())
                .enumerate()
                .flat_map(move |(i, (&p, start))| {
                    let p = p as usize;
                    std::iter::once(Piece::Units(&units[start..p])).chain(template.iter().map(
                        move |part| match part {
                            Part::Literal(v) => Piece::Units(&v[..]),
                            Part::Matched => Piece::Units(&units[p..p + m]),
                            Part::Before => Piece::Units(&units[..p]),
                            Part::After => Piece::Units(&units[p + m..]),
                            Part::Answer => Piece::Answer(&answers[i]),
                        },
                    ))
                })
                .chain(std::iter::once(Piece::Units(
                    &units[ends.last().unwrap_or(0)..],
                )))
        };
        let len = pieces().fold(0u64, |n, piece| n.saturating_add(piece.length()));
        create(len, pieces().flat_map(Piece::units))
    }

    /// `String.prototype.replace(pattern, replacement)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.replace>): the first
    /// occurrence of `ToString(pattern)` replaced — an empty pattern matches
    /// at `0` — and the receiver itself when there is none.
    pub(crate) fn replace(&self, pattern: VAny<'_>, replacement: VAny<'_>) -> String {
        let pattern = pattern.as_text();
        let replacement = Replacement::new(replacement);
        let positions: Vec<u32> = self.find_from(&pattern, 0).into_iter().collect();
        self.replace_at(&pattern, &positions, &replacement)
    }

    /// `String.prototype.replaceAll(pattern, replacement)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.replaceall>): every
    /// non-overlapping occurrence, found left to right before any is
    /// replaced. An empty pattern matches at every position, both ends
    /// included, so `"ab".replaceAll("", "-")` is `"-a-b-"`.
    pub(crate) fn replace_all(&self, pattern: VAny<'_>, replacement: VAny<'_>) -> String {
        let pattern = pattern.as_text();
        let replacement = Replacement::new(replacement);
        let advance = pattern.length().max(1);
        let positions: Vec<u32> = std::iter::successors(self.find_from(&pattern, 0), |&p| {
            p.checked_add(advance)
                .and_then(|from| self.find_from(&pattern, from))
        })
        .collect();
        self.replace_at(&pattern, &positions, &replacement)
    }

    /// `String.prototype.split(separator, limit)`
    /// (<https://tc39.es/ecma262/#sec-string.prototype.split>): the pieces
    /// between occurrences of `ToString(separator)`, at most `limit` of them.
    /// `limit` is `ToUint32`, `2³² − 1` when `undefined`, and `0` answers
    /// `[]`; an `undefined` separator answers `[receiver]`; an empty one
    /// splits into code units, so a surrogate pair is two pieces.
    pub(crate) fn split(&self, separator: VAny<'_>, limit: VAny<'_>) -> Array {
        let limit = limit
            .defined()
            .map(VAny::to_number)
            .map_or(u32::MAX, Number::to_uint32);
        // `undefined` converts to `"undefined"` without a throw, so skipping
        // its conversion below changes nothing.
        let separator = separator.defined();
        if limit == 0 {
            // Converted for its throws alone: no piece is ever cut.
            if let Some(separator) = separator {
                separator.to_string_unused();
            }
            return [].to_array();
        }
        let Some(separator) = separator else {
            return [self.clone().to_any()].to_array();
        };
        let separator = separator.as_text();
        let len = self.length();
        let piece =
            |from: u32, to: u32| -> Any { (from..to).map(|i| self.item(i)).to_string().to_any() };
        if separator.length() == 0 {
            return (0..len.min(limit)).map(|i| piece(i, i + 1)).to_array();
        }
        if len == 0 {
            return [self.clone().to_any()].to_array();
        }
        let mut pieces = Vec::new();
        let mut start = 0;
        while let Some(j) = self.find_from(&separator, start) {
            pieces.push(piece(start, j));
            if pieces.len() as u32 == limit {
                return pieces.to_array();
            }
            start = j + separator.length();
        }
        pieces.push(piece(start, len));
        pieces.to_array()
    }
}

#[cfg(test)]
mod tests {
    use crate::vm::Function;
    use crate::vm::test::function::returns;
    use crate::vm::{Any, Array, String, ToAny, ToArray, error, test::assert_throws};

    fn s(v: &str) -> String {
        String::from_utf8(v)
    }
    fn a(v: &str) -> Any {
        String::from_utf8(v).into()
    }
    fn pieces(r: Array) -> Vec<Any> {
        r.into_iter().collect()
    }

    /// A limit of `0` never cuts a piece, so a function separator's text is
    /// never read: `"a".split(f, 0)` is `[]`, as in JavaScript. Any other
    /// limit reads it, and it is refused.
    #[test]
    fn split_reads_a_function_separator_only_to_cut() {
        let f = || returns(1.0.to_any());
        assert_eq!(
            pieces(s("a").split(f().view(), 0.0.to_any().view())),
            vec![]
        );
        assert_eq!(
            pieces(s("a").split([f()].to_array().to_any().view(), 0.0.to_any().view())),
            vec![]
        );
        assert_throws(
            || s("a").split(f().view(), Any::undefined().view()),
            error::function_text(),
        );
    }

    #[test]
    fn substitutions() {
        let sub = |t: &str| s("aXb").replace(a("X").view(), a(t).view());
        assert_eq!(sub("[$&]"), s("a[X]b"));
        assert_eq!(sub("$$"), s("a$b"));
        assert_eq!(sub("$`"), s("aab"));
        assert_eq!(sub("$'"), s("abb"));
        assert_eq!(sub("$1$<n>$"), s("a$1$<n>$b"));
        assert_eq!(sub("$$&"), s("a$&b"));
    }

    /// `"a".repeat(92681).replaceAll("", "$`")` inserts every prefix, just
    /// past `2³² − 1` code units: refused, counted without building it.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn too_long_is_refused_before_it_is_built() {
        let wide: String = s("a").repeat(92_681.0.to_any().view());
        assert_throws(
            || wide.replace_all(a("").view(), a("$`").view()),
            error::string_too_long(),
        );
    }

    /// A function answering the receiver itself for each of 2¹⁶ + 1 matches
    /// is past the limit too: the answers are one shared string, counted by
    /// length, not copied.
    #[test]
    #[cfg_attr(miri, ignore = "too slow under Miri")]
    fn too_long_answers_are_refused_before_they_are_copied() {
        let wide: String = s("a").repeat(65_536.0.to_any().view());
        let itself =
            Function::static_function(|_, args| args.item(2).to_any(), 0, [].to_array(), None)
                .to_any();
        assert_throws(
            || wide.replace_all(a("").view(), itself.view()),
            error::string_too_long(),
        );
    }

    #[test]
    fn replace() {
        assert_eq!(s("aXbX").replace(a("X").view(), a("-").view()), s("a-bX"));
        assert_eq!(s("ab").replace(a("").view(), a("-").view()), s("-ab"));
        assert_eq!(s("ab").replace(a("z").view(), a("-").view()), s("ab"));
        assert_eq!(
            s("aXbX").replace_all(a("X").view(), a("$&$&").view()),
            s("aXXbXX")
        );
        assert_eq!(s("ab").replace_all(a("").view(), a("-").view()), s("-a-b-"));
        assert_eq!(s("aaa").replace_all(a("aa").view(), a("b").view()), s("ba"));
        let position =
            Function::static_function(|_, args| args.item(1).to_any(), 0, [].to_array(), None)
                .to_any();
        assert_eq!(
            s("aXbX").replace_all(a("X").view(), position.view()),
            s("a1b3")
        );
    }

    #[test]
    fn split() {
        let u = Any::undefined;
        assert_eq!(
            pieces(s("a,b,,c").split(a(",").view(), u().view())),
            vec![a("a"), a("b"), a(""), a("c")]
        );
        assert_eq!(
            pieces(s("a,b").split(u().view(), u().view())),
            vec![a("a,b")]
        );
        assert_eq!(
            pieces(s("abc").split(a("").view(), u().view())),
            vec![a("a"), a("b"), a("c")]
        );
        assert_eq!(
            pieces(s("a,b,c").split(a(",").view(), 2.0.to_any().view())),
            vec![a("a"), a("b")]
        );
        assert_eq!(
            pieces(s("a,b").split(a(",").view(), 0.0.to_any().view())),
            vec![]
        );
        assert_eq!(pieces(s("").split(a(",").view(), u().view())), vec![a("")]);
        assert_eq!(pieces(s("").split(a("").view(), u().view())), vec![]);
        assert_eq!(
            pieces(s("a,").split(a(",").view(), u().view())),
            vec![a("a"), a("")]
        );
    }
}
