//! From map data to a plan of 128 x 128 tiles: streets, land use, public buildings, and signs.
use crate::geometry::{self, Frame, N, Point, cells};
use crate::osm::{Element, Geo, Kind};
use crate::roads::{self, Net, STEPS, Style, grow, length, merge, near, parts, runs, samples, tile};
use std::collections::BTreeMap;

pub struct Facility {
    pub kind: &'static str,
    pub x: usize,
    pub y: usize,
    /// Fits on a label of the game.
    pub name: String,
    /// The full name.
    pub title: String,
}

/// A building of the game that stands for one or more real ones.
pub struct Lot {
    pub kind: u8,
    pub x: usize,
    pub y: usize,
    pub size: usize,
    pub floors: u8,
}

pub struct Plan {
    /// One letter for each tile, row by row: r street, t rail, x crossing, w water, W and T for a
    /// street or a rail over water, m median, R C I buildings, p park, F forest, s sport,
    /// a allotments, c cemetery, y railway land, f water works, and a dot for open land.
    pub land: Vec<u8>,
    pub places: Vec<Facility>,
    pub lots: Vec<Lot>,
    pub signs: Vec<(usize, usize, String)>,
    pub frame: Frame,
    /// Heights of the tile corners, 129 x 129 row by row.
    pub heights: Vec<u8>,
}

/// The side of a public building in tiles.
pub fn size(kind: &str) -> usize {
    match kind {
        "college" | "stadium" | "plant" => 4,
        "library" | "station" | "bus" | "church" | "tower" | "treat" => 2,
        _ => 3,
    }
}

const MAJOR: [&str; 4] = ["motorway", "trunk", "primary", "secondary"];

fn class(e: &Element) -> u8 {
    match e.tag("highway") {
        h if MAJOR.contains(&h) => 3,
        "tertiary" => 2,
        "unclassified" | "residential" | "living_street" => 1,
        // promenades of an old town; squares are drawn as areas
        "pedestrian" if e.tag("area") != "yes" && !e.tag("name").is_empty() => 1,
        _ => 0,
    }
}

struct Street<'a> {
    name: String,
    ways: Vec<&'a Element>,
}

impl Street<'_> {
    fn pieces(&self, frame: &Frame, wanted: u8) -> Vec<Vec<Point>> {
        merge(self.ways.iter().filter(|e| class(e) == wanted).map(|e| (frame.line(&e.lines[0]), e.is("oneway", &["yes", "-1"]))).collect())
    }
    fn length(&self, frame: &Frame) -> f64 {
        self.ways.iter().flat_map(|e| runs(&frame.line(&e.lines[0]))).map(|r| length(&r)).sum()
    }
    /// The share of the major part that has a second carriageway in the other direction close by.
    fn dual(&self, frame: &Frame) -> bool {
        let mut points: Vec<(Point, Point)> = Vec::new();
        for e in self.ways.iter().filter(|e| class(e) == 3 && e.is("oneway", &["yes"])) {
            for run in runs(&frame.line(&e.lines[0])) {
                points.extend(run.windows(2).step_by(2).map(|p| (p[0], (p[1].0 - p[0].0, p[1].1 - p[0].1))));
            }
        }
        let (min, max) = (4.0 / frame.scale, 60.0 / frame.scale);
        let paired = points
            .iter()
            .filter(|(p, d)| {
                points.iter().any(|(q, e)| {
                    let gap = (p.0 - q.0).hypot(p.1 - q.1);
                    gap > min && gap < max && d.0 * e.0 + d.1 * e.1 < -0.7 * d.0.hypot(d.1) * e.0.hypot(e.1)
                })
            })
            .count();
        let all: f64 = self.ways.iter().filter(|e| class(e) == 3).flat_map(|e| runs(&frame.line(&e.lines[0]))).map(|r| r.len() as f64 / 2.0).sum();
        paired as f64 > 0.45 * all
    }
}

fn levels(e: &Element) -> Option<f32> {
    let number = |key| e.tag(key).trim_end_matches(" m").replace(',', ".").parse::<f32>().ok();
    number("building:levels").or_else(|| number("height").map(|h| h / 3.4)).map(|l| l.clamp(1.0, 120.0))
}

/// The number of floors for the 3D view, or nothing if this is no building.
pub fn floors_of(e: &Element) -> Option<f32> {
    (building_use(e) != 0).then(|| levels(e).unwrap_or(if e.is("building", &["apartments"]) { 5.0 } else { 2.0 }))
}

fn building_use(e: &Element) -> u8 {
    match e.tag("building") {
        "" | "no" | "allotment_house" | "bridge" | "gazebo" | "toilets" => 0,
        "yes" => match () {
            _ if !e.tag("office").is_empty() || !e.tag("shop").is_empty() || !e.tag("amenity").is_empty() || !e.tag("tourism").is_empty() => b'C',
            _ => b'?',
        },
        "apartments" | "house" | "detached" | "semidetached_house" | "residential" | "dormitory" | "terrace" | "bungalow" | "farm" | "cabin" => b'R',
        "industrial" | "warehouse" | "hangar" | "depot" | "garages" | "farm_auxiliary" | "barn" | "manufacture" | "storage_tank" => b'I',
        "garage" | "shed" | "roof" | "carport" | "greenhouse" | "hut" | "ruins" | "construction" | "service" => 0,
        _ => b'C',
    }
}

