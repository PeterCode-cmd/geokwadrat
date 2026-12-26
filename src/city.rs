//! From the plan to the city file of the game.
use crate::plan::Plan;
use crate::sc2::{City, EDGE, TILES, index};

const LAND: u16 = 5;
const POWERABLE: u8 = 0x80;
const POWERED: u8 = 0x40;
const PIPED: u8 = 0x20;
const WATER: u8 = 0x04;
const FLIPPED: u8 = 0x02;
/// One bit for each neighbor, clockwise from the north.
const DIRS: [(i32, i32); 4] = [(0, -1), (1, 0), (0, 1), (-1, 0)];
const N: u8 = 1;
const E: u8 = 2;
const S: u8 = 4;
const W: u8 = 8;

/// Of all blocks near a street, homes and shops. The rest counts as works: the economy
/// of the game needs about as many jobs as homes.
const HOMES: f32 = 0.47;
const SHOPS: f32 = 0.23;
/// The longest way from a building to a street, in tiles.
const REACH: usize = 3;

struct Map {
    land: Vec<u8>,
}

fn step(x: usize, y: usize, d: usize) -> Option<(usize, usize)> {
    let (nx, ny) = (x as i32 + DIRS[d].0, y as i32 + DIRS[d].1);
    let inside = |v: i32| (0..EDGE as i32).contains(&v);
    (inside(nx) && inside(ny)).then_some((nx as usize, ny as usize))
}

impl Map {
    /// The plan runs row by row, the game column by column.
    fn new(plan: &Plan) -> Self {
        let turn = |v: &[u8]| (0..TILES).map(|i| v[i % EDGE * EDGE + i / EDGE]).collect();
        Self { land: turn(&plan.land) }
    }
    fn road(&self, i: usize) -> bool {
        matches!(self.land[i], b'r' | b'x' | b'W')
    }
    fn rail(&self, i: usize) -> bool {
        matches!(self.land[i], b't' | b'x' | b'T')
    }
    fn water(&self, i: usize) -> bool {
        matches!(self.land[i], b'w' | b'W' | b'T')
    }
    fn mask(&self, x: usize, y: usize, member: impl Fn(usize) -> bool) -> u8 {
        (0..4).filter(|d| step(x, y, *d).is_some_and(|(a, b)| member(index(a, b)))).fold(0, |m, d| m | 1 << d)
    }
    fn far_from_streets(&self, x: usize, y: usize, size: usize) -> bool {
        let range = |v: usize| v.saturating_sub(REACH)..(v + size + REACH).min(EDGE);
        !range(x).any(|a| range(y).any(|b| self.road(index(a, b))))
    }
}

/// The shape of a network tile, as an offset from the first tile of the set.
/// Roads start at 0x1D, rails at 0x2C, and power lines at 0x0E.
fn shape(mask: u8) -> u8 {
    match mask {
        m if m == E | S => 7,
        m if m == W | S => 8,
        m if m == W | N => 9,
        m if m == E | N => 6,
        m if m == E | W | N => 10,
        m if m == E | N | S => 11,
        m if m == E | W | S => 12,
        m if m == W | N | S => 13,
        15 => 14,
        m if m & (E | W) != 0 => 1,
        _ => 0,
    }
}

/// The shoreline of a surface water tile from the water around it.
fn shoreline(water: impl Fn(i32, i32) -> Option<bool>) -> u8 {
    const SIDES: [u8; 15] = [13, 21, 18, 8, 19, 16, 5, 1, 20, 7, 17, 4, 6, 3, 2];
    let wet = |dx, dy| water(dx, dy) == Some(true);
    let sides = wet(0, -1) as usize | (wet(1, 0) as usize) << 1 | (wet(0, 1) as usize) << 2 | (wet(-1, 0) as usize) << 3;
    if sides < 15 {
        return 0x30 + SIDES[sides];
    }
    let dry = |dx, dy| water(dx, dy) == Some(false);
    0x30 + match (dry(-1, -1), dry(1, -1), dry(1, 1), dry(-1, 1)) {
        (true, false, false, false) => 9,
        (false, true, false, false) => 10,
        (false, false, true, false) => 11,
        (false, false, false, true) => 12,
        _ => 0,
    }
}

/// A building with a fixed place, such as a school.
struct Kind {
    tile: u8,
    size: usize,
    /// The shared record of the type, or 0 for a record of its own.
    shared: usize,
    has_record: bool,
    /// Bytes 1 to 7 of a new record.
    record: [u8; 7],
    /// The number of the budget entry that counts the building.
    budget: Option<usize>,
}

