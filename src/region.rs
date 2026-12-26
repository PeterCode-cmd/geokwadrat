//! The map of the surroundings on which the person moves the square.
use crate::geometry::{Frame, N, Point, fill, street_angle};
use crate::osm::{Element, Geo, Kind};
use crate::plan;

/// The map is 5 km wide. It has 256 units on a side, and four pixels for each unit.
pub const METERS: f64 = 5000.0;
pub const UNITS: f64 = 256.0;
pub const PIXELS: usize = 1024;
/// Half of the diagonal, so that the turned map is full.
pub const RADIUS: f64 = METERS / 2.0 * std::f64::consts::SQRT_2 + 30.0;

pub struct Region {
    pub frame: Frame,
    /// One letter for each pixel, as in the plan; q is a small street.
    pub pixels: Vec<u8>,
    /// The middle of each building in units.
    pub houses: Vec<Point>,
    pub names: Vec<(Point, String)>,
}

/// The frame of the region: its streets decide on the angle.
pub fn frame(center: Geo, streets: &[Element]) -> Frame {
    let ways: Vec<&Element> = streets.iter().filter(|e| e.kind == Kind::Way && !e.tag("highway").is_empty()).collect();
    // the middle of the grid is N / 2; the map has twice as many units
    Frame { center, angle: if ways.is_empty() { 0.0 } else { street_angle(&ways, center) }, scale: METERS / UNITS }
}

/// From the grid of the frame to the units of the map.
const SHIFT: f64 = UNITS / 2.0 - N as f64 / 2.0;

impl Region {
    pub fn units(&self, p: Geo) -> Point {
        let (x, y) = self.frame.place(p);
        (x + SHIFT, y + SHIFT)
    }

    pub fn geo(&self, p: Point) -> Geo {
        self.frame.geo((p.0 - SHIFT, p.1 - SHIFT))
    }

    /// Draw everything that has arrived so far.
    pub fn new<'a>(frame: Frame, elements: impl Iterator<Item = &'a Element> + Clone) -> Self {
        let mut region = Self { frame, pixels: vec![b'.'; PIXELS * PIXELS], houses: vec![], names: vec![] };
        let k = PIXELS as f64 / UNITS;
        let shape = |region: &Region, e: &Element| -> Vec<Vec<Point>> {
            let lines = e.lines.iter().filter(|l| l.len() > 2);
            lines.map(|l| l.iter().map(|p| region.units(*p)).map(|p| (p.0 * k, p.1 * k)).collect()).collect()
        };
        let coast: Vec<Vec<Point>> =
            elements.clone().filter(|e| e.is("natural", &["coastline"])).map(|e| e.lines[0].iter().map(|p| region.units(*p)).map(|p| (p.0 / 2.0, p.1 / 2.0)).collect()).collect();
        if !coast.is_empty() {
            let sea = crate::geometry::sea(&coast);
            let cell = PIXELS / N;
            for i in 0..PIXELS * PIXELS {
                if sea[i / PIXELS / cell * N + i % PIXELS / cell] > 0.5 {
                    region.pixels[i] = b'w';
                }
            }
        }
        // large areas first, so that a pond in a park stays visible
        let mut areas: Vec<(f64, u8, Vec<Vec<Point>>)> = Vec::new();
        for e in elements.clone().filter(|e| e.kind != Kind::Node) {
            if let Some(letter) = plan::area_letter(e) {
                let rings = shape(&region, e);
                let size = rings.iter().map(|r| plan::area(r)).fold(0.0, f64::max);
                if size > 1.0 {
                    areas.push((size, letter, rings));
                }
            }
        }
        areas.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (_, letter, rings) in &areas {
            region.paint(rings, *letter);
        }
        for e in elements.clone().filter(|e| e.kind != Kind::Node) {
            if let Some(letter) = plan::house_letter(e) {
                let rings = shape(&region, e);
                region.paint(&rings, letter);
                if let Some(r) = rings.first() {
                    let n = r.len() as f64;
                    let p = (r.iter().map(|p| p.0).sum::<f64>() / n / k, r.iter().map(|p| p.1).sum::<f64>() / n / k);
                    if p.0 > 0.0 && p.1 > 0.0 && p.0 < UNITS && p.1 < UNITS {
                        region.houses.push(p);
                    }
                }
            }
        }
        for (class, letter, width) in [(0, b't', 1.4), (1, b'q', 1.6), (2, b'r', 2.4), (3, b'r', 3.4)] {
            for e in elements.clone().filter(|e| e.kind == Kind::Way && plan::way_class(e) == Some(class)) {
                let line: Vec<Point> = e.lines[0].iter().map(|p| region.units(*p)).map(|p| (p.0 * k, p.1 * k)).collect();
                for pair in line.windows(2) {
                    region.stroke(pair[0], pair[1], width, letter);
                }
            }
        }
        region.names = plan::map_names(elements, |p| region.units(p));
        region
    }

    fn paint(&mut self, rings: &[Vec<Point>], letter: u8) {
        let edge = PIXELS as f64;
        if rings.iter().flatten().all(|p| p.0 < 0.0 || p.1 < 0.0) || rings.iter().flatten().all(|p| p.0 > edge || p.1 > edge) {
            return;
        }
        fill(rings, 1.0, |p| {
            if p.0 >= 0.0 && p.1 >= 0.0 && p.0 < edge && p.1 < edge {
                self.pixels[p.1 as usize * PIXELS + p.0 as usize] = letter;
            }
        });
    }

    fn stroke(&mut self, a: Point, b: Point, width: f64, letter: u8) {
        let length = (b.0 - a.0).hypot(b.1 - a.1);
        let steps = (length * 2.0).ceil().max(1.0) as usize;
        let r = width / 2.0;
        for i in 0..=steps {
            let t = i as f64 / steps as f64;
            let (x, y) = (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t);
            for v in (y - r).round() as i64..(y + r).round() as i64 {
                for u in (x - r).round() as i64..(x + r).round() as i64 {
                    if u >= 0 && v >= 0 && u < PIXELS as i64 && v < PIXELS as i64 {
                        self.pixels[v as usize * PIXELS + u as usize] = letter;
                    }
                }
            }
        }
    }
}
