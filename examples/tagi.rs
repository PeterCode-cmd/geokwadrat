//! Shows the tags of a class near a point: `tagi <lat> <lon> <class,class>`.
use kwadrat::overture;
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let place = (a[1].parse().unwrap(), a[2].parse().unwrap());
    let want: Vec<&str> = a[3].split(',').collect();
    for (layer, shape, sub, class, tags, lines) in overture::census(place, 1250.0, std::path::Path::new("cache")).unwrap() {
        if want.contains(&class.as_str()) { println!("{layer} {shape} {sub}/{class} {} {}", lines.iter().map(|l| l.len()).sum::<usize>(), &tags); }
    }
}
