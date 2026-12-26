//! Address search and map data from OpenStreetMap (© OpenStreetMap contributors, ODbL).
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

const AGENT: &str = concat!("Kwadrat/", env!("CARGO_PKG_VERSION"), " (hobby project)");
/// Public servers. They are often busy, so every query may need several attempts.
/// Two independent servers (overpass.kumi.systems is the second one under its old name). Each allows
/// one address only a few requests at a time, and answers 429 to more.
const SERVERS: [&str; 2] = ["https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter"];
/// Requests at the same time to one server, from the whole app.
const AT_ONCE: usize = 2;
const ATTEMPTS: usize = 40;

/// Latitude and longitude in degrees.
pub type Geo = (f64, f64);

pub struct Element {
    pub tags: HashMap<String, String>,
    /// One point for a node, one line for a way, and closed rings for a relation.
    pub lines: Vec<Vec<Geo>>,
    pub kind: Kind,
}

#[derive(PartialEq, Clone, Copy, Debug)]
pub enum Kind {
    Node,
    Way,
    Area,
}

impl Element {
    pub fn tag(&self, key: &str) -> &str {
        self.tags.get(key).map_or("", String::as_str)
    }
    pub fn is(&self, key: &str, values: &[&str]) -> bool {
        values.contains(&self.tag(key))
    }
}

pub fn curl(args: &[&str]) -> Result<Vec<u8>, String> {
    let out = Command::new("curl")
        .args(["-sS", "--fail", "--compressed", "-A", AGENT])
        .args(args)
        .output()
        .map_err(|e| format!("curl does not start: {e}"))?;
    if out.status.success() { Ok(out.stdout) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_string()) }
}

/// A place that the search found.
pub struct Hit {
    pub geo: Geo,
    pub name: String,
    pub address: String,
}

/// Find places by their address. "52.2136, 20.9778" also works.
pub fn search(place: &str, limit: usize) -> Result<Vec<Hit>, String> {
    let numbers: Vec<f64> = place.split(',').filter_map(|p| p.trim().parse().ok()).collect();
    if let [lat, lon] = numbers[..] {
        if lat.abs() > 80.0 || lon.abs() > 180.0 {
            return Err("these coordinates are not on the map".into());
        }
        let name = format!("{lat:.4}, {lon:.4}");
        return Ok(vec![Hit { geo: (lat, lon), name: name.clone(), address: name }]);
    }
    let (query, limit) = (format!("q={place}"), format!("format=json&limit={limit}"));
    let body = curl(&["-m", "30", "-G", "--data-urlencode", &query, "-d", &limit, "-H", "Accept-Language: pl,en", "https://nominatim.openstreetmap.org/search"])
        .map_err(|e| format!("the address search does not answer: {e}"))?;
    let answer: Value = serde_json::from_slice(&body).map_err(|e| format!("unexpected answer from the address search: {e}"))?;
    let hit = |v: &Value| {
        let number = |key: &str| v[key].as_str()?.parse::<f64>().ok();
        let address = v["display_name"].as_str()?.to_string();
        let name = v["name"].as_str().filter(|n| !n.is_empty()).unwrap_or(address.split(',').next()?).to_string();
        Some(Hit { geo: (number("lat")?, number("lon")?), name, address })
    };
    Ok(answer.as_array().map_or(vec![], |a| a.iter().filter_map(hit).collect()))
}

/// The name of the district or village at a point, and where that is.
pub fn describe(point: Geo) -> Result<(String, String), String> {
    let url = format!("https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat={:.5}&lon={:.5}", point.0, point.1);
    let answer: Value = serde_json::from_slice(&curl(&["-m", "8", "-H", "Accept-Language: pl,en", &url])?).map_err(|e| e.to_string())?;
    let part = |keys: &[&str]| keys.iter().find_map(|k| answer["address"][k].as_str()).map(str::to_string);
    let town = part(&["city", "town", "village", "municipality", "county", "state"]);
    let name = part(&["neighbourhood", "quarter", "suburb", "city_district", "village", "town", "hamlet", "city", "municipality"]).or_else(|| town.clone()).ok_or("no name here")?;
    let around: Vec<String> = [town, part(&["country"])].into_iter().flatten().filter(|t| *t != name).collect();
    Ok((name, around.join(", ")))
}

/// A picture of the map: zoom, column, row.
pub type Tile = (u32, u32, u32);

