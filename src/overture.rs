//! The map of the world from Overture Maps: a few large files on a public store, of which only the
//! small pieces around a place are read. Nobody has to compute an answer, so nobody refuses one.
//!
//! The files are PMTiles archives with vector tiles. Most of the data is OpenStreetMap; the elements
//! get back the tags that the rest of the app knows.
use crate::osm::{Element, Geo, Kind};
#[cfg(not(target_arch = "wasm32"))]
use crate::osm::curl;
use serde_json::Value;
use std::collections::HashMap;
use std::io::Read;
use std::path::Path;
#[cfg(not(target_arch = "wasm32"))]
use std::sync::Mutex;

const STORE: &str = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com";
/// Tiles are squares of this many units.
const EXTENT: i64 = 4096;

type Wanted<'a> = &'a (dyn Fn() -> bool + Sync);

// ------------------------------------------------------------------- the archive

fn varint(b: &[u8], at: &mut usize) -> u64 {
    let (mut value, mut shift) = (0u64, 0);
    while let Some(byte) = b.get(*at) {
        *at += 1;
        value |= ((byte & 127) as u64) << shift;
        shift += 7;
        if byte & 128 == 0 || shift > 63 {
            break;
        }
    }
    value
}

fn unzip(body: &[u8]) -> Result<Vec<u8>, String> {
    if !body.starts_with(&[0x1f, 0x8b]) {
        return Ok(body.to_vec());
    }
    let mut out = Vec::new();
    flate2::read::MultiGzDecoder::new(body).read_to_end(&mut out).map_err(|e| format!("a piece of the map is broken: {e}"))?;
    Ok(out)
}

/// The number of a tile in the archive: zoom levels one after the other, each along a Hilbert curve.
fn tile_id(z: u32, x: u32, y: u32) -> u64 {
    let base = ((1u64 << (2 * z)) - 1) / 3;
    let (mut x, mut y, mut d) = (x as u64, y as u64, 0u64);
    let mut s = (1u64 << z) / 2;
    while s > 0 {
        let (rx, ry) = ((x & s > 0) as u64, (y & s > 0) as u64);
        d += s * s * ((3 * rx) ^ ry);
        if ry == 0 {
            if rx == 1 {
                (x, y) = ((s - 1).wrapping_sub(x), (s - 1).wrapping_sub(y));
            }
            (x, y) = (y, x);
        }
        s /= 2;
        // only the lower bits matter from here on
        let mask = if s > 0 { 2 * s - 1 } else { 0 };
        (x, y) = (x & mask, y & mask);
    }
    base + d
}

/// One entry of a directory: first tile, how many tiles (0 for another directory), place in the file.
#[derive(Clone, Copy)]
struct Entry {
    id: u64,
    run: u64,
    offset: u64,
    length: u64,
}

fn directory(raw: &[u8]) -> Result<Vec<Entry>, String> {
    let (b, mut at) = (unzip(raw)?, 0);
    let count = (varint(&b, &mut at) as usize).min(b.len());
    let mut list = vec![Entry { id: 0, run: 0, offset: 0, length: 0 }; count];
    let mut id = 0;
    for e in &mut list {
        id += varint(&b, &mut at);
        e.id = id;
    }
    list.iter_mut().for_each(|e| e.run = varint(&b, &mut at));
    list.iter_mut().for_each(|e| e.length = varint(&b, &mut at));
    for i in 0..count {
        let v = varint(&b, &mut at);
        list[i].offset = if v == 0 && i > 0 { list[i - 1].offset + list[i - 1].length } else { v.saturating_sub(1) };
    }
    Ok(list)
}

/// Data that stays on the disk. In a browser the page keeps it.
fn piece(file: &Path, url: &str, from: u64, length: u64) -> Result<Vec<u8>, String> {
    #[cfg(target_arch = "wasm32")]
    {
        let _ = file;
        crate::web::get(url, Some((from, from + length - 1)))
    }
    #[cfg(not(target_arch = "wasm32"))]
    std::fs::read(file).or_else(|_| curl(&["-m", "30", "--retry", "2", "-r", &format!("{from}-{}", from + length - 1), url]).inspect(|b| keep(file, b)))
}

/// Two jobs at the same time, where there are threads.
fn both<A: Send, B: Send>(a: impl FnOnce() -> A + Send, b: impl FnOnce() -> B + Send) -> (A, B) {
    #[cfg(target_arch = "wasm32")]
    return (a(), b());
    #[cfg(not(target_arch = "wasm32"))]
    std::thread::scope(|s| {
        let b = s.spawn(b);
        (a(), b.join().expect("a thread stopped"))
    })
}

fn newest(list: &[u8]) -> Result<String, String> {
    let list = String::from_utf8_lossy(list);
    let newest = list.split("<Prefix>tiles/").skip(1).filter_map(|p| p.split('/').next()).filter(|p| p.starts_with("20") && p.len() < 20).max();
    Ok(newest.ok_or("no release of the world map")?.to_string())
}

/// The newest release. Old ones disappear after two months.
#[cfg(target_arch = "wasm32")]
fn release(_: &Path) -> Result<String, String> {
    newest(&crate::web::get(&format!("{STORE}/?list-type=2&prefix=tiles/&delimiter=/"), None)?)
}

/// Keep a file on the disk. It appears whole or not at all.
#[cfg(not(target_arch = "wasm32"))]
fn keep(file: &Path, body: &[u8]) {
    let part = file.with_extension(format!("{:?}.part", std::thread::current().id()).replace(['(', ')'], ""));
    let _ = std::fs::write(&part, body).and_then(|_| std::fs::rename(&part, file));
}

/// The newest release. Old ones disappear after two months.
#[cfg(not(target_arch = "wasm32"))]
fn release(cache: &Path) -> Result<String, String> {
    static ASK: Mutex<()> = Mutex::new(());
    let _one = ASK.lock().unwrap_or_else(|e| e.into_inner());
    let file = cache.join("overture_release.txt");
    let young = std::fs::metadata(&file).and_then(|m| m.modified()).is_ok_and(|m| m.elapsed().is_ok_and(|a| a.as_secs() < 86_400));
    if !young {
        let list = curl(&["-m", "20", &format!("{STORE}/?list-type=2&prefix=tiles/&delimiter=/")])?;
        keep(&file, newest(&list)?.as_bytes());
    }
    std::fs::read_to_string(&file).map_err(|e| e.to_string())
}

