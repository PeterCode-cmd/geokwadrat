//! Counts what the map source has in the places of a list: `audyt <list> <part> <parts>`, tab separated.
use kwadrat::overture;
use std::collections::HashMap;
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (part, parts): (usize, usize) = (a[2].parse().unwrap(), a[3].parse().unwrap());
    let mut sum: HashMap<String, (u32, f64, u32, String)> = HashMap::new();
    for (_, line) in std::fs::read_to_string(&a[1]).unwrap().lines().enumerate().filter(|(i, _)| i % parts == part) {
        let v: Vec<&str> = line.split('|').collect();
        let place: (f64, f64) = (v[1].parse().unwrap(), v[2].parse().unwrap());
        let Ok(list) = overture::census(place, 1250.0, std::path::Path::new("cache")) else { eprintln!("{} brak", v[0]); continue };
        let mut here: HashMap<String, (u32, f64)> = HashMap::new();
        for (layer, shape, subtype, class, _, lines) in &list {
            let k = place.0.to_radians().cos() * 111_320.0;
            let area: f64 = if *shape == 2 { lines.iter().map(|l| (0..l.len()).map(|i| { let (p, q) = (l[i], l[(i + 1) % l.len()]); (p.1 - place.1) * k * (q.0 - place.0) * 111_250.0 - (q.1 - place.1) * k * (p.0 - place.0) * 111_250.0 }).sum::<f64>().abs() / 2.0).fold(0.0, f64::max) } else { 0.0 };
            let e = here.entry(format!("{layer}\t{shape}\t{subtype}\t{class}")).or_default();
            e.0 += 1; e.1 += area.min(6_250_000.0);
        }
        for (k, (n, area)) in here {
            let e = sum.entry(k).or_default();
            e.0 += n; e.1 += area; e.2 += 1;
            if e.3.len() < 60 { e.3 += v[0]; e.3 += " "; }
        }
    }
    for (k, (n, area, places, some)) in sum { println!("{k}\t{n}\t{:.0}\t{places}\t{some}", area / 1e4); }
}
