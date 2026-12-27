//! Which places of a list have stray pieces of coast: `zalane <list>`. Before 0.12.3 these were flooded.
use kwadrat::{osm, overture};
use std::path::Path;
fn main() {
    let cache = Path::new("cache");
    for l in std::fs::read_to_string(std::env::args().nth(1).unwrap()).unwrap().lines() {
        let v: Vec<&str> = l.split('|').collect();
        let place = (v[1].parse().unwrap(), v[2].parse().unwrap());
        if osm::kept(place, 1800.0, cache) { continue; }
        let n = overture::census(place, 1800.0, cache).map_or(0, |c| c.iter().filter(|e| e.4.contains("coastline")).count());
        if n > 0 { println!("{} {n}", v[0]); }
    }
}
