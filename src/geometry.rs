//! The projection from the globe to the grid, and drawing of shapes on it.
use crate::osm::{Element, Geo, Kind};

pub const N: usize = crate::sc2::EDGE;
/// Samples along the edge of a tile.
const FINE: usize = 8;

pub type Point = (f64, f64);

/// A square of the world, turned so that the streets run along the grid.
#[derive(Clone, Copy, Debug)]
pub struct Frame {
    pub center: Geo,
    /// The azimuth of the grid's "up" in degrees, 0 to 90.
    pub angle: f64,
    /// Metres per tile.
    pub scale: f64,
}

impl Frame {
    pub fn place(&self, (lat, lon): Geo) -> Point {
        let east = (lon - self.center.1) * 111_320.0 * self.center.0.to_radians().cos();
        let north = (lat - self.center.0) * 111_250.0;
        let (sin, cos) = self.angle.to_radians().sin_cos();
        let half = N as f64 / 2.0;
        ((east * cos - north * sin) / self.scale + half, -(east * sin + north * cos) / self.scale + half)
    }
    /// The position of a point of the grid, the inverse of `place`.
    pub fn geo(&self, p: Point) -> Geo {
        let half = N as f64 / 2.0;
        let (a, b) = ((p.0 - half) * self.scale, (p.1 - half) * self.scale);
        let (sin, cos) = self.angle.to_radians().sin_cos();
        let (east, north) = (a * cos - b * sin, -a * sin - b * cos);
        (self.center.0 + north / 111_250.0, self.center.1 + east / (111_320.0 * self.center.0.to_radians().cos()))
    }
    pub fn line(&self, line: &[Geo]) -> Vec<Point> {
        line.iter().map(|p| self.place(*p)).collect()
    }
    pub fn rings(&self, e: &Element) -> Vec<Vec<Point>> {
        if e.kind == Kind::Node { vec![] } else { e.lines.iter().filter(|l| l.len() > 2).map(|l| self.line(l)).collect() }
    }
}

/// The main direction of the streets: the azimuth, 0 to 90 degrees, that most street length follows.
pub fn street_angle(streets: &[&Element], center: Geo) -> f64 {
    let flat = Frame { center, angle: 0.0, scale: 1.0 };
    let mut histogram = [0.0f64; 90];
    for street in streets {
        let weight = if street.is("highway", &["motorway", "trunk", "primary", "secondary"]) { 2.0 } else { 1.0 };
        for line in &street.lines {
            for pair in flat.line(line).windows(2) {
                let (dx, dy) = (pair[1].0 - pair[0].0, pair[0].1 - pair[1].1);
                let azimuth = dx.atan2(dy).to_degrees().rem_euclid(90.0);
                histogram[azimuth as usize % 90] += weight * dx.hypot(dy);
            }
        }
    }
    let smooth = |a: usize| (0..9).map(|k| histogram[(a + 86 + k) % 90] * (5.0 - (k as f64 - 4.0).abs())).sum::<f64>();
    let best = (0..90).max_by(|a, b| smooth(*a).total_cmp(&smooth(*b))).unwrap();
    // the center of mass around the peak
    let (mut sum, mut mass) = (0.0, 1e-9);
    for k in -4i32..=4 {
        let h = histogram[(best as i32 + k).rem_euclid(90) as usize];
        sum += h * k as f64;
        mass += h;
    }
    (best as f64 + 0.5 + sum / mass).rem_euclid(90.0)
}