fn kind(name: &str) -> Kind {
    let own = |tile, size, record, budget| Kind { tile, size, shared: 0, has_record: true, record, budget };
    match name {
        "plant" => own(0xCE, 4, [0, 9, 0xC4, 0, 0, 0, 0], None),
        "hospital" => own(0xD1, 3, [6, 0, 0, 0, 0, 0, 0], Some(7)),
        "police" => own(0xD2, 3, [0, 0, 90, 0, 0, 0, 0], Some(5)),
        "fire" => own(0xD3, 3, [0, 0, 50, 0, 4, 0, 0], Some(6)),
        "school" => own(0xD6, 3, [6, 0, 0, 0, 0, 0, 0], Some(8)),
        "college" => own(0xD9, 4, [6, 0, 0, 0, 0, 0, 0], Some(9)),
        "stadium" => own(0xD7, 4, [0; 7], None),
        "treat" => own(0xF4, 2, [0; 7], None),
        "bus" => Kind { shared: 1, ..own(0xEC, 2, [0; 7], None) },
        "station" => Kind { shared: 2, ..own(0xED, 2, [0; 7], None) },
        "museum" => Kind { shared: 7, ..own(0xD4, 3, [100, 0, 0, 0, 0, 0, 0], None) },
        "library" => Kind { shared: 8, ..own(0xF5, 2, [0; 7], None) },
        "church" => Kind { has_record: false, ..own(0xF7, 2, [0; 7], None) },
        "tower" => Kind { has_record: false, ..own(0xEB, 2, [0; 7], None) },
        "mall" => Kind { has_record: false, ..own(0xB4, 3, [0; 7], None) },
        _ => panic!("unknown building: {name}"),
    }
}

/// Everything that the plan puts on the map.
struct Tiles {
    building: Vec<u8>,
    zones: Vec<u8>,
    flags: Vec<u8>,
    text: Vec<u8>,
    taken: Vec<bool>,
}

impl Tiles {
    fn fits(&self, x: usize, y: usize, size: usize, allowed: impl Fn(usize) -> bool) -> bool {
        x + size <= EDGE && y + size <= EDGE && (0..size * size).all(|k| {
            let i = index(x + k % size, y + k / size);
            !self.taken[i] && allowed(i)
        })
    }

    /// Put a building on its tiles. The corner bits tell the game where it ends.
    fn put(&mut self, x: usize, y: usize, size: usize, tile: u8, zone: u8, text: u8) {
        for k in 0..size * size {
            let (dx, dy) = (k % size, k / size);
            let i = index(x + dx, y + dy);
            let last = size - 1;
            let corners = match () {
                _ if size == 1 => 0xF0,
                _ if (dx, dy) == (0, 0) => 0x10,
                _ if (dx, dy) == (last, 0) => 0x20,
                _ if (dx, dy) == (last, last) => 0x40,
                _ if (dx, dy) == (0, last) => 0x80,
                _ => 0,
            };
            self.building[i] = tile;
            self.zones[i] = corners | zone;
            self.flags[i] = POWERABLE | POWERED | PIPED;
            self.taken[i] = true;
            if text != 0 {
                self.text[i] = text;
            }
        }
    }
}

/// The buildings that the game itself would grow for this use and height.
fn homes(land: u8, floors: u8, size: usize) -> &'static [u8] {
    match (land, size, floors) {
        (b'R', 3, 7..) => &[0xAE, 0xAF, 0xB1],
        (b'R', 3, _) => &[0xB0, 0xB4],
        (b'R', 2, 10..) => &[0x92, 0x93],
        (b'R', 2, 6..) => &[0x91, 0x92, 0x93, 0x90],
        (b'R', 2, 4..) => &[0x8F, 0x90, 0x99, 0x98],
        (b'R', 2, _) => &[0x8C, 0x8D, 0x8E],
        (b'R', 1, 6..) => &[0x81],
        (b'R', 1, 3..) => &[0x80, 0x83, 0x81, 0x7A],
        (b'R', 1, _) => &[0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x7B],
        (b'C', 3, 30..) => &[0xB7, 0xB8, 0xBB],
        (b'C', 3, 14..) => &[0xB3, 0xB7, 0xB1],
        (b'C', 3, 6..) => &[0xB9, 0xBA, 0xB2],
        (b'C', 3, _) => &[0xB2, 0xB4, 0xB9],
        (b'C', 2, 8..) => &[0x9B, 0x9C, 0x9D],
        (b'C', 2, 4..) => &[0x96, 0x98, 0x99, 0x9C],
        (b'C', 2, _) => &[0x94, 0x95, 0x96, 0x97],
        (b'C', 1, 4..) => &[0x80, 0x81],
        (b'C', 1, _) => &[0x7C, 0x7E, 0x7F, 0x82, 0x83],
        (b'I', 3, _) => &[0xBF, 0xC0, 0xC1],
        (b'I', 2, _) => &[0x9E, 0xA0, 0xA1, 0xA2, 0xA4],
        (b'I', 1, _) => &[0x82, 0x84, 0x86, 0x87],
        _ => &[],
    }
}