struct Archive {
    url: String,
    /// Where it lies on the disk, with the release and the theme in the name.
    name: String,
    root: Vec<Entry>,
    leaves: u64,
    data: u64,
    zoom: u32,
}

impl Archive {
    fn open(theme: &str, cache: &Path) -> Result<Self, String> {
        let release = release(cache)?;
        let (url, name) = (format!("{STORE}/tiles/{release}/{theme}.pmtiles"), format!("ov_{release}_{theme}"));
        let file = cache.join(format!("{name}_head.bin"));
        let head = piece(&file, &url, 0, 16384)?;
        let number = |at: usize| u64::from_le_bytes(head[at..at + 8].try_into().unwrap());
        if head.len() < 127 || !head.starts_with(b"PMTiles\x03") {
            let _ = std::fs::remove_file(&file);
            return Err("this is no map archive".into());
        }
        let (at, length) = (number(8) as usize, number(16) as usize);
        let root = directory(head.get(at..at + length).ok_or("the map archive is cut")?)?;
        Ok(Self { url, name, root, leaves: number(40), data: number(56), zoom: head[101] as u32 })
    }

    #[cfg(not(target_arch = "wasm32"))]
    fn read(&self, offset: u64, length: u64) -> Result<Vec<u8>, String> {
        let body = curl(&["-m", "90", "--retry", "2", "-r", &format!("{offset}-{}", offset + length - 1), &self.url])?;
        if body.len() as u64 == length { Ok(body) } else { Err("a piece of the map is cut".into()) }
    }

    /// Where a tile lies in the data. `known` holds the directories that were read already.
    fn find(&self, id: u64, cache: &Path, known: &mut HashMap<u64, Vec<Entry>>) -> Result<Option<(u64, u64)>, String> {
        let pick = |list: &[Entry]| list[..list.partition_point(|e| e.id <= id)].last().copied();
        let mut entry = pick(&self.root);
        for _ in 0..4 {
            let Some(e) = entry else { return Ok(None) };
            if e.run > 0 {
                return Ok((id < e.id + e.run).then_some((self.data + e.offset, e.length)));
            }
            if let std::collections::hash_map::Entry::Vacant(slot) = known.entry(e.offset) {
                let file = cache.join(format!("{}_{}.bin", self.name, e.offset));
                let raw = piece(&file, &self.url, self.leaves + e.offset, e.length)?;
                slot.insert(directory(&raw)?);
            }
            entry = pick(&known[&e.offset]);
        }
        Err("the map archive has too many levels".into())
    }
}

/// Tiles that lie close to each other come in one request.
fn grouped(mut places: Vec<(u64, u64, u32, u32)>) -> Vec<Vec<(u64, u64, u32, u32)>> {
    places.sort();
    let mut groups: Vec<Vec<(u64, u64, u32, u32)>> = Vec::new();
    for p in places {
        match groups.last_mut() {
            Some(g) if p.0 <= g[g.len() - 1].0 + g[g.len() - 1].1 + 60_000 && p.0 + p.1 - g[0].0 < 3_000_000 => g.push(p),
            _ => groups.push(vec![p]),
        }
    }
    groups
}

/// The deepest zoom level of a theme, which holds everything, and its tiles in an area.
fn grid(theme: &str, bounds: &Bounds) -> (u32, Vec<(u32, u32)>) {
    let zoom = match theme {
        "base" => 13,
        "divisions" => 12,
        _ => 14,
    };
    let (a, b) = (world((bounds.north, bounds.west), zoom), world((bounds.south, bounds.east), zoom));
    (zoom, ((a.1 / EXTENT)..=(b.1 / EXTENT)).flat_map(|y| ((a.0 / EXTENT)..=(b.0 / EXTENT)).map(move |x| (x, y)))
        // the map is a square that may stand at any angle, so nobody needs the corners
        .filter(|&(x, y)| {
            let far = |tile: i64, low: i64, high: i64| {
                let (middle, half) = ((low + high) as f64 / 2.0, (high - low) as f64 / 2.0);
                (middle - middle.clamp((tile * EXTENT) as f64, ((tile + 1) * EXTENT) as f64)) / half.max(1.0)
            };
            far(x, a.0, b.0).hypot(far(y, a.1, b.1)) <= 1.0
        })
        .map(|(x, y)| (x as u32, y as u32))
        .collect())
}

/// The tiles of a theme around a point: column, row, content.
#[cfg(target_arch = "wasm32")]
fn tiles(theme: &str, bounds: &Bounds, cache: &Path, _: Wanted) -> Result<(u32, Vec<(i64, i64, Vec<u8>)>), String> {
    let (zoom, list) = grid(theme, bounds);
    let archive = Archive::open(theme, cache)?;
    if archive.zoom != zoom {
        return Err(format!("the world map has another zoom now: {theme} {}", archive.zoom));
    }
    // go through everything, so that all wishes for data come together
    let (mut known, mut places, mut waits, mut out) = (HashMap::new(), Vec::new(), false, Vec::new());
    for (x, y) in list {
        match archive.find(tile_id(zoom, x, y), cache, &mut known) {
            Ok(Some((offset, length))) => places.push((offset, length, x, y)),
            Ok(None) => {}
            Err(e) if e == crate::web::NEED => waits = true,
            Err(e) => return Err(e),
        }
    }
    if waits {
        return Err(crate::web::NEED.into());
    }
    for group in grouped(places) {
        let from = group[0].0;
        let end = group.iter().map(|p| p.0 + p.1).max().unwrap_or(from);
        match crate::web::get(&archive.url, Some((from, end - 1))) {
            Ok(body) if waits => drop(body),
            Ok(body) => {
                for (o, l, x, y) in group {
                    out.push((x as i64, y as i64, unzip(body.get((o - from) as usize..(o - from + l) as usize).ok_or("a piece of the map is cut")?)?));
                }
            }
            Err(e) if e == crate::web::NEED => waits = true,
            Err(e) => return Err(e),
        }
    }
    if waits { Err(crate::web::NEED.into()) } else { Ok((zoom, out)) }
}

