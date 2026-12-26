//! The aerial photo in the view of the game: buildings rise from the photo to their real height.
use crate::geometry::{Frame, Point, fill};
use image::{RgbImage, Rgba, RgbaImage};
use serde_json::Value;

/// A photo that lies north up between two corners, in degrees.
pub struct Photo {
    pub image: RgbImage,
    pub west: f64,
    pub south: f64,
    pub east: f64,
    pub north: f64,
}

/// Heights on the screen, against lengths along the ground; `UP` in `ui/model.js` is the same.
const UP: f64 = 1.1;
/// The same for the ground; `HILL` in `ui/model.js`.
const HILL: f64 = 1.225;

pub struct Picture {
    pub image: RgbaImage,
    /// The screen height of the far corner in the picture, at the level `low`.
    pub top: f64,
    /// The lowest ground in the square, in metres.
    pub low: f64,
}

/// The heights of the ground, as the model has them.
struct Relief {
    /// Tiles between two heights.
    step: f64,
    side: usize,
    heights: Vec<f64>,
    low: f64,
}

impl Relief {
    fn of(rest: &Value, tiles: f64) -> Self {
        let heights: Vec<f64> = rest["relief"].as_array().map(|l| l.iter().map(|v| v.as_f64().unwrap_or(0.0) * 0.1).collect()).unwrap_or_default();
        let side = (heights.len() as f64).sqrt().round() as usize;
        let heights = if side > 1 && heights.len() == side * side { heights } else { Vec::new() };
        Self { step: tiles / (side.max(2) - 1) as f64, side, low: heights.iter().copied().reduce(f64::min).unwrap_or(0.0), heights }
    }

    fn at(&self, p: Point) -> f64 {
        if self.heights.is_empty() {
            return 0.0;
        }
        let last = self.side as f64 - 1.001;
        let (x, y) = ((p.0 / self.step).clamp(0.0, last), (p.1 / self.step).clamp(0.0, last));
        let (i, j, s, t) = (x as usize, y as usize, x.fract(), y.fract());
        let h = |i: usize, j: usize| self.heights[j * self.side + i];
        (h(i, j) * (1.0 - s) + h(i + 1, j) * s) * (1.0 - t) + (h(i, j + 1) * (1.0 - s) + h(i + 1, j + 1) * s) * t - self.low
    }
}

struct Block {
    depth: f64,
    rings: Vec<Vec<Point>>,
    base: f64,
    height: f64,
    ground: f64,
    wall: Option<[f64; 3]>,
}