fn zone(land: u8, dense: bool) -> u8 {
    match land {
        b'R' => 1 + dense as u8,
        b'C' => 3 + dense as u8,
        b'I' => 5 + dense as u8,
        _ => 0,
    }
}

/// Build the city. With `neighbors`, streets at the edge lead to other cities: the economy
/// is stronger, but the game puts a sign with the name of an invented city at each of them.
pub fn build(source: &Plan, name: &str, neighbors: bool) -> Vec<u8> {
    let map = Map::new(source);
    let mut city = City::new();
    let mut plan = Tiles {
        building: vec![0; TILES],
        zones: vec![0; TILES],
        flags: vec![0; TILES],
        text: vec![0; TILES],
        taken: vec![false; TILES],
    };
    let (mut terrain, mut under) = (vec![0u8; TILES], vec![0u8; TILES]);
    let mut noise = 2026u32;
    let mut random = |limit: usize| {
        noise = noise.wrapping_mul(1103515245).wrapping_add(12345);
        (noise >> 16) as usize % limit
    };

    // streets, rails and water
    for y in 0..EDGE {
        for x in 0..EDGE {
            let i = index(x, y);
            let (road, rail) = (map.road(i), map.rail(i));
            let roads = map.mask(x, y, |j| map.road(j));
            let rails = map.mask(x, y, |j| map.rail(j));
            // the power cables run under the ground, as they do in the real city
            plan.flags[i] = POWERABLE;
            plan.building[i] = match (road, rail) {
                (true, true) if roads & (E | W) == 0 && rails & (N | S) == 0 => 0x45,
                (true, true) if roads & (N | S) == 0 && rails & (E | W) == 0 => 0x46,
                (true, _) => 0x1D + shape(roads),
                (_, true) => 0x2C + shape(rails),
                _ => 0,
            };
            if road && !map.water(i) {
                under[i] = 0x10 + shape(roads);
                plan.flags[i] |= PIPED;
            }
            if map.water(i) {
                plan.flags[i] = WATER | POWERABLE;
                terrain[i] = shoreline(|dx, dy| {
                    let (a, b) = (x as i32 + dx, y as i32 + dy);
                    let inside = (0..EDGE as i32).contains(&a) && (0..EDGE as i32).contains(&b);
                    inside.then(|| map.water(index(a as usize, b as usize)))
                });
            }
            plan.taken[i] = road || rail || map.water(i);
        }
    }

    // hills with trees; the plan keeps streets and buildings on flat ground
    let slope = |i: usize| tile_slope(&source.heights, i / EDGE, i % EDGE);
    for i in 0..TILES {
        let (low, shape) = slope(i);
        if (low > 0 || shape > 0) && !plan.taken[i] {
            plan.taken[i] = true;
            terrain[i] = shape;
            plan.building[i] = if map.land[i] == b'F' { 0x09 + random(4) as u8 } else if random(3) == 0 { 0x07 } else { 0 };
        }
    }
    for i in 0..TILES {
        bridge(&map, i, &mut plan, &mut terrain, &mut under);
    }

    // buildings that exist
    let mut slot = 10;
    let mut budget = [0i32; 16];
    for p in &source.places {
        let (kind, x, y) = (kind(p.kind), p.x, p.y);
        if !plan.fits(x, y, kind.size, |_| true) || slot > 140 {
            continue;
        }
        let record = if kind.shared > 0 { kind.shared } else { slot };
        if kind.has_record {
            let bytes = &mut city.chunk("XMIC")[record * 8..record * 8 + 8];
            let units = u16::from_be_bytes([bytes[2], bytes[3]]) + 1;
            bytes[0] = kind.tile;
            bytes[1..8].copy_from_slice(&kind.record);
            if kind.shared > 0 {
                bytes[2..4].copy_from_slice(&units.to_be_bytes());
            } else {
                slot += 1;
            }
            let name = match kind.shared {
                1 => "SimBus System",
                2 => "SimRail System",
                7 => "Museum",
                8 => "Library System",
                _ => &p.name,
            };
            city.label(0x33 + record, name);
        }
        if let Some(entry) = kind.budget {
            budget[entry] += 1;
        }
        plan.put(x, y, kind.size, kind.tile, 0, if kind.has_record { (0x33 + record) as u8 } else { 0 });
    }

    // large parks with paths and ponds; they also draw people to the city
    let mut parks = 0u16;
    for y in 0..EDGE {
        for x in 0..EDGE {
            if plan.fits(x, y, 3, |i| map.land[i] == b'p') && random(2) == 0 {
                plan.put(x, y, 3, 0xD5, 0, 0x39);
                parks += 1;
            }
        }
    }
    if parks > 0 {
        let record = &mut city.chunk("XMIC")[6 * 8..7 * 8];
        record[0] = 0xD5;
        record[4..6].copy_from_slice(&(parks * 9).to_be_bytes());
        city.label(0x39, "SimPark System");
    }

    // homes, offices and works
    let mut blocks: Vec<(usize, usize, usize, u8, bool)> = Vec::new();
    for lot in &source.lots {
        let choice = homes(lot.kind, lot.floors, lot.size);
        if choice.is_empty() || !plan.fits(lot.x, lot.y, lot.size, |_| true) {
            continue;
        }
        plan.put(lot.x, lot.y, lot.size, choice[random(choice.len())], 0, 0);
        // a building that no street reaches would only fall into ruin
        if !map.far_from_streets(lot.x, lot.y, lot.size) {
            blocks.push((lot.x, lot.y, lot.size, lot.kind, lot.floors >= 4 || lot.size > 1));
        }
    }
    // Some blocks keep their look but count as shops or works, until the shares are right.
    let all: usize = blocks.iter().map(|b| b.2 * b.2).sum();
    let count = |blocks: &[(usize, usize, usize, u8, bool)], land| blocks.iter().filter(|b| b.3 == land).map(|b| b.2 * b.2).sum::<usize>() as f32 / all.max(1) as f32;
    for k in (1..blocks.len()).rev() {
        blocks.swap(k, random(k + 1));
    }
    let (mut homes, mut shops) = (count(&blocks, b'R'), count(&blocks, b'C'));
    for b in &mut blocks {
        let part = (b.2 * b.2) as f32 / all as f32;
        let was = b.3;
        b.3 = match was {
            b'R' if homes > HOMES => if shops < SHOPS { b'C' } else { b'I' },
            b'C' if shops > SHOPS => if homes < HOMES { b'R' } else { b'I' },
            b'I' if homes + shops < HOMES + SHOPS - 0.02 => if homes < HOMES { b'R' } else { b'C' },
            same => same,
        };
        homes += part * ((b.3 == b'R') as i32 - (was == b'R') as i32) as f32;
        shops += part * ((b.3 == b'C') as i32 - (was == b'C') as i32) as f32;
    }
    for (x, y, size, land, dense) in blocks {
        for k in 0..size * size {
            plan.zones[index(x + k % size, y + k / size)] |= zone(land, dense);
        }
    }

    // green areas, and the courtyards between the flats
    for i in 0..TILES {
        if plan.taken[i] {
            continue;
        }
        let park = |plan: &mut Tiles| {
            plan.building[i] = 0x0D;
            plan.zones[i] = 0xF0;
        };
        match map.land[i] {
            b'F' => plan.building[i] = 0x0A + random(3) as u8,
            b'p' if random(6) == 0 => park(&mut plan),
            b'p' => plan.building[i] = 0x07 + random(3) as u8,
            b'm' => plan.building[i] = 0x06 + random(2) as u8,
            b'a' => plan.building[i] = 0x06 + random(3) as u8,
            b'c' => plan.building[i] = 0x08 + random(2) as u8,
            b's' => park(&mut plan),
            b'C' | b'I' if random(5) == 0 => plan.building[i] = 0x06,
            b'.' if random(4) > 0 => plan.building[i] = 0x06 + random(2) as u8,
            b'y' if random(6) == 0 => plan.building[i] = 0x06,
            _ => {}
        }
    }

    // streets and rails that leave the map lead to the neighbors: Wola, Mokotow, the center
    for y in 0..EDGE {
        for x in 0..EDGE {
            let i = index(x, y);
            if neighbors && (x == 0 || y == 0 || x == EDGE - 1 || y == EDGE - 1) && (map.road(i) || map.rail(i)) && !map.water(i) {
                plan.text[i] = 0xFA;
            }
        }
    }

    // signs
    let mut signs = 0u8;
    for (x, y, text) in &source.signs {
        // a facility tile already points at its record
        let Some(i) = [(0i32, 0i32), (1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, -1), (2, 0), (0, 2), (-2, 0), (0, -2)]
            .iter()
            .map(|(dx, dy)| ((*x as i32 + dx).clamp(0, 127) as usize, (*y as i32 + dy).clamp(0, 127) as usize))
            .map(|(a, b)| index(a, b))
            .find(|i| plan.text[*i] == 0)
        else {
            continue;
        };
        if signs < 50 {
            signs += 1;
            plan.text[i] = signs;
            city.label(signs as usize, text);
        }
    }
    city.label(0, "Mayor");
    city.name(name);

    let altitude: Vec<u8> = (0..TILES)
        .flat_map(|i| {
            let land = LAND + slope(i).0 as u16;
            (land | if plan.flags[i] & WATER != 0 { land << 5 } else { 0 }).to_be_bytes()
        })
        .collect();
    write_misc(&mut city, &plan.building, &plan.zones);
    for (entry, count) in budget.iter().enumerate().filter(|(_, count)| **count > 0) {
        city.misc(0x077C + entry * 108, *count);
    }
    for (id, data) in [
        ("ALTM", altitude), ("XTER", terrain), ("XBLD", plan.building), ("XZON", plan.zones), ("XBIT", plan.flags), ("XTXT", plan.text), ("XUND", under),
    ] {
        *city.chunk(id) = data;
    }
    city.chunk("XROG").fill(0x7F);
    city.to_bytes()
}

