//! The core in a browser. There are no threads, no files and no programs here: when a step needs data
//! that is not there yet, it notes down the addresses and stops; the page fetches them all at once and
//! calls the step again.
use crate::geometry::{Frame, N};
use crate::model::{self, Input};
use crate::osm::{Element, Geo};
use crate::region::{self, METERS, RADIUS, Region, UNITS};
use crate::terrain::Terrain;
use crate::{city, overture, photo, plan, reality};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::collections::HashMap;
use std::path::Path;

/// The message of a step that waits for data.
pub const NEED: &str = "need data";

#[derive(Default)]
struct Store {
    /// Data by address; an empty value means that it could not be fetched.
    have: HashMap<String, Option<Vec<u8>>>,
    need: Vec<String>,
}

struct Built {
    plan: plan::Plan,
    rest: Value,
    frame: Frame,
    photo: Result<(reality::Photo, &'static photo::Source), String>,
}

#[derive(Default)]
struct Place {
    center: Geo,
    parts: [Option<Vec<Element>>; 3],
    more: Vec<Element>,
    region: Option<Region>,
    built: Option<Built>,
}

thread_local! {
    static STORE: RefCell<Store> = RefCell::default();
    static PLACE: RefCell<Place> = RefCell::default();
}

/// Data from an address, or a part of it: from, to (inclusive).
pub fn get(url: &str, range: Option<(u64, u64)>) -> Result<Vec<u8>, String> {
    let key = range.map_or(url.to_string(), |r| format!("{url}#{}-{}", r.0, r.1));
    STORE.with_borrow_mut(|s| match s.have.get(&key) {
        Some(Some(body)) => Ok(body.clone()),
        Some(None) => Err("no answer from the map".into()),
        None => {
            if !s.need.contains(&key) {
                s.need.push(key);
            }
            Err(NEED.into())
        }
    })
}

/// Memory for the page to write into.
#[unsafe(no_mangle)]
pub extern "C" fn room(size: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(size.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// Give memory back: `size` is what was asked for.
///
/// # Safety
/// The pointer comes from `room` or from an answer, with the same size.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn free(p: *mut u8, size: usize) {
    drop(unsafe { Vec::from_raw_parts(p, 0, size.max(1)) });
}

unsafe fn take(p: *mut u8, size: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(p, size, size.max(1)) }
}

/// Data that the page has fetched. A size of zero with `ok` 0 means that it failed. The memory changes hands.
///
/// # Safety
/// Both pointers come from `room`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn put(key: *mut u8, key_size: usize, body: *mut u8, size: usize, ok: u32) {
    let (key, body) = unsafe { (take(key, key_size), take(body, size)) };
    STORE.with_borrow_mut(|s| s.have.insert(String::from_utf8_lossy(&key).into_owned(), (ok != 0).then_some(body)));
}

/// Run a step. The answer: its kind (0 done, 1 wants data, 2 failed), its size, and the bytes.
///
/// # Safety
/// The pointer comes from `room`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn call(input: *mut u8, size: usize) -> *mut u8 {
    let input: Value = serde_json::from_slice(&unsafe { take(input, size) }).unwrap_or_default();
    STORE.with_borrow_mut(|s| s.need.clear());
    let result = step(&input);
    let need = STORE.with_borrow_mut(|s| std::mem::take(&mut s.need));
    let (kind, body) = match result {
        Ok(body) => (0u32, body),
        Err(_) if !need.is_empty() => (1, json!(need).to_string().into_bytes()),
        Err(e) => (2, e.into_bytes()),
    };
    let mut out = Vec::with_capacity(body.len() + 8);
    out.extend(kind.to_le_bytes());
    out.extend((body.len() as u32).to_le_bytes());
    out.extend(body);
    out.shrink_to_fit();
    let p = out.as_mut_ptr();
    std::mem::forget(out);
    p
}