/// The tiles of a theme around a point: column, row, content.
#[cfg(not(target_arch = "wasm32"))]
fn tiles(theme: &str, bounds: &Bounds, cache: &Path, wanted: Wanted) -> Result<(u32, Vec<(i64, i64, Vec<u8>)>), String> {
    std::fs::create_dir_all(cache).map_err(|e| format!("cannot create {}: {e}", cache.display()))?;
    let (zoom, list) = grid(theme, bounds);
    let file = |x: u32, y: u32| cache.join(format!("ov_{theme}_{zoom}_{x}_{y}.mvt"));
    let missing: Vec<(u32, u32)> = list.iter().copied().filter(|&(x, y)| !file(x, y).exists()).collect();
    if !missing.is_empty() {
        let archive = Archive::open(theme, cache)?;
        if archive.zoom != zoom {
            return Err(format!("the world map has another zoom now: {theme} {}", archive.zoom));
        }
        let mut known = HashMap::new();
        let mut places = Vec::new();
        for (x, y) in missing {
            match archive.find(tile_id(zoom, x, y), cache, &mut known)? {
                Some((offset, length)) => places.push((offset, length, x, y)),
                None => keep(&file(x, y), b""),
            }
        }
        let queue = Mutex::new(grouped(places));
        let problem = Mutex::new(None);
        std::thread::scope(|s| {
            for _ in 0..6 {
                s.spawn(|| {
                    while wanted() && problem.lock().unwrap().is_none() {
                        let Some(group) = queue.lock().unwrap().pop() else { break };
                        let from = group[0].0;
                        let end = group.iter().map(|p| p.0 + p.1).max().unwrap_or(from);
                        match archive.read(from, end - from) {
                            Ok(body) => group.iter().for_each(|&(o, l, x, y)| keep(&file(x, y), &body[(o - from) as usize..(o - from + l) as usize])),
                            Err(e) => *problem.lock().unwrap() = Some(e),
                        }
                    }
                });
            }
        });
        if !wanted() {
            return Err("another place is open now".into());
        }
        if let Some(e) = problem.into_inner().unwrap() {
            return Err(e);
        }
    }
    let read = |(x, y): (u32, u32)| Ok((x as i64, y as i64, unzip(&std::fs::read(file(x, y)).map_err(|e| e.to_string())?)?));
    Ok((zoom, list.into_iter().map(read).collect::<Result<_, String>>()?))
}

// ------------------------------------------------------------------- vector tiles

struct Bounds {
    south: f64,
    west: f64,
    north: f64,
    east: f64,
}

/// A place on the world map of a zoom level, in tile units.
fn world((lat, lon): Geo, zoom: u32) -> (i64, i64) {
    let size = (1u64 << zoom) as f64 * EXTENT as f64;
    let y = (1.0 - lat.to_radians().tan().asinh() / std::f64::consts::PI) / 2.0;
    (((lon + 180.0) / 360.0 * size) as i64, (y * size) as i64)
}

fn geo((x, y): (i64, i64), zoom: u32) -> Geo {
    let size = (1u64 << zoom) as f64 * EXTENT as f64;
    ((std::f64::consts::PI * (1.0 - 2.0 * y as f64 / size)).sinh().atan().to_degrees(), x as f64 / size * 360.0 - 180.0)
}

type Line = Vec<(i64, i64)>;

#[derive(Clone, Copy, PartialEq)]
enum Shape {
    Point,
    Line,
    Area,
}

struct Feature {
    layer: String,
    tags: HashMap<String, Value>,
    shape: Shape,
    /// In units inside the tile.
    lines: Vec<Line>,
}

/// The fields of a protobuf message: number, number value, bytes value.
fn fields(b: &[u8]) -> impl Iterator<Item = (u64, u64, &[u8])> {
    let mut at = 0;
    std::iter::from_fn(move || {
        if at >= b.len() {
            return None;
        }
        let key = varint(b, &mut at);
        let mut take = |n: usize| {
            let from = at.min(b.len());
            at = at.saturating_add(n).min(b.len());
            &b[from..at]
        };
        Some(match key & 7 {
            0 => (key >> 3, varint(b, &mut at), &b[..0]),
            1 => (key >> 3, 0, take(8)),
            5 => (key >> 3, 0, take(4)),
            _ => {
                let n = varint(b, &mut at) as usize;
                let from = at.min(b.len());
                at = at.saturating_add(n).min(b.len());
                (key >> 3, 0, &b[from..at])
            }
        })
    })
}

fn numbers(b: &[u8]) -> Vec<u64> {
    let (mut at, mut out) = (0, Vec::new());
    while at < b.len() {
        out.push(varint(b, &mut at));
    }
    out
}

fn value(b: &[u8]) -> Value {
    for (field, number, bytes) in fields(b) {
        return match field {
            1 => String::from_utf8_lossy(bytes).into_owned().into(),
            2 => bytes.try_into().map_or(Value::Null, |b| (f32::from_le_bytes(b) as f64).into()),
            3 => bytes.try_into().map_or(Value::Null, |b| f64::from_le_bytes(b).into()),
            4 => (number as i64).into(),
            5 => number.into(),
            6 => ((number >> 1) as i64 ^ -((number & 1) as i64)).into(),
            _ => (number != 0).into(),
        };
    }
    Value::Null
}

