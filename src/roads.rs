//! Streets and rails on the grid.
use crate::geometry::{N, Point};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};

pub type Net = Vec<bool>;
/// Right, down, left, up.
pub const STEPS: [(i32, i32); 4] = [(1, 0), (0, 1), (-1, 0), (0, -1)];

pub fn near(i: usize, dx: i32, dy: i32) -> Option<usize> {
    let (x, y) = ((i % N) as i32 + dx, (i / N) as i32 + dy);
    ((0..N as i32).contains(&x) && (0..N as i32).contains(&y)).then(|| y as usize * N + x as usize)
}

pub fn tile(p: Point) -> usize {
    p.1 as usize * N + p.0 as usize
}

pub fn length(line: &[Point]) -> f64 {
    line.windows(2).map(|p| (p[1].0 - p[0].0).hypot(p[1].1 - p[0].1)).sum()
}

/// Points at every quarter of a tile, cut into the parts inside the map.
pub fn runs(line: &[Point]) -> Vec<Vec<Point>> {
    let mut out = vec![vec![]];
    let edge = N as f64;
    let mut add = |p: Point| {
        if p.0 >= 0.0 && p.1 >= 0.0 && p.0 < edge && p.1 < edge {
            out.last_mut().unwrap().push(p);
        } else if !out.last().unwrap().is_empty() {
            out.push(vec![]);
        }
    };
    add(line[0]);
    for p in line.windows(2) {
        let steps = (((p[1].0 - p[0].0).hypot(p[1].1 - p[0].1) * 4.0) as usize).max(1);
        for k in 1..=steps {
            let t = k as f64 / steps as f64;
            add((p[0].0 + (p[1].0 - p[0].0) * t, p[0].1 + (p[1].1 - p[0].1) * t));
        }
    }
    out.retain(|r| r.len() > 3);
    out
}

pub fn samples(line: &[Point]) -> Vec<Point> {
    runs(line).concat()
}

/// Grow an area by `r` tiles in every direction, also diagonally.
pub fn grow(net: &[bool], r: i32) -> Net {
    let mut out = vec![false; N * N];
    for i in (0..N * N).filter(|i| net[*i]) {
        for dy in -r..=r {
            for dx in -r..=r {
                if let Some(j) = near(i, dx, dy) {
                    out[j] = true;
                }
            }
        }
    }
    out
}

/// Join pieces that continue each other. Only two-way streets may turn a piece around.
pub fn merge(mut pieces: Vec<(Vec<Point>, bool)>) -> Vec<Vec<Point>> {
    let mut out = Vec::new();
    while let Some((mut line, oneway)) = pieces.pop() {
        loop {
            let (first, last) = (line[0], line[line.len() - 1]);
            if let Some(i) = pieces.iter().position(|p| p.1 == oneway && p.0[0] == last) {
                line.extend(&pieces.swap_remove(i).0[1..]);
            } else if let Some(i) = pieces.iter().position(|p| p.1 == oneway && *p.0.last().unwrap() == first) {
                let mut before = pieces.swap_remove(i).0;
                before.extend(&line[1..]);
                line = before;
            } else if let Some(i) = pieces.iter().position(|p| !p.1 && !oneway && *p.0.last().unwrap() == last) {
                line.extend(pieces.swap_remove(i).0.iter().rev().skip(1));
            } else if let Some(i) = pieces.iter().position(|p| !p.1 && !oneway && p.0[0] == first) {
                let mut before = pieces.swap_remove(i).0;
                before.reverse();
                before.extend(&line[1..]);
                line = before;
            } else {
                break;
            }
        }
        out.push(line);
    }
    out
}

/// How a line may leave its true course.
pub struct Style<'a> {
    /// Streets that are drawn elsewhere already: their bridges count.
    pub other: Option<&'a [bool]>,
    /// The free distance from the true line, in tiles.
    pub slack: f64,
    /// The price of a turn.
    pub turn: f64,
    /// Open water: a bridge is straight.
    pub water: &'a [bool],
    /// For rails: streets, which they cross only at a right angle.
    pub cross: Option<&'a [bool]>,
}