/// A bridge over the tile, or the raised bank next to a bridge.
fn bridge(map: &Map, i: usize, plan: &mut Tiles, terrain: &mut [u8], under: &mut [u8]) {
    let (x, y) = (i / EDGE, i % EDGE);
    for (deck, road) in [(b'W', true), (b'T', false)] {
        if map.land[i] == deck {
            let is = |d: usize| step(x, y, d).is_some_and(|(a, b)| map.land[index(a, b)] == deck || (if road { map.road(index(a, b)) } else { map.rail(index(a, b)) }));
            let across = is(1) || is(3);
            let count = |d: usize| {
                let (mut at, mut n) = ((x, y), 0);
                while let Some(next) = step(at.0, at.1, d).filter(|(a, b)| map.land[index(*a, *b)] == deck) {
                    (at, n) = (next, n + 1);
                }
                n
            };
            let (before, after) = if across { (count(3), count(1)) } else { (count(0), count(2)) };
            plan.building[i] = if road { road_deck(before + after + 1, before) } else if (before + after) / 2 % 3 == before % 3 { 0x5A } else { 0x5B };
            plan.flags[i] = WATER | POWERABLE | if across { FLIPPED } else { 0 };
        } else if map.land[i] == if road { b'r' } else { b't' } {
            let Some(d) = (0..4).find(|d| step(x, y, *d).is_some_and(|(a, b)| map.land[index(a, b)] == deck)) else { continue };
            // the bank rises towards the water
            let slope = [2u8, 3, 4, 1][d];
            terrain[i] = slope;
            plan.building[i] = if road { 0x1F } else { 0x2E } + slope - 1;
            if road {
                under[i] = 0x10 + (d as u8 & 1);
            }
        }
    }
}

