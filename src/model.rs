//! The square as a model: the ground, every building with its real shape, trees and streets.
//! The page draws it as pixel art.
use crate::geometry::{Frame, N, Point, fill};
use crate::osm::{Element, Geo, Kind};
use crate::plan;
use crate::reality::{Photo, Sampler};
use crate::terrain::Terrain;
use serde_json::{Value, json};

/// Positions are whole numbers, 40 for each tile: half a metre in a square of 2.5 km.
const FINE: f64 = 40.0;
/// The relief has a height for every second tile.
const RELIEF: usize = 2;

pub struct Model {
    /// The side of the square in tiles, and of the ground picture in pixels.
    pub tiles: usize,
    pub pixels: usize,
    /// One letter for each pixel; see `palette` in `ui/model.js`.
    pub ground: Vec<u8>,
    pub rest: Value,
}

struct Shape<'a> {
    e: &'a Element,
    rings: Vec<Vec<Point>>,
    middle: Point,
    area: f64,
    part: bool,
    /// Left, top, right, bottom.
    bounds: [f64; 4],
}

impl Shape<'_> {
    fn holds(&self, p: Point) -> bool {
        let b = &self.bounds;
        p.0 >= b[0] && p.1 >= b[1] && p.0 <= b[2] && p.1 <= b[3] && inside(&self.rings, p)
    }
}

pub struct Input<'a> {
    pub elements: &'a [&'a Element],
    pub frame: Frame,
    /// The corner of the square on the grid of the frame.
    pub from: Point,
    pub tiles: usize,
    pub pixels: usize,
    pub photo: Option<&'a Photo>,
    pub terrain: Option<&'a Terrain>,
    /// A satellite picture: too coarse for houses, true for the colours of the ground, the roofs and the water.
    pub tint: Option<&'a Photo>,
    /// The mean height of the buildings, 40 x 40 from north-west to south-east, 1780 metres to each side of the centre.
    pub high: Option<&'a [f64]>,
}

fn number(e: &Element, key: &str) -> Option<f64> {
    e.tag(key).trim_end_matches('m').trim().replace(',', ".").parse().ok().filter(|v: &f64| v.is_finite())
}

/// The height of a building in metres.
fn height(e: &Element, area: f64) -> f64 {
    let floors = number(e, "building:levels").map(|l| l * 3.2 + number(e, "roof:levels").unwrap_or(0.0) * 2.4 + 1.0);
    number(e, "height").or(floors).unwrap_or(match e.tag("building") {
        "garage" | "garages" | "shed" | "carport" | "roof" | "kiosk" | "hut" | "greenhouse" | "allotment_house" => 3.0,
        "house" | "detached" | "semidetached_house" | "bungalow" | "terrace" => 7.5,
        "apartments" => 15.0,
        "church" | "cathedral" => 17.0,
        "industrial" | "warehouse" | "hangar" | "retail" | "supermarket" => 7.0,
        "office" | "hospital" | "university" => 14.0,
        _ if area < 40.0 => 3.0,
        _ if area < 150.0 => 6.0,
        _ => 9.0,
    })
}

fn is_tower(e: &Element) -> bool {
    e.is("man_made", &["storage_tank", "silo", "gasometer", "water_tower", "lighthouse", "tower", "communications_tower", "chimney", "mast"])
}

/// The heights of buildings that the map does not know: from the satellite, or from their neighbours.
struct Heights<'a> {
    frame: &'a Frame,
    from: Point,
    high: Option<&'a [f64]>,
    /// How much higher the known buildings are than the satellite says.
    factor: f64,
    /// The usual height of known buildings of a size, where there are enough of them.
    usual: [Option<f64>; 4],
}

fn size_class(area: f64) -> usize {
    if area < 70.0 { 0 } else if area < 220.0 { 1 } else if area < 900.0 { 2 } else { 3 }
}

fn known(e: &Element) -> Option<f64> {
    (number(e, "height").is_some() || number(e, "building:levels").is_some()).then(|| height(e, 200.0))
}

impl<'a> Heights<'a> {
    fn new(shapes: &[Shape], frame: &'a Frame, from: Point, high: Option<&'a [f64]>, _: f64) -> Self {
        let mut h = Self { frame, from, high, factor: 1.0, usual: [None; 4] };
        let median = |mut l: Vec<f64>, least: usize| {
            l.sort_by(f64::total_cmp);
            (l.len() >= least).then(|| l[l.len() / 2])
        };
        let mut sizes: [Vec<f64>; 4] = Default::default();
        let mut ratio = Vec::new();
        for s in shapes.iter().filter(|s| !s.part) {
            if let Some(k) = known(s.e) {
                sizes[size_class(s.area)].push(k);
                if let Some(m) = h.measured(s.middle).filter(|m| *m > 2.5 && s.area > 90.0) {
                    ratio.push(k / m);
                }
            }
        }
        h.factor = median(ratio, 40).unwrap_or(1.15).clamp(0.7, 1.7);
        h.usual = sizes.map(|l| median(l, 60));
        h
    }

    /// Between the points of the satellite grid.
    fn measured(&self, p: Point) -> Option<f64> {
        let high = self.high?;
        let (lat, lon) = self.frame.geo((p.0 + self.from.0, p.1 + self.from.1));
        let c = self.frame.center;
        let x = ((lon - c.1) * 111_320.0 * c.0.to_radians().cos() / 3560.0 + 0.5) * 40.0 - 0.5;
        let y = (0.5 - (lat - c.0) * 111_250.0 / 3560.0) * 40.0 - 0.5;
        let (x, y) = (x.clamp(0.0, 38.999), y.clamp(0.0, 38.999));
        // empty cells say nothing about the houses at their edge
        let (mut sum, mut weight) = (0.0, 0.0);
        for (i, j) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
            let v = high[(y as usize + j) * 40 + x as usize + i];
            let w = (if i == 0 { 1.0 - x.fract() } else { x.fract() }) * (if j == 0 { 1.0 - y.fract() } else { y.fract() });
            if v > 1.5 {
                sum += v * w;
                weight += w;
            }
        }
        (weight > 0.05).then(|| sum / weight)
    }

    fn of(&self, s: &Shape) -> f64 {
        let plain = height(s.e, s.area);
        // the kind of the building says more than its neighbours
        let own = known(s.e).is_some() || s.e.is("building", &["garage", "garages", "shed", "carport", "roof", "kiosk", "hut", "greenhouse", "glasshouse", "allotment_house", "church", "cathedral", "chapel", "mosque", "synagogue", "temple", "shrine", "stadium", "grandstand", "storage_tank", "silo", "ger", "houseboat", "static_caravan", "toilets", "service", "warehouse", "industrial", "hangar", "supermarket", "barn", "stable", "farm_auxiliary"]);
        if own || s.area < 30.0 {
            return plain;
        }
        let class = size_class(s.area);
        let house = s.e.is("building", &["house", "detached", "semidetached_house", "bungalow", "terrace", "farm", "cabin"]);
        let seed = ((s.middle.0 * 977.0 + s.middle.1 * 3571.0).abs() * 1000.0) as u64;
        let differ = 0.82 + 0.36 * (seed.wrapping_mul(2654435761) >> 9 & 1023) as f64 / 1023.0;
        let small = [0.6, 0.85, 1.0, 1.0][class];
        let h = match (self.measured(s.middle), self.usual[class]) {
            (Some(m), _) => m * self.factor * small,
            (None, Some(u)) => u,
            _ => return plain,
        } * differ;
        // whole floors
        let floors = ((h - 1.0) / 3.1).round().clamp(1.0, if house { 3.0 } else { [4.0, 12.0, 40.0, 40.0][class] });
        floors * 3.1 + 1.0
    }
}

/// The colour of a building from above.
fn mean(sky: &Sampler, s: &Shape, meters: f64) -> [f64; 3] {
    let (mut sum, mut count) = ([0.0; 3], 0.0);
    if s.area > 500.0 {
        fill(&s.rings, 8.0 / meters, |q| {
            let c = sky.at(q);
            (0..3).for_each(|k| sum[k] += c[k]);
            count += 1.0;
        });
    }
    if count > 0.0 { sum.map(|c| c / count) } else { sky.at(s.middle) }
}

/// Neither green nor deep shadow.
fn roofy(c: [f64; 3]) -> bool {
    c[1] <= c[0] + 3.0 && c.iter().sum::<f64>() > 165.0 && c[2] < c[0] + 40.0
}

/// The way of a temple: T for the many roofs of Siam and Burma, H for the towers of India, J for the wide eaves of the Far East.
fn temple(place: Geo, faith: &str) -> char {
    let (lat, lon) = place;
    match () {
        _ if faith == "hindu" || faith == "jain" => 'H',
        _ if (5.5..21.0).contains(&lat) && (92.0..105.7).contains(&lon) => 'T',
        _ if (5.0..30.0).contains(&lat) && (68.0..92.0).contains(&lon) && faith != "buddhist" => 'H',
        _ if (68.0..150.0).contains(&lon) && lat > -12.0 => 'J',
        _ if ["buddhist", "shinto", "taoist", "confucian", "chinese_folk"].contains(&faith) => 'J',
        // the temples of Egypt and Rome are ruins of stone
        _ if faith.is_empty() || faith.contains("egypt") || faith.contains("roman") || faith.contains("greek") || faith == "pagan" => 'a',
        _ => 'Y',
    }
}