fn between(a: Point, b: Point) -> impl Iterator<Item = Point> {
    let steps = (((b.0 - a.0).hypot(b.1 - a.1) * 4.0) as usize).max(1);
    (1..=steps).map(move |k| (a.0 + (b.0 - a.0) * k as f64 / steps as f64, a.1 + (b.1 - a.1) * k as f64 / steps as f64))
}

/// The tile of a point as the position along a bridge and to its side.
fn along(across: bool, p: Point) -> (i32, i32) {
    if across { (p.0 as i32, p.1 as i32) } else { (p.1 as i32, p.0 as i32) }
}

/// Real bridges cross the water at any angle, but the game has only straight ones. Move every
/// crossing to the row or column where a straight bridge with land on both ends is shortest.
/// A line that finds no place for a bridge ends at the water.
fn straighten(run: Vec<Point>, net: &[bool], water: &[bool]) -> Vec<Vec<Point>> {
    let mut done: Vec<Vec<Point>> = Vec::new();
    let mut out: Vec<Point> = Vec::new();
    let mut k = 0;
    while k < run.len() {
        if !water[tile(run[k])] {
            out.push(run[k]);
            k += 1;
            continue;
        }
        if out.is_empty() {
            k += 1;
            continue;
        }
        let end = (k..run.len()).find(|j| !water[tile(run[*j])]).unwrap_or(run.len() - 1);
        let (a, b) = (run[k - 1], run[end]);
        let direct = (a.0 - b.0).hypot(a.1 - b.1);
        // a street along the shore only touches the water: that is no bridge
        if direct < 2.5 && end - k < 20 {
            out.extend_from_slice(&run[k..end]);
            k = end;
            if water[tile(run[end])] {
                k += 1;
            }
            continue;
        }
        let mut best: Option<(i32, bool, i32, i32, i32, i32)> = None;
        for across in [true, false] {
            let index = |u: i32, v: i32| {
                let (x, y) = if across { (u, v) } else { (v, u) };
                ((0..N as i32).contains(&x) && (0..N as i32).contains(&y)).then(|| y as usize * N + x as usize)
            };
            let wet = |u: i32, v: i32| index(u, v).is_none_or(|i| water[i]);
            let ((u0, v0), (u1, v1)) = (along(across, a), along(across, b));
            let forward = if u1 >= u0 { 1 } else { -1 };
            for v in v0.min(v1) - 4..=v0.max(v1) + 4 {
                // start in the middle of the water and walk to both banks
                let Some(middle) = (0..=(u1 - u0).abs()).map(|t| u0 + t * forward).filter(|u| index(*u, v).is_some_and(|i| water[i])).min_by_key(|u| (2 * u - u0 - u1).abs()) else { continue };
                // a bridge may leave the map, else it needs two dry tiles for the bank and the way to it
                let bank = |step: i32| -> Option<i32> {
                    let u = (1..N as i32).map(|t| middle + t * step).find(|u| !wet(*u, v) || index(*u, v).is_none())?;
                    if index(u, v).is_none() { Some(u - step) } else { (!wet(u + step, v)).then_some(u + step) }
                };
                let (Some(s), Some(e)) = (bank(-forward), bank(forward)) else { continue };
                if (e - s).abs() as f64 > 2.0 * direct + 8.0 {
                    continue;
                }
                let decks = |w: i32| index(middle, w).is_some_and(|i| net[i] && water[i]);
                // two bridges do not cross
                if !decks(v) && (s.min(e)..=s.max(e)).any(|u| index(u, v).is_some_and(|i| net[i] && water[i])) {
                    continue;
                }
                let side = |u: i32, from: i32| (from.min(v)..=from.max(v)).filter(|w| *w != v && wet(u, *w)).count() as i32;
                // share the deck of a bridge that exists, or keep away from it
                let company = if decks(v) { -30 } else if (1..4).any(|d| decks(v - d) || decks(v + d)) { 40 } else { 0 };
                let cost = 2 * (e - s).abs() + 2 * (v - v0).abs() + 2 * (v - v1).abs() + (s - u0).abs() + (e - u1).abs() + 12 * (side(s, v0) + side(e, v1)) + company;
                if best.is_none_or(|b| cost < b.0) {
                    best = Some((cost, across, forward, v, s, e));
                }
            }
        }
        if let Some((_, across, forward, v, s, e)) = best {
            let split = |p: Point| along(across, p);
            let point = |u: i32, v: i32| if across { (u as f64 + 0.5, v as f64 + 0.5) } else { (v as f64 + 0.5, u as f64 + 0.5) };
            // the street leaves its course early enough to reach the bridge
            let near_bank = |p: &Point| (split(*p).0 - s) * forward > 0;
            while out.len() > 1 && near_bank(out.last().unwrap()) {
                out.pop();
            }
            let mut path = vec![*out.last().unwrap(), point(s, split(*out.last().unwrap()).1), point(s, v), point(e, v)];
            k = end;
            while k + 1 < run.len() && (split(run[k]).0 - e) * forward < 0 {
                k += 1;
            }
            path.extend([point(e, split(run[k]).1), run[k]]);
            k += 1;
            path.windows(2).filter(|p| p[0] != p[1]).for_each(|p| out.extend(between(p[0], p[1])));
        } else {
            done.push(std::mem::take(&mut out));
            k = end;
            k += water[tile(run[end])] as usize;
        }
    }
    done.push(out);
    done.retain(|r| r.len() > 3);
    done
}