/// The tiles under a shape, with the covered share of each. Holes are rings inside rings.
pub fn cells(rings: &[Vec<Point>]) -> Vec<(usize, f32)> {
    let fine = FINE as f64;
    let low = rings.iter().flatten().fold(f64::MAX, |m, p| m.min(p.1));
    let high = rings.iter().flatten().fold(f64::MIN, |m, p| m.max(p.1));
    let edge = (N * FINE) as f64;
    let (from, to) = ((low * fine).floor().clamp(0.0, edge) as usize, (high * fine).ceil().clamp(0.0, edge) as usize);
    let mut out: Vec<(usize, f32)> = Vec::new();
    let mut row = [0u32; N];
    let mut cuts: Vec<f64> = Vec::new();
    for j in from..to {
        let y = (j as f64 + 0.5) / fine;
        cuts.clear();
        for ring in rings {
            for (a, b) in ring.iter().zip(ring.iter().skip(1).chain(ring.first())) {
                if (a.1 <= y) != (b.1 <= y) {
                    cuts.push(a.0 + (b.0 - a.0) * (y - a.1) / (b.1 - a.1));
                }
            }
        }
        cuts.sort_by(f64::total_cmp);
        for pair in cuts.chunks_exact(2) {
            let first = (pair[0] * fine - 0.5).ceil().clamp(0.0, edge) as usize;
            let last = (pair[1] * fine - 0.5).ceil().clamp(0.0, edge) as usize;
            (first..last).for_each(|i| row[i / FINE] += 1);
        }
        if (j + 1) % FINE == 0 || j + 1 == to {
            for (x, count) in row.iter_mut().enumerate().filter(|(_, c)| **c > 0) {
                out.push((j / FINE * N + x, *count as f32 / (FINE * FINE) as f32));
                *count = 0;
            }
        }
    }
    out
}

/// Sea and tidal rivers have only a coastline, with the water on its right side.
/// Both sides of the line mark the areas that they touch, and the majority decides.
pub fn sea(coast: &[Vec<Point>]) -> Vec<f32> {
    let mut out = vec![0.0; N * N];
    sea_mask(coast, |x, y| out[(y * N as f64) as usize * N + (x * N as f64) as usize] += 1.0 / 16.0);
    out
}

/// Call `wet` with the corner of every cell of the sea, from 0 to 1 across the map. A tile has 4 x 4 cells.
pub fn sea_mask(coast: &[Vec<Point>], mut wet_cell: impl FnMut(f64, f64)) {
    const M: usize = N * 4;
    let scale = M as f64 / N as f64;
    let at = |p: Point| {
        let (x, y) = ((p.0 * scale).floor(), (p.1 * scale).floor());
        (x >= 0.0 && y >= 0.0 && x < M as f64 && y < M as f64).then(|| y as usize * M + x as usize)
    };
    let mut wall = vec![false; M * M];
    let mut marks: Vec<(usize, i32)> = Vec::new();
    for line in coast {
        for pair in line.windows(2) {
            let (dx, dy) = (pair[1].0 - pair[0].0, pair[1].1 - pair[0].1);
            let length = dx.hypot(dy);
            if length == 0.0 {
                continue;
            }
            let (rx, ry) = (-dy / length / scale * 2.0, dx / length / scale * 2.0);
            let steps = (length * scale * 3.0).ceil() as usize;
            for k in 0..=steps {
                let t = k as f64 / steps as f64;
                let p = (pair[0].0 + dx * t, pair[0].1 + dy * t);
                if let Some(i) = at(p) {
                    wall[i] = true;
                }
                marks.extend(at((p.0 + rx, p.1 + ry)).map(|i| (i, 1)));
                marks.extend(at((p.0 - rx, p.1 - ry)).map(|i| (i, -1)));
            }
        }
    }
    let mut votes = vec![0i32; M * M];
    marks.into_iter().for_each(|(i, vote)| votes[i] += vote);
    let mut seen = wall.clone();
    let mut wet = vec![false; M * M];
    for start in 0..M * M {
        if seen[start] {
            continue;
        }
        seen[start] = true;
        let (mut area, mut at, mut sum) = (vec![start], 0, 0);
        while at < area.len() {
            let i = area[at];
            at += 1;
            sum += votes[i];
            let (x, y) = (i % M, i / M);
            for (ok, j) in [(x > 0, i.wrapping_sub(1)), (x + 1 < M, i + 1), (y > 0, i.wrapping_sub(M)), (y + 1 < M, i + M)] {
                if ok && !seen[j] {
                    seen[j] = true;
                    area.push(j);
                }
            }
        }
        if sum > 0 {
            area.into_iter().for_each(|i| wet[i] = true);
        }
    }
    for i in (0..M * M).filter(|i| wet[*i]) {
        wet_cell((i % M) as f64 / M as f64, (i / M) as f64 / M as f64);
    }
}

