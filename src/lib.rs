//! Kwadrat: a square of the real world as a SimCity 2000 city.
pub mod city;
pub mod geometry;
pub mod model;
pub mod osm;
pub mod overture;
pub mod photo;
pub mod plan;
pub mod reality;
pub mod region;
pub mod roads;
pub mod sc2;
#[cfg(not(target_arch = "wasm32"))]
pub mod server;
pub mod sights;
pub mod terrain;
#[cfg(target_arch = "wasm32")]
pub mod web;