/// The part of a road bridge at `at` tiles from its north or west end.
fn road_deck(span: usize, at: usize) -> u8 {
    const CAUSEWAY: u8 = 0x57;
    if span < 7 {
        return CAUSEWAY;
    }
    // towers and cables come in groups of five, with plain deck at both ends
    let plain = span % 5;
    let first = plain / 2;
    if at < first || at >= span - (plain - first) { CAUSEWAY } else { 0x55 - ((at - first) % 5) as u8 }
}

/// Tiles that raise the limits of commerce and industry.
const RUNWAY: usize = 0xDD;
const CRANE: usize = 0xE0;

/// The lowest corner of a tile and its slope number.
fn tile_slope(heights: &[u8], x: usize, y: usize) -> (u8, u8) {
    let at = |x: usize, y: usize| heights[y * (EDGE + 1) + x];
    let c = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)];
    let low = *c.iter().min().unwrap();
    // the raised corners: north-west, north-east, south-east, south-west
    let slope = match c.map(|h| h > low) {
        [true, false, false, true] => 1,
        [true, true, false, false] => 2,
        [false, true, true, false] => 3,
        [false, false, true, true] => 4,
        [true, true, false, true] => 5,
        [true, true, true, false] => 6,
        [false, true, true, true] => 7,
        [true, false, true, true] => 8,
        [true, false, false, false] => 9,
        [false, true, false, false] => 10,
        [false, false, true, false] => 11,
        [false, false, false, true] => 12,
        _ => 0,
    };
    (low, slope)
}