/// Tiles for choosing a place. They stay on the disk, as the tile server asks. An empty picture is one that did not come.
pub fn tiles(list: &[Tile], cache: &Path) -> Result<Vec<Vec<u8>>, String> {
    static COUNT: AtomicUsize = AtomicUsize::new(0);
    std::fs::create_dir_all(cache).map_err(|e| format!("cannot create {}: {e}", cache.display()))?;
    let path = |&(z, x, y): &Tile| cache.join(format!("tile_{z}_{x}_{y}.png"));
    let fresh = |t: &Tile| std::fs::metadata(path(t)).and_then(|m| m.modified()).is_ok_and(|m| m.elapsed().is_ok_and(|a| a.as_secs() < 14 * 86_400));
    let missing: Vec<(PathBuf, &Tile)> = list.iter().filter(|t| !fresh(t)).map(|t| (cache.join(format!("part_{}_{}.png", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed))), t)).collect();
    if !missing.is_empty() {
        let mut args: Vec<String> = ["-m", "15", "-Z", "--parallel-max", "4"].map(String::from).to_vec();
        for (file, (z, x, y)) in &missing {
            args.extend(["-o".into(), file.to_string_lossy().into_owned(), format!("https://tile.openstreetmap.org/{z}/{x}/{y}.png")]);
        }
        let _ = curl(&args.iter().map(String::as_str).collect::<Vec<_>>());
        for (file, tile) in &missing {
            // only a whole picture may stay
            if std::fs::read(file).is_ok_and(|b| b.ends_with(b"IEND\xaeB`\x82")) {
                let _ = std::fs::rename(file, path(tile));
            } else {
                let _ = std::fs::remove_file(file);
            }
        }
    }
    Ok(list.iter().map(|t| std::fs::read(path(t)).unwrap_or_default()).collect())
}

/// The best match for an address.
pub fn find(place: &str) -> Result<(Geo, String), String> {
    let hit = search(place, 1)?.into_iter().next().ok_or_else(|| format!("no place found for \"{place}\""))?;
    Ok((hit.geo, hit.address))
}

/// The parts of the map, in the order in which they matter: streets first.
pub const PARTS: [(&str, &str); 4] = [
    ("streets", "way[highway~'^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian)$'];way[railway~'^(rail|light_rail)$'];"),
    (
        "land",
        "way[landuse];way[leisure];way[natural];way[amenity];way[tourism=museum];way[shop=mall];way[man_made=water_works];way[place=square];\
         rel[type=multipolygon][landuse];rel[type=multipolygon][leisure];rel[type=multipolygon][natural];rel[type=multipolygon][amenity];\
         node[amenity~'^(police|fire_station|library|bus_station|hospital|place_of_worship)$'];node[tourism=museum];\
         node[railway~'^(station|halt)$'];node[man_made=water_tower];node[place~'^(suburb|quarter|neighbourhood|square|village|town)$'];",
    ),
    ("buildings", "way[building];rel[type=multipolygon][building];"),
    (
        "details",
        "way[highway~'^(path|cycleway|steps|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$'];\
         way[highway=footway][footway!~'^(sidewalk|crossing)$'];way[highway=service][service!~'^(parking_aisle|driveway)$'];\
         way['building:part'];rel[type=multipolygon]['building:part'];node[natural=tree];way[natural=tree_row];way[railway=tram];\
         way[man_made~'^(pier|bridge|breakwater)$'];",
    ),
];

/// One part of everything around the point, up to `radius` metres to each side.
pub fn load_part(center: Geo, radius: f64, part: usize, cache: &Path) -> Result<Vec<Element>, String> {
    load_part_while(center, radius, part, cache, &|| true)
}

/// The same, but it gives up when nobody waits for the map any more.
pub fn load_part_while(center: Geo, radius: f64, part: usize, cache: &Path, wanted: &dyn Fn() -> bool) -> Result<Vec<Element>, String> {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    let bounds = format!("{:.5},{:.5},{:.5},{:.5}", center.0 - dy, center.1 - dx, center.0 + dy, center.1 + dx);
    let (name, selection) = PARTS[part];
    std::fs::create_dir_all(cache).map_err(|e| format!("cannot create {}: {e}", cache.display()))?;
    let file = cache.join(format!("{name}_{}.json", bounds.replace(',', "_")));
    parse(&fetch(&format!("[out:json][timeout:170][bbox:{bounds}];({selection});out geom;"), &file, part, wanted)?)
}

/// Whether the answer of `load_all` is on the disk already.
pub fn kept(center: Geo, radius: f64, cache: &Path) -> bool {
    cache.join(format!("all_{}.json", around(center, radius).replace(',', "_"))).exists()
}

fn around(center: Geo, radius: f64) -> String {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    format!("{:.5},{:.5},{:.5},{:.5}", center.0 - dy, center.1 - dx, center.0 + dy, center.1 + dx)
}