/// Call `paint` with the middle of every cell of the shape; holes are rings inside rings.
pub fn fill(rings: &[Vec<Point>], step: f64, mut paint: impl FnMut(Point)) {
    let low = rings.iter().flatten().fold(f64::MAX, |m, p| m.min(p.1));
    let high = rings.iter().flatten().fold(f64::MIN, |m, p| m.max(p.1));
    let mut cuts: Vec<f64> = Vec::new();
    for j in (low / step).floor() as i64..=(high / step).ceil() as i64 {
        let y = (j as f64 + 0.5) * step;
        cuts.clear();
        for ring in rings {
            for pair in ring.windows(2) {
                let (a, b) = (pair[0], pair[1]);
                if (a.1 <= y) != (b.1 <= y) {
                    cuts.push(a.0 + (b.0 - a.0) * (y - a.1) / (b.1 - a.1));
                }
            }
        }
        cuts.sort_by(f64::total_cmp);
        for pair in cuts.chunks_exact(2) {
            for i in (pair[0] / step - 0.5).ceil() as i64..(pair[1] / step - 0.5).ceil() as i64 {
                paint(((i as f64 + 0.5) * step, y));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_square_with_a_hole_covers_the_rest() {
        let square = |a: f64, b: f64| vec![(a, a), (b, a), (b, b), (a, b), (a, a)];
        let sum: f32 = cells(&[square(2.0, 6.0), square(3.0, 5.0)]).iter().map(|c| c.1).sum();
        assert!((sum - 12.0).abs() < 1e-3, "{sum}");
    }

    #[test]
    fn north_is_up_without_a_turn() {
        let frame = Frame { center: (52.0, 21.0), angle: 0.0, scale: 20.0 };
        let (x, y) = frame.place((52.01, 21.0));
        assert!((x - 64.0).abs() < 1e-6 && y < 64.0);
        let turned = Frame { angle: 33.0, ..frame };
        let back = turned.geo(turned.place((52.007, 21.004)));
        assert!((back.0 - 52.007).abs() < 1e-9 && (back.1 - 21.004).abs() < 1e-9);
    }

    #[test]
    fn turned_streets_run_along_the_grid() {
        // a street with azimuth 30 must run straight up on a grid with this angle
        let (sin, cos) = 30f64.to_radians().sin_cos();
        let center = (52.0, 21.0);
        let end = (52.0 + 500.0 * cos / 111_250.0, 21.0 + 500.0 * sin / (111_320.0 * 52f64.to_radians().cos()));
        let street = Element { tags: Default::default(), lines: vec![vec![center, end]], kind: Kind::Way };
        let angle = street_angle(&[&street], center);
        assert!((angle - 30.0).abs() < 1.0, "{angle}");
        let p = Frame { center, angle: 30.0, scale: 20.0 }.place(end);
        assert!((p.0 - 64.0).abs() < 1e-6 && (p.1 - 39.0).abs() < 1e-6, "{p:?}");
    }

    #[test]
    fn the_sea_is_on_the_right_of_the_coastline() {
        // the line runs down the map, so its right side is the left half
        let water = sea(&[vec![(64.0, -5.0), (64.0, 140.0)]]);
        assert!(water[60 * N + 10] > 0.9 && water[60 * N + 100] == 0.0);
    }
}
