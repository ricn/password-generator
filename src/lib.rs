//! Password batches for the native and browser entry points.
#![forbid(unsafe_code)]

use std::collections::HashSet;
use std::fmt;

pub const MAX_COUNT: u32 = 1_000_000;
pub const MAX_LENGTH: u32 = 256;
pub const MAX_ALPHABET_BYTES: usize = 16_384;

#[derive(Debug, PartialEq, Eq)]
pub enum GenerateError {
    Count,
    Length,
    AlphabetSize,
    AlphabetControl,
    AlphabetTooSmall,
    Randomness,
}

impl fmt::Display for GenerateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Count => write!(f, "Choose between 1 and {MAX_COUNT} passwords."),
            Self::Length => write!(f, "Choose a password length between 1 and {MAX_LENGTH}."),
            Self::AlphabetSize => write!(
                f,
                "Use at most {MAX_ALPHABET_BYTES} UTF-8 bytes in the character set."
            ),
            Self::AlphabetControl => {
                f.write_str("Remove line breaks and control characters from the character set.")
            }
            Self::AlphabetTooSmall => f.write_str("Enter at least two different characters."),
            Self::Randomness => {
                f.write_str("Secure randomness is unavailable. Try generating again.")
            }
        }
    }
}

impl std::error::Error for GenerateError {}

/// Returns one password per line, without a trailing newline. Length counts Unicode scalars.
pub fn generate(count: u32, length: u32, characters: &str) -> Result<String, GenerateError> {
    generate_with(count, length, characters, |bytes| {
        getrandom::fill(bytes).map_err(|_| GenerateError::Randomness)
    })
}

fn generate_with(
    count: u32,
    length: u32,
    characters: &str,
    mut fill: impl FnMut(&mut [u8]) -> Result<(), GenerateError>,
) -> Result<String, GenerateError> {
    if !(1..=MAX_COUNT).contains(&count) {
        return Err(GenerateError::Count);
    }
    if !(1..=MAX_LENGTH).contains(&length) {
        return Err(GenerateError::Length);
    }
    if characters.len() > MAX_ALPHABET_BYTES {
        return Err(GenerateError::AlphabetSize);
    }

    // Keep the first occurrence of each scalar so repetition cannot weight the distribution.
    let mut alphabet: Vec<char> = characters.chars().collect();
    let mut seen = HashSet::new();
    alphabet.retain(|c| seen.insert(*c));
    if alphabet
        .iter()
        .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
    {
        return Err(GenerateError::AlphabetControl);
    }
    if alphabet.len() < 2 {
        return Err(GenerateError::AlphabetTooSmall);
    }

    let size = alphabet.len() as u32;
    let domain = 1 << 16;
    let cutoff = domain - domain % size;
    let mut remaining = (count * length) as usize;
    let max_width = alphabet.iter().map(|c| c.len_utf8()).max().unwrap_or(1);
    let mut output = String::with_capacity(remaining * max_width + count as usize);
    let mut column = 0;
    let mut buffer = [0u8; 8192];

    while remaining > 0 {
        let bytes = (remaining * 2).min(buffer.len());
        fill(&mut buffer[..bytes])?;
        for pair in buffer[..bytes].as_chunks::<2>().0 {
            let sample = u16::from_le_bytes(*pair) as u32;
            // Only accept whole cycles of the alphabet. Every index has equal probability.
            if sample >= cutoff {
                continue;
            }
            output.push(alphabet[(sample % size) as usize]);
            remaining -= 1;
            column += 1;
            if column == length {
                output.push('\n');
                column = 0;
            }
        }
    }
    output.pop();
    Ok(output)
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = generateBatch)]
pub fn generate_batch(count: u32, length: u32, characters: &str) -> Result<String, String> {
    generate(count, length, characters).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boundaries_and_invalid_inputs() {
        for (count, length, alphabet, error) in [
            (0, 1, "ab", GenerateError::Count),
            (MAX_COUNT + 1, 1, "ab", GenerateError::Count),
            (1, 0, "ab", GenerateError::Length),
            (1, MAX_LENGTH + 1, "ab", GenerateError::Length),
            (1, 2, "", GenerateError::AlphabetTooSmall),
            (1, 2, "aaaa", GenerateError::AlphabetTooSmall),
            (1, 2, "ab\t", GenerateError::AlphabetControl),
            (1, 2, "ab\n", GenerateError::AlphabetControl),
            (1, 2, "ab\u{2028}", GenerateError::AlphabetControl),
            (1, 2, "ab\u{7f}", GenerateError::AlphabetControl),
        ] {
            assert_eq!(generate(count, length, alphabet), Err(error));
        }
        assert_eq!(
            generate(1, 1, &"a".repeat(MAX_ALPHABET_BYTES + 1)),
            Err(GenerateError::AlphabetSize)
        );
        assert_eq!(generate(1, 1, "ab").unwrap().len(), 1);
        assert_eq!(
            generate(1, MAX_LENGTH, "ab").unwrap().len(),
            MAX_LENGTH as usize
        );
        assert_eq!(
            generate(MAX_COUNT, 1, "ab").unwrap().lines().count(),
            MAX_COUNT as usize
        );
    }

    #[test]
    fn rejects_incomplete_cycle_and_deduplicates_unicode() {
        // For a three-character alphabet 65535 must be discarded. 65534 is valid.
        let mut samples = [65535u16, 65534, 0, 1, 2].into_iter();
        let batch = generate_with(2, 2, "a🔑éa🔑", |bytes| {
            for pair in bytes.as_chunks_mut::<2>().0 {
                pair.copy_from_slice(&samples.next().unwrap().to_le_bytes());
            }
            Ok(())
        })
        .unwrap();
        assert_eq!(batch, "éa\n🔑é");
        assert_eq!(samples.next(), None);
    }

    #[test]
    fn entire_accepted_domain_has_equal_frequencies() {
        let mut next = 0u16;
        let batch = generate_with(4369, 15, "abcde", |bytes| {
            for pair in bytes.as_chunks_mut::<2>().0 {
                pair.copy_from_slice(&next.to_le_bytes());
                next = next.wrapping_add(1);
            }
            Ok(())
        })
        .unwrap();
        for ch in 'a'..='e' {
            assert_eq!(batch.chars().filter(|&c| c == ch).count(), 65535 / 5);
        }
    }

    #[test]
    fn samples_beyond_byte_sized_alphabets() {
        let alphabet: String = (0x4e00..0x4e00 + 1000).filter_map(char::from_u32).collect();
        let batch = generate_with(1, 1, &alphabet, |bytes| {
            bytes.copy_from_slice(&999u16.to_le_bytes());
            Ok(())
        })
        .unwrap();
        assert_eq!(batch.chars().next(), alphabet.chars().last());
    }

    #[test]
    fn random_source_failure_discards_partial_output() {
        let mut calls = 0;
        let batch = generate_with(100, 100, "ab", |bytes| {
            calls += 1;
            if calls == 2 {
                return Err(GenerateError::Randomness);
            }
            bytes.fill(0);
            Ok(())
        });
        assert_eq!(calls, 2);
        assert_eq!(batch, Err(GenerateError::Randomness));
    }

    #[test]
    fn real_entropy_produces_requested_unicode_shape() {
        let alphabet = "aé界🦀";
        let batch = generate(100, 137, alphabet).unwrap();
        assert!(!batch.ends_with('\n'));
        assert_eq!(batch.lines().count(), 100);
        for line in batch.lines() {
            assert_eq!(line.chars().count(), 137);
            assert!(line.chars().all(|ch| alphabet.contains(ch)));
        }
    }
}
