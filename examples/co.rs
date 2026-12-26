//! Lists what the map knows about the buildings near a point: `co <lat> <lon> <metres>`.
use kwadrat::{geometry::Frame, overture};
fn main() {
    let a: Vec<f64> = std::env::args().skip(1).map(|v| v.parse().unwrap()).collect();
    let all = overture::load_all((a[0], a[1]), 1800.0, std::path::Path::new("cache")).unwrap();
    let f = Frame { center: (a[0], a[1]), angle: 0.0, scale: 1.0 };
    for e in &all {
        if e.tag("building").is_empty() && e.tag("building:part").is_empty() { continue; }
        let r = f.rings(e); let Some(r) = r.first() else { continue };
        let (x, y) = r.iter().fold((0.0, 0.0), |s, p| (s.0 + p.0, s.1 + p.1)); let half = 64.0; let (x, y) = (x / r.len() as f64 - half, y / r.len() as f64 - half);
        if x.hypot(y) > a[2] { continue; }
        let area = kwadrat::plan::area(r); let mut t: Vec<String> = e.tags.iter().map(|(k, v)| format!("{k}={v}")).collect(); t.sort();
        println!("{:.0},{:.0} {:.0}m2 {}", x, y, area, t.join(" "));
    }
}