/// The letter of an area on the map, or nothing.
pub fn area_letter(e: &Element) -> Option<u8> {
    Some(match (e.tag("natural"), e.tag("landuse"), e.tag("leisure"), e.tag("amenity")) {
        ("water", ..) => b'w',
        ("wood" | "scrub", ..) | (_, "forest", ..) => b'F',
        (_, "cemetery", ..) | (.., "grave_yard") => b'c',
        (_, _, "pitch" | "track" | "stadium" | "sports_centre", _) => b's',
        (_, _, "park" | "garden" | "nature_reserve" | "golf_course" | "common", _) | (_, "recreation_ground" | "meadow" | "grass" | "village_green", ..) | ("grassland", ..) => b'p',
        (_, "allotments" | "farmland" | "orchard" | "vineyard", ..) => b'a',
        (_, "railway", ..) => b'y',
        _ if e.is("man_made", &["water_works"]) => b'f',
        _ => return None,
    })
}

/// The letter of a building on the map, or nothing if this is no building.
pub fn house_letter(e: &Element) -> Option<u8> {
    match building_use(e) {
        0 => None,
        b'?' => Some(b'R'),
        letter => Some(letter),
    }
}

/// 3 for a major street, 1 for a small one, 0 for rails.
pub fn way_class(e: &Element) -> Option<u8> {
    match class(e) {
        0 if e.is("railway", &["rail", "light_rail"]) && e.is("tunnel", &["", "no"]) => Some(0),
        0 => None,
        c => Some(c),
    }
}

/// Names for the map: districts, squares and the largest parks, the important ones first.
pub fn map_names<'a>(elements: impl Iterator<Item = &'a Element>, place: impl Fn(Geo) -> Point) -> Vec<(Point, String)> {
    let mut found: Vec<(f64, Point, String)> = Vec::new();
    for e in elements.filter(|e| !e.tag("name").is_empty()) {
        let line: Vec<Point> = e.lines[0].iter().map(|p| place(*p)).collect();
        let at = center(&line);
        let size = if e.kind == Kind::Node { 0.0 } else { area(&line) };
        let weight = match () {
            _ if e.is("place", &["suburb", "town", "village"]) => 9000.0,
            _ if e.is("place", &["quarter", "neighbourhood"]) => 900.0,
            _ if e.is("place", &["square"]) => 30.0 + size,
            _ if e.is("leisure", &["park"]) || e.is("natural", &["water"]) => size,
            _ => continue,
        };
        let name = e.tag("name");
        if weight > 30.0 && at.0 > 2.0 && at.1 > 6.0 && at.0 < 254.0 && at.1 < 254.0 && !found.iter().any(|f| f.2 == name) {
            found.push((weight, at, name.to_string()));
        }
    }
    found.sort_by(|a, b| b.0.total_cmp(&a.0));
    found.truncate(60);
    found.into_iter().map(|(_, at, name)| (at, name)).collect()
}

/// Text that the game can show: plain letters, 23 at most.
pub fn plain(text: &str) -> String {
    let text: String = deunicode::deunicode(text).chars().filter(|c| c.is_ascii_alphanumeric() || " .-/'&".contains(*c)).collect();
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A street name for a sign: "Aleje Jerozolimskie" is "Al. Jerozolimskie", and a person keeps the last name.
pub fn street_sign(name: &str) -> String {
    let mut text = String::new();
    let mut quoted = false;
    for c in name.chars() {
        match c {
            '„' | '“' if !quoted => quoted = true,
            '”' | '"' | '“' => quoted = !quoted && c == '"',
            _ if !quoted => text.push(c),
            _ => {}
        }
    }
    let mut words: Vec<String> = plain(&text).split(' ').map(str::to_string).collect();
    // "Bitwy Warszawskiej 1920 roku"
    if let Some(at) = words.iter().skip(1).position(|w| w.chars().all(|c| c.is_ascii_digit())) {
        if words.get(at + 2).is_some_and(|w| w.starts_with(|c: char| c.is_ascii_lowercase())) {
            words.truncate(at + 1);
        }
    }
    for word in &mut words {
        let short = match word.as_str() {
            "Aleja" | "Aleje" => "Al.",
            "Plac" | "plac" => "Pl.",
            "park" => "Park",
            "skwer" => "Skwer",
            "Street" => "St",
            "Avenue" => "Ave",
            "Boulevard" => "Blvd",
            "Expressway" => "Expy",
            "Road" => "Rd",
            _ => continue,
        };
        *word = short.into();
    }
    words.retain(|w| w != "ulica");
    let mut from = 0;
    while words.len() - from > 1 && words[from..].join(" ").len() > 21 {
        from += 1;
    }
    clip(&words[from..].join(" "))
}

fn clip(text: &str) -> String {
    text.chars().take(23).collect::<String>().trim().to_string()
}

fn name_of(e: &Element) -> &str {
    // the game has Latin letters only
    let latin = |s: &str| s.chars().all(|c| (c as u32) < 0x250);
    match (e.tag("name"), e.tag("name:en")) {
        (name, english) if !latin(name) && !english.is_empty() => english,
        (name, _) => name,
    }
}

fn center(ring: &[Point]) -> Point {
    let n = ring.len() as f64;
    (ring.iter().map(|p| p.0).sum::<f64>() / n, ring.iter().map(|p| p.1).sum::<f64>() / n)
}

pub fn area(ring: &[Point]) -> f64 {
    ring.iter().zip(ring.iter().skip(1).chain(ring.first())).map(|(a, b)| a.0 * b.1 - b.0 * a.1).sum::<f64>().abs() / 2.0
}

struct Layers<'a> {
    frame: Frame,
    elements: &'a [&'a Element],
}

impl Layers<'_> {
    fn cover(&self, wanted: impl Fn(&Element) -> bool) -> Vec<f32> {
        let mut out = vec![0f32; N * N];
        for e in self.elements.iter().filter(|e| e.kind != Kind::Node && wanted(e)) {
            for (i, share) in cells(&self.frame.rings(e)) {
                out[i] = (out[i] + share).min(1.0);
            }
        }
        out
    }
}