/// The features of the layers that `wish` asks for, with the tags in `want`.
fn decode(tile: &[u8], wish: &[&str], want: &[&str]) -> Vec<Feature> {
    let mut out = Vec::new();
    for (_, _, layer) in fields(tile).filter(|f| f.0 == 3) {
        let name = fields(layer).find(|f| f.0 == 1).map(|f| String::from_utf8_lossy(f.2).into_owned()).unwrap_or_default();
        if !wish.contains(&name.as_str()) {
            continue;
        }
        let keys: Vec<&str> = fields(layer).filter(|f| f.0 == 3).map(|f| std::str::from_utf8(f.2).unwrap_or("")).collect();
        let values: Vec<&[u8]> = fields(layer).filter(|f| f.0 == 4).map(|f| f.2).collect();
        let extent = fields(layer).find(|f| f.0 == 5).map_or(EXTENT, |f| f.1 as i64).max(1);
        for (_, _, feature) in fields(layer).filter(|f| f.0 == 2) {
            let (mut tags, mut shape, mut lines) = (HashMap::new(), Shape::Point, Vec::new());
            for (field, number, bytes) in fields(feature) {
                match field {
                    2 => {
                        for pair in numbers(bytes).chunks_exact(2) {
                            if let (Some(key), Some(v)) = (keys.get(pair[0] as usize).filter(|k| want.contains(k)), values.get(pair[1] as usize)) {
                                tags.insert(key.to_string(), value(v));
                            }
                        }
                    }
                    3 => shape = [Shape::Point, Shape::Point, Shape::Line, Shape::Area][(number as usize).min(3)],
                    4 => lines = geometry(&numbers(bytes)),
                    _ => {}
                }
            }
            if extent != EXTENT {
                lines.iter_mut().flatten().for_each(|p: &mut (i64, i64)| *p = (p.0 * EXTENT / extent, p.1 * EXTENT / extent));
            }
            out.push(Feature { layer: name.clone(), tags, shape, lines });
        }
    }
    out
}

fn geometry(code: &[u64]) -> Vec<Line> {
    let (mut lines, mut at, mut p): (Vec<Line>, usize, (i64, i64)) = (Vec::new(), 0, (0, 0));
    while at < code.len() {
        let (command, count) = (code[at] & 7, code[at] >> 3);
        at += 1;
        if command == 7 {
            if let Some(l) = lines.last_mut() {
                let first = l[0];
                l.push(first);
            }
            continue;
        }
        for _ in 0..count {
            let Some(d) = code.get(at..at + 2) else { return lines };
            at += 2;
            let step = |v: u64| (v >> 1) as i64 ^ -((v & 1) as i64);
            p = (p.0 + step(d[0]), p.1 + step(d[1]));
            match (command, lines.last_mut()) {
                (2, Some(l)) => l.push(p),
                _ => lines.push(vec![p]),
            }
        }
    }
    lines
}

/// The part of a ring inside the tile. Cut edges run along the border.
fn cut_ring(ring: &[(i64, i64)]) -> Line {
    let mut ring: Vec<(f64, f64)> = ring[..ring.len() - 1].iter().map(|p| (p.0 as f64, p.1 as f64)).collect();
    let e = EXTENT as f64;
    // inside means: this number is not negative
    let sides: [fn((f64, f64), f64) -> f64; 4] = [|p, _| p.0, |p, e| e - p.0, |p, _| p.1, |p, e| e - p.1];
    for side in sides {
        let mut next = Vec::with_capacity(ring.len() + 4);
        for (i, &b) in ring.iter().enumerate() {
            let a = ring[(i + ring.len() - 1) % ring.len()];
            let (da, db) = (side(a, e), side(b, e));
            if (da < 0.0) != (db < 0.0) {
                let t = da / (da - db);
                next.push((a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t));
            }
            if db >= 0.0 {
                next.push(b);
            }
        }
        ring = next;
    }
    let mut out: Line = ring.iter().map(|p| (p.0.round() as i64, p.1.round() as i64)).collect();
    out.dedup();
    if let Some(first) = out.first().copied() {
        out.push(first);
    }
    if out.len() < 4 { Vec::new() } else { out }
}

/// The parts of a line inside the tile.
fn cut_line(line: &[(i64, i64)]) -> Vec<Line> {
    let mut out: Vec<Line> = Vec::new();
    let e = EXTENT as f64;
    for pair in line.windows(2) {
        let (a, b) = ((pair[0].0 as f64, pair[0].1 as f64), (pair[1].0 as f64, pair[1].1 as f64));
        let (mut from, mut to) = (0.0f64, 1.0f64);
        for (p, d) in [(a.0, b.0 - a.0), (a.1, b.1 - a.1)] {
            if d == 0.0 {
                if !(0.0..=e).contains(&p) {
                    to = -1.0;
                }
                continue;
            }
            let (s, t) = (-p / d, (e - p) / d);
            from = from.max(s.min(t));
            to = to.min(s.max(t));
        }
        if from >= to {
            continue;
        }
        let at = |t: f64| ((a.0 + (b.0 - a.0) * t).round() as i64, (a.1 + (b.1 - a.1) * t).round() as i64);
        let (p, q) = (at(from), at(to));
        match out.last_mut() {
            Some(l) if l.last() == Some(&p) => l.push(q),
            _ => out.push(vec![p, q]),
        }
    }
    out
}

/// Join pieces of one line that tiles have cut. They keep their direction.
fn stitch(mut pieces: Vec<Line>) -> Vec<Line> {
    let close = |a: (i64, i64), b: (i64, i64)| (a.0 - b.0).abs() <= 2 && (a.1 - b.1).abs() <= 2;
    let mut out: Vec<Line> = Vec::new();
    while let Some(mut line) = pieces.pop() {
        loop {
            if let Some(i) = pieces.iter().position(|p| close(p[0], line[line.len() - 1])) {
                line.extend(&pieces.swap_remove(i)[1..]);
            } else if let Some(i) = pieces.iter().position(|p| close(p[p.len() - 1], line[0])) {
                let mut p = pieces.swap_remove(i);
                p.extend(&line[1..]);
                line = p;
            } else {
                break;
            }
        }
        out.push(line);
    }
    out
}

/// A feature put together from all its tiles, in units of the world.
struct Whole {
    layer: String,
    tags: HashMap<String, Value>,
    shape: Shape,
    lines: Vec<Line>,
}