/// Which plants grow in a place: a letter for each quarter of a degree, made by gra/klimat.py.
pub fn flora(place: Geo) -> char {
    const RUNS: &[u8] = include_bytes!("flora.bin");
    let row = (((90.0 - place.0) * 4.0) as usize).min(719);
    let cell = row * 1440 + (((place.1 + 180.0).rem_euclid(360.0) * 4.0) as usize).min(1439);
    let mut at = 0;
    for run in RUNS.chunks_exact(2) {
        at += run[1] as usize;
        if at > cell {
            return run[0] as char;
        }
    }
    'i'
}

/// The country of a place, three letters, made by gra/kraje.py; empty far out at sea.
pub fn country(place: Geo) -> String {
    const ALL: &[u8] = include_bytes!("kraje.bin");
    let names = ALL.iter().position(|b| *b == 0).unwrap_or(0);
    let row = (((90.0 - place.0) * 4.0) as usize).min(719);
    let cell = row * 1440 + (((place.1 + 180.0).rem_euclid(360.0) * 4.0) as usize).min(1439);
    let mut at = 0;
    for run in ALL[names + 1..].chunks_exact(2) {
        at += run[1] as usize;
        if at > cell {
            let i = run[0] as usize;
            return if i == 0 { String::new() } else { String::from_utf8_lossy(&ALL[i * 3 - 3..i * 3]).into_owned() };
        }
    }
    String::new()
}

/// How far a point is from a piece of a line.
fn beside(p: Point, a: Point, b: Point) -> f64 {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let t = (((p.0 - a.0) * dx + (p.1 - a.1) * dy) / (dx * dx + dy * dy).max(1e-12)).clamp(0.0, 1.0);
    (p.0 - a.0 - dx * t).hypot(p.1 - a.1 - dy * t)
}

/// The direction of the longest side.
fn longest(r: &[Point]) -> Option<Point> {
    (0..r.len()).map(|i| { let (a, b) = (r[i], r[(i + 1) % r.len()]); (b.0 - a.0, b.1 - a.1) }).max_by(|a, b| a.0.hypot(a.1).total_cmp(&b.0.hypot(b.1))).map(|d| { let l = d.0.hypot(d.1).max(1e-9); (d.0 / l, d.1 / l) })
}