/// The picture of the square `tiles` on a side, with its corner at `from`. A tile is `2 * fine`
/// pixels wide and `fine` pixels high. The buildings are those of the model (`rest`), so the
/// picture and the pixel art lie exactly on each other.
pub fn render(photo: &Photo, rest: &Value, frame: &Frame, from: Point, tiles: f64, fine: f64) -> Picture {
    let relief = Relief::of(rest, tiles);
    let (rise, hill) = (fine * UP / frame.scale, fine * HILL / frame.scale);
    let mut blocks: Vec<Block> = rest["buildings"].as_array().into_iter().flatten().filter_map(|b| block(b, &relief, tiles)).collect();
    blocks.sort_by(|a, b| a.depth.total_cmp(&b.depth));
    let mut top: f64 = 40.0;
    for b in &blocks {
        top = top.max(b.ground * hill + b.height * rise + 14.0 - b.depth * fine / 2.0);
    }
    for k in 0..=64 {
        let t = k as f64 / 64.0 * tiles;
        for p in [(0.0, t), (t, 0.0), (t, t)] {
            top = top.max(relief.at(p) * hill + 8.0 - (p.0 + p.1) * fine / 2.0);
        }
    }
    let top = top.min(2600.0).ceil();
    let (width, height) = ((tiles * 2.0 * fine) as u32, (tiles * fine + top) as u32);
    let mut out = RgbaImage::new(width, height);
    let half = width as f64 / 2.0;
    let screen = |p: Point, up: f64| -> Point { (half + (p.0 - p.1) * fine, top + (p.0 + p.1) * fine / 2.0 - up) };
    let sample = Sampler::new(photo, frame, from);

    // the ground, column by column from the back to the front
    let columns = |visit: &mut dyn FnMut(u32, i64, i64, Point)| {
        for x in 0..width {
            let a = (x as f64 + 0.5 - half) / fine;
            let (mut t, mut last) = (a.abs(), None);
            while t < 2.0 * tiles - a.abs() {
                let p = ((t + a) / 2.0, (t - a) / 2.0);
                let y = screen(p, relief.at(p) * hill).1.round() as i64;
                visit(x, last.unwrap_or(y), y, p);
                last = Some(y);
                t += 1.8 / fine;
            }
        }
    };
    columns(&mut |x, before, y, p| {
        let color = solid(sample.at(p));
        for y in before.min(y)..=before.max(y) {
            if y >= 0 && y < height as i64 {
                out.put_pixel(x, y as u32, color);
            }
        }
    });

    // crowns of trees: green parts of the photo rise a little, in round clumps
    columns(&mut |x, _, y, p| {
        let c = sample.at(p);
        let green = c[1] - (c[0] + c[2]) / 2.0;
        // water in photos is green too, but nearly as blue
        if green < 7.0 || c[1] > 135.0 || c[1] < c[2] + 20.0 {
            return;
        }
        let clump = 7.0 / frame.scale;
        let (u, v) = ((p.0 / clump).fract() - 0.5, (p.1 / clump).fract() - 0.5);
        let dome = 1.0 - 4.0 * (u * u + v * v);
        if dome <= 0.0 {
            return;
        }
        let up = dome.sqrt() * 9.0 * rise;
        for k in 0..up as i64 {
            if y - k >= 0 && y - k < height as i64 {
                let light = 0.62 + 0.5 * k as f64 / up;
                out.put_pixel(x, (y - k) as u32, solid(c.map(|c| c * light)));
            }
        }
    });

    for Block { rings, base, height: tall, ground, wall, .. } in &blocks {
        // the walls take the colour of the roof's middle, so that brick stays brick
        let (mut sum, mut count) = ([0.0; 3], 0.0);
        fill(rings, 0.12, |p| {
            let c = sample.at(p);
            (0..3).for_each(|k| sum[k] += c[k]);
            count += 1.0;
        });
        let mean: [f64; 3] = if count > 0.0 { sum.map(|s: f64| s / count) } else { [150.0; 3] };
        let grey = mean.iter().sum::<f64>() / 3.0;
        let wall = wall.unwrap_or(mean.map(|c| (108.0 + grey * 0.42 + (c - grey) * 1.5).clamp(60.0, 232.0)));
        let (low, up) = (base * rise, tall * rise);
        // edges at the back go first, so that nothing behind covers the front
        let mut edges: Vec<(Point, Point)> = rings.iter().flat_map(|r| r.windows(2).map(|p| (p[0], p[1]))).collect();
        edges.sort_by(|a, b| (a.0.0 + a.0.1 + a.1.0 + a.1.1).total_cmp(&(b.0.0 + b.0.1 + b.1.0 + b.1.1)));
        for (p, q) in edges {
            let (a, b) = (screen(p, ground * hill), screen(q, ground * hill));
            if (b.0 - a.0).abs() < 0.2 {
                continue;
            }
            // walls that face right are in the shade
            let (dx, dy) = (q.0 - p.0, q.1 - p.1);
            let light = if dx.abs() > dy.abs() { 1.04 } else { 0.74 };
            let meters = dx.hypot(dy) * frame.scale;
            for x in a.0.min(b.0).round() as i64..a.0.max(b.0).round() as i64 {
                let t = ((x as f64 + 0.5 - a.0) / (b.0 - a.0)).clamp(0.0, 1.0);
                let foot = (a.1 + (b.1 - a.1) * t).round() as i64;
                for v in low as i64..up.ceil() as i64 {
                    let y = foot - 1 - v;
                    if x < 0 || y < 0 || x >= width as i64 || y >= height as i64 {
                        continue;
                    }
                    let level = v as f64 / rise / 3.2;
                    let window = level.fract() > 0.42 && (t * meters / 3.2).fract() > 0.45 && up > 6.0;
                    let k = light * if window { 0.8 } else { 1.0 } * (0.86 + 0.14 * v as f64 / up);
                    out.put_pixel(x as u32, y as u32, solid(wall.map(|c| c * k)));
                }
            }
        }
        roof(&mut out, rings, up, half, (top - ground * hill, fine), &sample);
    }
    Picture { image: out, top, low: relief.low }
}