/// All parts in one request, for a small area.
pub fn load_all(center: Geo, radius: f64, cache: &Path) -> Result<Vec<Element>, String> {
    let bounds = around(center, radius);
    let selection: String = PARTS.iter().map(|(_, s)| format!("{s};")).collect::<String>().replace(";;", ";");
    std::fs::create_dir_all(cache).map_err(|e| format!("cannot create {}: {e}", cache.display()))?;
    let file = cache.join(format!("all_{}.json", bounds.replace(',', "_")));
    parse(&fetch(&format!("[out:json][timeout:170][bbox:{bounds}];({selection});out geom;").replace(";);", ";);"), &file, (center.1.abs() * 100.0) as usize, &|| true)?)
}

/// Everything around the point.
pub fn load(center: Geo, radius: f64, cache: &Path) -> Result<Vec<Element>, String> {
    let mut elements = Vec::new();
    for part in 0..3 {
        elements.extend(load_part(center, radius, part, cache)?);
    }
    Ok(elements)
}

/// A request that runs on its own and can be stopped.
fn ask(server: &str, data: &str, number: usize, answers: &mpsc::Sender<(usize, Result<Vec<u8>, String>)>) -> Option<Arc<Mutex<Child>>> {
    let args = ["-sS", "--fail", "--compressed", "-A", AGENT, "-m", "170", "--connect-timeout", "8", "--data-urlencode", data, server];
    let mut child = Command::new("curl").args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().ok()?;
    let (mut out, mut err) = (child.stdout.take()?, child.stderr.take()?);
    let child = Arc::new(Mutex::new(child));
    let (running, answers) = (child.clone(), answers.clone());
    std::thread::spawn(move || {
        let (mut body, mut problem) = (Vec::new(), String::new());
        let _ = out.read_to_end(&mut body);
        let _ = err.read_to_string(&mut problem);
        let good = running.lock().unwrap_or_else(|e| e.into_inner()).wait().is_ok_and(|s| s.success());
        let _ = answers.send((number, if good { Ok(body) } else { Err(problem.trim().to_string()) }));
    });
    Some(child)
}

/// A server that has not answered for this long gets company from the other one. The first good answer wins.
const PATIENCE: Duration = Duration::from_secs(20);

/// What the whole app knows about a server.
#[derive(Clone, Copy)]
struct Desk {
    open: usize,
    /// It asked for a pause, or was too busy: not before this moment.
    rest: Option<Instant>,
    /// Refusals in a row.
    refused: u32,
}

static DESKS: Mutex<[Desk; SERVERS.len()]> = Mutex::new([Desk { open: 0, rest: None, refused: 0 }; SERVERS.len()]);

fn desks() -> std::sync::MutexGuard<'static, [Desk; SERVERS.len()]> {
    DESKS.lock().unwrap_or_else(|e| e.into_inner())
}

/// The seconds until any server takes a request again, when all of them asked for a pause.
pub fn pause() -> u64 {
    let now = Instant::now();
    desks().iter().map(|d| d.rest.map_or(0, |r| r.saturating_duration_since(now).as_secs())).min().unwrap_or(0)
}

/// How long to leave a server alone after its answer.
fn rest_after(problem: &str, refused: u32) -> Duration {
    let (first, most) = if problem.contains("429") { (30, 240) } else if problem.contains("returned error") { (5, 40) } else { (20, 240) };
    Duration::from_secs((first << refused.min(5)).min(most))
}

