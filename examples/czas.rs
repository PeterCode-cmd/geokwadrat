//! How long each step of the planning takes: cargo run --release --example czas -- <lat> <lon> <size in units> <cache>
use kwadrat::{city, geometry::N, model, osm, plan, region::{self, METERS, RADIUS, Region, UNITS}, terrain::Terrain};
use std::{path::Path, time::Instant};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (center, size, cache) = ((a[0].parse().unwrap(), a[1].parse().unwrap()), a[2].parse::<f64>().unwrap(), Path::new(&a[3]));
    let mut t = Instant::now();
    let mut lap = |what: &str| {
        println!("{what:<10} {:.2} s", t.elapsed().as_secs_f64());
        t = Instant::now();
    };
    let parts: Vec<Vec<osm::Element>> = (0..4).map(|p| osm::load_part(center, RADIUS, p, cache).expect("map")).collect();
    lap("map");
    let region = Region::new(region::frame(center, &parts[0]), parts[..3].iter().flatten());
    lap("region");
    let scale = size * METERS / UNITS / N as f64;
    let all: Vec<&osm::Element> = parts[..3].iter().flatten().collect();
    let mut plan = plan::make(&all, center, scale, Some(region.frame.angle)).unwrap();
    lap("plan");
    let terrain = Terrain::load(center, scale * N as f64 * 0.75, cache).ok();
    lap("terrain");
    if let Some(t) = &terrain {
        plan.heights = t.hills(&plan.frame, &plan.land);
    }
    lap("hills");
    let more: Vec<&osm::Element> = parts.iter().flatten().collect();
    let model = model::make(&model::Input { elements: &more, frame: plan.frame, from: (0.0, 0.0), tiles: N, pixels: 3072, photo: None, terrain: terrain.as_ref(), tint: None, high: None });
    lap("model");
    println!("{} bytes", model.rest.to_string().len());
    lap("text");
    city::build(&plan, "x", false);
    lap("sc2");
}