pub fn make(elements: &[&Element], center_geo: Geo, scale: f64, angle: Option<f64>) -> Result<Plan, String> {
    let ways: Vec<&Element> = elements.iter().copied().filter(|e| e.kind == Kind::Way && class(e) > 0).collect();
    if ways.is_empty() {
        return Err("there are no streets here".into());
    }
    let angle = angle.unwrap_or_else(|| geometry::street_angle(&ways, center_geo));
    let frame = Frame { center: center_geo, angle, scale };
    let layers = Layers { frame, elements };

    // ---------------------------------------------------------------- land use
    let mut water = layers.cover(|e| e.is("natural", &["water"]));
    let coast: Vec<Vec<Point>> = elements.iter().filter(|e| e.kind == Kind::Way && e.is("natural", &["coastline"])).map(|e| frame.line(&e.lines[0])).collect();
    if !coast.is_empty() {
        water.iter_mut().zip(geometry::sea(&coast)).for_each(|(w, s)| *w = (*w + s).min(1.0));
    }
    let forest = layers.cover(|e| e.is("landuse", &["forest"]) || e.is("natural", &["wood", "scrub"]));
    let park = layers.cover(|e| {
        e.is("leisure", &["park", "garden", "nature_reserve", "golf_course", "common"]) || e.is("landuse", &["recreation_ground", "meadow", "grass", "village_green"]) || e.is("natural", &["grassland"])
    });
    let farms = layers.cover(|e| e.is("landuse", &["allotments", "farmland", "orchard", "vineyard"]));
    let graves = layers.cover(|e| e.is("landuse", &["cemetery"]) || e.is("amenity", &["grave_yard"]));
    let sport = layers.cover(|e| e.is("leisure", &["pitch", "track", "sports_centre", "stadium"]));
    let zone_c = layers.cover(|e| e.is("landuse", &["commercial", "retail"]));
    let zone_i = layers.cover(|e| e.is("landuse", &["industrial", "garages", "port"]));
    let yard = layers.cover(|e| e.is("landuse", &["railway"]));
    let works = layers.cover(|e| e.is("man_made", &["water_works"]) || e.is("landuse", &["reservoir"]));

    // ---------------------------------------------------------------- buildings
    let mut built = [vec![0f32; N * N], vec![0f32; N * N], vec![0f32; N * N]];
    let mut total = vec![0f32; N * N];
    let mut houses: Vec<House> = Vec::new();
    let known: Vec<f32> = elements.iter().filter(|e| building_use(e) == b'?').filter_map(|e| levels(e)).collect();
    let typical = if known.len() > 50 { known.iter().sum::<f32>() / known.len() as f32 } else { 2.0 };
    for e in elements.iter().filter(|e| e.kind != Kind::Node) {
        let kind = building_use(e);
        if kind == 0 {
            continue;
        }
        // a tower without a known use is most often an office
        let kind = if kind == b'?' && levels(e).is_some_and(|l| l > 14.0) { b'C' } else { kind };
        let floors = levels(e).unwrap_or(match (kind, e.tag("building")) {
            (_, "apartments") => 5.0,
            (b'?', _) => typical,
            _ => 1.5,
        });
        let (mut shares, mut tiles) = ([0f32; 3], Vec::new());
        for (i, share) in cells(&frame.rings(e)) {
            let layer = match kind {
                b'R' => 0,
                b'C' => 1,
                b'I' => 2,
                _ if zone_c[i] > 0.4 => 1,
                _ if zone_i[i] > 0.4 => 2,
                _ => 0,
            };
            built[layer][i] += share;
            total[i] += share;
            shares[layer] += share;
            tiles.push((i, share));
        }
        let layer = (0..3).max_by(|a, b| shares[*a].total_cmp(&shares[*b])).unwrap();
        let area: f32 = shares.iter().sum();
        if area > 0.02 {
            tiles.sort_by(|a, b| b.1.total_cmp(&a.1));
            houses.push(House { kind: b"RCI"[layer], area, floors, tiles });
        }
    }

    // ---------------------------------------------------------------- streets
    let deep: Net = water.iter().map(|w| *w > 0.45).collect();
    let mut names: BTreeMap<String, Vec<&Element>> = BTreeMap::new();
    for (k, e) in ways.iter().enumerate() {
        let name = [e.tag("name"), e.tag("ref")].into_iter().find(|n| !n.is_empty()).map_or(format!("~{k}"), str::to_string);
        names.entry(name).or_default().push(e);
    }
    let streets: Vec<Street> = names.into_iter().map(|(name, ways)| Street { name, ways }).collect();
    let (mut road, mut median, mut wide) = (vec![false; N * N], vec![false; N * N], vec![false; N * N]);
    let mut avenues: Vec<(f64, bool, Vec<Vec<Point>>)> = streets
        .iter()
        .filter_map(|s| {
            let dual = s.dual(&frame);
            let mut pieces = s.pieces(&frame, 3);
            let inside: f64 = pieces.iter().flat_map(|p| runs(p)).map(|r| length(&r)).sum::<f64>() / if dual { 2.0 } else { 1.0 };
            pieces.sort_by(|a, b| length(b).total_cmp(&length(a)));
            (inside >= 3.0).then_some((inside, dual && inside >= 10.0, pieces))
        })
        .collect();
    avenues.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (_, dual, pieces) in &avenues {
        let style = Style { other: None, slack: 1.5, turn: 7.0, water: &deep, cross: None };
        if !dual {
            pieces.iter().for_each(|p| roads::route(&mut road, p, &style));
            continue;
        }
        let mut own = vec![false; N * N];
        let style = Style { other: Some(&road), ..style };
        pieces.iter().for_each(|p| roads::route(&mut own, p, &style));
        // two carriageways around a green strip; at the edge of the map they stay open
        // a bridge has one deck, and so has the way to it
        let deck: Net = (0..N * N).map(|i| own[i] && deep[i]).collect();
        let approach = grow(&deck, 3);
        let core: Net = (0..N * N).map(|i| own[i] && !approach[i]).collect();
        (0..N * N).filter(|i| own[*i] && approach[*i]).for_each(|i| {
            road[i] = true;
            wide[i] = true;
        });
        let body = grow(&core, 1);
        for i in (0..N * N).filter(|i| body[*i]) {
            let inner = (-1..=1).all(|dy| (-1..=1).all(|dx| near(i, dx, dy).is_none_or(|j| body[j])));
            let part = if inner { &mut median } else { &mut road };
            part[i] = true;
            wide[i] |= !inner;
        }
    }
    (0..N * N).for_each(|i| median[i] &= !road[i]);
    let side = Style { other: None, slack: 1.15, turn: 4.5, water: &deep, cross: None };
    let mut skipped: Vec<Vec<Point>> = Vec::new();
    for (wanted, shortest) in [(2, 2.0), (1, 3.2)] {
        let mut lines: Vec<Vec<Point>> = streets.iter().flat_map(|s| s.pieces(&frame, wanted)).collect();
        lines.sort_by(|a, b| length(b).total_cmp(&length(a)));
        for line in lines {
            let points = samples(&line);
            if points.len() < 4 {
                continue;
            }
            // promenades on piers are not streets
            if wanted == 1 && points.iter().filter(|p| deep[tile(**p)]).count() * 4 > points.len() {
                continue;
            }
            let taken: Net = grow(&(0..N * N).map(|i| road[i] || median[i]).collect::<Vec<_>>(), if scale >= 30.0 && wanted == 1 { 2 } else { 1 });
            let close = points.iter().filter(|p| taken[tile(**p)]).count() as f64 / points.len() as f64;
            if close > 0.5 || length(&line) < shortest {
                skipped.push(line);
            } else {
                roads::route(&mut road, &line, &side);
            }
        }
    }
    // a street that was too close to another one still goes in if buildings depend on it
    let homes: Net = total.iter().map(|t| *t > 0.10).collect();
    for line in skipped {
        let mut on = vec![false; N * N];
        samples(&line).iter().for_each(|p| on[tile(*p)] = true);
        let (reach, served) = (grow(&on, 3), grow(&road, 3));
        if (0..N * N).filter(|i| reach[*i] && homes[*i] && !served[*i]).count() >= 5 {
            roads::route(&mut road, &line, &side);
        }
    }
    (0..N * N).for_each(|i| median[i] &= !road[i]);
    roads::thin(&mut road, &wide, &deep);
    roads::connect(&mut road, &deep);

    // ---------------------------------------------------------------- rails
    let mut rail = vec![false; N * N];
    let tracks = elements.iter().filter(|e| e.is("railway", &["rail", "light_rail"]) && e.is("tunnel", &["", "no"]) && e.tag("service").is_empty());
    let mut lines = merge(tracks.map(|e| (frame.line(&e.lines[0]), false)).collect());
    lines.sort_by(|a, b| length(b).total_cmp(&length(a)));
    for line in lines {
        let points = samples(&line);
        let close = grow(&rail, 2);
        if points.len() < 8 || points.iter().filter(|p| close[tile(**p)]).count() * 3 > points.len() {
            continue;
        }
        roads::route(&mut rail, &line, &Style { other: None, slack: 1.6, turn: 7.0, water: &deep, cross: Some(&road) });
    }
    let (part, sizes) = parts(&rail);
    (0..N * N).for_each(|i| rail[i] &= part[i] != usize::MAX && sizes[part[i]] >= 8);

    // ---------------------------------------------------------------- one use for each tile
    let mut land = vec![b'.'; N * N];
    for i in 0..N * N {
        let empty = total[i] < 0.10;
        for (when, letter) in [
            (zone_c[i] > 0.5 && empty, b'C'),
            (zone_i[i] > 0.5 && empty, b'I'),
            (farms[i] > 0.4 && empty, b'a'),
            (park[i] > 0.45 && empty, b'p'),
            (forest[i] > 0.45 && empty, b'F'),
            (sport[i] > 0.4 && total[i] < 0.2, b's'),
            (graves[i] > 0.4, b'c'),
            (yard[i] > 0.4 && total[i] < 0.35, b'y'),
            (works[i] > 0.4, b'f'),
            (deep[i], b'w'),
            (median[i] && !deep[i], b'm'),
        ] {
            if when {
                land[i] = letter;
            }
        }
    }
    sidings(&mut rail, &land, &road);
    for i in 0..N * N {
        land[i] = match (road[i], rail[i], land[i] == b'w') {
            (true, true, _) => b'x',
            (true, _, true) => b'W',
            (_, true, true) => b'T',
            (true, ..) => b'r',
            (_, true, _) => b't',
            _ => land[i],
        };
    }
    bridges(&mut land);

    let places = facilities(elements, &frame, &land, &total, &park);
    let lots = lots(&land, &places, houses);
    let signs = signs(elements, &frame, &land, &streets);
    Ok(Plan { land, places, lots, signs, frame, heights: vec![0; (N + 1) * (N + 1)] })
}