/// Lines and colours of a sports ground: which game people play says a lot about where they live.
fn pitch(ground: &mut [u8], r: &[Point], sport: &str, surface: &str, scale: f64, meters: f64, pixels: usize) {
    let Some((ax, ay)) = longest(r) else { return };
    let to = |p: Point| ((p.0 * ax + p.1 * ay) * meters, (-p.0 * ay + p.1 * ax) * meters);
    let b = r.iter().map(|p| to(*p)).fold([f64::MAX, f64::MIN, f64::MAX, f64::MIN], |b, p| [b[0].min(p.0), b[1].max(p.0), b[2].min(p.1), b[3].max(p.1)]);
    let (mut l, mut w, mid) = (b[1] - b[0], b[3] - b[2], ((b[0] + b[1]) / 2.0, (b[2] + b[3]) / 2.0));
    let turned = w > l;
    if turned {
        std::mem::swap(&mut l, &mut w);
    }
    let first = sport.split(';').next().unwrap_or("");
    // the home plate: the corner closest to a right angle with long sides
    let home = matches!(first, "baseball" | "softball").then(|| {
        let r = if r.first() == r.last() { &r[..r.len() - 1] } else { r };
        let n = r.len();
        (0..n)
            .filter_map(|i| {
                let (p, a, c) = (to(r[i]), to(r[(i + n - 1) % n]), to(r[(i + 1) % n]));
                let (u, v) = ((a.0 - p.0, a.1 - p.1), (c.0 - p.0, c.1 - p.1));
                let (lu, lv) = (u.0.hypot(u.1), v.0.hypot(v.1));
                let cos = (u.0 * v.0 + u.1 * v.1) / (lu * lv).max(1e-9);
                (lu.min(lv) > 12.0).then(|| (cos.abs() * 100.0 - lu.min(lv).min(60.0), p, (u.0 / lu, u.1 / lu), (v.0 / lv, v.1 / lv)))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
    });
    let base = match (first, surface) {
        (_, "clay") | ("tennis", "dirt") => b'&',
        ("tennis" | "basketball" | "multi" | "volleyball" | "handball" | "padel" | "netball" | "futsal", s) if !s.contains("grass") && !s.contains("turf") => b'(',
        ("beachvolleyball" | "equestrian" | "horse_racing", _) | (_, "sand") => b'b',
        ("athletics" | "running", _) => return,
        _ => b's',
    };
    let big: Vec<Point> = r.iter().map(|p| (p.0 * scale, p.1 * scale)).collect();
    let near = |v: f64, at: f64| (v - at).abs() < 0.85;
    let side = pixels as f64;
    fill(&[big], 1.0, |p| {
        if p.0 < 0.0 || p.1 < 0.0 || p.0 >= side || p.1 >= side {
            return;
        }
        let q = to((p.0 / scale, p.1 / scale));
        let (mut x, mut y) = (q.0 - mid.0, q.1 - mid.1);
        if turned {
            (x, y) = (y, x);
        }
        let (ex, ey) = (l / 2.0 - x.abs(), w / 2.0 - y.abs());
        let letter = match first {
            "baseball" | "softball" => match &home {
                Some(Some((_, h, u, v))) => {
                    let d = (q.0 - h.0, q.1 - h.1);
                    let (s, t) = (d.0 * u.0 + d.1 * u.1, d.0 * v.0 + d.1 * v.1);
                    let k = (l.min(110.0) / 100.0).clamp(0.55, 1.0);
                    let middle = (s - 15.0 * k).hypot(t - 15.0 * k);
                    if s > 4.0 * k && t > 4.0 * k && s < 24.0 * k && t < 24.0 * k { if middle < 3.0 * k { b'&' } else { b's' } } else if middle < 27.0 * k { b'&' } else { b's' }
                }
                _ => b's',
            },
            "cricket" => if x.abs() < 11.0 && y.abs() < 2.4 { b'&' } else { b's' },
            "american_football" | "canadian_football" => if ex < 9.0 { b'S' } else if near(ey, 1.0) || (x.abs() / 9.14).fract() < 0.18 { b'=' } else { b's' },
            _ if base == b'b' || l < 20.0 => base,
            _ => {
                let line = near(ex, 1.8) && ey > 1.0 || near(ey, 1.8) && ex > 1.0 || near(x, 0.0);
                let more = l > 60.0 && matches!(first, "soccer" | "football" | "multi" | "") && (near(x.hypot(y), 9.15) || near(ex, 17.5) && y.abs() < 20.2 || near(y.abs(), 20.2) && ex < 17.5);
                if line || more { b'=' } else { base }
            }
        };
        ground[p.1 as usize * pixels + p.0 as usize] = letter;
    });
}

/// Colours on the map are pure paint; in the light of a street they are calmer.
fn calm(color: String, limit: f64) -> String {
    if color.len() != 6 {
        return color;
    }
    let c = [0, 2, 4].map(|i| u8::from_str_radix(&color[i..i + 2], 16).unwrap_or(128) as f64);
    let (low, high) = (c[0].min(c[1]).min(c[2]), c[0].max(c[1]).max(c[2]));
    let (grey, k) = (c.iter().sum::<f64>() / 3.0, (limit / (high - low).max(1.0)).min(1.0));
    // black walls keep a little light, or their edges are lost
    let light = grey.max(54.0) + (1.0 - k) * 20.0;
    hex(c.map(|v| light + (v - grey) * k))
}

fn hex(c: [f64; 3]) -> String {
    let [r, g, b] = c.map(|c| c.clamp(0.0, 255.0) as u8);
    format!("{r:02x}{g:02x}{b:02x}")
}

fn color(name: &str) -> Option<String> {
    let known = [
        ("white", "f2f0ea"), ("beige", "e2d2b0"), ("cream", "f0e6c8"), ("yellow", "ecc870"), ("red", "b8523c"), ("brown", "8c6446"), ("grey", "a8aab0"), ("gray", "a8aab0"),
        ("black", "3a3a44"), ("pink", "e0a89c"), ("green", "86a878"), ("blue", "7c9cc4"), ("orange", "dc8c50"), ("silver", "c4c8d0"), ("darkgrey", "6c6e78"), ("lightgrey", "ccced2"),
        ("gold", "e4b440"), ("golden", "e4b440"), ("copper", "78988c"), ("darkgreen", "4c7c58"), ("lightblue", "a4c8e0"), ("darkblue", "4c6494"), ("darkred", "8c3c34"), ("maroon", "8c3c34"), ("tan", "d2b48c"), ("ivory", "f2ecd8"), ("turquoise", "58b8b0"),
    ];
    let name = name.trim().to_lowercase();
    if name.len() == 7 && name.starts_with('#') && name[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        return Some(name[1..].to_string());
    }
    known.iter().find(|(n, _)| *n == name).map(|(_, h)| h.to_string())
}

/// Every building counts here, also small ones that the game file leaves out.
fn is_building(e: &Element) -> bool {
    !matches!(e.tag("building"), "" | "no" | "construction" | "ruins" | "bridge") && e.tag("location") != "underground"
}

/// Metres of half the width of a street, and the letter of its surface.
fn street(e: &Element) -> Option<(f64, u8, u8)> {
    if e.is("tunnel", &["yes"]) || e.is("area", &["yes"]) {
        return None;
    }
    let lanes = number(e, "lanes").map(|l| l.clamp(1.0, 8.0) * 3.2);
    let oneway = e.is("oneway", &["yes", "-1"]);
    let (width, letter, order) = match e.tag("highway") {
        "motorway" | "trunk" => (lanes.unwrap_or(if oneway { 10.0 } else { 14.0 }), b'1', 9),
        "primary" => (lanes.unwrap_or(if oneway { 8.0 } else { 11.0 }), b'1', 8),
        "secondary" => (lanes.unwrap_or(if oneway { 7.0 } else { 9.5 }), b'1', 7),
        "tertiary" => (lanes.unwrap_or(if oneway { 6.0 } else { 8.0 }).max(6.0), b'1', 6),
        "motorway_link" | "trunk_link" | "primary_link" | "secondary_link" | "tertiary_link" => (5.0, b'1', 5),
        "residential" | "unclassified" => (6.0, b'2', 4),
        "living_street" => (5.0, b'2', 4),
        "pedestrian" => (5.5, b'k', 3),
        "service" => (3.6, b'2', 2),
        "track" => (2.8, b'3', 1),
        "footway" | "path" | "cycleway" | "steps" => (2.0, b'3', 1),
        _ => return None,
    };
    Some((width, letter, order))
}

pub fn make(input: &Input) -> Model {
    let Input { elements, frame, from, tiles, pixels, .. } = *input;
    // a few famous buildings are only outlines on the map
    let made = crate::sights::sights(elements);
    let with: Vec<&Element> = match &made {
        Some((keep, new)) => elements.iter().zip(keep).filter(|(_, keep)| **keep).map(|(e, _)| *e).chain(new).collect(),
        None => elements.to_vec(),
    };
    let elements = &with[..];
    let scale = pixels as f64 / tiles as f64;
    let meters = frame.scale;
    let local = |p: Geo| {
        let q = frame.place(p);
        (q.0 - from.0, q.1 - from.1)
    };
    let sampler = input.photo.map(|p| Sampler::new(p, &frame, from));
    let sky = input.tint.map(|p| Sampler::new(p, &frame, from));
    let edge = tiles as f64;

    // ---------------------------------------------------------------- the ground
    let mut ground = vec![b'.'; pixels * pixels];
    let paint = |ground: &mut Vec<u8>, rings: &[Vec<Point>], letter: u8| {
        let big: Vec<Vec<Point>> = rings.iter().map(|r| r.iter().map(|p| (p.0 * scale, p.1 * scale)).collect()).collect();
        let side = pixels as f64;
        if big.iter().flatten().all(|p| p.0 < 0.0) || big.iter().flatten().all(|p| p.1 < 0.0) || big.iter().flatten().all(|p| p.0 > side) || big.iter().flatten().all(|p| p.1 > side) {
            return;
        }
        fill(&big, 1.0, |p| {
            if p.0 >= 0.0 && p.1 >= 0.0 && p.0 < side && p.1 < side {
                ground[p.1 as usize * pixels + p.0 as usize] = letter;
            }
        });
    };
    let shape = |e: &Element| -> Vec<Vec<Point>> { e.lines.iter().filter(|l| l.len() > 2).map(|l| l.iter().map(|p| local(*p)).collect()).collect() };
    let coast: Vec<Vec<Point>> = elements.iter().filter(|e| e.is("natural", &["coastline"])).map(|e| e.lines[0].iter().map(|p| local(*p)).map(|p| (p.0 * N as f64 / edge, p.1 * N as f64 / edge)).collect()).collect();
    // where the water is the sea: it has one level, whatever the heights say
    let mut salt = vec![0u8; pixels * pixels];
    for e in elements.iter().filter(|e| e.is("sea", &["yes"])) {
        paint(&mut salt, &shape(e), 1);
    }
    if !coast.is_empty() {
        crate::geometry::sea_mask(&coast, |x, y| {
            let (x0, y0) = ((x * pixels as f64) as usize, (y * pixels as f64) as usize);
            let step = pixels / (N * 4);
            for v in y0..(y0 + step.max(1)).min(pixels) {
                for u in x0..(x0 + step.max(1)).min(pixels) {
                    ground[v * pixels + u] = b'w';
                    salt[v * pixels + u] = 1;
                }
            }
        });
    }
    // first what the satellite saw, only where there is no water; the map paints over it
    let mut cover = vec![0u8; pixels * pixels];
    for e in elements.iter().filter(|e| !e.tag("cover").is_empty()) {
        let letter = match e.tag("cover") {
            "barren" => b'4',
            "shrub" | "moss" => b'5',
            "crop" => b'a',
            "grass" => b'g',
            "forest" | "mangrove" => b'9',
            "wetland" => b'6',
            "snow" => b'!',
            _ => continue,
        };
        paint(&mut cover, &shape(e), letter);
    }
    for (g, c) in ground.iter_mut().zip(&cover) {
        if *g == b'.' && *c != 0 {
            *g = *c;
        }
    }
    let mut areas: Vec<(f64, u8, Vec<Vec<Point>>)> = Vec::new();
    let mut pitches: Vec<&&Element> = Vec::new();
    for e in elements.iter().filter(|e| e.kind != Kind::Node) {
        let letter = match () {
            _ if e.is("amenity", &["parking"]) && e.is("parking", &["", "surface"]) => b'K',
            _ if e.is("leisure", &["track"]) => b'S',
            _ if e.is("leisure", &["swimming_pool"]) => b'u',
            _ if e.is("natural", &["sand", "beach"]) => b'b',
            _ if e.is("natural", &["scrub", "heath", "fell"]) => b'5',
            _ if e.is("natural", &["wetland", "mud"]) => b'6',
            _ if e.is("natural", &["bare_rock", "scree", "shingle", "rock"]) => b'4',
            _ if e.is("natural", &["glacier"]) => b'!',
            _ if e.is("landuse", &["vineyard"]) => b'7',
            _ if e.is("landuse", &["orchard"]) => b'8',
            _ if e.is("landuse", &["quarry", "landfill"]) => b'4',
            _ if e.is("aeroway", &["apron", "helipad"]) => b'%',
            _ if e.is("landuse", &["commercial", "retail"]) || e.is("place", &["square"]) || e.is("highway", &["pedestrian"]) && e.is("area", &["yes"]) => b'P',
            _ if e.is("landuse", &["industrial"]) => b'P',
            _ if e.is("man_made", &["pier", "breakwater"]) => b'k',
            _ if e.is("leisure", &["sports_centre", "stadium"]) => b'g',
            _ => match plan::area_letter(e) {
                Some(l) => l,
                None => continue,
            },
        };
        if e.is("leisure", &["pitch"]) && !e.tag("sport").is_empty() {
            pitches.push(e);
        }
        let rings = shape(e);
        let size = rings.iter().map(|r| plan::area(r)).fold(0.0, f64::max);
        if size * meters * meters > 15.0 {
            areas.push((size, letter, rings));
        }
    }
    areas.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (_, letter, rings) in &areas {
        // a square of paving does not cover the water
        paint(&mut ground, rings, *letter);
    }
    // rows of vines
    for e in elements.iter().filter(|e| e.is("landuse", &["vineyard"])) {
        for r in shape(e) {
            let Some((ax, ay)) = longest(&r) else { continue };
            let big: Vec<Point> = r.iter().map(|p| (p.0 * scale, p.1 * scale)).collect();
            fill(&[big], 1.0, |p| {
                if p.0 >= 0.0 && p.1 >= 0.0 && p.0 < pixels as f64 && p.1 < pixels as f64 {
                    let row = (-p.0 * ay + p.1 * ax).rem_euclid(3.6);
                    ground[p.1 as usize * pixels + p.0 as usize] = if row < 1.8 { b'7' } else { b'a' };
                }
            });
        }
    }
    for e in &pitches {
        for r in shape(e) {
            pitch(&mut ground, &r, e.tag("sport"), e.tag("surface"), scale, meters, pixels);
        }
    }
    // the photo tells lawns from paving where the map does not
    if let Some(s) = &sampler {
        for y in (0..pixels).step_by(2) {
            for x in (0..pixels).step_by(2) {
                if !b".PgI".contains(&ground[y * pixels + x]) {
                    continue;
                }
                let c = s.at(((x + 1) as f64 / scale, (y + 1) as f64 / scale));
                let green = c[1] - (c[0] + c[2]) / 2.0;
                let letter = if green > 5.0 { b'g' } else { b'P' };
                for (u, v) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                    if x + u < pixels && y + v < pixels && b".PgI".contains(&ground[(y + v) * pixels + x + u]) {
                        ground[(y + v) * pixels + x + u] = letter;
                    }
                }
            }
        }
    }

    // ---------------------------------------------------------------- streets and rails
    let stroke = |ground: &mut Vec<u8>, line: &[Point], width: f64, letter: u8, over_water: bool, dash: f64| {
        let r = (width / meters * scale / 2.0).max(0.5);
        let mut walked = 0.0;
        for pair in line.windows(2) {
            let (a, b) = ((pair[0].0 * scale, pair[0].1 * scale), (pair[1].0 * scale, pair[1].1 * scale));
            let length = (b.0 - a.0).hypot(b.1 - a.1);
            let steps = (length * 1.5).ceil().max(1.0) as usize;
            for k in 0..=steps {
                let t = k as f64 / steps as f64;
                let (x, y) = (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t);
                if x < -r || y < -r || x > pixels as f64 + r || y > pixels as f64 + r {
                    continue;
                }
                if dash > 0.0 && ((walked + length * t) / scale * meters / dash).fract() > 0.5 {
                    continue;
                }
                for v in (y - r).floor() as i64..=(y + r).floor() as i64 {
                    for u in (x - r).floor() as i64..=(x + r).floor() as i64 {
                        let (du, dv) = (u as f64 + 0.5 - x, v as f64 + 0.5 - y);
                        let near = du * du + dv * dv <= r.max(0.75) * r.max(0.75);
                        if near && u >= 0 && v >= 0 && u < pixels as i64 && v < pixels as i64 {
                            let i = v as usize * pixels + u as usize;
                            if over_water || ground[i] != b'w' {
                                ground[i] = letter;
                            }
                        }
                    }
                }
            }
            walked += length;
        }
    };
    let line = |e: &Element| -> Vec<Point> { e.lines[0].iter().map(|p| local(*p)).collect() };
    for e in elements.iter().filter(|e| e.kind == Kind::Way && !e.tag("waterway").is_empty() && e.is("tunnel", &["", "no"]) && !e.tag("layer").starts_with('-')) {
        // streets cross a brook without a word; over a canal they need a bridge
        let (width, letter) = match e.tag("waterway") {
            "river" => (number(e, "width").unwrap_or(10.0).clamp(4.0, 40.0), b'w'),
            "canal" => (number(e, "width").unwrap_or(8.0).clamp(3.0, 40.0), b'w'),
            "stream" => (number(e, "width").unwrap_or(2.6).clamp(2.0, 8.0), b')'),
            _ => (2.0, b')'),
        };
        stroke(&mut ground, &line(e), width, letter, true, 0.0);
    }
    for e in elements.iter().filter(|e| e.kind == Kind::Way && e.is("aeroway", &["runway", "taxiway"])) {
        let wide = e.is("aeroway", &["runway"]);
        stroke(&mut ground, &line(e), number(e, "width").unwrap_or(if wide { 45.0 } else { 15.0 }).clamp(8.0, 60.0), b'%', true, 0.0);
        if wide {
            stroke(&mut ground, &line(e), 1.4, b'=', true, 60.0);
        }
    }
    let mut ways: Vec<(i32, f64, u8, u8, &Element)> = Vec::new();
    for e in elements.iter().filter(|e| e.kind == Kind::Way) {
        if let Some((width, letter, order)) = street(e) {
            ways.push((number(e, "layer").unwrap_or(0.0) as i32, width, letter, order, e));
        }
    }
    ways.sort_by_key(|w| (w.0, w.3));
    let tracks: Vec<&&Element> = elements.iter().filter(|e| e.kind == Kind::Way && e.is("railway", &["rail", "light_rail"]) && e.is("tunnel", &["", "no"])).collect();
    for e in &tracks {
        stroke(&mut ground, &line(e), 5.5, b'y', e.is("bridge", &["yes"]), 0.0);
    }
    for e in &tracks {
        stroke(&mut ground, &line(e), 1.6, b'T', e.is("bridge", &["yes"]), 0.0);
    }
    let mut layers: Vec<i32> = ways.iter().map(|w| w.0).collect();
    layers.dedup();
    for layer in layers {
        let here = || ways.iter().filter(|w| w.0 == layer);
        for (_, width, _, order, e) in here().filter(|w| w.3 >= 4) {
            let bridge = !e.is("bridge", &["", "no"]);
            stroke(&mut ground, &line(e), width + if *order >= 4 && !bridge { 5.0 } else { 3.0 }, b'k', bridge, 0.0);
        }
        for (_, width, letter, _, e) in here() {
            stroke(&mut ground, &line(e), *width, *letter, !e.is("bridge", &["", "no"]), 0.0);
        }
        for (_, _, _, order, e) in here().filter(|w| w.3 >= 6) {
            let _ = order;
            stroke(&mut ground, &line(e), 0.5, b'd', !e.is("bridge", &["", "no"]), 16.0);
        }
    }
    for e in elements.iter().filter(|e| e.kind == Kind::Way && e.is("railway", &["tram"])) {
        stroke(&mut ground, &line(e), 0.6, b't', !e.is("bridge", &["", "no"]), 0.0);
    }

    // ---------------------------------------------------------------- buildings
    let mut shapes: Vec<Shape> = Vec::new();
    for e in elements.iter().filter(|e| e.kind != Kind::Node) {
        let part = !matches!(e.tag("building:part"), "" | "no");
        if !part && !is_building(e) {
            continue;
        }
        let rings = shape(e);
        let Some(outer) = rings.iter().max_by(|a, b| plan::area(a).total_cmp(&plan::area(b))) else { continue };
        let n = outer.len() as f64;
        let middle = (outer.iter().map(|p| p.0).sum::<f64>() / n, outer.iter().map(|p| p.1).sum::<f64>() / n);
        // a ring inside the outer one is a yard; a ring beside it is another piece of the same building
        let area = rings.iter().map(|r| {
            let n = r.len() as f64;
            let c = (r.iter().map(|p| p.0).sum::<f64>() / n, r.iter().map(|p| p.1).sum::<f64>() / n);
            let yard = !std::ptr::eq(r, outer) && inside(std::slice::from_ref(outer), c);
            if yard { -plan::area(r) } else { plan::area(r) }
        }).sum::<f64>().max(0.0) * meters * meters;
        if middle.0 < 0.0 || middle.1 < 0.0 || middle.0 >= edge || middle.1 >= edge || area < if part && number(e, "height").is_some_and(|h| h > 12.0) { 2.0 } else { 8.0 } {
            continue;
        }
        let bounds = rings.iter().flatten().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p.0), b[1].min(p.1), b[2].max(p.0), b[3].max(p.1)]);
        shapes.push(Shape { e, rings, middle, area, part, bounds });
    }
    // a building that consists of parts shows its parts
    let parts: Vec<&Shape> = shapes.iter().filter(|s| s.part).collect();
    let mut hidden = Vec::new();
    // outlines whose parts carry the building: without a height of their own they are only a plinth
    let mut plinth = Vec::new();
    for s in &shapes {
        let mine: Vec<&&Shape> = if s.part { Vec::new() } else { parts.iter().filter(|p| s.holds(p.middle)).collect() };
        let cover = mine.iter().map(|p| p.area).sum::<f64>() / s.area;
        let top = mine.iter().filter_map(|p| number(p.e, "height")).fold(0.0, f64::max);
        let whole = number(s.e, "height");
        hidden.push(cover > 0.5 || mine.len() >= 4 && cover > 0.12 && whole.is_some_and(|h| top > 0.8 * h));
        plinth.push(mine.len() >= 3 && whole.is_none());
    }
    let guess = Heights::new(&shapes, &frame, from, input.high, meters);
    let houses: Vec<&Shape> = shapes.iter().filter(|s| !s.part).collect();
    // the roofs from above, where they are not hidden by green: the others borrow from them
    let above: Vec<[f64; 3]> = sky.as_ref().filter(|_| sampler.is_none()).map_or(Vec::new(), |s| {
        houses.iter().filter(|h| h.area > 220.0).map(|h| mean(s, h, meters)).filter(|c| roofy(*c)).collect()
    });
    // half of the roofs of a place are redder than this
    let blush = {
        let mut l: Vec<f64> = above.iter().map(|c| c[0] - c[1]).collect();
        l.sort_by(f64::total_cmp);
        l.get(l.len() * 45 / 100).copied().unwrap_or(0.0).clamp(-4.0, 16.0)
    };
    // the same light everywhere: a dark picture is no dark city
    let light = {
        let mut l: Vec<f64> = above.iter().map(|c| c.iter().sum::<f64>() / 3.0).collect();
        l.sort_by(f64::total_cmp);
        l.get(l.len() / 2).map_or(1.0, |m| (146.0 / m).clamp(0.7, 1.7))
    };
    let titled = |e: &Element| is_tower(e) && e.kind == Kind::Node;
    let mut titles: Vec<String> = vec![String::new()];
    let mut buildings: Vec<Value> = Vec::new();
    let plants = flora(frame.center);
    let mut covered = 0.0;
    for (i, s) in shapes.iter().enumerate().filter(|(i, _)| !hidden[*i]) {
        let e = s.e;
        let group = if s.part { shapes.iter().position(|o| !o.part && o.holds(s.middle)) } else { None };
        let owner = group.map_or(e, |g| shapes[g].e);
        let mut tall = if s.part { height(e, s.area) } else { guess.of(s) }.clamp(2.5, 700.0);
        if plinth[i] {
            tall = tall.min(10.0);
        }
        // a shaft without a height ends where the part above it begins
        if s.part && e.tag("height").is_empty() && e.tag("building:levels").is_empty() {
            let above = parts.iter().filter(|p| s.holds(p.middle)).filter_map(|p| number(p.e, "min_height")).filter(|h| *h > 3.0).fold(f64::MAX, f64::min);
            if above < 200.0 {
                tall = above;
            }
        }
        // shells and domes without a height: the larger, the higher
        let curved = e.is("roof:shape", &["round", "spherical", "dome", "onion"]);
        let shell = s.part && curved && e.tag("height").is_empty() && e.tag("building:levels").is_empty();
        if shell {
            tall = (10.0 + 1.6 * s.area.sqrt()).min(60.0);
        }
        let base = number(e, "min_height").or(number(e, "building:min_level").map(|l| l * 3.2)).unwrap_or(0.0).clamp(0.0, tall - 0.5);
        if base < 1.0 {
            covered += s.area;
        }
        // the colour of the roof in the photo
        let photo = sampler.as_ref().map(|p| {
            let (mut sum, mut count) = ([0.0; 3], 0.0);
            fill(&s.rings, (1.5 / meters).max(0.02), |q| {
                let c = p.at(q);
                (0..3).for_each(|k| sum[k] += c[k]);
                count += 1.0;
            });
            if count > 0.0 { sum.map(|c: f64| c / count) } else { p.at(s.middle) }
        });
        let mut far = "";
        let photo = photo.or_else(|| {
            let sky = sky.as_ref()?;
            let c = Some(mean(sky, s, meters)).filter(|c| s.area > 90.0 && roofy(*c)).or_else(|| (above.len() > 30 && s.area > 90.0).then(|| above[i * 7919 % above.len()]))?;
            // one pixel holds several roofs: a little difference between neighbours
            far = if c[0] - c[1] > blush && c[0] > c[2] { "^" } else { "~" };
            let k = light * (0.9 + 0.2 * ((i * 2654435761) >> 7 & 255) as f64 / 255.0);
            Some(c.map(|c| (c * k).min(236.0)))
        });
        let red = photo.is_some_and(|c| if far.is_empty() { c[0] > c[2] + 28.0 && c[0] > c[1] + 14.0 } else { far == "^" && s.area < 700.0 && c[0] > c[2] + 14.0 });
        let material = match (e.tag("building:material"), owner.tag("building:material")) {
            ("", all) => all,
            (own, _) => own,
        };
        let old = ["monument", "ruins", "archaeological_site", "memorial", "city_gate", "triumphal_arch", "tomb"];
        let office = owner.is("building", &["public", "civic", "office", "commercial", "hotel", "apartments", "residential", "government", "retail", "train_station"]);
        // towers of glass are sights as well, but they do have windows
        let modern = material == "glass" || height(owner, s.area).max(tall) > 150.0 && material.is_empty() && e.tag("building:colour").is_empty();
        let sight = !modern && parts.len() > 2 && (owner.is("building", &["entertainment", "monument", "ruins", "tower", "triumphal_arch", "gate", "tomb", "mausoleum"]) || owner.is("historic", &old) && !office);
        let called = |names: &[&str]| names.iter().any(|n| owner.tag("name:en").contains(n) || owner.tag("name").contains(n));
        let faith = owner.tag("religion");
        let kind = match owner.tag("building") {
            "stadium" | "grandstand" => 'S',
            "greenhouse" | "glasshouse" if s.area > 120.0 => 'q',
            "storage_tank" | "silo" | "gasometer" | "water_tower" | "ger" | "digester" => 'O',
            "mosque" => 'M',
            _ if faith == "muslim" && owner.is("amenity", &["place_of_worship"]) => 'M',
            "synagogue" => 'Y',
            _ if faith == "jewish" && owner.is("amenity", &["place_of_worship"]) => 'Y',
            "temple" | "shrine" | "pagoda" => temple(frame.center, faith),
            _ if ["buddhist", "shinto", "hindu", "taoist", "confucian", "jain", "sikh", "chinese_folk"].contains(&faith) && owner.is("amenity", &["place_of_worship"]) => temple(frame.center, faith),
            // steel that one can see through: the Eiffel Tower and its sisters
            "entertainment" | "yes" | "roof" | "tower" | "monument" | "" if material == "metal" && tall > 15.0 => 'x',
            "church" | "cathedral" | "chapel" => 'h',
            "house" | "detached" | "semidetached_house" | "terrace" | "bungalow" | "farm" | "cabin" => 'd',
            "garage" | "garages" | "shed" | "carport" | "roof" | "hut" | "allotment_house" | "kiosk" | "greenhouse" => 'g',
            _ if owner.is("amenity", &["place_of_worship"]) => 'h',
            _ if called(&["Colosse", "Amphithe", "Amphiteat", "Amfiteat", "Arena di Verona", "Aqueduct", "Parthenon", "Παρθεν", "Temple of Heph", "Erechth", "Propylaea"]) && !office => 'a',
            _ if called(&["Taj Mahal", "Mausol", "Madras", "Medres", "Медресе", "Arc de Tr"]) && !office => 'p',
            _ if sight && (s.part || plinth[i]) => 'm',
            _ if owner.is("historic", &["archaeological_site", "ruins", "tomb", "city_gate"]) => 'm',
            _ => plan::house_letter(owner).unwrap_or(b'R') as char,
        };
        // flat tombs in the sand by the pyramids: no windows there
        let sand = kind == 'R' && plants == 'd' && tall < 12.0 && owner.is("building", &["yes", ""]) && { let (x, y) = ((s.middle.0 * scale) as usize, (s.middle.1 * scale) as usize); s.middle.0 >= 0.0 && s.middle.1 >= 0.0 && x < pixels && y < pixels && matches!(ground[y * pixels + x], b'b' | b'4') };
        let kind = if sand { 'm' } else { kind };
        let rise = number(e, "roof:height").filter(|h| *h >= 0.5).map_or(if shell { tall - 10.0 } else { 0.0 }, |h| h.min(tall));
        let roof = match e.tag("roof:shape") {
            // a slope needs to know how high and which way
            "skillion" if rise >= 2.0 && !e.tag("roof:direction").is_empty() => 7,
            "flat" | "skillion" => 0,
            "gabled" | "half-hipped" | "gambrel" | "saltbox" => 1,
            "hipped" | "mansard" => 2,
            "pyramidal" | "cone" | "spire" => 3,
            "dome" | "spherical" => 4,
            "round" => 5,
            "onion" => 6,
            "sail" => 8,
            _ if s.part => 0,
            _ if kind == 'h' && s.area < 1500.0 => 1,
            _ if red && far.is_empty() && tall < 24.0 && !matches!(kind, 'S' | 'q' | 'O' | 'M' | 'Y' | 'J' | 'T' | 'H') => 2,
            _ if matches!(kind, 'S' | 'q' | 'O' | 'M' | 'Y' | 'J' | 'T' | 'H') => 0,
            // nobody said: the page knows what is usual in the country
            _ if matches!(kind, 'd' | 'R' | 'C' | 'I') && tall < 27.0 && s.area < 1600.0 && (kind == 'd' || sampler.is_none()) => 9,
            _ => 0,
        };
        // one number: the shape, ten times the metres of the roof, and for a slope the way it goes down in steps of ten degrees
        let way = number(e, "roof:direction").filter(|_| roof >= 7).map_or(0, |d| {
            let d = (d - input.frame.angle).to_radians();
            ((-d.cos()).atan2(d.sin()).to_degrees().rem_euclid(360.0) / 10.0).round() as i32 % 36
        });
        let roof = if roof == 0 || roof == 9 { roof } else { roof + 10 * rise.round() as i32 + 10_000 * way };
        let title = title(owner);
        let title = titles.iter().position(|t| *t == title).unwrap_or_else(|| {
            titles.push(title);
            titles.len() - 1
        });
        let paint = |own: &str, all: &str| color(e.tag(own)).or_else(|| color(owner.tag(all))).unwrap_or_default();
        let rings: Vec<Vec<i32>> = s
            .rings
            .iter()
            .filter(|r| plan::area(r) * meters * meters > s.area.min(6.0) * 0.9)
            .map(|r| simplify(r, if s.area < 12.0 { 0.2 } else { 0.5 } / meters).iter().flat_map(|p| [(p.0 * FINE).round() as i32, (p.1 * FINE).round() as i32]).collect())
            .collect();
        let roof_color = match paint("roof:colour", "roof:colour") {
            c if !c.is_empty() => calm(c, 92.0),
            // shells covered with tiles are glazed and white, not terracotta
            _ if shell && e.tag("roof:material") == "roof_tiles" => "f6f2e8".into(),
            _ => photo.map(|c| format!("{far}{}", hex(c))).unwrap_or_else(|| {
                match e.tag("roof:material") {
                    "copper" => "78988c",
                    "roof_tiles" | "tile" | "tiles" => "a4624e",
                    "slate" => "6c7484",
                    "metal" | "zinc" | "metal_sheet" => "98a2b0",
                    "glass" => "94adbd",
                    "grass" => "86a26c",
                    "gold" => "e4b440",
                    "thatch" => "b49a62",
                    _ => "",
                }
                .into()
            }),
        };
        let wall = match paint("building:colour", "building:colour") {
            c if !c.is_empty() => calm(c, 84.0),
            _ => match material {
                "stone" | "limestone" => "dccfb2",
                "sandstone" => "dcc190",
                "marble" => "f0ece2",
                "brick" => "b8705a",
                "wood" | "timber_framing" => "b08a62",
                "concrete" if tall > 38.0 => "d6ccba",
                "" if tall > 38.0 && (e.is("roof:material", &["concrete"]) || material == "plaster") => "d6ccba",
                _ if kind == 'a' || kind == 'p' => "dcc8a4",
                _ if kind == 'm' && plants == 'd' => "d9bf92",
                _ if kind == 'm' => "e2d8c2",
                _ => "",
            }
            .to_string(),
        };
        // a church that is only an outline as high as its spire: a nave with a tower or a dome on it
        let side = s.area.sqrt();
        if kind == 'h' && !s.part && !plinth[i] && s.rings.len() == 1 && tall > 24.0 && s.area > 220.0 && tall > 0.75 * side {
            let nave = (tall * 0.42).max(10.0);
            let east = [owner.tag("name"), owner.tag("name:en")].iter().any(|n| n.chars().any(|c| ('\u{400}'..'\u{500}').contains(&c)) || n.contains("Orthodox"));
            let round = |x: f64, y: f64, r: f64| -> Vec<i32> { (0..12).flat_map(|k| { let a = k as f64 * std::f64::consts::PI / 6.0; [((x + r * a.cos()) * FINE).round() as i32, ((y + r * a.sin()) * FINE).round() as i32] }).collect() };
            let group = i as i32;
            buildings.push(json!(["h", (nave * 10.0) as i32, 0, 0, roof_color, wall, title, rings, group]));
            let mut add = |x: f64, y: f64, r: f64, top: f64, shape: i32, rise: f64| {
                let ring = round(x, y, (r / meters).max(3.0 / FINE));
                buildings.push(json!(["h", (top * 10.0) as i32, (nave * 10.0) as i32, shape + 10 * rise.round() as i32, roof_color, wall, title, [ring], group]));
            };
            if east {
                add(s.middle.0, s.middle.1, side * 0.16, tall, 6, side * 0.36);
                for (u, v) in [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
                    add(s.middle.0 + u * side * 0.24 / meters, s.middle.1 + v * side * 0.24 / meters, side * 0.085, nave + (tall - nave) * 0.6, 6, side * 0.2);
                }
            } else {
                add(s.middle.0, s.middle.1, side * 0.13, tall, 3, (tall - nave) * 0.5);
            }
            continue;
        }
        buildings.push(json!([kind.to_string(), (tall * 10.0) as i32, (base * 10.0) as i32, roof, roof_color, wall, title, rings, group.map_or(-1, |g| g as i32)]));
    }

    // ---------------------------------------------------------------- towers, tanks and city walls
    let disc = |p: Point, r: f64| -> Vec<i32> {
        (0..12).flat_map(|k| { let a = k as f64 * std::f64::consts::PI / 6.0; [((p.0 + r / meters * a.cos()) * FINE).round() as i32, ((p.1 + r / meters * a.sin()) * FINE).round() as i32] }).collect()
    };
    for e in elements.iter().filter(|e| titled(e)) {
        let p = local(e.lines[0][0]);
        if p.0 < 0.0 || p.1 < 0.0 || p.0 >= edge || p.1 >= edge {
            continue;
        }
        let under = shapes.iter().enumerate().find(|(_, s)| s.holds(p));
        let known = number(e, "height").filter(|h| *h > 5.0 && *h < 700.0);
        let form = e.tag("tower:type");
        // a building at this place that is as high as the tower is the tower
        if under.is_some_and(|(_, s)| s.area < 260.0 && number(s.e, "height").is_some() || parts.iter().any(|q| q.holds(p) && height(q.e, q.area) > 22.0)) {
            continue;
        }
        let group = under.map_or(-1, |(i, _)| i as i32);
        let tall_as = |h: f64| (known.unwrap_or(h) * 10.0) as i32;
        match e.tag("man_made") {
            "water_tower" if under.is_none() => {
                let h = known.unwrap_or(32.0);
                buildings.push(json!(["O", (h * 6.8) as i32, 0, 0, "", "", 0, [disc(p, 2.4)], -1]));
                buildings.push(json!(["O", (h * 10.0) as i32, (h * 6.6) as i32, 4 + 10 * 2, "", "", 0, [disc(p, 5.4)], -1]));
            }
            "storage_tank" | "silo" | "gasometer" if under.is_none() => buildings.push(json!(["O", tall_as(12.0), 0, 0, "", "", 0, [disc(p, 5.0)], -1])),
            "lighthouse" => buildings.push(json!(["O", tall_as(24.0), 0, 3 + 10 * 4, "c8453a", "f4f1ea", 0, [disc(p, 3.0)], group])),
            "chimney" => buildings.push(json!(["O", tall_as(45.0), 0, 0, "8a7f7a", "b98c78", 0, [disc(p, 2.0)], group])),
            "communications_tower" => buildings.push(json!(["x", tall_as(70.0), 0, 3 + 10 * 12, "c8453a", "d8d4d0", 0, [disc(p, 3.4)], group])),
            "mast" | "tower" if form == "communication" && known.is_some_and(|h| h >= 30.0) => buildings.push(json!(["x", tall_as(40.0), 0, 0, "c8453a", "d8d4d0", 0, [disc(p, 1.8)], group])),
            "tower" if form == "minaret" => buildings.push(json!(["M", tall_as(34.0), 0, 3 + 10 * 8, "", "", 0, [disc(p, 1.7)], -1])),
            "tower" if form == "bell_tower" => buildings.push(json!(["h", tall_as(30.0), 0, 3 + 10 * 8, "", "", 0, [disc(p, 3.2)], group])),
            "tower" if ["defensive", "watchtower", "observation"].contains(&form) && under.is_none() => buildings.push(json!(["W", tall_as(16.0), 0, 0, "", "", 0, [disc(p, 3.6)], -1])),
            "tower" if form == "cooling" => buildings.push(json!(["O", tall_as(100.0), 0, 0, "", "", 0, [disc(p, 34.0)], -1])),
            _ => {}
        }
    }
    for e in elements.iter().filter(|e| e.kind != Kind::Node && (e.is("barrier", &["city_wall"]) || is_tower(e))) {
        let wall = e.is("barrier", &["city_wall"]);
        let tall = number(e, "height").unwrap_or(if wall { 7.5 } else if e.is("man_made", &["tower"]) { 16.0 } else { 12.0 }).clamp(3.0, 300.0);
        let mut push = |ring: Vec<Point>, more: Vec<Vec<Point>>| {
            let n = ring.len() as f64;
            let c = (ring.iter().map(|p| p.0).sum::<f64>() / n, ring.iter().map(|p| p.1).sum::<f64>() / n);
            if c.0 < 0.0 || c.1 < 0.0 || c.0 >= edge || c.1 >= edge || !wall && shapes.iter().any(|s| s.holds(c)) {
                return;
            }
            let kind = if wall || e.is("man_made", &["tower"]) { 'W' } else { 'O' };
            let rings: Vec<Vec<i32>> = std::iter::once(ring).chain(more).map(|r| r.iter().flat_map(|p| [(p.0 * FINE).round() as i32, (p.1 * FINE).round() as i32]).collect()).collect();
            buildings.push(json!([kind.to_string(), (tall * 10.0) as i32, 0, 0, "", "", 0, rings, -1]));
        };
        let closed = e.lines[0].len() > 3 && e.lines[0].first() == e.lines[0].last();
        if e.kind == Kind::Way && !(closed && !wall) || wall && e.lines[0].first() != e.lines[0].last() {
            // a wall along a line, in pieces short enough to stand on a slope
            let l = simplify(&line(e), 0.8 / meters);
            let half = 1.5 / meters;
            for piece in l.windows(2) {
                let (a, b) = (piece[0], piece[1]);
                let length = (b.0 - a.0).hypot(b.1 - a.1);
                if length < 0.5 / meters {
                    continue;
                }
                let (ux, uy) = ((b.0 - a.0) / length, (b.1 - a.1) / length);
                let parts = (length * meters / 60.0).ceil().max(1.0);
                for k in 0..parts as usize {
                    let at = |t: f64, side: f64| (a.0 + ux * t - uy * side * half, a.1 + uy * t + ux * side * half);
                    let (t0, t1) = (length * k as f64 / parts - half * 0.8, length * (k + 1) as f64 / parts + half * 0.8);
                    push(vec![at(t0, -1.0), at(t1, -1.0), at(t1, 1.0), at(t0, 1.0)], Vec::new());
                }
            }
        } else {
            let mut rings = shape(e).into_iter().map(|r| simplify(&r, 0.4 / meters)).filter(|r| r.len() > 2).collect::<Vec<_>>().into_iter();
            let first = rings.next();
            // a whole fortress drawn as one area: only its edge is a wall
            if let Some(ring) = first.as_ref().filter(|r| wall && plan::area(r) * meters * meters > 6000.0 && rings.len() == 0 || wall && plan::area(r) * meters * meters > 60_000.0) {
                let n = ring.len();
                for k in 0..n {
                    let (a, b) = (ring[k], ring[(k + 1) % n]);
                    let length = (b.0 - a.0).hypot(b.1 - a.1);
                    if length < 0.5 / meters {
                        continue;
                    }
                    let (ux, uy, half) = ((b.0 - a.0) / length, (b.1 - a.1) / length, 2.0 / meters);
                    let parts = (length * meters / 60.0).ceil().max(1.0);
                    for k in 0..parts as usize {
                        let at = |t: f64, side: f64| (a.0 + ux * t - uy * side * half, a.1 + uy * t + ux * side * half);
                        let (t0, t1) = (length * k as f64 / parts - half * 0.8, length * (k + 1) as f64 / parts + half * 0.8);
                        push(vec![at(t0, -1.0), at(t1, -1.0), at(t1, 1.0), at(t0, 1.0)], Vec::new());
                    }
                }
            } else if let Some(first) = first {
                push(first, rings.collect());
            }
        }
    }

    // ---------------------------------------------------------------- boats in the harbours
    let mut boats: Vec<i32> = Vec::new();
    {
        let marinas: Vec<Vec<Vec<Point>>> = elements.iter().filter(|e| e.kind != Kind::Node && e.is("leisure", &["marina"])).map(|e| shape(e)).collect();
        let mut seat = |p: Point, seed: usize| {
            if p.0 < 0.0 || p.1 < 0.0 || p.0 >= edge || p.1 >= edge || boats.len() > 6000 || seed * 2654435761 % 10 < 3 {
                return;
            }
            let i = (p.1 * scale) as usize * pixels + (p.0 * scale) as usize;
            if ground[i] == b'w' && marinas.iter().any(|m| inside(m, p)) {
                boats.extend([(p.0 * FINE) as i32, (p.1 * FINE) as i32]);
            }
        };
        if !marinas.is_empty() {
            for e in elements.iter().filter(|e| e.is("man_made", &["pier"]) && e.kind != Kind::Node) {
                let mut k = e.lines[0].len() * 31;
                for pair in line(e).windows(2) {
                    let (a, b) = (pair[0], pair[1]);
                    let length = (b.0 - a.0).hypot(b.1 - a.1);
                    let (ux, uy) = ((b.0 - a.0) / length.max(1e-9), (b.1 - a.1) / length.max(1e-9));
                    let mut t = 2.5 / meters;
                    while t < length {
                        for side in [-1.0, 1.0] {
                            k += 1;
                            let off = side * 6.0 / meters;
                            seat((a.0 + ux * t - uy * off, a.1 + uy * t + ux * off), k);
                        }
                        t += 6.5 / meters;
                    }
                }
            }
        }
    }

    // ---------------------------------------------------------------- trees
    let mut trees: Vec<i32> = Vec::new();
    let mut seed = 77u32;
    let mut random = || {
        seed = seed.wrapping_mul(1103515245).wrapping_add(12345);
        (seed >> 16 & 0x7fff) as f64 / 32768.0
    };
    let mut taken = vec![false; pixels * pixels];
    for s in &shapes {
        let big: Vec<Vec<Point>> = s.rings.iter().map(|r| r.iter().map(|p| (p.0 * scale, p.1 * scale)).collect()).collect();
        fill(&big, 1.0, |p| {
            if p.0 >= 0.0 && p.1 >= 0.0 && p.0 < pixels as f64 && p.1 < pixels as f64 {
                taken[p.1 as usize * pixels + p.0 as usize] = true;
            }
        });
    }
    let at = |p: Point| (p.0 >= 0.0 && p.1 >= 0.0 && p.0 < edge && p.1 < edge).then(|| (p.1 * scale) as usize * pixels + (p.0 * scale) as usize);
    let mut plant = |p: Point, kind: i32, taken: &mut Vec<bool>| {
        if let Some(i) = at(p).filter(|i| !taken[*i]) {
            // two trees do not share a place
            let r = (2.2 / meters * scale) as i64;
            for v in -r..=r {
                for u in -r..=r {
                    let j = i as i64 + v * pixels as i64 + u;
                    if j >= 0 && (j as usize) < taken.len() {
                        taken[j as usize] = true;
                    }
                }
            }
            trees.extend([(p.0 * FINE) as i32, (p.1 * FINE) as i32, kind]);
        }
    };
    for e in elements.iter() {
        if e.is("natural", &["tree"]) && e.kind == Kind::Node {
            plant(local(e.lines[0][0]), if e.is("leaf_type", &["needleleaved"]) { 2 } else { 0 }, &mut taken);
        } else if e.is("natural", &["tree_row"]) && e.kind == Kind::Way {
            let line = line(e);
            let mut walked = 0.0;
            for pair in line.windows(2) {
                let length = (pair[1].0 - pair[0].0).hypot(pair[1].1 - pair[0].1) * meters;
                while walked < length {
                    let t = walked / length;
                    plant((pair[0].0 + (pair[1].0 - pair[0].0) * t, pair[0].1 + (pair[1].1 - pair[0].1) * t), 0, &mut taken);
                    walked += 8.0;
                }
                walked -= length;
            }
        }
    }
    // the photo must show some green at all: many are from early spring
    let leaves = sampler.as_ref().filter(|s| {
        let mut green = 0;
        for k in 0..2500 {
            let c = s.at(((k % 50) as f64 / 50.0 * edge, (k / 50) as f64 / 50.0 * edge));
            green += (c[1] - (c[0] + c[2]) / 2.0 > 9.0 && c[1] < 145.0) as i32;
        }
        green > 60
    });
    // orchards stand in rows
    for e in elements.iter().filter(|e| e.is("landuse", &["orchard"])) {
        for r in shape(e) {
            let Some((ax, ay)) = longest(&r) else { continue };
            let d = 7.0 / meters;
            let side = r.iter().fold([f64::MAX, f64::MIN, f64::MAX, f64::MIN], |b, p| {
                let (u, v) = (p.0 * ax + p.1 * ay, -p.0 * ay + p.1 * ax);
                [b[0].min(u), b[1].max(u), b[2].min(v), b[3].max(v)]
            });
            let (n, m) = (((side[1] - side[0]) / d) as usize, ((side[3] - side[2]) / d) as usize);
            for k in 0..(n * m).min(20_000) {
                let (u, v) = (side[0] + ((k % n) as f64 + 0.5) * d, side[2] + ((k / n) as f64 + 0.5) * d);
                let p = (u * ax - v * ay, u * ay + v * ax);
                if inside(std::slice::from_ref(&r), p) && at(p).is_some_and(|i| ground[i] == b'8') {
                    plant(p, 1, &mut taken);
                }
            }
        }
    }
    let runway = ground.iter().filter(|g| **g == b'%').count() > 400;
    // bare countries have few trees outside their woods
    let few = match plants {
        'l' => 0.2,
        'd' | 'e' => 0.45,
        'o' | 'c' => 0.6,
        _ => 1.0,
    };
    let fields: Vec<(Point, Point)> = elements.iter().filter(|e| e.kind == Kind::Way && e.is("aeroway", &["runway", "taxiway"])).flat_map(|e| line(e).windows(2).map(|w| (w[0], w[1])).collect::<Vec<_>>()).collect();
    let step = (if meters > 30.0 { 11.0 } else { 7.5 }) / meters;
    let count = (edge / step) as usize;
    for j in 0..count {
        for i in 0..count {
            let p = ((i as f64 + 0.15 + 0.7 * random()) * step, (j as f64 + 0.15 + 0.7 * random()) * step);
            let Some(k) = at(p) else { continue };
            let chance = match (ground[k], leaves) {
                (b'F', _) => if plants == 'l' { 0.4 } else { 0.85 },
                (b'9', None) => 0.5,
                (b'5', _) => 0.2,
                (b'6', _) => 0.1,
                (b'4' | b'!' | b'7' | b'8', _) => 0.0,
                (b'.' | b'g' | b'p' | b'c' | b'a', Some(s)) => {
                    let c = s.at(p);
                    let green = c[1] - (c[0] + c[2]) / 2.0;
                    // crowns are darker than lawns
                    if green > 8.0 && c[1] < 128.0 { 0.75 } else { 0.03 }
                }
                (b'p', None) => 0.3,
                (b'c', None) => 0.45,
                (b'.' | b'g', None) => 0.13,
                (b'a', None) => 0.16,
                _ => 0.0,
            };
            // from above one sees which yards are green and which are bare; nothing tall grows by a runway
            let chance = match (&sky, leaves, ground[k]) {
                (_, _, b'.' | b'g' | b'a' | b'5') if fields.iter().any(|(a, b)| beside(p, *a, *b) * meters < 110.0) || runway && (0..24).any(|k| {
                    let (a, r) = (k as f64 * 0.785, (25.0 + 25.0 * (k / 8) as f64) / meters);
                    at((p.0 + a.cos() * r, p.1 + a.sin() * r)).is_some_and(|i| ground[i] == b'%')
                }) => 0.0,
                (Some(s), None, b'.' | b'g' | b'p' | b'a' | b'c' | b'5') => {
                    let c = s.at(p);
                    few * chance * ((2.0 * c[1] - c[0] - c[2] - 4.0) / 11.0).clamp(0.08, 2.2)
                }
                _ => chance,
            };
            if random() < chance {
                let kind = if ground[k] == b'F' && random() < 0.35 { 2 } else { (random() * 2.0) as i32 };
                plant(p, kind, &mut taken);
            }
        }
    }

    // ---------------------------------------------------------------- lines for cars, and names
    let lines: Vec<Value> = ways
        .iter()
        .filter(|w| w.3 >= 4 && w.0 == 0)
        .map(|w| json!([w.3, w.4.is("oneway", &["yes"]) as u8, line(w.4).iter().flat_map(|p| [(p.0 * FINE).round() as i32, (p.1 * FINE).round() as i32]).collect::<Vec<_>>()]))
        .collect();
    let letter = |p: Point| {
        let at = |v: f64| ((v / edge * pixels as f64) as usize).min(pixels - 1);
        ground[at(p.1) * pixels + at(p.0)]
    };
    // the colours of the ground and of the water as a satellite sees them, for each second tile
    let tint = sky.as_ref().map(|s| {
        let n = tiles / 2;
        let cells: Vec<u32> = (0..n * n)
            .map(|k| {
                let c = s.at((k as f64 % n as f64 * 2.0 + 1.0, (k / n) as f64 * 2.0 + 1.0));
                c.iter().fold(0, |a, c| a << 5 | (c / 8.0).clamp(0.0, 31.0) as u32)
            })
            .collect();
        let (mut sum, mut count) = ([0.0; 3], 0.0);
        for k in 0..64 * 64 {
            let p = ((k % 64) as f64 / 64.0 * edge + 0.5, (k / 64) as f64 / 64.0 * edge + 0.5);
            let far = [(-1.5, 0.0), (1.5, 0.0), (0.0, -1.5), (0.0, 1.5), (0.0, 0.0)].iter().all(|d| at((p.0 + d.0, p.1 + d.1)).is_some_and(|i| ground[i] == b'w'));
            if far {
                let c = s.at(p);
                (0..3).for_each(|i| sum[i] += c[i]);
                count += 1.0;
            }
        }
        json!({ "ground": cells, "water": if count > 8.0 { sum.map(|c: f64| (c / count).round() as i32).to_vec() } else { Vec::new() } })
    });
    let relief = input.terrain.map(|t| relief(t, &frame, from, tiles, &letter, &|p| salt[((p.1 * scale) as usize).min(pixels - 1) * pixels + ((p.0 * scale) as usize).min(pixels - 1)] == 1));
    Model {
        tiles,
        pixels,
        ground,
        rest: json!({
            "tiles": tiles,
            "pixels": pixels,
            "meters": meters,
            "angle": frame.angle,
            "buildings": buildings,
            "titles": titles,
            "trees": trees,
            "boats": boats,
            "tint": tint,
            "flora": plants.to_string(),
            "land": country(frame.center),
            "lines": lines,
            "names": names(elements, local, edge),
            "relief": relief,
            "covered": covered / (edge * meters).powi(2),
            "photo": input.photo.is_some(),
        }),
    }
}

