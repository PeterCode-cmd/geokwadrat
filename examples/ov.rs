//! Compares the two sources of the map: `ov <lat> <lon> <cache>`.
use kwadrat::{osm, overture, region::RADIUS};
use std::{collections::HashMap, path::Path, time::Instant};
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (center, cache) = ((a[0].parse().unwrap(), a[1].parse().unwrap()), Path::new(&a[2]));
    let count = |l: &[osm::Element]| { let mut c: HashMap<String, usize> = HashMap::new(); for e in l { for k in ["highway", "railway", "landuse", "leisure", "natural", "amenity", "man_made", "place", "building", "building:part", "addr:street", "height", "building:levels", "roof:shape", "roof:colour", "building:colour", "oneway", "bridge", "tunnel", "name"] { if !e.tag(k).is_empty() { let v = if ["highway", "railway", "natural", "place", "amenity"].contains(&k) { format!("{k}={}", e.tag(k)) } else { k.into() }; *c.entry(v).or_default() += 1; } } } c };
    let mut new = Vec::new();
    for part in 0..3 { let t = Instant::now(); let (m, x) = overture::load(center, RADIUS, part, cache, &|| true).unwrap(); println!("part {part}: {} + {} in {:.1} s", m.len(), x.len(), t.elapsed().as_secs_f64()); new.extend(m); new.extend(x); }
    let new = count(&new);
    let old: Vec<osm::Element> = (0..4).flat_map(|p| osm::load_part(center, RADIUS, p, Path::new(&a[3])).unwrap()).collect();
    let old = count(&old);
    let mut keys: Vec<&String> = new.keys().chain(old.keys()).collect(); keys.sort(); keys.dedup();
    for k in keys { let (o, n) = (old.get(k).unwrap_or(&0), new.get(k).unwrap_or(&0)); if o + n > 15 { println!("{k:32} osm {o:6}  overture {n:6}"); } }
}