/// Fill wide railway land with straight parallel tracks, as in a real yard.
fn sidings(rail: &mut Net, land: &[u8], road: &[bool]) {
    let free = |rail: &Net, i: usize| land[i] == b'y' && !road[i] && !rail[i] && STEPS.iter().all(|(dx, dy)| near(i, *dx, *dy).is_none_or(|j| !rail[j]));
    let mut best: Vec<Vec<usize>> = Vec::new();
    for down in [false, true] {
        let mut found = Vec::new();
        for a in (0..N).step_by(2) {
            let mut run: Vec<usize> = Vec::new();
            for b in 0..=N {
                let i = if down { b * N + a } else { a * N + b };
                if b < N && free(rail, i) {
                    run.push(i);
                } else if run.len() >= 6 {
                    found.push(std::mem::take(&mut run));
                } else {
                    run.clear();
                }
            }
        }
        if found.iter().map(|r| r.len() * r.len()).sum::<usize>() > best.iter().map(|r| r.len() * r.len()).sum() {
            best = found;
        }
    }
    best.into_iter().flatten().for_each(|i| rail[i] = true);
}

/// A bridge is a straight line of water tiles between two straight bank tiles. Where the plan
/// has another shape, the street gets a short dam or ends at the water.
fn bridges(land: &mut [u8]) {
    for (deck, dry) in [(b'W', b'r'), (b'T', b't')] {
        // a street along the shore often touches the water: it gets firm ground, and so do the
        // first tiles of a bridge that starts there
        let bad: Vec<usize> = spans(land, deck).into_iter().filter(|s| !is_bridge(land, s, deck, dry)).flatten().collect();
        let firm: Net = land.iter().map(|l| !b"wWT".contains(l)).collect();
        let shore = grow(&firm, 2);
        bad.into_iter().filter(|i| shore[*i]).for_each(|i| land[i] = dry);
        for list in spans(land, deck) {
            if !is_bridge(land, &list, deck, dry) {
                // a ditch gets a dam, a river stays open
                let last = if list.len() <= 3 { dry } else { b'w' };
                list.into_iter().for_each(|i| land[i] = last);
            }
        }
        // what is left of a dam to nowhere
        loop {
            let ends: Vec<usize> = (0..N * N)
                .filter(|i| land[*i] == dry && !firm[*i])
                .filter(|i| i % N > 0 && i % N < N - 1 && i / N > 0 && i / N < N - 1)
                .filter(|i| STEPS.iter().filter_map(|(dx, dy)| near(*i, *dx, *dy)).filter(|j| b"rtxWT".contains(&land[*j])).count() < 2)
                .collect();
            if ends.is_empty() {
                break;
            }
            ends.into_iter().for_each(|i| land[i] = b'w');
        }
    }
}

