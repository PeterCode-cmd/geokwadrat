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
    let elements = if osm::kept(place, radius, cache) {
        let mut all = osm::load_all(place, radius, cache)?;
        all.extend(overture::extras(place, radius, cache)?);
        // houses that the old copies do not know: volunteers have not drawn them yet, computers have found them on pictures
        let boxed = |e: &osm::Element| e.lines[0].iter().fold([f64::MAX, f64::MIN, f64::MAX, f64::MIN], |b, p| [b[0].min(p.0), b[1].max(p.0), b[2].min(p.1), b[3].max(p.1)]);
        let known: Vec<[f64; 4]> = all.iter().filter(|e| !e.tag("building").is_empty() || !e.tag("building:part").is_empty()).filter(|e| !e.lines.is_empty() && !e.lines[0].is_empty()).map(boxed).collect();
        let more: Vec<osm::Element> = overture::load_all(place, radius, cache)?.into_iter().filter(|e| !e.tag("building").is_empty() && e.kind != osm::Kind::Node && !e.lines.is_empty() && !e.lines[0].is_empty()).filter(|e| {
            let b = boxed(e);
            !known.iter().any(|k| b[0] < k[1] && k[0] < b[1] && b[2] < k[3] && k[2] < b[3])
        }).collect();
        all.extend(more);
        all
    } else { overture::load_all(place, radius, cache)? };
    let all: Vec<&osm::Element> = elements.iter().collect();
    let ways: Vec<&osm::Element> = all.iter().copied().filter(|e| plan::way_class(e).is_some_and(|c| c > 0)).collect();
    let frame = Frame { center: place, angle: street_angle(&ways, place), scale: 19.53125 };
    let terrain = Terrain::load(place, radius, cache).ok();
    // the Polish photo server is not open to every network
    let poland = (49.0..54.9).contains(&place.0) && (14.1..24.2).contains(&place.1);
    let photo = (photo::sharp(place) && !poland).then(|| photo::load(place, 1780.0).ok()).flatten().filter(|(_, s)| s.sharp);
    // colours and heights from satellites: see gra/satelita.py
    let name = format!("{:.4}_{:.4}", place.0, place.1);
    let (dy, dx) = (1780.0 / 111_250.0, 1780.0 / (111_320.0 * place.0.to_radians().cos()));
    let tint = image::open(cache.join("sat").join(format!("{name}.jpg"))).ok().map(|i| kwadrat::reality::Photo { image: i.to_rgb8(), west: place.1 - dx, south: place.0 - dy, east: place.1 + dx, north: place.0 + dy });
    let high: Option<Vec<f64>> = std::fs::read(cache.join("wys").join(format!("{name}.json"))).ok().and_then(|b| serde_json::from_slice(&b).ok());
    let m = model::make(&model::Input { elements: &all, frame, from: (0.0, 0.0), tiles: 128, pixels: 1536, photo: photo.as_ref().map(|(p, _)| p), terrain: terrain.as_ref(), tint: tint.as_ref(), high: high.as_deref() });
    image::GrayImage::from_raw(1536, 1536, m.ground).unwrap().save(format!("{out}.png")).map_err(|e| e.to_string())?;
    std::fs::write(format!("{out}.json"), m.rest.to_string()).map_err(|e| e.to_string())?;
    let count = |k: &str| m.rest[k].as_array().map_or(0, |a| a.len());
    Ok(format!("{} buildings, {} trees, {:.1}% covered, relief {}, photo {}", count("buildings"), count("trees") / 3, m.rest["covered"].as_f64().unwrap_or(0.0) * 100.0, terrain.is_some(), photo.is_some()))
}