/// The starting tax rate in percent.
const TAX: i32 = 5;

/// The starting values of the city: year 2000, easy level, high demand, and
/// full funding. The offsets are in the MISC table of the specification.
fn write_misc(city: &mut City, building: &[u8], zones: &[u8]) {
    for (offset, value) in [
        (0x0000, 0x122), (0x0004, 1), (0x000C, 2000), (0x0014, 500_000), (0x001C, 1), (0x0050, 60_000), (0x0054, 3000),
        (0x0058, 3), (0x0060, 150), (0x0064, 10), (0x0068, 15), (0x006C, 4), (0x0E40, 4), (0x0FEC, 1), (0x0FF4, 1), (0x0FF8, 1),
        (0x0FFC, 1), (0x1000, 1), (0x1008, 1), (0x1018, 64), (0x101C, 64),
        (0x0718, 2000), (0x071C, 2000), (0x0720, 2000),
    ] {
        city.misc(offset, value);
    }
    let mut counts = [0i32; 256];
    building.iter().for_each(|b| counts[*b as usize] += 1);
    // Commerce and industry stop growing at a limit that rises with runways and harbor cranes.
    // A real district trades with the city around it, so it starts with a share of both.
    counts[RUNWAY] += 100;
    counts[CRANE] += 20;
    for (tile, count) in counts.iter().enumerate() {
        city.misc(0x01F0 + tile * 4, *count);
    }
    for (first, offset) in [(1u8, 0x05F8), (3, 0x0600), (5, 0x0608)] {
        let count = zones.iter().filter(|z| **z & 15 == first || **z & 15 == first + 1).count();
        city.misc(offset, count as i32);
    }
    // industry taxes
    for industry in 0..11 {
        city.misc(0x016C + industry * 12 + 4, 7);
    }
    for (slot, name, people) in [(0, 1, 5200), (1, 5, 3100), (2, 24, 4400), (3, 12, 2700)] {
        city.misc(0x06D8 + slot * 16, name);
        city.misc(0x06D8 + slot * 16 + 4, people);
        city.misc(0x06D8 + slot * 16 + 8, people / 2);
    }
    // inventions still to come
    for (tech, year) in [(4, 2025), (5, 2055), (13, 2045), (14, 2095), (15, 2145), (16, 2195)] {
        city.misc(0x0738 + tech * 4, year);
    }
    for record in 0..16 {
        let funding = match record {
            0..=2 => TAX,
            3 => 1,
            4 => 0,
            _ => 100,
        };
        city.misc(0x077C + record * 108 + 4, funding);
        city.misc(0x077C + record * 108 + 16, funding);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn network_shapes_match_the_tile_table() {
        // from the specification: 0x23 joins right and bottom, 0x2B all four
        assert_eq!(0x1D + shape(N | S), 0x1D);
        assert_eq!(0x1D + shape(E | W), 0x1E);
        assert_eq!(0x1D + shape(N | E | S | W), 0x2B);
    }

    #[test]
    fn a_long_bridge_has_whole_groups_of_cables() {
        let deck: Vec<u8> = (0..12).map(|at| road_deck(12, at)).collect();
        assert_eq!(deck, [0x57, 0x55, 0x54, 0x53, 0x52, 0x51, 0x55, 0x54, 0x53, 0x52, 0x51, 0x57]);
        assert_eq!(road_deck(3, 1), 0x57);
    }

    #[test]
    fn open_water_has_no_shore() {
        assert_eq!(shoreline(|_, _| Some(true)), 0x30);
        assert_eq!(shoreline(|_, _| Some(false)), 0x3D);
    }
}