/// The connected groups of bridge tiles.
fn spans(land: &[u8], deck: u8) -> Vec<Vec<usize>> {
    let mut done = vec![false; N * N];
    let mut out = Vec::new();
    for start in 0..N * N {
        if land[start] != deck || done[start] {
            continue;
        }
        let mut list = vec![start];
        done[start] = true;
        let mut at = 0;
        while at < list.len() {
            let i = list[at];
            at += 1;
            for (dx, dy) in STEPS {
                if let Some(j) = near(i, dx, dy).filter(|j| land[*j] == deck && !done[*j]) {
                    done[j] = true;
                    list.push(j);
                }
            }
        }
        out.push(list);
    }
    out
}

fn is_bridge(land: &[u8], list: &[usize], deck: u8, dry: u8) -> bool {
    let member = |l: u8| if deck == b'W' { b"rxW".contains(&l) } else { b"txT".contains(&l) };
    let across = list.iter().all(|i| i / N == list[0] / N);
    let down = list.iter().all(|i| i % N == list[0] % N);
    let good = |dx: i32, dy: i32| {
        // nothing joins from the side, neither on the bridge nor on the banks
        let banks = [(-1, list.iter().min()), (1, list.iter().max())].map(|(s, i)| near(*i.unwrap(), dx * s, dy * s));
        list.iter().chain(banks.iter().flatten()).all(|i| [1, -1].iter().all(|s| near(*i, dy * s, dx * s).is_none_or(|j| !member(land[j]))))
            && banks.iter().flatten().all(|i| land[*i] == dry)
    };
    (across && good(1, 0)) || (down && good(0, 1))
}

/// A real building on the grid: its area in tiles, and the tiles that it covers, the fullest first.
struct House {
    kind: u8,
    area: f32,
    floors: f32,
    tiles: Vec<(usize, f32)>,
}

