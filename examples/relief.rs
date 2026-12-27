//! Writes only the heights of models that exist already: `relief <list> <folder> <tiles>`. The list is as for `gra`.
use kwadrat::{geometry::Frame, model, terrain::Terrain};
use std::path::Path;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let tiles: usize = args[3].parse().unwrap();
    for line in std::fs::read_to_string(&args[1]).unwrap().lines().filter(|l| !l.starts_with('#')) {
        let v: Vec<&str> = line.split('|').collect();
        let file = format!("{}/{}", args[2], v[0]);
        let Ok(text) = std::fs::read_to_string(format!("{file}.json")) else { continue };
        let mut rest: serde_json::Value = serde_json::from_str(&text).unwrap();
        let center = (v[1].parse().unwrap(), v[2].parse().unwrap());
        let ground = image::open(format!("{file}.png")).unwrap().to_luma8();
        let frame = Frame { center, angle: rest["angle"].as_f64().unwrap(), scale: rest["meters"].as_f64().unwrap() };
        let k = ground.width() as f64 / tiles as f64;
        let at = |v: f64| ((v * k) as u32).min(ground.width() - 1);
        let letter = |p: (f64, f64)| ground.get_pixel(at(p.0), at(p.1))[0];
        let Ok(terrain) = Terrain::load(center, tiles as f64 * frame.scale * 0.72, Path::new("cache")) else { println!("{} no heights", v[0]); continue };
        let from = (64.0 - tiles as f64 / 2.0, 64.0 - tiles as f64 / 2.0);
        let new = model::relief(&terrain, &frame, from, tiles, &letter, &|_| false);
        let top = |l: &[i32]| l.iter().max().copied().unwrap_or(0) / 10;
        let old: Vec<i32> = rest["relief"].as_array().into_iter().flatten().filter_map(|v| v.as_i64()).map(|v| v as i32).collect();
        println!("{} {} m -> {} m", v[0], top(&old), top(&new));
        rest["relief"] = new.into();
        std::fs::write(format!("{file}.json"), rest.to_string()).unwrap();
    }
}