/// The heights of the ground in tenths of a metre above the lowest point, for the corner of every second tile.
/// `letter` gives the letter of the ground at a point of the square.
pub fn relief(t: &Terrain, frame: &Frame, from: Point, tiles: usize, letter: &dyn Fn(Point) -> u8, salt: &dyn Fn(Point) -> bool) -> Vec<i32> {
    let water = |p: Point| letter(p) == b'w';
    let side = tiles / RELIEF + 1;
    let point = |i: usize| ((i % side * RELIEF) as f64, (i / side * RELIEF) as f64);
    let mut all: Vec<f64> = (0..side * side)
        .map(|i| {
            let p = point(i);
            let h = t.at(frame.geo((p.0 + from.0, p.1 + from.1)));
            // the data also has the bottom of the sea
            if h < 0.0 && water(p) { h.max(-1.0) } else { h.max(-12.0) }
        })
        .collect();
    let around = |i: usize, reach: i32| {
        let (x, y) = ((i % side) as i32, (i / side) as i32);
        let inside = move |v: i32| v >= 0 && v < side as i32;
        (y - reach..=y + reach).flat_map(move |b| (x - reach..=x + reach).map(move |a| (a, b))).filter(move |&(a, b)| inside(a) && inside(b)).map(move |(a, b)| b as usize * side + a as usize)
    };
    // Some sources have false peaks, and some measure the land from another level than the sea (Iceland).
    let wet: Vec<bool> = (0..side * side).map(|i| water(point(i))).collect();
    let mut shore: Vec<f64> = (0..side * side).filter(|&i| !wet[i] && around(i, 1).any(|k| wet[k])).map(|i| all[i]).collect();
    let mut open: Vec<f64> = (0..side * side).filter(|&i| wet[i]).map(|i| all[i]).collect();
    shore.sort_by(f64::total_cmp);
    open.sort_by(f64::total_cmp);
    // the sea has one level, and no land lies lower
    let sea: Vec<bool> = (0..side * side).map(|i| wet[i] && salt(point(i))).collect();
    let mut deep: Vec<f64> = (0..side * side).filter(|&i| sea[i]).map(|i| all[i]).collect();
    if deep.len() > 12 {
        deep.sort_by(f64::total_cmp);
        let low = if shore.is_empty() { f64::MAX } else { shore[shore.len() / 5] - 1.0 };
        let level = deep[deep.len() / 2].min(low.max(0.0));
        (0..side * side).for_each(|i| all[i] = if sea[i] { level } else { all[i].max(level) });
    }
    // cliffs also stand high above the sea, but there the water itself has one level
    let torn = open.iter().filter(|h| **h > open[open.len() / 2] + 40.0).count() * 12 > open.len();
    if torn && shore.len() > 20 && shore[shore.len() / 5] - open[open.len() / 2] > 25.0 {
        let level = shore[shore.len() / 5] - 1.0;
        (0..side * side).for_each(|i| all[i] = if wet[i] { level } else { all[i].max(level) });
    }
    let raw = all.clone();
    for i in 0..side * side {
        let others = around(i, 1).filter(|k| *k != i).map(|k| raw[k]).fold(f64::MIN, f64::max);
        if sea[i] {
            continue;
        }
        if raw[i] > others + 60.0 {
            all[i] = others;
        }
        // water does not rise above the land around it
        let land = around(i, 3).filter(|k| !wet[*k]).map(|k| raw[k]).fold(f64::MAX, f64::min);
        if wet[i] && raw[i] > land + 3.0 {
            all[i] = land;
        }
    }
    // streets and tracks are built level: along them the ground follows the slope, but not its bumps
    let built: Vec<bool> = (0..side * side)
        .map(|i| {
            let p = point(i);
            (0..49).any(|k| b"12dTt".contains(&letter(((p.0 + (k % 7 - 3) as f64 * 0.5).max(0.0), (p.1 + (k / 7 - 3) as f64 * 0.5).max(0.0)))))
        })
        .collect();
    // flat ground is softened, since the elevations have noise from buildings; a real slope keeps its shape
    let smooth: Vec<f64> = (0..side * side)
        .map(|i| {
            if sea[i] {
                return all[i];
            }
            let (mut sum, mut count, mut low, mut high) = (0.0, 0.0, f64::MAX, f64::MIN);
            for k in around(i, 2) {
                sum += all[k];
                count += 1.0;
                low = low.min(all[k]);
                high = high.max(all[k]);
            }
            let steep = ((high - low) / (4.0 * RELIEF as f64 * frame.scale) - 0.12) / 0.2;
            let near = around(i, 1).map(|k| all[k]).sum::<f64>() / around(i, 1).count() as f64;
            let calm = sum / count;
            let keep = steep.clamp(0.0, 1.0);
            if built[i] {
                let (x, y) = ((i % side) as i32, (i / side) as i32);
                let (sum, all) = around(i, 2).fold((0.0, 0.0), |(s, w), k| {
                    let (dx, dy) = ((k % side) as i32 - x, (k / side) as i32 - y);
                    let v = [6.0, 4.0, 1.0][dx.unsigned_abs() as usize] * [6.0, 4.0, 1.0][dy.unsigned_abs() as usize];
                    (s + all[k] * v, w + v)
                });
                return sum / all;
            }
            // from the wide mean over the near mean to the height itself
            if keep < 0.5 { calm + (near - calm) * keep * 2.0 } else { near + (all[i] - near) * (keep * 2.0 - 1.0) }
        })
        .collect();
    let low = smooth.iter().copied().fold(f64::MAX, f64::min);
    smooth.iter().map(|h| ((h - low) * 10.0).round() as i32).collect()
}

