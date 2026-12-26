use kwadrat::{geometry::*, osm, plan};
fn main() {
    for (name, c) in [("ochota", (52.2136, 20.9778)), ("krakow", (50.0617, 19.9373)), ("nowy jork", (40.7061, -73.9969)), ("wroclaw", (51.1146, 17.0466))] {
        let Ok(e) = osm::load(c, 3565.5339, std::path::Path::new("cache")).or_else(|_| osm::load(c, 3595.5339, std::path::Path::new("cache"))) else { continue };
        let f = Frame { center: c, angle: 0.0, scale: 19.53125 };
        let mut cover = vec![0f32; N * N];
        e.iter().filter(|e| plan::house_letter(e).is_some()).for_each(|e| cells(&f.rings(e)).into_iter().for_each(|(i, s)| cover[i] = (cover[i] + s).min(1.0)));
        println!("{name}: buildings cover {:.1}% of the land, touch {:.1}% of the tiles over the limit", cover.iter().sum::<f32>() / 163.84, cover.iter().filter(|c| **c > 0.1).count() as f32 / 163.84);
    }
}
