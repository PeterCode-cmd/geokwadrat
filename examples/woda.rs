//! Lists the waters that cover the middle of a place: `woda <lat> <lon>`.
use kwadrat::{geometry::Frame, overture};
fn main() {
    let a: Vec<f64> = std::env::args().skip(1).map(|v| v.parse().unwrap()).collect();
    let all = overture::load_all((a[0], a[1]), 1800.0, std::path::Path::new("cache")).unwrap();
    let f = Frame { center: (a[0], a[1]), angle: 0.0, scale: 19.53125 };
    for e in all.iter().filter(|e| ["water", "coastline", "bay", "strait"].contains(&e.tag("natural")) || !e.tag("cover").is_empty()) {
        let r = f.rings(e);
        let area: f64 = r.iter().map(|r| kwadrat::plan::area(r)).fold(0.0, f64::max);
        if area < 300.0 && e.tag("natural") != "coastline" { continue; }
        let mut t: Vec<String> = e.tags.iter().map(|(k, v)| format!("{k}={v}")).collect(); t.sort();
        println!("{:?} rings {} biggest {:.0} tiles {}", e.kind, r.len(), area, t.join(" "));
    }
}
