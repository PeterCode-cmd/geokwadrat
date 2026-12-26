//! Famous buildings that the map only knows as an outline, built by hand from their plans.
use crate::osm::{Element, Geo, Kind};
use std::collections::HashMap;

/// The Sydney Opera House: a podium and rows of sails. Metres east and north of its middle.
const OPERA: Geo = (-33.8568, 151.2153);

fn piece(at: Geo, points: &[(f64, f64)], tags: &[(&str, String)]) -> Element {
    let line = points.iter().chain(points.first()).map(|p| (at.0 + p.1 / 111_250.0, at.1 + p.0 / (111_320.0 * at.0.to_radians().cos()))).collect();
    Element { tags: tags.iter().map(|(k, v)| (k.to_string(), v.clone())).collect::<HashMap<_, _>>(), lines: vec![line], kind: Kind::Way }
}

/// A row of sails along a line: from where, which way, and for each sail its foot, its mouth, width and height.
fn sails(out: &mut Vec<Element>, from: (f64, f64), bearing: f64, list: &[(f64, f64, f64, f64)]) {
    let (sin, cos) = bearing.to_radians().sin_cos();
    for (foot, mouth, width, tall) in list {
        let at = |along: f64, side: f64| (from.0 + along * sin + side * cos, from.1 + along * cos - side * sin);
        let w = width / 2.0;
        let way = if mouth > foot { bearing } else { bearing + 180.0 };
        out.push(piece(OPERA, &[at(*foot, -w), at(*mouth, -w), at(*mouth, w), at(*foot, w)], &[
            ("building:part", "yes".into()),
            ("height", tall.to_string()),
            ("min_height", "9".into()),
            ("roof:shape", "sail".into()),
            ("roof:height", (tall - 9.0).to_string()),
            ("roof:direction", way.rem_euclid(360.0).to_string()),
            ("roof:colour", "#f8f4ea".into()),
        ]));
    }
}

const OPERA_NAME: &str = "Sydney Opera House";

/// The Tokyo Skytree: the map has its decks but not its trunk.
const SKYTREE: Geo = (35.71006, 139.81070);
const SKYTREE_NAME: &str = "Tokyo Skytree";

fn named(e: &Element, name: &str) -> bool {
    !e.tag("building").is_empty() && (e.tag("name") == name || e.tag("name:en") == name)
}

/// What to leave out of the map, and what to put there instead.
pub fn sights(elements: &[&Element]) -> Option<(Vec<bool>, Vec<Element>)> {
    let (at, reach, name, out) = if elements.iter().any(|e| named(e, OPERA_NAME)) {
        (OPERA, 118.0, OPERA_NAME, opera(elements))
    } else if elements.iter().any(|e| named(e, SKYTREE_NAME)) {
        (SKYTREE, 34.0, SKYTREE_NAME, skytree())
    } else {
        return None;
    };
    let near = |e: &Element| {
        let Some(l) = e.lines.first().filter(|l| !l.is_empty()) else { return false };
        let n = l.len() as f64;
        let (lat, lon) = (l.iter().map(|p| p.0).sum::<f64>() / n, l.iter().map(|p| p.1).sum::<f64>() / n);
        (lat - at.0).hypot((lon - at.1) * at.0.to_radians().cos()) * 111_250.0 < reach
    };
    let keep = elements.iter().map(|e| !(near(e) && (!e.tag("building").is_empty() || !e.tag("building:part").is_empty()) || named(e, name))).collect();
    Some((keep, out))
}

fn skytree() -> Vec<Element> {
    let ring = |r: f64| -> Vec<(f64, f64)> { (0..12).map(|k| (k as f64 * std::f64::consts::PI / 6.0).sin_cos()).map(|(s, c)| (r * s, r * c)).collect() };
    let mut out = vec![piece(SKYTREE, &ring(36.0), &[("building", "entertainment".into()), ("name", "東京スカイツリー".into()), ("name:en", SKYTREE_NAME.into())])];
    // radius, from, to, metres of the roof, material
    for (r, from, to, roof, steel) in [(33.0, 0, 60, 0, true), (28.0, 60, 140, 0, true), (23.0, 140, 230, 0, true), (19.0, 230, 340, 0, true), (28.0, 335, 362, 8, false), (14.0, 362, 440, 0, true), (20.0, 440, 462, 7, false), (9.0, 462, 497, 0, true), (4.0, 497, 634, 20, true)] {
        let mut tags = vec![("building:part", "yes".to_string()), ("height", to.to_string()), ("min_height", from.to_string()), ("building:colour", if steel { "#cfd8e2" } else { "#e6ebf0" }.into()), ("roof:colour", "#dfe6ee".into())];
        if steel {
            tags.push(("building:material", "metal".into()));
        }
        if roof > 0 {
            tags.extend([("roof:shape", "cone".into()), ("roof:height", roof.to_string())]);
        }
        out.push(piece(SKYTREE, &ring(r), &tags));
    }
    out
}

fn opera(elements: &[&Element]) -> Vec<Element> {
    let mut out = vec![piece(OPERA, &[(-80.0, -106.0), (3.0, -126.0), (34.0, -60.0), (58.0, 8.0), (50.0, 26.0), (28.0, 38.0), (-6.0, 54.0), (-40.0, 54.0), (-60.0, 44.0), (-66.0, 0.0)], &[
        ("building:part", "yes".into()),
        ("name", "Sydney Opera House".into()),
        ("height", "9".into()),
        ("building:colour", "#d8b49c".into()),
        ("roof:colour", "#e2c6b0".into()),
    ])];
    let mut whole = piece(OPERA, &[(-82.0, -108.0), (5.0, -128.0), (36.0, -60.0), (60.0, 8.0), (52.0, 28.0), (28.0, 40.0), (-6.0, 56.0), (-40.0, 56.0), (-62.0, 46.0), (-68.0, 0.0)], &[("building", "monument".into()), ("name", "Sydney Opera House".into())]);
    // its other tags, such as the address, stay
    if let Some(e) = elements.iter().find(|e| named(e, OPERA_NAME)) {
        e.tags.iter().filter(|(k, _)| k.starts_with("name") || k.starts_with("addr")).for_each(|(k, v)| drop(whole.tags.insert(k.clone(), v.clone())));
    }
    out.push(whole);
    // the concert hall, the smaller theatre and the restaurant
    sails(&mut out, (-46.0, -55.0), 10.0, &[(38.0, 6.0, 40.0, 40.0), (22.0, 62.0, 46.0, 67.0), (56.0, 84.0, 40.0, 50.0), (80.0, 100.0, 32.0, 33.0)]);
    sails(&mut out, (4.0, -58.0), 22.0, &[(34.0, 8.0, 32.0, 32.0), (20.0, 54.0, 37.0, 54.0), (49.0, 72.0, 32.0, 41.0), (69.0, 86.0, 26.0, 27.0)]);
    sails(&mut out, (-62.0, -100.0), 10.0, &[(12.0, 0.0, 17.0, 20.0), (10.0, 26.0, 19.0, 25.0)]);
    out
}