/// Choose buildings of the game so that every part of the city is as densely built as in the
/// real world: a tile is 20 m wide, so a real house often covers a small part of it only.
fn lots(land: &[u8], places: &[Facility], mut houses: Vec<House>) -> Vec<Lot> {
    /// The side of a block in which the built area must agree, in tiles.
    const BLOCK: usize = 8;
    const M: usize = N / BLOCK;
    let block = |i: usize| i / N / BLOCK * M + i % N / BLOCK;
    let mut busy: Net = land.iter().map(|l| b"rtxwWTm".contains(l)).collect();
    let mut inside = vec![false; N * N];
    for p in places {
        for k in 0..size(p.kind) * size(p.kind) {
            let i = (p.y + k / size(p.kind)) * N + p.x + k % size(p.kind);
            busy[i] = true;
            inside[i] = p.kind != "plant" && p.kind != "treat";
        }
    }
    // the school building is there already, as the school of the game
    houses.retain(|h| !inside[h.tiles[0].0]);
    let (mut wanted, mut placed) = (vec![0f32; M * M], vec![0f32; M * M]);
    houses.iter().for_each(|h| h.tiles.iter().for_each(|(i, share)| wanted[block(*i)] += share));
    let mut out: Vec<Lot> = Vec::new();
    let mut put = |busy: &mut Net, placed: &mut [f32], i: usize, kind: u8, size: usize, floors: f32| {
        let at = ((i % N) as f64 + 0.5, (i / N) as f64 + 0.5);
        if let Some((x, y)) = room(busy, at, size, 1) {
            (0..size * size).for_each(|k| placed[block((y + k / size) * N + x + k % size)] += 1.0);
            out.push(Lot { kind, x, y, size, floors: floors.round().clamp(1.0, 99.0) as u8 });
        }
    };
    // large buildings, each with a place of its own; the largest volume comes first
    let (mut large, small): (Vec<House>, Vec<House>) = houses.into_iter().partition(|h| h.area >= 0.8);
    large.sort_by(|a, b| (b.area * b.floors).total_cmp(&(a.area * a.floors)));
    for h in &large {
        let mut left = h.area;
        let mut used: Vec<usize> = Vec::new();
        for (i, _) in &h.tiles {
            if left < 0.5 {
                break;
            }
            let space = wanted[block(*i)] * 1.1 + 0.8 - placed[block(*i)];
            let tall = h.floors >= 6.0;
            let size = if left >= 6.0 && space >= 9.0 && (h.kind != b'R' || tall) { 3 } else if (left >= 2.2 || tall && left >= 0.9) && space >= 4.0 { 2 } else { 1 };
            let apart = |j: &usize| (i % N).abs_diff(j % N).max((i / N).abs_diff(j / N)) >= size;
            if space < 1.0 || !used.iter().all(apart) {
                continue;
            }
            put(&mut busy, &mut placed, *i, h.kind, size, h.floors);
            used.push(*i);
            left -= (size * size) as f32;
        }
    }
    // small houses together fill as many tiles as they cover
    let mut heap: Vec<(f32, f32, [f32; 3])> = vec![(0.0, 0.0, [0.0; 3]); N * N];
    for h in &small {
        for (i, share) in &h.tiles {
            heap[*i].0 += share;
            heap[*i].1 += share * h.floors;
            heap[*i].2[match h.kind { b'R' => 0, b'C' => 1, _ => 2 }] += share;
        }
    }
    for b in 0..M * M {
        let mut tiles: Vec<usize> = (0..BLOCK * BLOCK).map(|k| (b / M * BLOCK + k / BLOCK) * N + b % M * BLOCK + k % BLOCK).filter(|i| heap[*i].0 > 0.04).collect();
        tiles.sort_by(|x, y| heap[*y].0.total_cmp(&heap[*x].0));
        for i in tiles {
            if placed[b] + 0.5 > wanted[b] {
                break;
            }
            let (share, volume, kinds) = heap[i];
            let kind = b"RCI"[(0..3).max_by(|a, b| kinds[*a].total_cmp(&kinds[*b])).unwrap()];
            put(&mut busy, &mut placed, i, kind, 1, volume / share);
        }
    }
    out
}