/// "Hala Banacha", or "Grójecka 43".
fn title(e: &Element) -> String {
    let name = e.tag("name");
    let address = format!("{} {}", e.tag("addr:street"), e.tag("addr:housenumber")).trim().to_string();
    match (name.is_empty(), address.is_empty()) {
        (true, _) => address,
        (false, true) => name.to_string(),
        (false, false) => format!("{name}\n{address}"),
    }
}

fn inside(rings: &[Vec<Point>], p: Point) -> bool {
    let mut odd = false;
    for ring in rings {
        for pair in ring.windows(2) {
            let (a, b) = (pair[0], pair[1]);
            if (a.1 <= p.1) != (b.1 <= p.1) && p.0 < a.0 + (b.0 - a.0) * (p.1 - a.1) / (b.1 - a.1) {
                odd = !odd;
            }
        }
    }
    odd
}

/// Leave out points that change the line by less than `limit`.
fn simplify(line: &[Point], limit: f64) -> Vec<Point> {
    let mut out = vec![line[0]];
    for i in 1..line.len() - 1 {
        let (a, p, b) = (*out.last().unwrap(), line[i], line[i + 1]);
        let length = (b.0 - a.0).hypot(b.1 - a.1);
        let off = if length < 1e-9 { f64::MAX } else { ((b.0 - a.0) * (a.1 - p.1) - (a.0 - p.0) * (b.1 - a.1)).abs() / length };
        if off > limit {
            out.push(p);
        }
    }
    out.push(line[line.len() - 1]);
    out
}

