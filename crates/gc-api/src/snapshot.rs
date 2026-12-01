//! JSON views of the simulation for the UI.

use gc_core::city::{EF_GAS, EF_GRID, GES2_KWP, PLANT_KW, RES2_UNITS, RES2_UNIT_KW, TM_MVA};
use gc_core::sim::{clock, date_label, Sim, CBAT_KWH, GES_KWP, RES_KW, TR_KVA};
use gc_core::{consensus::p_fail, rapl};
use serde_json::{json, Value};

pub fn snapshot(s: &Sim) -> Value {
    let rooftop: f64 = s.st.iter().map(|x| x.pv_kw).sum();
    let load: f64 = s.st.iter().map(|x| x.load_kw).sum();
    let shared: f64 = s.flows.iter().map(|f| f.kw).sum();
    let active = s.flows.iter().filter(|f| f.kw > 0.05).count();
    let eta_avg = {
        let (a, b) = s.flows.iter().fold((0.0, 0.0), |(a, b), f| (a + f.kw, b + if f.eta > 0.0 { f.kw / f.eta } else { 0.0 }));
        if b > 0.0 { a / b } else { 0.0 }
    };
    let feeder = |c: char| -> f64 { s.homes.iter().zip(&s.st).filter(|(h, _)| h.feeder == c).map(|(_, st)| st.residual_kw).sum() };
    let tr_kw = s.import_kw - s.export_kw;
    let tr_kva = tr_kw.abs() / 0.95;
    let load_pct = tr_kva / TR_KVA * 100.0;
    let homes: Vec<Value> = s.homes.iter().zip(&s.st).map(|(h, st)| json!({ "spec": h, "st": st })).collect();
    let n = s.pool.cfg.n;
    let m = s.pool.m;
    let ev_charging = s.st.iter().filter(|x| x.ev_kw > 0.05).count();
    let last_blocks: Vec<Value> = s
        .ledger
        .blocks
        .iter()
        .rev()
        .take(8)
        .map(|b| {
            json!({
                "height": b.height, "time": b.time, "hash": b.hash, "prev_hash": b.prev_hash,
                "kwh_total": b.kwh_total, "ntx": b.txs.len(),
                "txs": b.txs.iter().take(6).collect::<Vec<_>>(),
                "consensus": b.consensus.as_ref().map(|r| json!({
                    "k": r.k, "leader": r.leader, "messages": r.messages, "latency_ms": r.latency_ms,
                    "finalized": r.finalized, "malicious_in_committee": r.malicious_in_committee, "cpu_ms": r.cpu_ms
                })),
            })
        })
        .collect();
    json!({
        "time": {
            "t": s.t, "h": s.hour(), "clock": clock(s.hour()), "date": date_label(s.day), "day": s.day,
            "speed": s.speed, "paused": s.paused, "tick": s.tick, "sunrise": clock(s.sun.0), "sunset": clock(s.sun.1),
        },
        "scenario": s.scenarios[s.scenario],
        "weather": s.weather,
        "totals": {
            "rooftop_kw": rooftop, "ges_kw": s.ges_kw, "res_kw": s.res_kw, "prod_kw": rooftop + s.ges_kw + s.res_kw,
            "load_kw": load, "ev_charging": ev_charging, "shared_kw": shared, "active_allocs": active, "eta_avg": eta_avg,
            "cbat_pct": s.cbat_kwh / CBAT_KWH * 100.0, "cbat_kwh": s.cbat_kwh, "cbat_kw": s.cbat_kw, "cbat_cap": CBAT_KWH,
            "import_kw": s.import_kw, "export_kw": s.export_kw, "tr_kw": tr_kw, "tr_kva": tr_kva, "tr_load_pct": load_pct,
            "tr_rated_kva": TR_KVA, "tr_loss_kw": s.tr_loss_kw, "line_loss_kw": s.line_loss_kw,
            "tr_oil_c": s.weather.temp_c + 14.0 + 40.0 * (tr_kva / TR_KVA).powf(1.6),
            "feeder_a_kw": feeder('A'), "feeder_b_kw": feeder('B'),
            "ges_kwp": GES_KWP, "res_rated_kw": RES_KW,
            "day": s.day_totals,
        },
        "homes": homes,
        "flows": s.flows,
        "ledger": { "height": s.ledger.height(), "tx_total": s.ledger.next_tx, "last": last_blocks },
        "consensus": {
            "n": n, "m": m, "k": s.pool.k, "cfg": s.pool.cfg, "p_fail": p_fail(n, m, s.pool.k),
            "msgs_pbft_model": (n - 1) + 2 * (n - m) * (n - 1),
            "malicious": s.pool.validators.iter().filter(|v| v.malicious).map(|v| v.id).collect::<Vec<_>>(),
            "last": s.last_round,
        },
        "city": city(s),
        "events": s.events.iter().take(20).collect::<Vec<_>>(),
        "rapl": rapl::status(),
    })
}

pub fn history(s: &Sim) -> Value {
    json!({ "samples": s.history, "scenarios": s.scenarios })
}

pub fn risk_curve(n: usize, m: usize) -> Value {
    let pts: Vec<Value> = (4..=n).map(|k| json!({ "k": k, "p": p_fail(n, m, k), "msgs": (k - 1) + 2 * (k - (m * k / n)) * (k - 1) + (n - k) })).collect();
    json!({ "n": n, "m": m, "points": pts })
}

fn city(s: &Sim) -> Value {
    let c = &s.city;
    let renew = c.rooftop_kw + c.ges2_kw + c.res2_kw;
    let supply = renew + c.plant_kw + c.import_kw;
    json!({
        "load_kw": c.load_kw, "rooftop_kw": c.rooftop_kw, "ges2_kw": c.ges2_kw, "res2_kw": c.res2_kw,
        "plant_kw": c.plant_kw, "import_kw": c.import_kw, "export_kw": c.export_kw, "street_kw": c.street_kw,
        "ev_hub_kw": c.ev_hub_kw, "traffic": c.traffic, "camlik_kw": c.camlik_kw, "co2_kg_h": c.co2_rate_kg_h,
        "renew_share": if supply > 0.0 { (renew - c.export_kw.min(renew)) / (supply - c.export_kw.min(supply)).max(1e-9) } else { 0.0 },
        "tm_mva": (c.import_kw - c.export_kw + c.plant_kw).abs().max((c.load_kw + c.camlik_kw).abs()) / 1000.0 / 0.95,
        "tm_rated_mva": TM_MVA, "plant_rated_kw": PLANT_KW, "ges2_kwp": GES2_KWP, "res2_units": RES2_UNITS, "res2_unit_kw": RES2_UNIT_KW,
        "ef_gas": EF_GAS, "ef_grid": EF_GRID, "region": gc_core::sources::REGION_NAME,
        "day": c.day,
        "districts": c.districts(),
        "buildings": c.st.iter().map(|b| [b.load_kw, b.pv_kw, if b.running { 1.0 } else { 0.0 }, b.shed]).collect::<Vec<_>>(),
        "ctl": c.ctl, "unserved_kw": c.unserved_kw, "curtailed_kw": c.curtailed_kw, "shift_kw": c.shift_kw, "backlog_kwh": c.backlog_kwh,
    })
}

pub fn city_layout(s: &Sim) -> Value {
    json!({ "buildings": s.city.buildings })
}
