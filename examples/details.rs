use kwadrat::osm;
fn main() {
    for c in [(52.2136, 20.9778), (50.0617, 19.9373), (40.7061, -73.9969), (51.3220, 21.9470)] {
        let e = osm::load_part(c, 3565.5339, 3, std::path::Path::new("cache"));
        println!("{c:?} {:?}", e.map(|e| e.len()));
    }
}