/// Draw a line on the grid with few turns, and reuse the tiles that exist.
pub fn route(net: &mut Net, line: &[Point], style: &Style) {
    let shore = grow(style.water, 2);
    let all: Net = (0..N * N).map(|i| net[i] || style.other.is_some_and(|o| o[i])).collect();
    for run in runs(line).into_iter().flat_map(|r| straighten(r, &all, style.water)).collect::<Vec<_>>() {
        // the way to a bridge keeps its line, or the bridge finds no straight bank
        let slack = if run.iter().any(|p| style.water[tile(*p)]) { style.slack.min(0.6) } else { style.slack };
        let snap = |net: &Net, i: usize| {
            let mut best = (i32::MAX, i);
            for dy in -2..=2i32 {
                for dx in -2..=2i32 {
                    if let Some(j) = near(i, dx, dy).filter(|j| net[*j]) {
                        best = best.min((dx.abs() + dy.abs(), j));
                    }
                }
            }
            best.1
        };
        let (start, goal) = (snap(net, tile(run[0])), snap(net, tile(run[run.len() - 1])));
        let tiles = || run.iter().map(|p| tile(*p)).chain([start, goal]);
        let bounds = |v: &dyn Fn(usize) -> usize| (tiles().map(v).min().unwrap().saturating_sub(5), (tiles().map(v).max().unwrap() + 5).min(N - 1));
        let ((x0, x1), (y0, y1)) = (bounds(&|i| i % N), bounds(&|i| i / N));
        let mut price: HashMap<usize, f64> = HashMap::new();
        let mut cost = |i: usize| {
            *price.entry(i).or_insert_with(|| {
                let (x, y) = ((i % N) as f64 + 0.5, (i / N) as f64 + 0.5);
                let off = run.iter().map(|p| (p.0 - x).powi(2) + (p.1 - y).powi(2)).fold(f64::MAX, f64::min).sqrt();
                if net[i] { 0.25 + 3.0 * (off - slack.max(1.4)).max(0.0).powi(2) } else { 1.0 + 3.0 * (off - slack).max(0.0).powi(2) }
            })
        };
        let mut best: HashMap<(usize, usize), f64> = HashMap::from([((start, 4), 0.0)]);
        let mut from: HashMap<(usize, usize), (usize, usize)> = HashMap::new();
        let mut queue = BinaryHeap::from([(Reverse(0u64), start, 4usize)]);
        let mut end = None;
        while let Some((Reverse(at), i, d)) = queue.pop() {
            let spent = best[&(i, d)];
            if at > (spent * 1e6) as u64 {
                continue;
            }
            if i == goal {
                end = Some((i, d));
                break;
            }
            for (k, (dx, dy)) in STEPS.iter().enumerate() {
                let Some(j) = near(i, *dx, *dy).filter(|j| (x0..=x1).contains(&(j % N)) && (y0..=y1).contains(&(j / N))) else { continue };
                let turned = d != 4 && d != k;
                if let Some(street) = style.cross {
                    if street[i] && turned {
                        continue;
                    }
                    let on = |dx, dy| near(j, dx, dy).is_some_and(|n| street[n]);
                    if street[j] && ((*dx != 0 && (on(1, 0) || on(-1, 0))) || (*dy != 0 && (on(0, 1) || on(0, -1)))) {
                        continue;
                    }
                }
                let turn = if !turned { 0.0 } else if style.water[i] { 200.0 } else if shore[i] { style.turn * 3.0 } else { style.turn };
                let sum = spent + cost(j) + turn;
                if best.get(&(j, k)).is_none_or(|b| sum < *b) {
                    best.insert((j, k), sum);
                    from.insert((j, k), (i, d));
                    queue.push((Reverse((sum * 1e6) as u64), j, k));
                }
            }
        }
        while let Some(state) = end {
            net[state.0] = true;
            end = from.get(&state).copied();
        }
    }
}

