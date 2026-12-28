<div align="center">

<img src="docs/social.png" alt="Geokwadrat: Shanghai drawn as a pixel art city" width="100%">

**Pick any square of the world and watch it grow into a pixel art city.<br>Or land above one without a name and guess where you are.**

### [▶ Play it in your browser: geokwadrat.pl](https://geokwadrat.pl)

![Rust](https://img.shields.io/badge/Rust-core-b7410e?logo=rust) ![WebAssembly](https://img.shields.io/badge/WebAssembly-no%20backend-654ff0?logo=webassembly&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-no%20framework-f7df1e?logo=javascript&logoColor=black) ![License](https://img.shields.io/badge/license-MIT-4f9d4a)

</div>

## What's new in 0.12

The game looks different now, mostly because every country looks like itself.

- **Houses follow the country.** Brick and chimneys in Britain, flat roofs in Egypt, tall narrow houses in Vietnam, coloured tin in Iceland.
- **Plants follow the climate.** Palms in Rio, birches and spruces in Poland, cacti where it is dry. Ground, water and many roofs take their colour from satellite pictures.
- **Cars, taxis, buses and boats** change with the country, and so do the lines painted on the road.
- **Hints** in the guessing game: the local time, the names of streets, or a circle on the map. Each one costs points.
- **A better map to guess on**, with rivers, lakes and mountains that get sharper as you zoom in.
- **Hills you can see.** From above a real hill looks flat, so low and middle hills are drawn up to twice as high, with a sunny and a shaded side. High mountains stay almost as they are. Only the picture changes, not the saved SimCity 2000 file.
- **Houses on slopes** have more floors on the lower side, castle walls climb in small steps, and nothing hangs over the edge of the map.
- **Fixed:** in some harbour towns the sea covered the whole city, and along steep coasts the sea was not level.

## Build a city from a real place

Type an address or put a square on the map. Every street, building, tree and hill comes from open map data, at its real
position, with its real outline and height.

![Reykjavík being built: first the water and grass, then streets, trees and houses](docs/build.gif)

Landmarks keep their shape: roofs with their true height and slope, domes, steel lattice, arcades.

![The Eiffel Tower, the Colosseum, the Taj Mahal, the Sydney Opera House, the Gateway Arch and the Space Needle](docs/landmarks.png)

The map rarely says what a house is made of, so the rest follows what is usual in the country and its climate.

![Close-ups of Britain, Egypt, Vietnam, Iceland, Korea and Poland, each with its own houses and trees](docs/styles.png)

Then play with the weather. Rain, storms, fog, snow, sunset, night, or the actual weather in that place right now.

![The same city in rain, in a storm, at sunset, at night and in snow](docs/weather.gif)

Where an open aerial photo exists, you can slide between the city and the real thing. The photo is lifted to 3D with the
building heights.

![A slider between the aerial photo and the pixel art city](docs/photo.gif)

And you can take the city home: it saves as a `.sc2` file, the format of SimCity 2000, ready to play in the open remake
[Reticulating Splines](https://github.com/Realm667/Reticulating-Splines).

## Guess where you are

![A round of the game: a city from above, a hint, a pin on the map, the score](docs/game.gif)

You see a real city from above, without its name. Look at the coast, the shape of the streets, the roofs, the trees, the
side of the road the cars use. Then drop a pin on the map. The closer, the more points.

- **More than 600 places** around the world and in Poland
- **Daily**: five new places a day, the same for everybody, one try, a streak and a result to send to friends. Missed days wait in the archive
- **Hints**: stuck? Buy the local time, the names on the map or the area to look in, for a part of the points
- **Your rules**: the world or Poland only, with or without a clock

![Six cities from the game: Reykjavík, Lisbon, La Paz, Marrakesh, Hanoi, Rio de Janeiro](docs/cities.png)

It works on phones, and in English and Polish.

<p align="center"><img src="docs/phones.png" width="760" alt="The hints, the map with a circle around the area, and a finished city on a phone"></p>

## How it works

There is no backend. The same Rust code runs in two places: compiled to WebAssembly in the browser, and natively in a macOS app.

```mermaid
flowchart LR
  A[A square on the map] --> B[Rust core]
  D[(Overture Maps<br>terrain, aerial photos)] -- only the pieces around the place --> B
  B --> C[Model: outlines, heights,<br>roofs, streets, trees, relief]
  C --> E[Pixel art renderer<br>in a worker thread]
  C --> F[Tile planner] --> G[.sc2 file]
```

Some of the more interesting parts:

- **Reading a 500 GB map without a server.** Overture publishes the world as a few huge PMTiles files. The core works out which byte
  ranges cover one place and asks only for those, some 40 to 50 MB ([`overture.rs`](src/overture.rs)).
- **A core that never touches the network.** It answers "I need these byte ranges", the page fetches them all at once and calls
  it again. That keeps the WebAssembly module free of any glue code ([`web.rs`](src/web.rs), [`silnik.js`](ui/silnik.js)).
- **Every pixel is drawn by code.** Walls, windows, roofs, crowns of trees and lights are generated, there is no sprite sheet
  ([`model.js`](ui/model.js)).
- **A country in one byte.** Two small rasters built into the core say which country and which climate a place is in, and the
  renderer picks walls, roofs, plants and cars from that ([`kraje.py`](gra/kraje.py), [`klimat.py`](gra/klimat.py)).
- **Writing a 1993 file format.** Streets are fitted to a 128 × 128 grid turned along the real street pattern, and the city is
  balanced so that it survives its first years in the game ([`plan.rs`](src/plan.rs), [`roads.rs`](src/roads.rs), [`sc2.rs`](src/sc2.rs)).
- **Smooth on small machines.** The build animation works on a stage the size of the window, not of the city, and moves its
  pictures to the graphics card before the show starts.

## Run it yourself

**The site.** Any static server will do, the compiled core is in the repository:

```sh
./strona.sh
python3 -m http.server -d strona
```

**The macOS app.** Needs [Rust](https://rustup.rs):

```sh
./zbuduj.sh
open Kwadrat.app
```

**A `.sc2` file without a window:**

```sh
cargo run --release --bin place-to-sc2 -- "Rynek, Wrocław" --size 2.5
```

To rebuild the WebAssembly core: `rustup target add wasm32-unknown-unknown && ./strona.sh --rdzen`. Tests: `cargo test --release`.

<details>
<summary>Where things are</summary>

| Path | What it does |
|---|---|
| `src/overture.rs`, `src/osm.rs` | map data: Overture Maps, and OpenStreetMap servers as a fallback |
| `src/terrain.rs`, `src/photo.rs` | heights and aerial photos |
| `src/model.rs` | the description of a place that the page draws |
| `src/reality.rs` | the aerial photo rendered in 3D |
| `src/plan.rs`, `src/roads.rs`, `src/city.rs`, `src/sc2.rs` | the SimCity 2000 file |
| `src/web.rs`, `wasm/` | the core for the browser |
| `src/server.rs`, `src/main.rs` | the macOS app |
| `ui/model.js` | the pixel art renderer |
| `ui/app.js`, `ui/gra.js`, `ui/wybor.js`, `ui/pogoda.js` | screens, the guessing game, the map picker, the weather |
| `gra/` | lists of places and the scripts that prepare them, the countries, the climates and the map of the game |

</details>

## Good to know

- In the `.sc2` file the city is simpler than on the screen: the game only knows its tiles and its own buildings.
- The file is tested in the open remake, not in the original game from the 1990s.
- Detail depends on the map. Some countries have every shed, some only the main buildings.
- Colours that are neither on the map nor on a photo are made up: roofs, walls, trees and cars follow what is usual in the country.

## Data and credits

- Buildings, streets, trees: © OpenStreetMap contributors, Overture Maps Foundation, [ODbL](https://www.openstreetmap.org/copyright). Some buildings: Microsoft, Google, Esri.
- Heights: [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). Weather: MET Norway, CC BY 4.0. Address search: Nominatim.
- Aerial photos: USGS, GUGiK (Poland), PDOK (Netherlands), swisstopo, IGN (France), PNOA (Spain).
- Colours of the ground, water and many roofs in the game: [Sentinel-2 cloudless](https://s2maps.eu) by [EOX IT Services GmbH](https://eox.at) (contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0. Usual heights of houses: WSF 3D, © DLR.
- Plants follow the climate zones of Köppen and Geiger (F. Rubel et al., 2017).
- Map in the game: [Natural Earth](https://www.naturalearthdata.com), rivers and lakes in Poland from OpenStreetMap, mountains from the Mapzen heights. Smaller towns: [GeoNames](https://www.geonames.org), CC BY 4.0.
- Font: Jersey 15, SIL Open Font License. File format notes: [SC2k-docs](https://github.com/dfloer/SC2k-docs).

The code is under the [MIT license](LICENSE). The packed places in `ui/gra` come from OpenStreetMap and Overture data and stay under the ODbL.

Not affiliated with Electronic Arts or Maxis. SimCity 2000 is a trademark of its owner. No assets of the game are included.
