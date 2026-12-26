//! place-to-sc2: a real place as a SimCity 2000 city.
use kwadrat::{city, geometry, osm, overture, plan, terrain};

use std::collections::BTreeMap;
use std::path::PathBuf;

const HELP: &str = "place-to-sc2: a real place as a SimCity 2000 city

  place-to-sc2 <address, or latitude,longitude> [options]

  --size <km>      side of the square, 1.5 to 5 (default 2.5)
  --name <text>    name of the city (default: the first part of the address)
  --angle <deg>    azimuth of the grid, 0 to 90 (default: along the streets)
  --out <file>     the city file (default: <name>.sc2)
  --neighbors      connect the city to invented neighbors
  --cache <dir>    where the downloaded map data stays

Map data © OpenStreetMap contributors (ODbL).";

fn main() {
    if let Err(problem) = run() {
        eprintln!("error: {problem}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let mut place: Vec<String> = Vec::new();
    let mut options: BTreeMap<String, String> = BTreeMap::new();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--help" | "-h" => {
                println!("{HELP}");
                return Ok(());
            }
            "--neighbors" => {
                options.insert(arg, String::new());
            }
            "--size" | "--name" | "--angle" | "--out" | "--cache" => {
                let value = args.next().ok_or(format!("{arg} needs a value"))?;
                options.insert(arg, value);
            }
            _ if arg.starts_with("--") => return Err(format!("unknown option {arg}\n\n{HELP}")),
            _ => place.push(arg),
        }
    }
    if place.is_empty() {
        return Err(format!("no place\n\n{HELP}"));
    }
    let number = |key: &str| options.get(key).map(|v| v.parse::<f64>().map_err(|_| format!("{key} needs a number"))).transpose();
    let size = number("--size")?.unwrap_or(2.5);
    if !(1.5..=5.0).contains(&size) {
        return Err("--size must be from 1.5 to 5".into());
    }
    let angle = number("--angle")?.map(|a| a.rem_euclid(90.0));
    let place = place.join(" ");
    let (center, found) = osm::find(&place)?;
    println!("{found}");

    let radius = size * 1000.0 / 2.0 * std::f64::consts::SQRT_2 + 60.0;
    let cache = options.get("--cache").map_or_else(|| std::env::temp_dir().join("place-to-sc2"), PathBuf::from);
    let elements = overture::load_all(center, radius, &cache).or_else(|_| osm::load(center, radius, &cache))?;
    println!("{} map elements", elements.len());
    let elements: Vec<_> = elements.iter().collect();

    let mut plan = plan::make(&elements, center, size * 1000.0 / geometry::N as f64, angle)?;
    match terrain::Terrain::load(center, radius, &cache) {
        Ok(t) => plan.heights = t.hills(&plan.frame, &plan.land),
        Err(e) => eprintln!("no hills: {e}"),
    }
    let name = plan::plain(options.get("--name").map_or(place.split(',').next().unwrap_or("City"), String::as_str));
    let file = options.get("--out").cloned().unwrap_or(format!("{}.sc2", name.to_lowercase().replace(' ', "-")));
    std::fs::write(&file, city::build(&plan, &name, options.contains_key("--neighbors"))).map_err(|e| format!("cannot write {file}: {e}"))?;

    let mut kinds: BTreeMap<&str, usize> = BTreeMap::new();
    plan.places.iter().for_each(|p| *kinds.entry(p.kind).or_default() += 1);
    let [major, local] = plan::accuracy(&elements, &plan);
    println!("{file}: {:.1} m per tile, turned by {:.0} degrees", plan.frame.scale, plan.frame.angle);
    println!("streets within 50 m of their real place: major {:.0}%, local {:.0}%", major * 100.0, local * 100.0);
    println!("tiles with buildings: {:.0}%", plan::density(&plan) * 100.0);
    println!("{} signs, {kinds:?}", plan.signs.len());
    Ok(())
}