fn facilities(elements: &[&Element], frame: &Frame, land: &[u8], total: &[f32], park: &[f32]) -> Vec<Facility> {
    // (weight, kind, name, position), the most important first
    let mut wanted: Vec<(f64, &'static str, String, Point)> = Vec::new();
    for e in elements {
        let (at, tiles) = if e.kind == Kind::Node {
            (frame.place(e.lines[0][0]), 0.0)
        } else {
            let rings = frame.rings(e);
            let Some(ring) = rings.iter().max_by(|a, b| area(a).total_cmp(&area(b))) else { continue };
            (center(ring), area(ring))
        };
        let edge = N as f64 - 1.0;
        if at.0 < 1.0 || at.1 < 1.0 || at.0 > edge || at.1 > edge {
            continue;
        }
        let meters = tiles * frame.scale * frame.scale;
        let kind = match () {
            _ if e.is("amenity", &["hospital"]) => "hospital",
            _ if e.is("amenity", &["school"]) => "school",
            _ if e.is("amenity", &["university", "college"]) && meters > 6000.0 => "college",
            _ if e.is("leisure", &["stadium"]) && meters > 4000.0 => "stadium",
            _ if e.is("amenity", &["library"]) => "library",
            _ if e.is("tourism", &["museum"]) => "museum",
            _ if e.is("amenity", &["police"]) => "police",
            _ if e.is("amenity", &["fire_station"]) => "fire",
            _ if e.is("amenity", &["bus_station"]) => "bus",
            _ if e.is("railway", &["station", "halt"]) && e.tag("station") != "subway" => "station",
            _ if e.is("man_made", &["water_tower"]) => "tower",
            _ if e.is("shop", &["mall"]) && meters > 2000.0 => "mall",
            _ if e.is("amenity", &["place_of_worship"]) || e.is("building", &["church", "cathedral"]) => "church",
            _ => continue,
        };
        if matches!(kind, "hospital" | "school") && e.kind != Kind::Node && meters < 2000.0 {
            continue;
        }
        let famous = if e.tag("wikidata").is_empty() && e.tag("wikipedia").is_empty() { 0.0 } else { 20_000.0 };
        wanted.push((meters + famous, kind, name_of(e).to_string(), at));
    }
    wanted.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut busy: Net = land.iter().map(|l| b"rtxwWTm".contains(l)).collect();
    let mut out: Vec<Facility> = Vec::new();
    let mut spots: Vec<(&str, Point)> = Vec::new();
    let km = (N as f64 * frame.scale / 1000.0).powi(2);
    for (_, kind, name, at) in wanted {
        let (most, apart) = match kind {
            "hospital" => (6, 8.0),
            "school" => (18, 8.0),
            "college" => (4, 10.0),
            "stadium" => (3, 8.0),
            "library" | "tower" | "bus" => (1, 0.0),
            "museum" | "mall" => (3, 6.0),
            "police" | "fire" => (3, 15.0),
            "church" => (12, 5.0),
            _ => (6, 6.0),
        };
        let most = if km > 10.0 { most * 3 / 2 } else { most };
        let same: Vec<_> = spots.iter().filter(|s| s.0 == kind).collect();
        if same.len() >= most || same.iter().any(|s| (s.1.0 - at.0).abs() + (s.1.1 - at.1).abs() < apart) {
            continue;
        }
        if let Some((x, y)) = room(&mut busy, at, size(kind), 4) {
            spots.push((kind, at));
            out.push(Facility { kind, x, y, name: facility_name(kind, &name), title: name });
        }
    }
    // water works
    for y in (0..N - 1).step_by(3) {
        for x in (0..N - 1).step_by(3) {
            let block = [y * N + x, y * N + x + 1, (y + 1) * N + x, (y + 1) * N + x + 1];
            if block.iter().all(|i| land[*i] == b'f' && !busy[*i]) && out.len() < 90 {
                block.iter().for_each(|i| busy[*i] = true);
                out.push(Facility { kind: "treat", x, y, name: "Water Works".into(), title: String::new() });
            }
        }
    }
    // the power plant goes where it is least in the way
    let mut best: Option<(f32, usize, usize)> = None;
    for y in 2..N - 6 {
        for x in 2..N - 6 {
            let block: Vec<usize> = (0..16).map(|k| (y + k / 4) * N + x + k % 4).collect();
            if block.iter().any(|i| busy[*i]) {
                continue;
            }
            let far = ((x as f32 - 62.0).abs() + (y as f32 - 62.0).abs()) / 128.0;
            let harm: f32 = block.iter().map(|i| 2.0 * total[*i] + park[*i] - if land[*i] == b'y' || land[*i] == b'I' { 0.3 } else { 0.0 }).sum();
            if best.is_none_or(|b| harm - 6.0 * far < b.0) {
                best = Some((harm - 6.0 * far, x, y));
            }
        }
    }
    if let Some((_, x, y)) = best {
        out.push(Facility { kind: "plant", x, y, name: "Power Plant".into(), title: String::new() });
    }
    out
}

/// "Szkoła Podstawowa nr 175 im. ..." does not fit on a label, "Szkola nr 175" does.
fn facility_name(kind: &str, name: &str) -> String {
    let text = plain(name);
    let words: Vec<&str> = text.split(' ').collect();
    if kind == "school" && text.len() > 23 {
        if let Some(at) = words.iter().position(|w| matches!(*w, "nr" | "Nr" | "No." | "No")) {
            if let Some(number) = words.get(at + 1) {
                return clip(&format!("{} nr {number}", words[0]));
            }
        }
    }
    let text = head(&words);
    if text.is_empty() { kind[..1].to_uppercase() + &kind[1..] } else { text }
}

fn capital(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or(String::new(), |c| c.to_uppercase().chain(letters).collect())
}

/// The sign of a district, a square or a park: "Plac Narutowicza" is "Pl. Narutowicza".
fn place_sign(name: &str) -> String {
    let short = street_sign(name);
    if name.to_lowercase().starts_with("plac ") { short } else { head(&capital(&plain(name)).split(' ').collect::<Vec<_>>()) }
}

/// The first words that fit on a label.
fn head(words: &[&str]) -> String {
    let mut end = words.len();
    while end > 1 && words[..end].join(" ").len() > 23 {
        end -= 1;
    }
    let mut text = clip(&words[..end].join(" "));
    // a name does not end with a small word such as "im." or "of"
    while let Some((rest, last)) = text.rsplit_once(' ') {
        if last.len() > 3 || last.chars().any(|c| c.is_ascii_uppercase() || c.is_ascii_digit()) {
            break;
        }
        text = rest.to_string();
    }
    text
}

fn room(busy: &mut Net, at: Point, size: usize, reach: i32) -> Option<(usize, usize)> {
    let half = size as f64 / 2.0;
    let (x0, y0) = ((at.0 - half) as i32, (at.1 - half) as i32);
    let mut best: Option<(f64, i32, i32)> = None;
    for y in y0 - reach..=y0 + reach {
        for x in x0 - reach..=x0 + reach {
            let last = (N - size) as i32;
            if x < 0 || y < 0 || x > last || y > last || (0..size * size).any(|k| busy[(y as usize + k / size) * N + x as usize + k % size]) {
                continue;
            }
            let off = (x as f64 + half - at.0).hypot(y as f64 + half - at.1);
            if best.is_none_or(|b| off < b.0) {
                best = Some((off, x, y));
            }
        }
    }
    let (_, x, y) = best?;
    let (x, y) = (x as usize, y as usize);
    (0..size * size).for_each(|k| busy[(y + k / size) * N + x + k % size] = true);
    Some((x, y))
}

fn signs(elements: &[&Element], frame: &Frame, land: &[u8], streets: &[Street]) -> Vec<(usize, usize, String)> {
    const MOST: usize = 48;
    let mut out: Vec<(usize, usize, String)> = Vec::new();
    let mut add = |text: String, x: usize, y: usize| {
        // two signs must not cover each other on the screen
        let clear = |s: &(usize, usize, String)| {
            let (across, down) = ((x as i32 - y as i32) - (s.0 as i32 - s.1 as i32), (x + y) as i32 - (s.0 + s.1) as i32);
            across.abs() >= 15 || down.abs() >= 7
        };
        let ok = !text.is_empty() && out.len() < MOST && out.iter().all(clear);
        if ok {
            out.push((x, y, text));
        }
        ok
    };
    // districts, squares and the largest parks
    let mut spots: Vec<(f64, &str, Point)> = Vec::new();
    for e in elements.iter().filter(|e| !name_of(e).is_empty()) {
        let at = if e.kind == Kind::Node { frame.place(e.lines[0][0]) } else { center(&frame.line(&e.lines[0])) };
        let tiles = if e.kind == Kind::Node { 0.0 } else { frame.rings(e).iter().map(|r| area(r)).fold(0.0, f64::max) };
        let weight = match () {
            _ if e.is("place", &["suburb", "town", "village"]) => 900.0,
            _ if e.is("place", &["quarter", "neighbourhood"]) => 300.0,
            _ if e.is("place", &["square"]) => 30.0 + tiles,
            _ if e.is("leisure", &["park"]) || e.is("landuse", &["cemetery"]) || e.is("natural", &["water"]) => tiles,
            _ => 0.0,
        };
        if weight >= 30.0 && at.0 >= 1.0 && at.1 >= 1.0 && at.0 < N as f64 - 1.0 && at.1 < N as f64 - 1.0 {
            spots.push((weight, name_of(e), at));
        }
    }
    spots.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut used: Vec<String> = Vec::new();
    for (_, name, at) in spots {
        let text = place_sign(name);
        if used.len() < 18 && !used.contains(&text) && add(text.clone(), at.0 as usize, at.1 as usize) {
            used.push(text);
        }
    }
    // streets: the important ones first, then the longest
    let mut order: Vec<(f64, &Street)> = streets
        .iter()
        .filter(|s| !s.name.starts_with('~'))
        .map(|s| (s.length(frame) * s.ways.iter().map(|e| [0.0, 1.0, 2.0, 3.0][class(e) as usize]).fold(0.0, f64::max), s))
        .collect();
    order.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (rank, (_, street)) in order.into_iter().enumerate() {
        let text = street_sign(name_of(street.ways[0]));
        if used.contains(&text) {
            continue;
        }
        let mut points: Vec<Point> = street.ways.iter().flat_map(|e| samples(&frame.line(&e.lines[0]))).collect();
        if points.len() < 12 {
            continue;
        }
        // sort along the longer side of the street
        let span = |v: &dyn Fn(&Point) -> f64| points.iter().map(v).fold(f64::MIN, f64::max) - points.iter().map(v).fold(f64::MAX, f64::min);
        if span(&|p| p.0) > span(&|p| p.1) { points.sort_by(|a, b| a.0.total_cmp(&b.0)) } else { points.sort_by(|a, b| a.1.total_cmp(&b.1)) }
        let mut left = if rank < 3 { 2 } else { 1 };
        for share in if rank < 3 { [0.25, 0.7, 0.4, 0.85, 0.1] } else { [0.5, 0.35, 0.65, 0.2, 0.8] } {
            let i = tile(points[(points.len() as f64 * share) as usize]);
            let on = (0..25).filter_map(|k| near(i, k % 5 - 2, k / 5 - 2)).filter(|j| land[*j] == b'r').min_by_key(|j| (j % N).abs_diff(i % N) + (j / N).abs_diff(i / N));
            if left > 0 && on.is_some_and(|j| add(text.clone(), j % N, j / N)) {
                left -= 1;
            }
        }
        used.push(text);
    }
    out
}

/// The share of tiles with buildings in the plan.
pub fn density(plan: &Plan) -> f64 {
    let places: usize = plan.places.iter().filter(|p| p.kind != "plant").map(|p| size(p.kind).pow(2)).sum();
    (places + plan.lots.iter().map(|l| l.size * l.size).sum::<usize>()) as f64 / (N * N) as f64
}

/// How far the real streets are from a street of the plan: the share within 50 m for major and local streets.
pub fn accuracy(elements: &[&Element], plan: &Plan) -> [f64; 2] {
    let on: Vec<Point> = (0..N * N).filter(|i| b"rxW".contains(&plan.land[*i])).map(|i| ((i % N) as f64 + 0.5, (i / N) as f64 + 0.5)).collect();
    [2..4, 1..2].map(|wanted| {
        let points: Vec<Point> = elements
            .iter()
            .filter(|e| e.kind == Kind::Way && wanted.contains(&class(e)))
            .flat_map(|e| samples(&plan.frame.line(&e.lines[0])).into_iter().step_by(4))
            .collect();
        let near = points.iter().filter(|p| on.iter().any(|q| (p.0 - q.0).hypot(p.1 - q.1) * plan.frame.scale <= 50.0)).count();
        near as f64 / points.len().max(1) as f64
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn street_names_fit_on_signs() {
        assert_eq!(street_sign("Aleje Jerozolimskie"), "Al. Jerozolimskie");
        assert_eq!(street_sign("Bitwy Warszawskiej 1920 roku"), "Bitwy Warszawskiej");
        assert_eq!(street_sign("Podpułkownika Mieczysława Sokołowskiego „Grzymały”"), "Sokolowskiego");
        assert_eq!(street_sign("West 42nd Street"), "West 42nd St");
        assert_eq!(street_sign("Żwirki i Wigury"), "Zwirki i Wigury");
    }

    #[test]
    fn facility_names_fit_on_labels() {
        assert_eq!(facility_name("school", "Szkoła Podstawowa nr 175 im. Heleny Marusarzówny"), "Szkola nr 175");
        assert_eq!(facility_name("church", ""), "Church");
        assert!(facility_name("hospital", "Instytut Matki i Dziecka w Warszawie").len() <= 23);
    }

    #[test]
    fn only_straight_bridges_stay() {
        let mut land = vec![b'.'; N * N];
        for x in 10..20 {
            land[5 * N + x] = if (12..16).contains(&x) { b'W' } else { b'r' };
            land[9 * N + x] = if (12..16).contains(&x) { b'W' } else { b'r' };
        }
        // rivers of ten tiles, with a street along the shore that touches the first bridge
        for x in 40..50 {
            for y in 0..40 {
                land[y * N + x] = b'w';
            }
            land[20 * N + x] = b'W';
            land[30 * N + x] = b'W';
        }
        for y in [20, 30] {
            land[y * N + 39] = b'r';
            land[y * N + 50] = b'r';
        }
        land[21 * N + 40] = b'W';
        land[31 * N + 45] = b'W'; // a street joins this one in the middle
        bridges(&mut land);
        assert_eq!(land[5 * N + 13], b'W');
        assert_eq!(land[20 * N + 40], b'r');
        assert_eq!(land[20 * N + 45], b'W');
        assert_eq!(land[30 * N + 45], b'w');
    }
}