fn gather(theme: &str, layers: &[&str], want: &[&str], bounds: &Bounds, cache: &Path, wanted: Wanted) -> Result<(u32, Vec<Whole>), String> {
    let (zoom, tiles) = tiles(theme, bounds, cache, wanted)?;
    let want: Vec<&str> = want.iter().copied().chain(["id"]).collect();
    let (low, high) = (world((bounds.north, bounds.west), zoom), world((bounds.south, bounds.east), zoom));
    let near = |lines: &[Line]| {
        let points = || lines.iter().flatten();
        points().any(|p| p.0 >= low.0 && p.0 <= high.0) && points().any(|p| p.1 >= low.1 && p.1 <= high.1)
            || points().map(|p| p.0).min() <= Some(low.0) && points().map(|p| p.0).max() >= Some(high.0)
            || points().map(|p| p.1).min() <= Some(low.1) && points().map(|p| p.1).max() >= Some(high.1)
    };
    // the pieces of each feature, and whether one of them is all of it
    let mut found: HashMap<String, (Whole, bool)> = HashMap::new();
    let mut order = Vec::new();
    for (x, y, tile) in &tiles {
        let shift = |l: Line| -> Line { l.into_iter().map(|p| (p.0 + x * EXTENT, p.1 + y * EXTENT)).collect() };
        for f in decode(tile, layers, &want) {
            let id = format!("{}{}", f.layer, f.tags.get("id").and_then(Value::as_str).unwrap_or_default());
            let inside = |m: i64| f.lines.iter().flatten().all(|p| p.0 > -m && p.1 > -m && p.0 < EXTENT + m && p.1 < EXTENT + m);
            let (lines, whole): (Vec<Line>, bool) = match f.shape {
                Shape::Point => (f.lines.into_iter().filter(|l| (0..EXTENT).contains(&l[0].0) && (0..EXTENT).contains(&l[0].1)).collect(), true),
                Shape::Line => (f.lines.iter().flat_map(|l| cut_line(l)).collect(), false),
                // tiles overlap by 64 units, so a feature that stays off the edge of its tile is complete
                Shape::Area if inside(62) => (f.lines, true),
                Shape::Area => (f.lines.iter().filter(|r| r.len() > 3).map(|r| cut_ring(r)).filter(|r| !r.is_empty()).collect(), false),
            };
            if lines.is_empty() {
                continue;
            }
            let lines: Vec<Line> = lines.into_iter().map(shift).collect();
            match found.get_mut(&id) {
                None => {
                    order.push(id.clone());
                    found.insert(id, (Whole { layer: f.layer, tags: f.tags, shape: f.shape, lines }, whole));
                }
                Some((_, true)) => {}
                Some((w, done)) if whole => {
                    w.lines = lines;
                    *done = true;
                }
                Some((w, _)) => w.lines.extend(lines),
            }
        }
    }
    let list = order.into_iter().filter_map(|id| found.remove(&id)).map(|f| f.0).filter(|w| near(&w.lines));
    Ok((zoom, list.map(|mut w| {
        if w.shape == Shape::Line {
            w.lines = stitch(std::mem::take(&mut w.lines));
        }
        w
    }).collect()))
}

// ------------------------------------------------------------------- back to the tags of OpenStreetMap

/// A value that is itself JSON in a text.
fn inner(tags: &HashMap<String, Value>, key: &str) -> Value {
    tags.get(key).and_then(Value::as_str).and_then(|t| serde_json::from_str(t).ok()).unwrap_or(Value::Null)
}

fn text(tags: &HashMap<String, Value>, key: &str) -> String {
    match tags.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(v @ Value::Number(_)) => v.to_string(),
        _ => String::new(),
    }
}

fn names(tags: &HashMap<String, Value>, out: &mut HashMap<String, String>) {
    let names = inner(tags, "names");
    if let Some(n) = names["primary"].as_str() {
        out.insert("name".into(), n.into());
    }
    if let Some(n) = names["common"]["en"].as_str() {
        out.insert("name:en".into(), n.into());
    }
}

/// An area may lie in several pieces; the largest goes first, since names stand there.
fn area(mut lines: Vec<Line>, zoom: u32, tags: HashMap<String, String>) -> Element {
    let size = |l: &Line| l.windows(2).map(|p| (p[0].0 - l[0].0) * (p[1].1 - l[0].1) - (p[1].0 - l[0].0) * (p[0].1 - l[0].1)).sum::<i64>().abs();
    lines.sort_by_key(|l| std::cmp::Reverse(size(l)));
    let kind = if lines.len() == 1 { Kind::Way } else { Kind::Area };
    Element { tags, lines: lines.into_iter().map(|l| l.into_iter().map(|p| geo(p, zoom)).collect()).collect(), kind }
}

/// What a range rule says about each part of a segment: from, to, value.
fn rules(list: &Value) -> Vec<(f64, f64, &Value)> {
    let edge = |v: &Value, k: usize| v["between"][k].as_f64().unwrap_or(k as f64);
    list.as_array().into_iter().flatten().map(|v| (edge(v, 0), edge(v, 1), v)).collect()
}

/// The part of a line between two shares of its length.
fn slice(line: &[(i64, i64)], from: f64, to: f64) -> Line {
    let step = |p: &[(i64, i64)]| ((p[1].0 - p[0].0) as f64).hypot((p[1].1 - p[0].1) as f64);
    let all: f64 = line.windows(2).map(step).sum();
    let (from, to) = (from * all, to * all);
    let (mut out, mut at): (Line, f64) = (Vec::new(), 0.0);
    for p in line.windows(2) {
        let length = step(p);
        let point = |d: f64| {
            let t = if length > 0.0 { ((d - at) / length).clamp(0.0, 1.0) } else { 0.0 };
            (p[0].0 + ((p[1].0 - p[0].0) as f64 * t).round() as i64, p[0].1 + ((p[1].1 - p[0].1) as f64 * t).round() as i64)
        };
        if at + length > from && at < to {
            if out.is_empty() {
                out.push(point(from));
            }
            out.push(point(to));
        }
        at += length;
    }
    out.dedup();
    out
}