/// Number the connected parts of a network. Returns the part of each tile, and the sizes.
pub fn parts(net: &[bool]) -> (Vec<usize>, Vec<usize>) {
    let (mut part, mut sizes) = (vec![usize::MAX; N * N], vec![]);
    for start in 0..N * N {
        if !net[start] || part[start] != usize::MAX {
            continue;
        }
        part[start] = sizes.len();
        let (mut list, mut at) = (vec![start], 0);
        while at < list.len() {
            let i = list[at];
            at += 1;
            for (dx, dy) in STEPS {
                if let Some(j) = near(i, dx, dy).filter(|j| net[*j] && part[*j] == usize::MAX) {
                    part[j] = sizes.len();
                    list.push(j);
                }
            }
        }
        sizes.push(list.len());
    }
    (part, sizes)
}

pub fn degree(net: &[bool], i: usize) -> usize {
    STEPS.iter().filter(|(dx, dy)| near(i, *dx, *dy).is_some_and(|j| net[j])).count()
}

/// True if the network stays connected around the tile without it.
fn spare(net: &[bool], i: usize) -> bool {
    const RING: [(i32, i32); 8] = [(-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0)];
    let on = RING.map(|(dx, dy)| near(i, dx, dy).is_some_and(|j| net[j]));
    if [1, 3, 5, 7].iter().filter(|k| on[**k]).count() < 2 {
        return false;
    }
    // walk around the ring: all four-way neighbors must be in one unbroken stretch
    let mut group = [0, 1, 2, 3, 4, 5, 6, 7];
    for _ in 0..8 {
        for k in 0..8 {
            let next = (k + 1) % 8;
            if on[k] && on[next] {
                let low = group[k].min(group[next]);
                (group[k], group[next]) = (low, low);
            }
        }
    }
    let mut groups: Vec<usize> = [1, 3, 5, 7].iter().filter(|k| on[**k]).map(|k| group[*k]).collect();
    groups.dedup();
    groups.iter().all(|g| *g == groups[0])
}

/// Turn blobs into plain junctions, and tidy the ends of streets. Tiles in `keep` stay.
pub fn thin(net: &mut Net, keep: &[bool], water: &[bool]) {
    for round in 0..7 {
        for i in 0..N * N {
            let block: Vec<usize> = [(0, 0), (1, 0), (0, 1), (1, 1)].iter().filter_map(|(dx, dy)| near(i, *dx, *dy)).collect();
            if block.len() == 4 && block.iter().all(|j| net[*j]) {
                let free = block.iter().filter(|j| (round > 0 || !keep[**j]) && spare(net, **j)).min_by_key(|j| degree(net, **j));
                if let Some(j) = free {
                    net[*j] = false;
                }
            }
        }
    }
    // an end that almost reaches another street goes on to it; a stub of one tile goes away
    let ends: Vec<usize> = (0..N * N).filter(|i| net[*i] && degree(net, *i) == 1).collect();
    for i in ends {
        let Some((dx, dy)) = STEPS.into_iter().find(|(dx, dy)| near(i, -dx, -dy).is_some_and(|j| net[j])) else { continue };
        let ahead: Vec<usize> = (1..=4).map_while(|k| near(i, dx * k, dy * k)).collect();
        if let Some(hit) = ahead.iter().position(|j| net[*j]) {
            if !ahead[..hit].iter().any(|j| water[*j]) {
                ahead[..hit].iter().for_each(|j| net[*j] = true);
            }
            continue;
        }
        let inner = (1..N - 1).contains(&(i % N)) && (1..N - 1).contains(&(i / N));
        if inner && !keep[i] && near(i, -dx, -dy).is_some_and(|j| degree(net, j) > 2) {
            net[i] = false;
        }
    }
}