fn fetch(query: &str, file: &PathBuf, first: usize, wanted: &dyn Fn() -> bool) -> Result<Vec<u8>, String> {
    if let Ok(body) = std::fs::read(file) {
        return Ok(body);
    }
    let data = format!("data={query}");
    let mut problem = String::from("no answer");
    let (send, answers) = mpsc::channel();
    // the requests on their way: number, server, process
    let mut open: Vec<(usize, usize, Arc<Mutex<Child>>)> = Vec::new();
    let (mut count, mut asked) = (0, Instant::now());
    let stop = |open: &[(usize, usize, Arc<Mutex<Child>>)]| {
        for (_, server, child) in open {
            let _ = child.lock().unwrap_or_else(|e| e.into_inner()).kill();
            desks()[*server].open -= 1;
        }
    };
    while count < ATTEMPTS || !open.is_empty() {
        if !wanted() {
            stop(&open);
            return Err("another place is open now".into());
        }
        if count < ATTEMPTS && open.len() < 2 && (open.is_empty() || asked.elapsed() >= PATIENCE) {
            let free = {
                let (mut desks, now) = (desks(), Instant::now());
                let free = (0..SERVERS.len()).map(|k| (k + first) % SERVERS.len()).find(|&k| desks[k].open < AT_ONCE && desks[k].rest.is_none_or(|r| r <= now) && open.iter().all(|o| o.1 != k));
                if let Some(k) = free {
                    desks[k].open += 1;
                }
                free
            };
            if let Some(k) = free {
                count += 1;
                asked = Instant::now();
                match ask(SERVERS[k], &data, count, &send) {
                    Some(child) => open.push((count, k, child)),
                    None => desks()[k].open -= 1,
                }
            }
        }
        let Ok((number, answer)) = answers.recv_timeout(Duration::from_millis(250)) else { continue };
        let Some(at) = open.iter().position(|o| o.0 == number) else { continue };
        let server = open.remove(at).1;
        desks()[server].open -= 1;
        match answer {
            // a query that ran out of time still answers, with a remark at the end
            Ok(body) if body.starts_with(b"{") && !body[body.len().saturating_sub(400)..].windows(8).any(|w| w == b"\"remark\"") => {
                desks()[server].refused = 0;
                stop(&open);
                std::fs::write(file, &body).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
                return Ok(body);
            }
            Ok(_) => problem = "the map server was too slow (returned error)".into(),
            Err(e) => problem = e,
        }
        let mut desks = desks();
        let desk = &mut desks[server];
        // refusals that come together count as one
        if desk.rest.is_none_or(|r| r <= Instant::now()) {
            desk.rest = Some(Instant::now() + rest_after(&problem, desk.refused));
            desk.refused += 1;
        }
    }
    Err(format!("the map servers do not answer: {problem}"))
}

pub fn parse(body: &[u8]) -> Result<Vec<Element>, String> {
    let json: Value = serde_json::from_slice(body).map_err(|e| format!("unexpected answer from the map server: {e}"))?;
    let point = |v: &Value| Some((v["lat"].as_f64()?, v["lon"].as_f64()?));
    let line = |v: &Value| -> Vec<Geo> { v["geometry"].as_array().map_or(vec![], |g| g.iter().filter_map(point).collect()) };
    let mut out = Vec::new();
    for e in json["elements"].as_array().ok_or("the map server sent no elements")? {
        let tags = e["tags"].as_object().map_or(HashMap::new(), |t| {
            t.iter().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect()
        });
        let (kind, lines) = match e["type"].as_str() {
            Some("node") => (Kind::Node, point(e).map(|p| vec![vec![p]]).unwrap_or_default()),
            Some("way") => (Kind::Way, vec![line(e)]),
            Some("relation") => {
                let members = e["members"].as_array().map_or(vec![], |m| {
                    m.iter().filter(|m| m["type"] == "way" && matches!(m["role"].as_str(), Some("outer" | "inner" | ""))).map(line).collect()
                });
                (Kind::Area, join(members))
            }
            _ => continue,
        };
        let lines: Vec<_> = lines.into_iter().filter(|l| l.len() > (kind != Kind::Node) as usize).collect();
        if !lines.is_empty() {
            out.push(Element { tags, lines, kind });
        }
    }
    Ok(out)
}

/// Join the pieces of a relation to closed rings.
fn join(mut pieces: Vec<Vec<Geo>>) -> Vec<Vec<Geo>> {
    let mut rings = Vec::new();
    pieces.retain(|p| p.len() > 1);
    while let Some(mut ring) = pieces.pop() {
        while ring.first() != ring.last() {
            let end = *ring.last().unwrap();
            if let Some(i) = pieces.iter().position(|p| p[0] == end) {
                ring.extend(&pieces.swap_remove(i)[1..]);
            } else if let Some(i) = pieces.iter().position(|p| p[p.len() - 1] == end) {
                ring.extend(pieces.swap_remove(i).iter().rev().skip(1));
            } else {
                break;
            }
        }
        rings.push(ring);
    }
    rings
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coordinates_need_no_search() {
        assert_eq!(find("52.5, 20.25").unwrap().0, (52.5, 20.25));
        assert!(find("152.5, 20.25").is_err());
    }

    #[test]
    fn pieces_join_in_any_direction() {
        let rings = join(vec![vec![(0.0, 0.0), (0.0, 1.0)], vec![(1.0, 1.0), (0.0, 1.0)], vec![(1.0, 1.0), (0.0, 0.0)]]);
        assert_eq!(rings.len(), 1);
        assert_eq!(rings[0].first(), rings[0].last());
        assert_eq!(rings[0].len(), 4);
    }
}