/// Streets and railways. The second list has paths and trams.
fn streets(bounds: &Bounds, cache: &Path, wanted: Wanted) -> Result<(Vec<Element>, Vec<Element>), String> {
    let want = ["class", "subclass", "subtype", "names", "road_flags", "rail_flags", "level_rules", "subclass_rules", "access_restrictions", "width_rules"];
    let (zoom, list) = gather("transportation", &["segment"], &want, bounds, cache, wanted)?;
    let (mut main, mut more) = (Vec::new(), Vec::new());
    for w in list {
        let (class, rail) = (text(&w.tags, "class"), text(&w.tags, "subtype") == "rail");
        let mut tags = HashMap::new();
        names(&w.tags, &mut tags);
        let access = inner(&w.tags, "access_restrictions");
        for r in access.as_array().into_iter().flatten().filter(|r| r["access_type"] == "denied" && r["between"].is_null()) {
            if let Some(when) = r["when"].as_object().filter(|w| w.len() == 1) {
                match when.get("heading").and_then(Value::as_str) {
                    Some("backward") => tags.insert("oneway".into(), "yes".into()),
                    Some("forward") => tags.insert("oneway".into(), "-1".into()),
                    _ => None,
                };
            }
        }
        let (flags, levels, subs) = (inner(&w.tags, if rail { "rail_flags" } else { "road_flags" }), inner(&w.tags, "level_rules"), inner(&w.tags, "subclass_rules"));
        let (flags, levels, subs) = (rules(&flags), rules(&levels), rules(&subs));
        // the width of the whole street, as lanes of 3.2 metres
        if let Some(width) = inner(&w.tags, "width_rules").as_array().and_then(|l| l.iter().find(|r| r["between"].is_null()))
            .and_then(|r| r["value"].as_f64()).filter(|w| *w > 4.0)
        {
            tags.insert("lanes".into(), format!("{:.1}", width / 3.2));
        }
        let mut cuts: Vec<f64> = flags.iter().chain(&levels).chain(&subs).flat_map(|r| [r.0, r.1]).chain([0.0, 1.0]).collect();
        cuts.sort_by(f64::total_cmp);
        cuts.dedup_by(|a, b| (*a - *b).abs() < 1e-6);
        for line in &w.lines {
            // a line that leaves the map has lost the places of its rules
            let cuts: &[f64] = if w.lines.len() == 1 { &cuts } else { &[0.0, 1.0] };
            for part in cuts.windows(2) {
                let middle = (part[0] + part[1]) / 2.0;
                let here = |r: &&(f64, f64, &Value)| if w.lines.len() == 1 { r.0 <= middle && r.1 >= middle } else { r.2["between"].is_null() };
                let sub = subs.iter().find(here).and_then(|r| r.2["value"].as_str()).unwrap_or("").to_string();
                let mut tags = tags.clone();
                for flag in flags.iter().filter(here).flat_map(|r| r.2["values"].as_array().into_iter().flatten()).filter_map(Value::as_str) {
                    match flag {
                        "is_bridge" => tags.insert("bridge".into(), "yes".into()),
                        "is_tunnel" => tags.insert("tunnel".into(), "yes".into()),
                        _ => None,
                    };
                }
                if let Some(level) = levels.iter().find(here).and_then(|r| r.2["value"].as_i64()) {
                    tags.insert("layer".into(), level.to_string());
                }
                let list = if rail {
                    let kind = match class.as_str() {
                        "standard_gauge" | "narrow_gauge" | "unknown" => "rail",
                        other => other,
                    };
                    tags.insert("railway".into(), kind.into());
                    if kind == "rail" || kind == "light_rail" { &mut main } else { &mut more }
                } else {
                    // small things along other streets
                    if matches!(sub.as_str(), "sidewalk" | "crosswalk" | "parking_aisle" | "driveway" | "cycle_crossing") {
                        continue;
                    }
                    let kind = match sub.as_str() {
                        "link" => format!("{class}_link"),
                        _ => class.clone(),
                    };
                    let large = matches!(kind.as_str(), "motorway" | "trunk" | "primary" | "secondary" | "tertiary" | "unclassified" | "residential" | "living_street" | "pedestrian");
                    let small = sub == "link" || matches!(kind.as_str(), "path" | "cycleway" | "steps" | "track" | "footway" | "service");
                    if !large && !small {
                        continue;
                    }
                    if !sub.is_empty() && sub != "link" {
                        tags.insert("service".into(), sub);
                    }
                    tags.insert("highway".into(), kind);
                    if large { &mut main } else { &mut more }
                };
                let line = slice(line, part[0], part[1]);
                if line.len() > 1 {
                    list.push(Element { tags, lines: vec![line.into_iter().map(|p| geo(p, zoom)).collect()], kind: Kind::Way });
                }
            }
        }
    }
    Ok((main, more))
}

/// The map can do without some data, but not before the browser has tried to fetch it.
fn waiting<T>(result: &Result<T, String>) -> Result<(), String> {
    #[cfg(target_arch = "wasm32")]
    if result.as_ref().is_err_and(|e| e == crate::web::NEED) {
        return Err(crate::web::NEED.into());
    }
    let _ = result;
    Ok(())
}

/// Things that stand out of a city although the map does not count them as buildings.
const TOWERS: &[&str] = &["storage_tank", "silo", "gasometer", "water_tower", "lighthouse", "tower", "communications_tower", "chimney", "mast"];

/// What the plain copies of OpenStreetMap in the cache do not have.
pub fn extras(center: Geo, radius: f64, cache: &Path) -> Result<Vec<Element>, String> {
    let (main, more) = load(center, radius, 1, cache, &|| true)?;
    let new = |e: &Element| !e.tag("cover").is_empty() || !e.tag("waterway").is_empty() || !e.tag("aeroway").is_empty() || !e.tag("sport").is_empty() || !e.tag("barrier").is_empty()
        || e.is("man_made", TOWERS) || e.is("natural", &["heath", "wetland", "bare_rock", "scree", "shingle", "scrub", "fell"]) || e.is("landuse", &["vineyard", "orchard"]) || e.is("leisure", &["marina"]);
    Ok(main.into_iter().chain(more).filter(new).collect())
}

