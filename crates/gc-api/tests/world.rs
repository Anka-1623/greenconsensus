//! The generated world (20 homes, the city, the opening totals) is pinned to a golden file. `web/tests/parity.test.mjs`
//! checks the committed WebAssembly engine against the same file, so a platform-dependent random draw or a stale wasm
//! package shows up as a failure. After an intended engine change: `UPDATE_GOLDEN=1 cargo test -p gc-api --test world`,
//! then `./scripts/build-wasm.sh`.
use gc_api::engine::Engine;
use serde_json::{json, Value};

const GOLDEN: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/world.golden.json");

fn world() -> Value {
    let mut e = Engine::new();
    let snap: Value = serde_json::from_str(&e.snapshot_json()).unwrap();
    let city: Value = serde_json::from_slice(&e.handle("GET", "/api/city", "").body).unwrap();
    let homes: Vec<&Value> = snap["homes"].as_array().unwrap().iter().map(|h| &h["spec"]).collect();
    json!({ "homes": homes, "city": city, "totals": snap["totals"], "city_day": snap["city"]["day"] })
}

/// Equal, allowing for the last digits of floating-point numbers.
fn same(a: &Value, b: &Value, path: &str) {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            assert!((x - y).abs() <= 1e-9 * x.abs().max(1.0), "{path}: {x} != {y}");
        }
        (Value::Array(x), Value::Array(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: length");
            x.iter().zip(y).enumerate().for_each(|(i, (x, y))| same(x, y, &format!("{path}.{i}")));
        }
        (Value::Object(x), Value::Object(y)) => {
            assert_eq!(x.len(), y.len(), "{path}: keys");
            x.iter().for_each(|(k, v)| same(v, &y[k], &format!("{path}.{k}")));
        }
        _ => assert_eq!(a, b, "{path}"),
    }
}

#[test]
fn generated_world_matches_the_golden_file() {
    let now = world();
    if std::env::var_os("UPDATE_GOLDEN").is_some() {
        std::fs::write(GOLDEN, serde_json::to_string_pretty(&now).unwrap() + "\n").unwrap();
    }
    let golden: Value = serde_json::from_str(&std::fs::read_to_string(GOLDEN).unwrap()).unwrap();
    same(&golden, &now, "world");
}
