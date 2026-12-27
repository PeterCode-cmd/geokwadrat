//! Writes the models of the demo page: 5 km around a place.
use kwadrat::{geometry::{Frame, street_angle}, model, osm, plan, reality::Photo, terrain::Terrain};
use std::path::Path;
fn main() {
    let args: Vec<String> = std::env::args().collect();
    // `half`: only the middle, for the first screen of the app
    let (tiles, pixels) = if args.get(4).is_some_and(|a| a == "half") { (128, 1536) } else { (256, 3072) };
    let (lat, lon): (f64, f64) = (args[1].parse().unwrap(), args[2].parse().unwrap());
    let cache = Path::new("cache");
    let radius = 3565.5339;
    let mut e = osm::load((lat, lon), radius, cache).unwrap();
    e.extend(osm::load_part((lat, lon), radius, 3, cache).unwrap());
    let all: Vec<&osm::Element> = e.iter().collect();
    let ways: Vec<&osm::Element> = all.iter().copied().filter(|e| plan::way_class(e).is_some_and(|c| c > 0)).collect();
    let frame = Frame { center: (lat, lon), angle: street_angle(&ways, (lat, lon)), scale: 19.53125 };
    let photo = args.get(5).map(|_| &args[4]).map(|f| {
        let b: Vec<f64> = args[5].split(',').map(|v| v.parse().unwrap()).collect();
        Photo { image: image::open(f).unwrap().to_rgb8(), west: b[0], south: b[1], east: b[2], north: b[3] }
    });
    let terrain = Terrain::load((lat, lon), radius, cache).ok();
    let m = model::make(&model::Input { elements: &all, frame, from: ((128 - tiles as i32) as f64 / 2.0, (128 - tiles as i32) as f64 / 2.0), tiles, pixels, photo: photo.as_ref(), terrain: terrain.as_ref(), tint: None, high: None });
    println!("{} buildings, {} trees, covered {:.1}%", m.rest["buildings"].as_array().unwrap().len(), m.rest["trees"].as_array().unwrap().len() / 3, m.rest["covered"].as_f64().unwrap() * 100.0);
    if let Some(photo) = &photo {
        let real = kwadrat::reality::render(photo, &m.rest, &frame, (-64.0, -64.0), 256.0, 12.0);
        real.image.save(format!("{}_real.png", args[3])).unwrap();
        println!("top {} low {}", real.top, real.low);
    }
    image::GrayImage::from_raw(pixels as u32, pixels as u32, m.ground).unwrap().save(format!("{}.png", args[3])).unwrap();
    std::fs::write(format!("{}.json", args[3]), m.rest.to_string()).unwrap();
}