/// Names of districts, squares, parks and streets, the important ones first.
fn names(elements: &[&Element], local: impl Fn(Geo) -> Point, edge: f64) -> Vec<Value> {
    let mut found: Vec<(f64, Point, String)> = Vec::new();
    let mut streets: std::collections::BTreeMap<&str, (f64, Vec<Point>)> = Default::default();
    let on = |p: &Point| p.0 > 1.0 && p.1 > 1.0 && p.0 < edge - 1.0 && p.1 < edge - 1.0;
    for e in elements.iter().filter(|e| !e.tag("name").is_empty()) {
        let line: Vec<Point> = e.lines[0].iter().map(|p| local(*p)).collect();
        if let (Kind::Way, Some((_, _, order))) = (e.kind, street(e)) {
            if order >= 3 {
                let s = streets.entry(e.tag("name")).or_default();
                let weight = [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 2.2, 3.5, 5.0, 5.0][order as usize];
                for pair in line.windows(2).filter(|p| on(&p[0])) {
                    s.0 += weight * (pair[1].0 - pair[0].0).hypot(pair[1].1 - pair[0].1);
                    s.1.push(pair[0]);
                }
            }
            continue;
        }
        let n = line.len() as f64;
        let at = (line.iter().map(|p| p.0).sum::<f64>() / n, line.iter().map(|p| p.1).sum::<f64>() / n);
        let size = if e.kind == Kind::Node { 0.0 } else { plan::area(&line) };
        let weight = match () {
            _ if e.is("place", &["suburb", "town", "village"]) => 400.0,
            _ if e.is("place", &["quarter", "neighbourhood"]) => 90.0,
            _ if e.is("place", &["square"]) => 60.0 + size,
            _ if e.is("leisure", &["park", "stadium"]) || e.is("natural", &["water"]) => 20.0 + size,
            _ if is_building(e) && (!e.tag("wikidata").is_empty() || !e.tag("wikipedia").is_empty()) => 25.0 + size * 6.0,
            _ => continue,
        };
        if on(&at) && !found.iter().any(|f| f.2 == e.tag("name")) {
            found.push((weight, at, e.tag("name").to_string()));
        }
    }
    for (name, (weight, points)) in streets {
        if points.len() > 1 {
            found.push((weight, points[points.len() / 2], name.to_string()));
        }
    }
    found.sort_by(|a, b| b.0.total_cmp(&a.0));
    found.truncate(260);
    found.into_iter().map(|(w, p, name)| json!([(p.0 * FINE) as i32, (p.1 * FINE) as i32, name, w.round()])).collect()
}