/// A building of the model: see `model.rs` for the order of the values.
fn block(b: &Value, relief: &Relief, tiles: f64) -> Option<Block> {
    let rings: Vec<Vec<Point>> = b[7].as_array()?.iter().map(|r| {
        let v: Vec<f64> = r.as_array().into_iter().flatten().filter_map(Value::as_f64).map(|v| v / 40.0).collect();
        v.chunks_exact(2).map(|p| (p[0], p[1])).collect()
    }).collect();
    let outer = rings.first().filter(|r| r.len() > 2)?;
    let count = outer.len() as f64;
    let middle = (outer.iter().map(|p| p.0).sum::<f64>() / count, outer.iter().map(|p| p.1).sum::<f64>() / count);
    let on = |v: f64| v >= 0.0 && v < tiles;
    let wall = b[5].as_str().filter(|s| s.len() == 6).map(|s| [0, 2, 4].map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap_or(128) as f64));
    (on(middle.0) && on(middle.1)).then(|| Block { depth: middle.0 + middle.1, base: b[2].as_f64().unwrap_or(0.0) * 0.1, height: b[1].as_f64().unwrap_or(60.0) * 0.1, ground: relief.at(middle), wall, rings })
}

fn solid(c: [f64; 3]) -> Rgba<u8> {
    let [r, g, b] = c.map(|c| c.clamp(0.0, 255.0) as u8);
    Rgba([r, g, b, 255])
}

/// The roof is the photo of the footprint, lifted by the height of the building.
fn roof(out: &mut RgbaImage, rings: &[Vec<Point>], up: f64, half: f64, (top, fine): (f64, f64), sample: &Sampler) {
    let place = |p: &Point| ((half + (p.0 - p.1) * fine), top + (p.0 + p.1) * fine / 2.0 - up);
    let shape: Vec<Vec<Point>> = rings.iter().map(|r| r.iter().map(place).collect()).collect();
    fill(&shape, 1.0, |q| {
        if q.0 < 0.0 || q.1 < 0.0 || q.0 >= out.width() as f64 || q.1 >= out.height() as f64 {
            return;
        }
        let (a, b) = ((q.0 - half) / fine, (q.1 + up - top) / (fine / 2.0));
        let c = sample.at(((a + b) / 2.0, (b - a) / 2.0));
        out.put_pixel(q.0 as u32, q.1 as u32, solid(c.map(|c| c * 1.08)));
    });
}

thread_local! {
    /// Brighter shadows, for values in steps of an eighth.
    static CURVE: Vec<f64> = (0..2048).map(|i| (255.0 * (i as f64 / 8.0 / 255.0).powf(0.84)).min(255.0)).collect();
}

pub struct Sampler<'a> {
    image: &'a RgbImage,
    /// Pixel = origin + x * right + y * down, in tiles of the square.
    origin: Point,
    right: Point,
    down: Point,
}

impl<'a> Sampler<'a> {
    pub fn new(photo: &'a Photo, frame: &Frame, from: Point) -> Self {
        let pixel = |p: Point| {
            let (lat, lon) = frame.geo((p.0 + from.0, p.1 + from.1));
            (
                (lon - photo.west) / (photo.east - photo.west) * photo.image.width() as f64,
                (photo.north - lat) / (photo.north - photo.south) * photo.image.height() as f64,
            )
        };
        let (o, r, d) = (pixel((0.0, 0.0)), pixel((1.0, 0.0)), pixel((0.0, 1.0)));
        Self { image: &photo.image, origin: o, right: (r.0 - o.0, r.1 - o.1), down: (d.0 - o.0, d.1 - o.1) }
    }

    /// The colour of the photo at a point, smooth between its pixels.
    pub fn at(&self, p: Point) -> [f64; 3] {
        let x = (self.origin.0 + p.0 * self.right.0 + p.1 * self.down.0 - 0.5).clamp(0.0, self.image.width() as f64 - 1.001);
        let y = (self.origin.1 + p.0 * self.right.1 + p.1 * self.down.1 - 0.5).clamp(0.0, self.image.height() as f64 - 1.001);
        let (i, j, u, v) = (x as u32, y as u32, x.fract(), y.fract());
        let get = |i, j, k: usize| self.image.get_pixel(i, j)[k] as f64;
        // aerial photos are dull; a little more light and colour
        let c = [0, 1, 2].map(|k| (get(i, j, k) * (1.0 - u) + get(i + 1, j, k) * u) * (1.0 - v) + (get(i, j + 1, k) * (1.0 - u) + get(i + 1, j + 1, k) * u) * v);
        let grey = c.iter().sum::<f64>() / 3.0;
        // the curve comes from a table: powers are slow in a browser
        c.map(|c| CURVE.with(|t| t[(((grey + (c - grey) * 1.3).max(0.0) * 8.0 + 0.5) as usize).min(t.len() - 1)]))
    }
}
