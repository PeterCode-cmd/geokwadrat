//! Aerial photos under open licences. The country decides on the source.
use crate::osm::Geo;
#[cfg(not(target_arch = "wasm32"))]
use crate::osm::curl;
use crate::reality::Photo;
use image::RgbImage;

pub struct Source {
    pub credit: &'static str,
    /// South, west, north, east of the area that the source covers, roughly.
    area: [f64; 4],
    /// The address up to the size and the corners.
    url: &'static str,
    /// True for a photo sharp enough to lift buildings out of it.
    pub sharp: bool,
}

const SOURCES: [Source; 8] = [
    Source {
        credit: "Ortofotomapa: Główny Urząd Geodezji i Kartografii, geoportal.gov.pl",
        area: [49.0, 14.1, 54.9, 24.2],
        url: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Raster&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: true,
    },
    Source {
        credit: "Ortofotomapa: Główny Urząd Geodezji i Kartografii, geoportal.gov.pl",
        area: [49.0, 14.1, 54.9, 24.2],
        url: "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Raster&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: true,
    },
    Source {
        credit: "Zdjęcie lotnicze: USGS, domena publiczna",
        area: [24.4, -125.0, 49.4, -66.9],
        url: "usgs",
        sharp: true,
    },
    Source {
        credit: "Luchtfoto: Beeldmateriaal Nederland / PDOK, CC BY 4.0",
        area: [50.7, 3.3, 53.6, 7.2],
        url: "https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Actueel_orthoHR&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: true,
    },
    Source {
        credit: "SWISSIMAGE: © swisstopo",
        area: [45.8, 5.9, 47.8, 10.5],
        url: "https://wms.geo.admin.ch/?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=ch.swisstopo.swissimage&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: true,
    },
    Source {
        credit: "BD ORTHO: IGN, Licence Ouverte 2.0",
        area: [41.3, -5.2, 51.1, 9.6],
        url: "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=HR.ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&FORMAT=image/jpeg&CRS=CRS:84",
        sharp: true,
    },
    Source {
        credit: "PNOA: Instituto Geográfico Nacional de España, CC BY 4.0",
        area: [35.9, -9.4, 43.8, 4.4],
        url: "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=OI.OrthoimageCoverage&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: true,
    },
    Source {
        credit: "Sentinel-2 cloudless – https://s2maps.eu, EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)",
        area: [-80.0, -180.0, 84.0, 180.0],
        url: "https://tiles.maps.eox.at/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=s2cloudless&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326",
        sharp: false,
    },
];

fn covers(source: &Source, p: Geo) -> bool {
    p.0 > source.area[0] && p.1 > source.area[1] && p.0 < source.area[2] && p.1 < source.area[3]
}

/// True if a sharp photo is likely.
pub fn sharp(place: Geo) -> bool {
    SOURCES.iter().any(|s| s.sharp && covers(s, place))
}

/// The best photo of the surroundings of a point, `radius` metres to each side.
pub fn load(center: Geo, radius: f64) -> Result<(Photo, &'static Source), String> {
    let mut problem = "no photo for this place".to_string();
    // in a browser only the photos that the city can use
    for source in SOURCES.iter().filter(|s| covers(s, center) && (s.sharp || cfg!(not(target_arch = "wasm32")))) {
        match fetch(source, center, radius) {
            Ok(photo) => return Ok((photo, source)),
            #[cfg(target_arch = "wasm32")]
            Err(e) if e == crate::web::NEED => return Err(e),
            Err(e) => problem = e,
        }
    }
    Err(problem)
}

fn fetch(source: &Source, center: Geo, radius: f64) -> Result<Photo, String> {
    let (dy, dx) = (radius / 111_250.0, radius / (111_320.0 * center.0.to_radians().cos()));
    let (south, west) = (center.0 - dy, center.1 - dx);
    // four parts, since the servers limit the size of one picture
    let (parts, size) = if source.sharp { (2u32, 1900u32) } else { (1, 1000) };
    let jobs: Vec<_> = (0..parts * parts)
        .map(|k| {
            let (i, j) = ((k % parts) as f64, (k / parts) as f64);
            let (w, h) = (2.0 * dx / parts as f64, 2.0 * dy / parts as f64);
            let corners = format!("{:.7},{:.7},{:.7},{:.7}", west + i * w, center.0 + dy - (j + 1.0) * h, west + (i + 1.0) * w, center.0 + dy - j * h);
            let url = if source.url == "usgs" {
                // this server widens the area when the picture has other proportions, so the picture gets those of the area
                let tall = (size as f64 * h / w).round();
                format!("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?bbox={corners}&bboxSR=4326&imageSR=4326&size={size},{tall}&format=jpg&f=image")
            } else {
                format!("{}&WIDTH={size}&HEIGHT={size}&BBOX={corners}", source.url)
            };
            #[cfg(target_arch = "wasm32")]
            return crate::web::get(&url, None);
            #[cfg(not(target_arch = "wasm32"))]
            std::thread::spawn(move || curl(&["-L", "-m", "60", &url]))
        })
        .collect();
    let mut image = RgbImage::new(parts * size, parts * size);
    for (k, job) in jobs.into_iter().enumerate() {
        #[cfg(target_arch = "wasm32")]
        let body = job?;
        #[cfg(not(target_arch = "wasm32"))]
        let body = job.join().map_err(|_| "a download stopped")??;
        let part = image::load_from_memory(&body).map_err(|_| "the photo server sent no picture")?.to_rgb8();
        let part = if part.dimensions() == (size, size) { part } else { image::imageops::resize(&part, size, size, image::imageops::FilterType::Triangle) };
        image::imageops::replace(&mut image, &part, (k as u32 % parts * size) as i64, (k as u32 / parts * size) as i64);
    }
    // a server answers with a white or black picture outside its area
    let blank = image.pixels().step_by(997).filter(|p| p.0.iter().all(|c| *c > 250) || p.0.iter().all(|c| *c < 3)).count();
    if blank * 997 * 3 > image.pixels().len() {
        return Err("this source has no photo here".into());
    }
    Ok(Photo { image, west, south, east: center.1 + dx, north: center.0 + dy })
}