fn step(input: &Value) -> Result<Vec<u8>, String> {
    let number = |key: &str| input[key].as_f64().filter(|v| v.is_finite()).ok_or(format!("no {key}"));
    match input["step"].as_str().unwrap_or_default() {
        "open" => {
            STORE.with_borrow_mut(|s| s.have.clear());
            PLACE.set(Place { center: (number("lat")?, number("lon")?), ..Place::default() });
            Ok(vec![])
        }
        "part" => {
            let (part, center) = (number("part")? as usize, PLACE.with_borrow(|p| p.center));
            let (main, more) = overture::load(center, RADIUS, part, Path::new(""), &|| true)?;
            PLACE.with_borrow_mut(|p| {
                p.parts[part.min(2)] = Some(main);
                p.more.extend(more);
            });
            Ok(vec![])
        }
        // the map seen from above: a header and the picture
        "region" => PLACE.with_borrow_mut(|p| {
            let streets = p.parts[0].as_ref().ok_or("no streets yet")?;
            let region = Region::new(region::frame(p.center, streets), p.parts.iter().flatten().flat_map(|l| l.iter()));
            let tenth = |v: f64| (v * 10.0).round() / 10.0;
            let head = json!({
                "angle": region.frame.angle,
                "names": region.names.iter().map(|(q, n)| json!([q.0, q.1, n])).collect::<Vec<_>>(),
                "houses": region.houses.iter().flat_map(|q| [tenth(q.0), tenth(q.1)]).collect::<Vec<_>>(),
            });
            let body = pack(&head, &region.pixels);
            p.region = Some(region);
            Ok(body)
        }),
        "sharp" => Ok(vec![photo::sharp((number("lat")?, number("lon")?)) as u8]),
        // forget the raw data of the map; the elements stay
        "tidy" => {
            STORE.with_borrow_mut(|s| s.have.clear());
            Ok(vec![])
        }
        "plan" => PLACE.with_borrow_mut(|p| {
            let (x, y, size) = (number("x")?, number("y")?, number("size")?);
            if !(20.0..=UNITS).contains(&size) || x < 0.0 || y < 0.0 || x + size > UNITS + 0.01 || y + size > UNITS + 0.01 {
                return Err("the square is not on the map".into());
            }
            let region = p.region.as_ref().ok_or("no map yet")?;
            if p.parts.iter().any(Option::is_none) {
                return Err("the map is not complete yet".into());
            }
            let scale = size * METERS / UNITS / N as f64;
            let center = region.geo((x + size / 2.0, y + size / 2.0));
            // all wishes for data in one round
            let terrain = Terrain::load(center, scale * N as f64 * 0.75, Path::new(""));
            let shot = photo::load(center, scale * N as f64 * 0.707 + 25.0);
            if terrain.as_ref().is_err_and(|e| e == NEED) || shot.as_ref().is_err_and(|e| e == NEED) {
                return Err(NEED.into());
            }
            let terrain = terrain.ok();
            let all: Vec<&Element> = p.parts.iter().flatten().flat_map(|l| l.iter()).collect();
            let around = overture::near(&all, center, scale * N as f64 * 0.75);
            let mut plan = plan::make(&around, center, scale, Some(region.frame.angle))?;
            if let Some(terrain) = &terrain {
                plan.heights = terrain.hills(&plan.frame, &plan.land);
            }
            let more: Vec<&Element> = all.into_iter().chain(p.more.iter()).collect();
            let model = model::make(&Input {
                elements: &overture::near(&more, center, scale * N as f64 * 0.75),
                frame: plan.frame,
                from: (0.0, 0.0),
                tiles: N,
                pixels: if input["small"].as_bool() == Some(true) { 2048 } else { 3072 },
                photo: shot.as_ref().ok().filter(|s| s.1.sharp).map(|s| &s.0),
                terrain: terrain.as_ref(), tint: None, high: None
            });
            let body = pack(&model.rest, &model.ground);
            p.built = Some(Built { frame: plan.frame, plan, rest: model.rest, photo: shot });
            STORE.with_borrow_mut(|s| s.have.clear());
            Ok(body)
        }),
        "reality" => PLACE.with_borrow(|p| {
            let built = p.built.as_ref().ok_or("no city yet")?;
            let (photo, source) = built.photo.as_ref().map_err(|e| e.clone())?;
            if !source.sharp {
                return Err("no sharp photo".into());
            }
            let fine = if input["small"].as_bool() == Some(true) { 8.0 } else { 16.0 };
            let picture = reality::render(photo, &built.rest, &built.frame, (0.0, 0.0), N as f64, fine);
            let head = json!({ "credit": source.credit, "top": picture.top, "low": picture.low, "fine": fine, "w": picture.image.width(), "h": picture.image.height() });
            Ok(pack(&head, picture.image.as_raw()))
        }),
        "save" => PLACE.with_borrow(|p| {
            let built = p.built.as_ref().ok_or("no city yet")?;
            Ok(city::build(&built.plan, &plan::plain(input["name"].as_str().unwrap_or("Miasto")), false))
        }),
        _ => Err("unknown step".into()),
    }
}

/// The length of the JSON in four bytes, the JSON, the rest.
fn pack(head: &Value, body: &[u8]) -> Vec<u8> {
    let head = head.to_string();
    let mut out = Vec::with_capacity(head.len() + body.len() + 4);
    out.extend((head.len() as u32).to_be_bytes());
    out.extend(head.as_bytes());
    out.extend(body);
    out
}
