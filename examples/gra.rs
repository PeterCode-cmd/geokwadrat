//! Writes the models for the guessing game: `gra <list> <folder> [only this id]`.
use kwadrat::{geometry::{Frame, street_angle}, model, osm, overture, photo, plan, terrain::Terrain};
use std::path::Path;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cache = Path::new("cache");
    for line in std::fs::read_to_string(&args[1]).unwrap().lines().filter(|l| !l.starts_with('#')) {
        let v: Vec<&str> = line.split('|').collect();
        let out = format!("{}/{}", args[2], v[0]);
        if args.get(3).is_some_and(|only| only != v[0]) || Path::new(&format!("{out}.json")).exists() {
            continue;
        }
        let place: (f64, f64) = (v[1].parse().unwrap(), v[2].parse().unwrap());
        match make(place, cache, &out) {
            Ok(note) => println!("{} {note}", v[0]),
            Err(problem) => println!("{} FAILED {problem}", v[0]),
        }
    }
}

fn make(place: (f64, f64), cache: &Path, out: &str) -> Result<String, String> {
    let radius = 1800.0;
    // the first places came straight from OpenStreetMap, whose copies still lie in the cache; they know more
    let elements = if osm::kept(place, radius, cache) { osm::load_all(place, radius, cache)? } else { overture::load_all(place, radius, cache)? };
    let all: Vec<&osm::Element> = elements.iter().collect();
    let ways: Vec<&osm::Element> = all.iter().copied().filter(|e| plan::way_class(e).is_some_and(|c| c > 0)).collect();
    let frame = Frame { center: place, angle: street_angle(&ways, place), scale: 19.53125 };
    let terrain = Terrain::load(place, radius, cache).ok();
    // the Polish photo server is not open to every network
    let poland = (49.0..54.9).contains(&place.0) && (14.1..24.2).contains(&place.1);
    let photo = (photo::sharp(place) && !poland).then(|| photo::load(place, 1780.0).ok()).flatten().filter(|(_, s)| s.sharp);
    let m = model::make(&model::Input { elements: &all, frame, from: (0.0, 0.0), tiles: 128, pixels: 1536, photo: photo.as_ref().map(|(p, _)| p), terrain: terrain.as_ref() });
    image::GrayImage::from_raw(1536, 1536, m.ground).unwrap().save(format!("{out}.png")).map_err(|e| e.to_string())?;
    std::fs::write(format!("{out}.json"), m.rest.to_string()).map_err(|e| e.to_string())?;
    let count = |k: &str| m.rest[k].as_array().map_or(0, |a| a.len());
    Ok(format!("{} buildings, {} trees, {:.1}% covered, relief {}, photo {}", count("buildings"), count("trees") / 3, m.rest["covered"].as_f64().unwrap_or(0.0) * 100.0, terrain.is_some(), photo.is_some()))
}
