//! Writer for the SimCity 2000 `.sc2` container (IFF, big-endian).
//! Layout: https://github.com/dfloer/SC2k-docs (unofficial specification).

pub const EDGE: usize = 128;
pub const TILES: usize = EDGE * EDGE;

/// Decoded chunk sizes, in the order in which the game stores them.
const CHUNKS: [(&str, usize); 21] = [
    ("CNAM", 32), ("MISC", 4800), ("ALTM", 32768), ("XTER", TILES), ("XBLD", TILES), ("XZON", TILES),
    ("XUND", TILES), ("XTXT", TILES), ("XLAB", 6400), ("XMIC", 1200), ("XTHG", 480), ("XBIT", TILES),
    ("XTRF", 4096), ("XPLT", 4096), ("XVAL", 4096), ("XCRM", 4096), ("XPLC", 1024), ("XFIR", 1024),
    ("XPOP", 1024), ("XROG", 1024), ("XGRP", 3328),
];

/// The file index of a tile. `x` grows to the east and `y` to the south.
pub fn index(x: usize, y: usize) -> usize {
    x * EDGE + y
}

pub struct City {
    chunks: Vec<(&'static str, Vec<u8>)>,
}

impl City {
    pub fn new() -> Self {
        Self { chunks: CHUNKS.iter().map(|(id, size)| (*id, vec![0; *size])).collect() }
    }

    pub fn chunk(&mut self, id: &str) -> &mut Vec<u8> {
        &mut self.chunks.iter_mut().find(|(name, _)| *name == id).expect("known chunk").1
    }

    pub fn misc(&mut self, offset: usize, value: i32) {
        self.chunk("MISC")[offset..offset + 4].copy_from_slice(&value.to_be_bytes());
    }

    pub fn name(&mut self, name: &str) {
        let text: Vec<u8> = name.bytes().take(30).collect();
        let chunk = self.chunk("CNAM");
        chunk[0] = 0x1f;
        chunk[1..1 + text.len()].copy_from_slice(&text);
    }

    /// Label record: a length byte, up to 23 characters, and a terminator.
    pub fn label(&mut self, slot: usize, text: &str) {
        assert!(text.is_ascii() && text.len() <= 23, "label is too long: {text}");
        let record = &mut self.chunk("XLAB")[slot * 25..(slot + 1) * 25];
        record.fill(0);
        record[0] = text.len() as u8;
        record[1..1 + text.len()].copy_from_slice(text.as_bytes());
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut body = b"SCDH".to_vec();
        for (id, data) in &self.chunks {
            let stored = if matches!(*id, "CNAM" | "ALTM") { data.clone() } else { compress(data) };
            body.extend(id.as_bytes());
            body.extend((stored.len() as u32).to_be_bytes());
            body.extend(stored);
        }
        let mut file = b"FORM".to_vec();
        file.extend((body.len() as u32).to_be_bytes());
        file.extend(body);
        file
    }
}

/// The run-length coding of the game: 1..=127 copies that many bytes and
/// 129..=255 repeats the next byte `n - 127` times.
pub fn compress(data: &[u8]) -> Vec<u8> {
    let run = |at: usize| data[at..].iter().take(128).take_while(|b| **b == data[at]).count();
    let (mut out, mut at) = (Vec::new(), 0);
    while at < data.len() {
        let length = run(at);
        if length >= 2 {
            out.extend([(length + 127) as u8, data[at]]);
            at += length;
            continue;
        }
        let start = at;
        while at < data.len() && at - start < 127 && run(at) < 2 {
            at += 1;
        }
        out.push((at - start) as u8);
        out.extend(&data[start..at]);
    }
    out
}

#[cfg(test)]
pub fn expand(data: &[u8]) -> Vec<u8> {
    let (mut out, mut at) = (Vec::new(), 0);
    while at < data.len() {
        let code = data[at] as usize;
        if code < 128 {
            out.extend(&data[at + 1..at + 1 + code]);
            at += 1 + code;
        } else {
            out.extend(std::iter::repeat_n(data[at + 1], code - 127));
            at += 2;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compression_round_trips() {
        let mut seed = 7u32;
        for size in [0, 1, 2, 127, 128, 129, 255, 256, 5000] {
            for spread in [1, 2, 9, 250] {
                let data: Vec<u8> = (0..size)
                    .map(|_| {
                        seed = seed.wrapping_mul(1103515245).wrapping_add(12345);
                        ((seed >> 16) % spread) as u8
                    })
                    .collect();
                assert_eq!(expand(&compress(&data)), data);
            }
        }
    }

    #[test]
    fn file_length_matches_the_header() {
        let bytes = City::new().to_bytes();
        assert_eq!(u32::from_be_bytes(bytes[4..8].try_into().unwrap()) as usize, bytes.len() - 8);
    }
}
