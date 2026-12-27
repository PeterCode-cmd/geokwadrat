//! The window shows a page from this small server. It listens on this computer only, and
//! every request for data needs the secret key of the window.
use crate::geometry::{Frame, N};
use crate::osm::{self, Element, Geo};
use crate::plan;
use crate::region::{self, METERS, RADIUS, Region, UNITS};
use crate::terrain::Terrain;
use crate::reality::Photo;
use crate::{city, model, overture, photo, reality};
use serde_json::{Value, json};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU8, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant, SystemTime};
use tiny_http::{Method, Request, Server};

/// The bundle identifier of Reticulating Splines, a remake that plays `.sc2` files.
const GAME: &str = "net.realm667.reticulating-splines";
/// The downloaded maps may take this much space.
const CACHE_LIMIT: u64 = 1_500_000_000;

struct Built {
    name: String,
    plan: Arc<plan::Plan>,
    /// The square: the frame of its plan.
    frame: Frame,
    file: Option<PathBuf>,
    /// The model of the square without its ground, for the picture of the real place.
    rest: Arc<Value>,
    shot: Shot,
}

/// The aerial photo of a square. A thread fills it in.
type Shot = Arc<Mutex<Option<Result<(Arc<Photo>, &'static photo::Source), String>>>>;

/// A photo that is on its way: of which square, and since when.
#[derive(Clone)]
struct Early {
    center: Geo,
    meters: f64,
    shot: Shot,
    asked: Instant,
}

impl Early {
    fn new(center: Geo, meters: f64) -> Self {
        let shot = Shot::default();
        let ours = shot.clone();
        std::thread::spawn(move || {
            // a little more than the square in any direction
            let photo = photo::load(center, meters * 0.707 + 25.0).map(|(p, s)| (Arc::new(p), s));
            *ours.lock().unwrap_or_else(|e| e.into_inner()) = Some(photo);
        });
        Self { center, meters, shot, asked: Instant::now() }
    }
}

#[derive(Default)]
struct Place {
    number: u64,
    name: String,
    address: String,
    center: Geo,
    /// Streets, land and buildings, as they arrive.
    parts: [Option<Arc<Vec<Element>>>; 3],
    /// Paths, trees and parts of buildings. The city can do without them.
    details: Option<Result<Arc<Vec<Element>>, String>>,
    /// What each part brought for the details; the inner nothing means that it came from the map servers.
    more: [Option<Option<Vec<Element>>>; 3],
    region: Option<Arc<Region>>,
    /// How many of the parts the region shows.
    drawn: usize,
    problem: Option<String>,
    built: Option<Built>,
    /// The photo of the square in the middle comes while the map is still loading.
    early: Option<Early>,
}

pub struct App {
    key: String,
    data: PathBuf,
    place: RwLock<Place>,
    /// Only one picture at a time: it takes much memory.
    painter: Mutex<()>,
    /// Where the planning of a city is, for the progress bar.
    step: AtomicU8,
    /// The number of the newest order for a city. Older ones give up.
    order: AtomicU64,
}

/// Start the server. Returns the address of the page.
pub fn start(data: PathBuf) -> Result<String, String> {
    let server = Arc::new(Server::http("127.0.0.1:0").map_err(|e| format!("the server does not start: {e}"))?);
    let port = server.server_addr().to_ip().ok_or("no port")?.port();
    std::fs::create_dir_all(data.join("cache")).map_err(|e| format!("cannot create {}: {e}", data.display()))?;
    tidy(&data.join("cache"));
    let app = Arc::new(App { key: secret()?, data, place: RwLock::default(), painter: Mutex::default(), step: AtomicU8::new(0), order: AtomicU64::new(0) });
    let address = format!("http://127.0.0.1:{port}/?k={}", app.key);
    for _ in 0..6 {
        let (server, app) = (server.clone(), app.clone());
        std::thread::spawn(move || {
            while let Ok(request) = server.recv() {
                answer(&app, request);
            }
        });
    }
    Ok(address)
}

fn secret() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).map_err(|e| format!("no random numbers: {e}"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Remove the oldest maps when the cache grows too large.
fn tidy(cache: &Path) {
    let Ok(list) = std::fs::read_dir(cache) else { return };
    let mut files: Vec<(SystemTime, u64, PathBuf)> = list
        .flatten()
        .filter_map(|f| f.metadata().ok().filter(|m| m.is_file()).map(|m| (m.modified().unwrap_or(SystemTime::UNIX_EPOCH), m.len(), f.path())))
        .collect();
    files.sort();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    for (_, size, path) in files {
        if total <= CACHE_LIMIT {
            break;
        }
        if std::fs::remove_file(path).is_ok() {
            total -= size;
        }
    }
}

type Reply = Result<(Vec<u8>, &'static str), String>;

fn answer(app: &Arc<App>, mut request: Request) {
    let path = request.url().split('?').next().unwrap_or("/").to_string();
    let reply: Reply = match path.as_str() {
        "/" => Ok((include_bytes!("../ui/index.html").to_vec(), "text/html; charset=utf-8")),
        "/app.js" => Ok((include_bytes!("../ui/app.js").to_vec(), "text/javascript; charset=utf-8")),
        "/gra.js" => Ok((include_bytes!("../ui/gra.js").to_vec(), "text/javascript; charset=utf-8")),
        "/icon.png" => Ok((include_bytes!("../ui/icon.png").to_vec(), "image/png")),
        "/wybor.js" => Ok((include_bytes!("../ui/wybor.js").to_vec(), "text/javascript; charset=utf-8")),
        "/pogoda.js" => Ok((include_bytes!("../ui/pogoda.js").to_vec(), "text/javascript; charset=utf-8")),
        "/model.js" => Ok((include_bytes!("../ui/model.js").to_vec(), "text/javascript; charset=utf-8")),
        "/data/ochota.webp" => Ok((include_bytes!("../ui/data/ochota.webp").to_vec(), "image/webp")),
        "/jezyk.js" => Ok((include_bytes!("../ui/jezyk.js").to_vec(), "text/javascript; charset=utf-8")),
        "/silnik.js" => Ok((include_bytes!("../ui/silnik.js").to_vec(), "text/javascript; charset=utf-8")),
        "/jersey.ttf" => Ok((include_bytes!("../ui/jersey.ttf").to_vec(), "font/ttf")),
        path if path.starts_with("/gra/") => game_file(&path[5..]),
        _ => {
            let allowed = request.headers().iter().any(|h| h.field.equiv("X-Kwadrat") && h.value.as_str() == app.key);
            if !allowed {
                send(request, 403, "text/plain", b"no");
                return;
            }
            let mut body = Vec::new();
            if *request.method() == Method::Post {
                let _ = request.as_reader().take(60_000_000).read_to_end(&mut body);
            }
            api(app, &path, &body)
        }
    };
    let (body, kind, status) = match reply {
        Ok((body, kind)) => (body, kind, 200),
        Err(problem) => (json!({ "error": problem }).to_string().into_bytes(), "application/json", 500),
    };
    send(request, status, kind, &body);
}

/// The library may leave a connection waiting for a thread while the others stay open and idle. So
/// every answer asks the browser to close its connection; `Response` does not allow that header.
fn send(request: Request, status: u16, kind: &str, body: &[u8]) {
    let head = format!("HTTP/1.1 {status} {}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n", if status == 200 { "OK" } else { "Error" }, body.len());
    let mut out = request.into_writer();
    let _ = out.write_all(head.as_bytes()).and_then(|_| out.write_all(body)).and_then(|_| out.flush());
}

fn api(app: &Arc<App>, path: &str, body: &[u8]) -> Reply {
    let input: Value = if path == "/api/postcard" { Value::Null } else { serde_json::from_slice(body).unwrap_or_default() };
    let text = |key: &str| input[key].as_str().unwrap_or_default().trim().to_string();
    let json = |v: Value| Ok((v.to_string().into_bytes(), "application/json"));
    match path {
        "/api/search" => {
            let hits = osm::search(&text("q"), 6)?;
            json(hits.iter().map(|h| json!({ "name": h.name, "address": h.address, "lat": h.geo.0, "lon": h.geo.1 })).collect())
        }
        "/api/tiles" => {
            let number = |v: &Value| v.as_u64().and_then(|n| u32::try_from(n).ok());
            let tile = |v: &Value| Some((number(&v[0])?, number(&v[1])?, number(&v[2])?));
            let list: Option<Vec<osm::Tile>> = input["tiles"].as_array().ok_or("no tiles")?.iter().map(tile).collect();
            let list = list.filter(|l| l.len() <= 16 && l.iter().all(|&(z, x, y)| z <= 19 && x < 1 << z && y < 1 << z)).ok_or("no such tiles")?;
            let pictures = osm::tiles(&list, &app.data.join("cache"))?;
            let sizes = pictures.iter().flat_map(|p| (p.len() as u32).to_be_bytes());
            Ok((sizes.chain(pictures.iter().flatten().copied()).collect(), "application/octet-stream"))
        }
        "/api/where" => {
            let point = (input["lat"].as_f64().ok_or("no place")?, input["lon"].as_f64().ok_or("no place")?);
            let (name, address) = osm::describe(point)?;
            json(json!({ "name": name, "address": address }))
        }
        "/api/open" => {
            let center = (input["lat"].as_f64().ok_or("no place")?, input["lon"].as_f64().ok_or("no place")?);
            open(app, center, text("name"), text("address"), input["meters"].as_f64().filter(|m| (300.0..=METERS).contains(m)).unwrap_or(2500.0));
            json(json!({}))
        }
        "/api/name" => {
            if let Some(built) = &mut app.place.write().unwrap().built {
                built.name = text("name");
            }
            json(json!({}))
        }
        "/api/progress" => json(json!({ "step": app.step.load(Ordering::Relaxed) })),
        "/api/weather" => json(weather(app)?),
        "/api/state" => json(state(app)),
        "/api/map" => {
            let region = app.place.read().unwrap().region.clone().ok_or("no map yet")?;
            Ok((region.pixels.clone(), "application/octet-stream"))
        }
        "/api/build" => build(app, &input),
        "/api/reality" => real(app),
        "/api/save" => json(save(app)?),
        "/api/play" => {
            run("open", &["-b", GAME]).map_err(|_| "Nie widzę gry Reticulating Splines na tym komputerze.".to_string())?;
            json(json!({}))
        }
        "/api/show" => {
            let file = app.place.read().unwrap().built.as_ref().and_then(|b| b.file.clone()).ok_or("no file yet")?;
            run("open", &["-R", &file.to_string_lossy()])?;
            json(json!({}))
        }
        "/api/postcard" => {
            image::load_from_memory_with_format(body, image::ImageFormat::Png).map_err(|_| "this is no picture")?;
            let name = app.place.read().unwrap().built.as_ref().map_or("miasto".to_string(), |b| b.name.clone());
            let file = fresh(&home()?.join("Pictures/Kwadrat"), &format!("Pocztówka {name}"), "png")?;
            std::fs::write(&file, body).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
            let _ = run("open", &["-R", &file.to_string_lossy()]);
            json(json!({ "path": file }))
        }
        "/api/recent" => json(recent(app)),
        _ => Err("unknown request".into()),
    }
}

/// The weather of this hour at the place. The answer stays on the disk for an hour, as the service asks.
fn weather(app: &App) -> Result<Value, String> {
    let (lat, lon) = app.place.read().unwrap().center;
    let file = app.data.join("cache").join(format!("weather_{lat:.2}_{lon:.2}.json"));
    let fresh = std::fs::metadata(&file).and_then(|m| m.modified()).is_ok_and(|m| m.elapsed().is_ok_and(|a| a.as_secs() < 3600));
    if !fresh {
        let url = format!("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:.2}&lon={lon:.2}");
        std::fs::write(&file, osm::curl(&["-m", "12", &url])?).map_err(|e| e.to_string())?;
    }
    let answer: Value = serde_json::from_slice(&std::fs::read(&file).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let hour = &answer["properties"]["timeseries"][0]["data"];
    let symbol = hour["next_1_hours"]["summary"]["symbol_code"].as_str().or(hour["next_6_hours"]["summary"]["symbol_code"].as_str()).ok_or("no weather")?;
    let now = &hour["instant"]["details"];
    Ok(json!({ "symbol": symbol, "temperature": now["air_temperature"], "wind": now["wind_speed"], "lat": lat, "lon": lon }))
}

fn run(program: &str, args: &[&str]) -> Result<(), String> {
    match Command::new(program).args(args).output() {
        Ok(out) if out.status.success() => Ok(()),
        Ok(out) => Err(String::from_utf8_lossy(&out.stderr).trim().to_string()),
        Err(e) => Err(e.to_string()),
    }
}

fn home() -> Result<PathBuf, String> {
    std::env::var_os("HOME").map(PathBuf::from).ok_or("no home folder".into())
}

/// A file name that does not exist yet.
fn fresh(folder: &Path, name: &str, ending: &str) -> Result<PathBuf, String> {
    std::fs::create_dir_all(folder).map_err(|e| format!("cannot create {}: {e}", folder.display()))?;
    let name: String = name.chars().map(|c| if c.is_alphanumeric() || " -_".contains(c) { c } else { ' ' }).collect();
    let name = match name.trim() {
        "" => "miasto",
        name => name,
    };
    let file = (1..).map(|n| if n == 1 { format!("{name}.{ending}") } else { format!("{name} {n}.{ending}") }).map(|f| folder.join(f)).find(|f| !f.exists());
    Ok(file.expect("a free name"))
}

fn recent(app: &App) -> Value {
    std::fs::read(app.data.join("recent.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).filter(Value::is_array).unwrap_or(json!([]))
}

fn remember(app: &App, center: Geo, name: &str, address: &str) {
    let mut list = recent(app).as_array().cloned().unwrap_or_default();
    list.retain(|p| p["name"] != name);
    list.insert(0, json!({ "name": name, "address": address, "lat": center.0, "lon": center.1 }));
    list.truncate(8);
    let _ = std::fs::write(app.data.join("recent.json"), Value::from(list).to_string());
}

/// Begin the download of a place. The map appears with the streets and fills up.
fn open(app: &Arc<App>, center: Geo, name: String, address: String, meters: f64) {
    let number = {
        let mut place = app.place.write().unwrap();
        // already here, or on its way: asking again would only cost the map servers
        if place.number > 0 && place.center == center && place.problem.is_none() {
            place.name = name;
            return;
        }
        let number = place.number + 1;
        *place = Place { number, name, address, center, early: Some(Early::new(center, meters)), ..Place::default() };
        number
    };
    {
        // the heights are ready before anyone asks for them
        let cache = app.data.join("cache");
        std::thread::spawn(move || drop(Terrain::load(center, RADIUS, &cache)));
    }
    for part in 0..3 {
        let app = app.clone();
        std::thread::spawn(move || {
            let wanted = || app.place.read().unwrap().number == number;
            let cache = app.data.join("cache");
            // the files of the world map first; the map servers of OpenStreetMap only when that fails
            let (result, more) = match overture::load(center, RADIUS, part, &cache, &wanted) {
                Ok((main, more)) => (Ok(main), Some(more)),
                Err(problem) if wanted() => {
                    eprintln!("world map: {problem}");
                    (osm::load_part_while(center, RADIUS, part, &cache, &wanted), None)
                }
                Err(problem) => (Err(problem), None),
            };
            let parts = {
                let mut place = app.place.write().unwrap();
                if place.number != number {
                    return;
                }
                match result {
                    Ok(elements) => place.parts[part] = Some(Arc::new(elements)),
                    Err(e) => place.problem = Some(e),
                }
                place.more[part] = Some(more);
                if place.more.iter().all(Option::is_some) {
                    let more: Option<Vec<Vec<Element>>> = place.more.iter_mut().map(|m| m.take().flatten()).collect();
                    match more {
                        Some(more) => place.details = Some(Ok(Arc::new(more.into_iter().flatten().collect()))),
                        None => details_from_osm(&app, center, number),
                    }
                }
                place.parts.clone()
            };
            // the streets decide on the angle of the map, so nothing shows before them
            let Some(streets) = &parts[0] else { return };
            let count = parts.iter().flatten().count();
            let region = Region::new(region::frame(center, streets), parts.iter().flatten().flat_map(|p| p.iter()));
            let mut place = app.place.write().unwrap();
            // a slower thread may hold an older picture
            if place.number == number && place.parts.iter().flatten().count() == count {
                let empty = region.houses.is_empty() && region.names.is_empty();
                place.region = Some(Arc::new(region));
                place.drawn = count;
                if count == 3 && !empty {
                    remember(&app, center, &place.name, &place.address);
                }
            }
        });
    }
}

/// Trees and paths from the map servers, when a part of the world map did not come.
fn details_from_osm(app: &Arc<App>, center: Geo, number: u64) {
    let app = app.clone();
    std::thread::spawn(move || {
        let wanted = || app.place.read().unwrap().number == number;
        let result = osm::load_part_while(center, RADIUS, 3, &app.data.join("cache"), &wanted).map(Arc::new);
        let mut place = app.place.write().unwrap();
        if place.number == number {
            place.details = Some(result);
        }
    });
}

fn state(app: &App) -> Value {
    let place = app.place.read().unwrap();
    let info = place.region.as_ref().map(|r| {
        json!({
            "angle": r.frame.angle,
            "names": r.names.iter().map(|(p, n)| json!([p.0, p.1, n])).collect::<Vec<_>>(),
            "houses": r.houses.iter().flat_map(|p| [(p.0 * 10.0).round() / 10.0, (p.1 * 10.0).round() / 10.0]).collect::<Vec<_>>(),
        })
    });
    json!({
        "number": place.number,
        "parts": place.parts.iter().map(Option::is_some).collect::<Vec<_>>(),
        "drawn": place.drawn,
        "details": place.details.is_some(),
        "problem": place.problem,
        "info": info,
        "sharp": photo::sharp(place.center),
        "pause": osm::pause(),
    })
}

/// The answer: the length of the JSON in four bytes, the JSON, and the letters of the ground.
fn build(app: &App, input: &Value) -> Reply {
    let order = app.order.fetch_add(1, Ordering::SeqCst) + 1;
    // the page plans ahead: when the square moves on, the old plan is of no use
    let step = |n| {
        if app.order.load(Ordering::SeqCst) != order {
            return Err("another square is being planned".to_string());
        }
        app.step.store(n, Ordering::Relaxed);
        Ok(())
    };
    step(1)?;
    let number = |key: &str| input[key].as_f64().filter(|v| v.is_finite()).ok_or(format!("no {key}"));
    let (x, y, size) = (number("x")?, number("y")?, number("size")?);
    if !(20.0..=UNITS).contains(&size) || x < 0.0 || y < 0.0 || x + size > UNITS + 0.01 || y + size > UNITS + 0.01 {
        return Err("the square is not on the map".into());
    }
    let (region, parts, id) = {
        let place = app.place.read().unwrap();
        (place.region.clone().ok_or("no map yet")?, place.parts.clone(), place.number)
    };
    if parts.iter().any(Option::is_none) {
        return Err("the map is not complete yet".into());
    }
    let scale = size * METERS / UNITS / N as f64;
    let center = region.geo((x + size / 2.0, y + size / 2.0));
    // the photo gives the roofs their colours, but nobody waits long for it
    let early = app.place.read().unwrap().early.clone();
    let near_by = |e: &Early| (e.meters - scale * N as f64).abs() < 1.0 && (e.center.0 - center.0).abs() * 111_250.0 < 25.0 && (e.center.1 - center.1).abs() * 111_320.0 * center.0.to_radians().cos() < 25.0;
    let Early { shot, asked, .. } = early.filter(near_by).unwrap_or_else(|| Early::new(center, scale * N as f64));
    let all: Vec<&Element> = parts.iter().flatten().flat_map(|p| p.iter()).collect();
    let around = overture::near(&all, center, scale * N as f64 * 0.75);
    // the plan for the game, the heights and the missing trees at the same time
    let (plan, terrain, details) = std::thread::scope(|s| {
        let plan = s.spawn(|| plan::make(&around, center, scale, Some(region.frame.angle)));
        let terrain = s.spawn(|| Terrain::load(center, scale * N as f64 * 0.75, &app.data.join("cache")).ok());
        let details = wait_for_details(app, id);
        let _ = step(2);
        let plan = plan.join().unwrap_or(Err("the plan failed".into()));
        let _ = step(3);
        (plan, terrain.join().ok().flatten(), details)
    });
    let mut plan = plan?;
    step(4)?;
    if let Some(terrain) = &terrain {
        plan.heights = terrain.hills(&plan.frame, &plan.land);
    }
    while asked.elapsed() < Duration::from_secs(9) && shot.lock().unwrap_or_else(|e| e.into_inner()).is_none() {
        std::thread::sleep(Duration::from_millis(50));
        step(4)?;
    }
    step(5)?;
    let photo = shot.lock().unwrap_or_else(|e| e.into_inner()).as_ref().and_then(|s| s.as_ref().ok()).filter(|(_, s)| s.sharp).map(|(p, _)| p.clone());
    let more: Vec<&Element> = all.iter().copied().chain(details.iter().flat_map(|d| d.iter())).collect();
    let model = model::make(&model::Input {
        elements: &overture::near(&more, center, scale * N as f64 * 0.75),
        frame: plan.frame,
        from: (0.0, 0.0),
        tiles: N,
        pixels: 3072,
        photo: photo.as_deref(),
        terrain: terrain.as_ref(), tint: None, high: None
    });
    let text = model.rest.to_string();
    let mut body = (text.len() as u32).to_be_bytes().to_vec();
    body.extend(text.as_bytes());
    body.extend(&model.ground);
    let mut place = app.place.write().unwrap();
    if place.number != id {
        return Err("another place is open now".into());
    }
    step(5)?;
    place.built = Some(Built { name: "Miasto".into(), frame: plan.frame, plan: Arc::new(plan), file: None, rest: Arc::new(model.rest), shot });
    Ok((body, "application/octet-stream"))
}

/// The places of the guessing game lie in the app, or in the sources next to it.
fn game_file(name: &str) -> Reply {
    if !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'.') || name.starts_with('.') {
        return Err("no such file".into());
    }
    let program = std::env::current_exe().map_err(|e| e.to_string())?;
    let folders = [program.parent().map(|p| p.join("../Resources/gra")), Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("ui/gra"))];
    let body = folders.into_iter().flatten().find_map(|f| std::fs::read(f.join(name)).ok()).ok_or("Brakuje plików gry.")?;
    Ok((body, if name.ends_with(".json") { "application/json" } else { "image/webp" }))
}

/// Trees and paths may still be on their way.
fn wait_for_details(app: &App, id: u64) -> Option<Arc<Vec<Element>>> {
    for _ in 0..100 {
        let place = app.place.read().unwrap();
        if place.number != id {
            return None;
        }
        if let Some(details) = &place.details {
            return details.as_ref().ok().cloned();
        }
        drop(place);
        std::thread::sleep(Duration::from_millis(200));
    }
    None
}


/// The real place in 3D, as a picture with a clear background. The answer: the length of a
/// JSON in four bytes, the JSON, and a PNG.
fn real(app: &App) -> Reply {
    let (rest, frame, shot) = {
        let place = app.place.read().unwrap();
        let built = place.built.as_ref().ok_or("no city yet")?;
        (built.rest.clone(), built.frame, built.shot.clone())
    };
    let _turn = app.painter.lock().unwrap_or_else(|e| e.into_inner());
    let mut ready = None;
    for _ in 0..600 {
        ready = shot.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if ready.is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    let (photo, source) = ready.unwrap_or(Err("Serwer zdjęć nie odpowiada.".into()))?;
    if !source.sharp {
        return Err("Dla tego miejsca nie ma ostrego zdjęcia na wolnej licencji.".into());
    }
    let picture = reality::render(&photo, &rest, &frame, (0.0, 0.0), N as f64, 16.0);
    let head = json!({ "credit": source.credit, "top": picture.top, "low": picture.low, "fine": 16 }).to_string();
    let mut body = (head.len() as u32).to_be_bytes().to_vec();
    body.extend(head.as_bytes());
    let encoder = image::codecs::png::PngEncoder::new_with_quality(&mut body, image::codecs::png::CompressionType::Fast, image::codecs::png::FilterType::Sub);
    picture.image.write_with_encoder(encoder).map_err(|e| e.to_string())?;
    Ok((body, "application/octet-stream"))
}

/// Write the city where the game looks for it, or into the documents.
fn save(app: &App) -> Result<Value, String> {
    let mut place = app.place.write().unwrap();
    let built = place.built.as_mut().ok_or("no city yet")?;
    let games = home()?.join("Library/Application Support/Godot/app_userdata/OpenSC2K/cities");
    let game = games.is_dir();
    let file = fresh(&if game { games } else { home()?.join("Documents/Kwadrat") }, &built.name, "sc2")?;
    std::fs::write(&file, city::build(&built.plan, &plan::plain(&built.name), false)).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
    built.file = Some(file.clone());
    Ok(json!({ "file": file.file_name().map(|f| f.to_string_lossy().to_string()), "game": game }))
}

/// The folder of the app for downloaded maps and recent places.
pub fn data_folder() -> PathBuf {
    let home = home().unwrap_or_else(|_| std::env::temp_dir());
    if cfg!(target_os = "macos") { home.join("Library/Application Support/Kwadrat") } else { home.join(".local/share/kwadrat") }
}
