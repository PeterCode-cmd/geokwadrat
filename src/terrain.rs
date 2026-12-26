//! Hills from the open elevation tiles of Mapzen / AWS.
use crate::geometry::{Frame, N};
use crate::osm::Geo;
#[cfg(not(target_arch = "wasm32"))]
use crate::osm::curl;
use image::RgbImage;
use std::path::Path;

const ZOOM: u32 = 13;

/// Elevations around a point, in metres.
pub struct Terrain {
    image: RgbImage,
    left: f64,
    top: f64,
}

/// Position on the world map of the zoom level, in tiles.
fn world((lat, lon): Geo) -> (f64, f64) {
    let n = 2f64.powi(ZOOM as i32);
    let y = (1.0 - lat.to_radians().tan().asinh() / std::f64::consts::PI) / 2.0;
    ((lon + 180.0) / 360.0 * n, y * n)
}

fn address(x: u32, y: u32) -> String {
    format!("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{x}/{y}.png")
}

impl Terrain {
    pub fn load(center: Geo, radius: f64, cache: &Path) -> Result<Self, String> {
        let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
        let (from, to) = (world((center.0 + dy, center.1 - dx)), world((center.0 - dy, center.1 + dx)));
        let (x0, y0, x1, y1) = (from.0 as u32, from.1 as u32, to.0 as u32, to.1 as u32);
        let mut image = RgbImage::new((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256);
        #[cfg(target_arch = "wasm32")]
        let read = {
            let _ = cache;
            let read = |x: u32, y: u32| crate::web::get(&address(x, y), None);
            // ask for all of them before the first one stops the work
            (y0..=y1).for_each(|y| (x0..=x1).for_each(|x| drop(read(x, y))));
            read
        };
        #[cfg(not(target_arch = "wasm32"))]
        let read = {
            let path = |x: u32, y: u32| cache.join(format!("terrain_{ZOOM}_{x}_{y}.png"));
            let missing: Vec<(u32, u32)> = (y0..=y1).flat_map(|y| (x0..=x1).map(move |x| (x, y))).filter(|&(x, y)| !path(x, y).exists()).collect();
            for group in missing.chunks(6) {
                let jobs: Vec<_> = group
                    .iter()
                    .map(|&(x, y)| {
                        let (file, part) = (path(x, y), cache.join(format!("terrain_{ZOOM}_{x}_{y}_{:?}.part", std::thread::current().id())));
                        std::thread::spawn(move || {
                            let body = curl(&["-m", "30", &address(x, y)])?;
                            // another thread may read the file: it appears whole or not at all
                            std::fs::write(&part, &body).and_then(|_| std::fs::rename(&part, &file)).map_err(|e| e.to_string())
                        })
                    })
                    .collect();
                for job in jobs {
                    job.join().map_err(|_| "a download stopped")??;
                }
            }
            move |x: u32, y: u32| std::fs::read(path(x, y)).map_err(|e| e.to_string())
        };
        for y in y0..=y1 {
            for x in x0..=x1 {
                let body = read(x, y)?;
                let tile = image::load_from_memory(&body).map_err(|e| e.to_string())?.to_rgb8();
                image::imageops::replace(&mut image, &tile, ((x - x0) * 256) as i64, ((y - y0) * 256) as i64);
            }
        }
        Ok(Self { image, left: x0 as f64, top: y0 as f64 })
    }

    pub fn at(&self, place: Geo) -> f64 {
        let (x, y) = world(place);
        let (x, y) = (((x - self.left) * 256.0 - 0.5).max(0.0), ((y - self.top) * 256.0 - 0.5).max(0.0));
        let get = |i: u32, j: u32| {
            let p = self.image.get_pixel(i.min(self.image.width() - 1), j.min(self.image.height() - 1));
            p[0] as f64 * 256.0 + p[1] as f64 + p[2] as f64 / 256.0 - 32768.0
        };
        let (i, j, u, v) = (x as u32, y as u32, x.fract(), y.fract());
        (get(i, j) * (1.0 - u) + get(i + 1, j) * u) * (1.0 - v) + (get(i, j + 1) * (1.0 - u) + get(i + 1, j + 1) * u) * v
    }

    /// Heights of the tile corners in steps of the game, N + 1 in a row.
    pub fn hills(&self, frame: &Frame, land: &[u8]) -> Vec<u8> {
        let elevations: Vec<f64> = (0..(N + 1) * (N + 1)).map(|i| self.at(frame.geo(((i % (N + 1)) as f64, (i / (N + 1)) as f64)))).collect();
        hills(&elevations, land)
    }
}

/// Metres of one step in the game. Hills are a little higher than in the real world, so that they show.
const STEP: f64 = 9.0;

/// Streets, buildings and water need flat ground, so a hill rises only between them, as high as
/// the ground there is above its nearest flat neighbor.
fn hills(elevations: &[f64], land: &[u8]) -> Vec<u8> {
    const M: usize = N + 1;
    let flat = |x: i32, y: i32| x < 0 || y < 0 || x >= N as i32 || y >= N as i32 || !b"Fpmac.y".contains(&land[y as usize * N + x as usize]);
    // the distance of each corner to flat ground, and the elevation there
    let mut far = vec![i32::MAX; M * M];
    let mut base = vec![0.0; M * M];
    let mut list = Vec::new();
    for y in 0..M {
        for x in 0..M {
            if (0..4).any(|k| flat(x as i32 - (k & 1), y as i32 - (k >> 1))) {
                far[y * M + x] = 0;
                base[y * M + x] = elevations[y * M + x];
                list.push((x, y));
            }
        }
    }
    let mut at = 0;
    while at < list.len() {
        let (x, y) = list[at];
        at += 1;
        for b in y.saturating_sub(1)..=(y + 1).min(M - 1) {
            for a in x.saturating_sub(1)..=(x + 1).min(M - 1) {
                if far[b * M + a] == i32::MAX {
                    far[b * M + a] = far[y * M + x] + 1;
                    base[b * M + a] = base[y * M + x];
                    list.push((a, b));
                }
            }
        }
    }
    let mut heights: Vec<u8> =
        (0..M * M).map(|i| if far[i] == i32::MAX { 0 } else { (((elevations[i] - base[i]) / STEP).round() as i32).clamp(0, far[i].min(12)) as u8 }).collect();
    loop {
        let mut changed = false;
        for y in 0..M {
            for x in 0..M {
                // one step for each tile at most
                let low = (y.saturating_sub(1)..=(y + 1).min(M - 1)).flat_map(|b| (x.saturating_sub(1)..=(x + 1).min(M - 1)).map(move |a| (a, b))).map(|(a, b)| heights[b * M + a]).min().unwrap();
                if heights[y * M + x] > low + 1 {
                    heights[y * M + x] = low + 1;
                    changed = true;
                }
                // the game has no tile with only two opposite corners up
                if x + 1 < M && y + 1 < M {
                    let c = [y * M + x, y * M + x + 1, (y + 1) * M + x + 1, (y + 1) * M + x];
                    let low = c.iter().map(|i| heights[*i]).min().unwrap();
                    let up = c.map(|i| heights[i] > low);
                    if up == [true, false, true, false] || up == [false, true, false, true] {
                        heights[c[if up[0] { 0 } else { 1 }]] = low;
                        changed = true;
                    }
                }
            }
        }
        if !changed {
            return heights;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hill_leaves_the_street_flat() {
        const M: usize = N + 1;
        let mut land = vec![b'F'; N * N];
        (0..N).for_each(|x| land[60 * N + x] = b'r');
        let ground: Vec<f64> = (0..M * M).map(|i| (200.0 - 3.0 * ((i % M) as f64 - 64.0).hypot((i / M) as f64 - 80.0)).max(0.0)).collect();
        let heights = hills(&ground, &land);
        assert!((0..M).all(|x| heights[60 * M + x] == 0 && heights[61 * M + x] == 0));
        assert!(heights[80 * M + 64] > 4);
        for y in 0..N {
            for x in 0..N {
                let c = [heights[y * M + x], heights[y * M + x + 1], heights[(y + 1) * M + x + 1], heights[(y + 1) * M + x]];
                assert!(c.iter().max().unwrap() - c.iter().min().unwrap() <= 1);
            }
        }
    }
}
