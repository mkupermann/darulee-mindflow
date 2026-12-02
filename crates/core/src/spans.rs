//! Rich-text runs within a node's text. Spans are stored as non-overlapping,
//! sorted ranges with non-empty styles; these helpers keep that normal form.
//! Topic texts are short, so working per character is simple and fast enough.

use crate::style::{SpanStyle, TextSpan};

pub fn char_len(text: &str) -> u32 {
    text.chars().count() as u32
}

/// Style of every character.
fn per_char(spans: &[TextSpan], len: u32) -> Vec<SpanStyle> {
    let mut out = vec![SpanStyle::default(); len as usize];
    for s in spans {
        for c in out
            .iter_mut()
            .take(s.end.min(len) as usize)
            .skip(s.start as usize)
        {
            *c = c.merged(&s.style);
        }
    }
    out
}

fn compress(chars: &[SpanStyle]) -> Vec<TextSpan> {
    let mut out: Vec<TextSpan> = Vec::new();
    for (i, style) in chars.iter().enumerate() {
        let i = i as u32;
        match out.last_mut() {
            Some(last) if last.end == i && last.style == *style => last.end = i + 1,
            _ if style.is_empty() => {}
            _ => out.push(TextSpan {
                start: i,
                end: i + 1,
                style: style.clone(),
            }),
        }
    }
    out
}

/// Sorted, non-overlapping, merged, clamped to `len`, without empty spans.
pub fn normalize(spans: &[TextSpan], len: u32) -> Vec<TextSpan> {
    compress(&per_char(spans, len))
}

pub fn is_normal(spans: &[TextSpan], len: u32) -> bool {
    normalize(spans, len) == spans
}

/// Applies `patch` to characters `start..end`.
pub fn format_range(
    spans: &[TextSpan],
    len: u32,
    start: u32,
    end: u32,
    patch: &SpanStyle,
) -> Vec<TextSpan> {
    let mut chars = per_char(spans, len);
    for c in chars
        .iter_mut()
        .take(end.min(len) as usize)
        .skip(start as usize)
    {
        *c = c.merged(patch);
    }
    compress(&chars)
}

/// Moves spans along when the text changes from `old` to `new`. Unchanged
/// leading and trailing characters keep their formatting; inserted characters
/// take the formatting of the character before them, as in common editors.
pub fn remap(spans: &[TextSpan], old: &str, new: &str) -> Vec<TextSpan> {
    let old_chars: Vec<char> = old.chars().collect();
    let new_chars: Vec<char> = new.chars().collect();
    let styles = per_char(spans, old_chars.len() as u32);

    let prefix = old_chars
        .iter()
        .zip(&new_chars)
        .take_while(|(a, b)| a == b)
        .count();
    let max_suffix = old_chars.len().min(new_chars.len()) - prefix;
    let suffix = old_chars
        .iter()
        .rev()
        .zip(new_chars.iter().rev())
        .take(max_suffix)
        .take_while(|(a, b)| a == b)
        .count();

    let inserted = new_chars.len() - prefix - suffix;
    let inherit = if prefix > 0 {
        styles[prefix - 1].clone()
    } else {
        styles
            .get(old_chars.len() - suffix)
            .cloned()
            .unwrap_or_default()
    };

    let mut out = Vec::with_capacity(new_chars.len());
    out.extend_from_slice(&styles[..prefix]);
    out.extend(std::iter::repeat_n(inherit, inserted));
    out.extend_from_slice(&styles[old_chars.len() - suffix..]);
    compress(&out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bold() -> SpanStyle {
        SpanStyle {
            bold: Some(true),
            ..SpanStyle::default()
        }
    }

    fn span(start: u32, end: u32, style: SpanStyle) -> TextSpan {
        TextSpan { start, end, style }
    }

    #[test]
    fn format_and_merge() {
        let s = format_range(&[], 10, 2, 5, &bold());
        assert_eq!(s, vec![span(2, 5, bold())]);
        let s = format_range(&s, 10, 5, 7, &bold());
        assert_eq!(s, vec![span(2, 7, bold())], "adjacent equal spans merge");
        let unbold = SpanStyle {
            bold: Some(false),
            ..SpanStyle::default()
        };
        let s = format_range(&s, 10, 3, 4, &unbold);
        assert_eq!(s.len(), 3);
    }

    #[test]
    fn normalizes_overlaps_and_clamps() {
        let s = normalize(&[span(4, 20, bold()), span(0, 6, bold())], 8);
        assert_eq!(s, vec![span(0, 8, bold())]);
        assert!(normalize(&[span(2, 2, bold()), span(1, 3, SpanStyle::default())], 5).is_empty());
    }

    #[test]
    fn remap_follows_edits() {
        // "Hallo Welt" with "Welt" bold.
        let s = vec![span(6, 10, bold())];
        assert_eq!(
            remap(&s, "Hallo Welt", "Hallo schöne Welt"),
            vec![span(13, 17, bold())]
        );
        assert_eq!(
            remap(&s, "Hallo Welt", "Hallo Weltall"),
            vec![span(6, 13, bold())],
            "typing at the end of a bold word stays bold"
        );
        assert_eq!(remap(&s, "Hallo Welt", "Welt"), vec![span(0, 4, bold())]);
        assert!(remap(&s, "Hallo Welt", "Hallo ").is_empty());
        assert_eq!(remap(&s, "Hallo Welt", "Hallo Welt"), s);
    }

    #[test]
    fn counts_characters_not_bytes() {
        let s = vec![span(1, 2, bold())];
        assert_eq!(remap(&s, "äb", "😀äb"), vec![span(2, 3, bold())]);
        assert_eq!(char_len("😀ä"), 2);
    }
}