/// Parks, water, land use and districts. The second list has trees, piers and bridges.
fn land(bounds: &Bounds, cache: &Path, wanted: Wanted) -> Result<(Vec<Element>, Vec<Element>), String> {
    let want = ["class", "subtype", "names", "source_tags", "population"];
    let (base, places) = both(|| gather("base", &["infrastructure", "land", "land_use", "water", "land_cover"], &want, bounds, cache, wanted), || gather("divisions", &["division"], &want, bounds, cache, wanted));
    waiting(&places)?;
    let (zoom, list) = base?;
    let (mut main, mut more) = (Vec::new(), Vec::new());
    for w in list {
        let class = text(&w.tags, "class");
        let mut tags: HashMap<String, String> = inner(&w.tags, "source_tags").as_object().map_or(HashMap::new(), |t| t.iter().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect());
        names(&w.tags, &mut tags);
        // here the sea is an area; a breakwater that is also a bit of coast would make the plan flood the land around it
        if tags.get("natural").is_some_and(|v| v == "coastline") {
            tags.remove("natural");
        }
        if class == "ocean" || w.layer == "water" && w.shape == Shape::Area && !tags.contains_key("natural") && !tags.contains_key("leisure") {
            tags.insert("natural".into(), "water".into());
            if class == "ocean" {
                tags.insert("sea".into(), "yes".into());
            }
        }
        // what a satellite saw on the ground: it fills the gaps of the map
        if w.layer == "land_cover" {
            if w.shape == Shape::Area {
                more.push(area(w.lines, zoom, HashMap::from([("cover".to_string(), text(&w.tags, "subtype"))])));
            }
            continue;
        }
        let has = |k: &str, l: &[&str]| tags.get(k).is_some_and(|v| l.contains(&v.as_str()));
        let point = |p: (i64, i64)| vec![geo(p, zoom)];
        match w.shape {
            Shape::Point => {
                let node = has("amenity", &["police", "fire_station", "library", "bus_station", "hospital", "place_of_worship"]) || has("tourism", &["museum"]) || has("railway", &["station", "halt"]) || has("man_made", &["water_tower"]);
                let tower = has("man_made", TOWERS);
                if node || tower || has("natural", &["tree"]) {
                    let list = if node && !tower { &mut main } else { &mut more };
                    list.extend(w.lines.iter().map(|l| Element { tags: tags.clone(), lines: vec![point(l[0])], kind: Kind::Node }));
                }
            }
            Shape::Line => {
                if has("natural", &["tree_row"]) || has("man_made", &["pier", "breakwater"]) || has("barrier", &["city_wall"]) || has("waterway", &["river", "canal", "stream", "ditch", "drain"]) || has("aeroway", &["runway", "taxiway"]) {
                    more.extend(w.lines.iter().map(|l| Element { tags: tags.clone(), lines: vec![l.iter().map(|p| geo(*p, zoom)).collect()], kind: Kind::Way }));
                }
            }
            Shape::Area => {
                let small = has("man_made", &["pier", "bridge", "breakwater"]) || has("barrier", &["city_wall"]) || has("man_made", TOWERS) || has("aeroway", &["apron", "helipad"]);
                // the infrastructure layer repeats bridges of streets
                if w.layer == "infrastructure" && !small && !["amenity", "man_made", "railway", "public_transport"].iter().any(|k| tags.contains_key(*k)) {
                    continue;
                }
                if class == "land" || class == "island" || class == "islet" {
                    continue;
                }
                let highway = tags.contains_key("highway") && !has("area", &["yes"]);
                if highway {
                    tags.insert("area".into(), "yes".into());
                }
                if small { &mut more } else { &mut main }.push(area(w.lines, zoom, tags));
            }
        }
    }
    // names of districts are welcome, but no map waits for them
    if let Ok((zoom, list)) = places {
        for w in list.iter().filter(|w| w.shape == Shape::Point) {
            let mut tags = HashMap::new();
            names(&w.tags, &mut tags);
            let place = match text(&w.tags, "subtype").as_str() {
                "locality" if text(&w.tags, "class") == "city" => continue,
                "locality" | "borough" | "macrohood" => "suburb",
                "neighborhood" | "microhood" => "neighbourhood",
                _ => continue,
            };
            // squares have their own name on the map
            if tags.get("name").is_none_or(|n| ["Plac ", "Rynek", "Skwer "].iter().any(|s| n.starts_with(s))) {
                continue;
            }
            tags.insert("place".into(), place.into());
            main.push(Element { tags, lines: vec![vec![geo(w.lines[0][0], zoom)]], kind: Kind::Node });
        }
    }
    Ok((main, more))
}

/// Everything the source has here, for checks of what a city leaves out: layer, shape, subtype, class, some tags, and the outline.
pub fn census(center: Geo, radius: f64, cache: &Path) -> Result<Vec<(String, u8, String, String, String, Vec<Vec<Geo>>)>, String> {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    let bounds = &Bounds { south: center.0 - dy, west: center.1 - dx, north: center.0 + dy, east: center.1 + dx };
    let mut out = Vec::new();
    for (theme, layers) in [("base", &["infrastructure", "land", "land_use", "water", "land_cover"][..]), ("buildings", &["building"][..]), ("transportation", &["segment"][..])] {
        let (zoom, list) = gather(theme, layers, &["class", "subtype", "names", "source_tags", "surface", "height"], bounds, cache, &|| true)?;
        for w in list {
            let shape = match w.shape { Shape::Point => 0, Shape::Line => 1, Shape::Area => 2 };
            out.push((w.layer.clone(), shape, text(&w.tags, "subtype"), text(&w.tags, "class"), text(&w.tags, "source_tags"), w.lines.iter().map(|l| l.iter().map(|p| geo(*p, zoom)).collect()).collect()));
        }
    }
    Ok(out)
}