/// Connect small separate parts to the largest one, or remove them. Large parts,
/// for example on the other side of a river, may stay on their own.
pub fn connect(net: &mut Net, water: &[bool]) {
    loop {
        let (part, sizes) = parts(net);
        let Some(main) = (0..sizes.len()).max_by_key(|k| sizes[*k]) else { return };
        let Some(small) = (0..sizes.len()).filter(|k| *k != main && sizes[*k] < 40).max_by_key(|k| sizes[*k]) else { return };
        let mut best = (usize::MAX, 0, 0);
        for a in (0..N * N).filter(|i| part[*i] == small) {
            for b in (0..N * N).filter(|i| part[*i] != usize::MAX && part[*i] != small) {
                let gap = (a % N).abs_diff(b % N) + (a / N).abs_diff(b / N);
                best = best.min((gap, a, b));
            }
        }
        let (gap, a, b) = best;
        let (ax, ay, bx, by) = (a % N, a / N, b % N, b / N);
        let path: Vec<usize> =
            (ay.min(by)..=ay.max(by)).map(|y| y * N + ax).chain((ax.min(bx)..=ax.max(bx)).map(|x| by * N + x)).collect();
        if gap > 7 || sizes[small] < 4 || path.iter().any(|i| water[*i]) {
            (0..N * N).filter(|i| part[*i] == small).for_each(|i| net[i] = false);
        } else {
            path.into_iter().for_each(|i| net[i] = true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_route_joins_both_ends_with_few_turns() {
        let (mut net, dry) = (vec![false; N * N], vec![false; N * N]);
        route(&mut net, &[(10.5, 10.5), (40.5, 12.5)], &Style { other: None, slack: 0.8, turn: 2.0, water: &dry, cross: None });
        assert!(net[10 * N + 10] && net[12 * N + 40]);
        assert_eq!(parts(&net).1.len(), 1);
        let corners = (0..N * N)
            .filter(|i| net[*i])
            .filter(|i| [1, -1].iter().any(|d| near(*i, *d, 0).is_some_and(|j| net[j])) && [1, -1].iter().any(|d| near(*i, 0, *d).is_some_and(|j| net[j])))
            .count();
        assert!(corners <= 4, "{corners}");
    }

    #[test]
    fn a_diagonal_bridge_becomes_straight() {
        // a river between columns 40 and 60, and a street that crosses it at 45 degrees
        let river: Net = (0..N * N).map(|i| (40..60).contains(&(i % N))).collect();
        let mut net = vec![false; N * N];
        route(&mut net, &[(20.5, 20.5), (80.5, 80.5)], &Style { other: None, slack: 0.8, turn: 2.0, water: &river, cross: None });
        let rows: Vec<usize> = (0..N * N).filter(|i| net[*i] && river[*i]).map(|i| i / N).collect();
        assert_eq!(rows.len(), 20);
        assert!(rows.iter().all(|r| *r == rows[0]));
        assert_eq!(parts(&net).1.len(), 1);
    }

    #[test]
    fn a_dead_end_street_stays() {
        let mut net = vec![false; N * N];
        (0..N).for_each(|k| net[60 * N + k] = true);
        (40..60).for_each(|y| net[y * N + 30] = true);
        (63..80).for_each(|y| net[y * N + 50] = true);
        let dry = vec![false; N * N];
        thin(&mut net, &dry, &dry);
        assert!(net[40 * N + 30], "the street keeps its end");
        assert_eq!(parts(&net).1.len(), 1, "the gap of two tiles closes");
    }

    #[test]
    fn a_blob_becomes_thin_and_stays_connected() {
        let mut net = vec![false; N * N];
        (0..N).for_each(|k| {
            net[60 * N + k] = true;
            net[k * N + 60] = true;
        });
        for y in 58..63 {
            for x in 58..63 {
                net[y * N + x] = true;
            }
        }
        thin(&mut net, &vec![false; N * N], &vec![false; N * N]);
        assert_eq!(parts(&net).1.len(), 1);
        assert!(net[60 * N] && net[60 * N + N - 1] && net[60] && net[(N - 1) * N + 60]);
    }
}
