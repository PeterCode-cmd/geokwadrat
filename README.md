<div align="center">

<img src="docs/social.png" alt="Geokwadrat: Shanghai drawn as a pixel art city" width="100%">

**Pick any square of the world and watch it grow into a pixel art city.<br>Or land above one without a name and guess where you are.**

### [▶ Play it in your browser: geokwadrat.pl](https://geokwadrat.pl)

![Rust](https://img.shields.io/badge/Rust-core-b7410e?logo=rust) ![WebAssembly](https://img.shields.io/badge/WebAssembly-no%20backend-654ff0?logo=webassembly&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-no%20framework-f7df1e?logo=javascript&logoColor=black) ![License](https://img.shields.io/badge/license-MIT-4f9d4a)

</div>

## Build a city from a real place

Type an address or put a square on the map. Every street, building, tree and hill comes from open map data, at its real
position, with its real outline and height.

![Lower Manhattan being built: first the water and grass, then streets, trees and houses](docs/build.gif)

Landmarks keep their shape: roofs with their true height and slope, domes, steel lattice, arcades.

![The Eiffel Tower, the Colosseum, the Taj Mahal, the Sydney Opera House, the Gateway Arch and the Space Needle](docs/landmarks.png)

Then play with the weather. Rain, storms, fog, snow, sunset, night, or the actual weather in that place right now.

![The same city in rain, in a storm, at sunset, at night and in snow](docs/weather.gif)

Where an open aerial photo exists, you can slide between the city and the real thing. The photo is lifted to 3D with the
building heights.

![A slider between the aerial photo and the pixel art city](docs/photo.gif)

And you can take the city home: it saves as a `.sc2` file, the format of SimCity 2000, ready to play in the open remake
[Reticulating Splines](https://github.com/Realm667/Reticulating-Splines).

## Guess where you are

![A round of the game: a city from above, a pin on the map, the score](docs/game.gif)

You see a real city from above, without its name. Look at the coast, the shape of the streets, the roofs, the side of the
road the cars use. Then drop a pin on the map. The closer, the more points.

- **More than 600 places** around the world and in Poland
- **Daily**: five new places a day, the same for everybody, one try, a streak and a result to send to friends. Missed days wait in the archive
- **Your rules**: the world or Poland only, with or without a clock

![Six cities from the game: Shanghai, Salzburg, Kuala Lumpur, Venice, Valparaíso, Dubai](docs/cities.png)

It works on phones, and in English and Polish.

<p align="center"><img src="docs/phones.png" width="760" alt="The game, the weather panel and a finished city on a phone"></p>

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
| `gra/` | lists of places and the scripts that prepare them |

</details>

## Good to know

- In the `.sc2` file the city is simpler than on the screen: the game only knows its tiles and its own buildings.
- The file is tested in the open remake, not in the original game from the 1990s.
- Detail depends on the map. Some countries have every shed, some only the main buildings.
- Colours that are neither on the map nor on a photo are made up.

## Data and credits

- Buildings, streets, trees: © OpenStreetMap contributors, Overture Maps Foundation, [ODbL](https://www.openstreetmap.org/copyright). Some buildings: Microsoft, Google, Esri.
- Heights: [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). Weather: MET Norway, CC BY 4.0. Address search: Nominatim.
- Aerial photos: USGS, GUGiK (Poland), PDOK (Netherlands), swisstopo, IGN (France), PNOA (Spain).
- Map in the game: [Natural Earth](https://www.naturalearthdata.com). Smaller towns: [GeoNames](https://www.geonames.org), CC BY 4.0.
- Font: Jersey 15, SIL Open Font License. File format notes: [SC2k-docs](https://github.com/dfloer/SC2k-docs).

The code is under the [MIT license](LICENSE). The packed places in `ui/gra` come from OpenStreetMap and Overture data and stay under the ODbL.

Not affiliated with Electronic Arts or Maxis. SimCity 2000 is a trademark of its owner. No assets of the game are included.