/// Buildings with their addresses. The second list has the parts of buildings.
fn buildings(bounds: &Bounds, cache: &Path, wanted: Wanted) -> Result<(Vec<Element>, Vec<Element>), String> {
    let want = ["class", "subtype", "names", "height", "min_height", "num_floors", "min_floor", "roof_shape", "roof_height", "roof_color", "facade_color", "facade_material", "roof_material", "roof_orientation", "roof_direction", "is_underground"];
    let (list, addresses) = both(|| gather("buildings", &["building", "building_part"], &want, bounds, cache, wanted), || gather("addresses", &["address"], &["street", "number"], bounds, cache, wanted));
    waiting(&addresses)?;
    let (zoom, list) = list?;
    // addresses by squares of 128 units, about 50 metres
    let mut doors: HashMap<(i64, i64), Vec<(i64, i64, String, String)>> = HashMap::new();
    if let Ok((_, list)) = addresses {
        for w in list.iter().filter(|w| w.shape == Shape::Point) {
            let p = w.lines[0][0];
            doors.entry((p.0 >> 7, p.1 >> 7)).or_default().push((p.0, p.1, text(&w.tags, "street"), text(&w.tags, "number")));
        }
    }
    let (mut main, mut more) = (Vec::new(), Vec::new());
    for w in list {
        if w.shape != Shape::Area || w.tags.get("is_underground") == Some(&Value::Bool(true)) {
            continue;
        }
        let (class, subtype) = (text(&w.tags, "class"), text(&w.tags, "subtype"));
        let kind = match (class.as_str(), subtype.as_str()) {
            ("", "") => "yes",
            ("", "outbuilding") => "shed",
            ("", "education") => "school",
            ("", "religious") => "religious",
            ("", other) => other,
            (class, _) => class,
        };
        let mut tags = HashMap::new();
        names(&w.tags, &mut tags);
        let part = w.layer == "building_part";
        tags.insert(if part { "building:part" } else { "building" }.to_string(), kind.to_string());
        for (from, to) in [
            ("height", "height"),
            ("min_height", "min_height"),
            ("num_floors", "building:levels"),
            ("min_floor", "building:min_level"),
            ("roof_height", "roof:height"),
            ("roof_color", "roof:colour"),
            ("facade_color", "building:colour"),
            ("facade_material", "building:material"),
            ("roof_material", "roof:material"),
            ("roof_orientation", "roof:orientation"),
            ("roof_direction", "roof:direction"),
        ] {
            let v = text(&w.tags, from);
            if !v.is_empty() {
                tags.insert(to.into(), v);
            }
        }
        let roof = text(&w.tags, "roof_shape");
        if !roof.is_empty() {
            tags.insert("roof:shape".into(), roof.replace('_', "-"));
        }
        if !part {
            match kind {
                "library" | "fire_station" | "police" => drop(tags.insert("amenity".into(), kind.into())),
                "museum" => drop(tags.insert("tourism".into(), "museum".into())),
                "church" | "cathedral" | "chapel" | "mosque" | "synagogue" | "temple" | "shrine" => drop(tags.insert("amenity".into(), "place_of_worship".into())),
                _ => {}
            }
            let x = || w.lines.iter().flatten().map(|p| p.0);
            let y = || w.lines.iter().flatten().map(|p| p.1);
            let (x0, x1, y0, y1) = (x().min().unwrap_or(0), x().max().unwrap_or(0), y().min().unwrap_or(0), y().max().unwrap_or(0));
            let door = ((y0 >> 7)..=(y1 >> 7)).flat_map(|b| ((x0 >> 7)..=(x1 >> 7)).map(move |a| (a, b))).filter_map(|k| doors.get(&k)).flatten().find(|d| inside(&w.lines, (d.0, d.1)));
            if let Some((_, _, street, number)) = door {
                tags.insert("addr:street".into(), street.clone());
                tags.insert("addr:housenumber".into(), number.clone());
            }
        }
        if part { &mut more } else { &mut main }.push(area(w.lines, zoom, tags));
    }
    Ok((main, more))
}

fn inside(rings: &[Line], p: (i64, i64)) -> bool {
    let mut odd = false;
    for pair in rings.iter().flat_map(|r| r.windows(2)) {
        let (a, b) = (pair[0], pair[1]);
        if (a.1 <= p.1) != (b.1 <= p.1) && (p.0 as f64) < a.0 as f64 + (b.0 - a.0) as f64 * (p.1 - a.1) as f64 / (b.1 - a.1) as f64 {
            odd = !odd;
        }
    }
    odd
}

/// The elements that touch the square of `radius` around a point.
pub fn near<'a>(all: &[&'a Element], center: Geo, radius: f64) -> Vec<&'a Element> {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    let touches = |e: &&&Element| {
        let points = || e.lines.iter().flatten();
        let over = |v: &dyn Fn(&Geo) -> f64, middle: f64, reach: f64| points().map(v).fold(f64::MAX, f64::min) < middle + reach && points().map(v).fold(f64::MIN, f64::max) > middle - reach;
        over(&|p| p.0, center.0, dy) && over(&|p| p.1, center.1, dx)
    };
    all.iter().filter(touches).copied().collect()
}

/// The whole map around a point, for programs without a window.
pub fn load_all(center: Geo, radius: f64, cache: &Path) -> Result<Vec<Element>, String> {
    let mut all = Vec::new();
    for part in 0..3 {
        let (main, more) = load(center, radius, part, cache, &|| true)?;
        all.extend(main);
        all.extend(more);
    }
    Ok(all)
}

/// One part of everything around the point, as in `osm::PARTS` (streets, land, buildings), and what
/// this part adds to the details.
pub fn load(center: Geo, radius: f64, part: usize, cache: &Path, wanted: Wanted) -> Result<(Vec<Element>, Vec<Element>), String> {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    let bounds = Bounds { south: center.0 - dy, west: center.1 - dx, north: center.0 + dy, east: center.1 + dx };
    match part {
        0 => streets(&bounds, cache, wanted),
        1 => land(&bounds, cache, wanted),
        _ => buildings(&bounds, cache, wanted),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_of_tiles() {
        // from the description of the format
        assert_eq!([tile_id(0, 0, 0), tile_id(1, 0, 0), tile_id(1, 0, 1), tile_id(1, 1, 1), tile_id(1, 1, 0), tile_id(2, 0, 0)], [0, 1, 2, 3, 4, 5]);
        assert_eq!(tile_id(12, 3423, 1763), 19078479);
    }

    #[test]
    fn pieces_of_a_street() {
        let parts = vec![vec![(10, 0), (20, 0)], vec![(0, 0), (10, 1)], vec![(20, 0), (30, 0)]];
        let line = stitch(parts);
        assert_eq!((line.len(), line[0][0], line[0][3]), (1, (0, 0), (30, 0)));
        assert_eq!(slice(&[(0, 0), (100, 0), (200, 0)], 0.25, 0.75), vec![(50, 0), (100, 0), (150, 0)]);
        assert_eq!(cut_line(&[(-50, 10), (50, 10)]), vec![vec![(0, 10), (50, 10)]]);
    }

    #[test]
    fn half_a_house() {
        assert_eq!(cut_ring(&[(-100, 10), (100, 10), (100, 20), (-100, 20), (-100, 10)]).len(), 5);
        assert!(cut_ring(&[(-100, 10), (-90, 10), (-90, 20), (-100, 10)]).is_empty());
    }
}
