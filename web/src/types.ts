// Shapes of the JSON produced by crates/gc-server (snapshot.rs). Non-finite numbers arrive as null.

export type DevState =
  | { state: 'off' }
  | { state: 'on' }
  | { state: 'waiting'; deadline_h: number }
  | { state: 'running'; remaining_min: number }

export interface Device {
  id: string
  name: string
  kind: 'heating' | 'washer' | 'dishwasher' | 'oven' | 'boiler'
  rated_kw: number
  program_min: number
  state: DevState
  kw: number
}

export interface EvSpec {
  model: string
  capacity_kwh: number
  charger_kw: number
  away_from: number | null
  away_to: number | null
  trip_kwh: number
}

export interface HomeSpec {
  id: string
  idx: number
  feeder: 'A' | 'B'
  occupants: number
  panels: number
  pv_kwp: number
  battery_kwh: number
  battery_kw: number
  ev: EvSpec | null
  heating: 'heat_pump' | 'combi' | 'air_con'
  heating_label: string
  heating_kw_th: number
  load_scale: number
}

export type EvMode = 'solar' | 'night' | 'now' | 'off'

export interface HomeState {
  soc_kwh: number
  ev_soc_kwh: number
  ev_mode: EvMode
  ev_home: boolean
  ev_target: number
  ev_trips: Trip[]
  ev_depart_h: number
  ev_return_h: number
  ev_stay_home: boolean
  setpoint_day: number
  setpoint_night: number
  bat_reserve: number
  share: boolean
  devices: Device[]
  indoor_c: number
  pv_kw: number
  base_kw: number
  heat_kw: number
  dev_kw: number
  ev_kw: number
  house_kw: number
  load_kw: number
  bat_kw: number
  residual_kw: number
  shared_out_kw: number
  shared_in_kw: number
  grid_kw: number
  solar: { house: number; ev: number; battery: number; neighbors: number; grid: number; top_neighbor: string | null }
  today: {
    pv_kwh: number
    load_kwh: number
    shared_out_kwh: number
    shared_in_kwh: number
    import_kwh: number
    export_kwh: number
    ev_kwh: number
    self_kwh: number
  }
}

export interface Trip {
  depart_h: number
  return_h: number
  kwh: number
  kind: string
  started: boolean
  done: boolean
}

export interface HomeSample {
  t_abs: number
  pv_kw: number
  load_kw: number
  bat_pct: number
  ev_pct: number
  grid_kw: number
}

export interface Home {
  spec: HomeSpec
  st: HomeState
}

export interface Flow {
  from: string
  to: string
  kw: number
  eta: number
}

export interface Tx {
  id: number
  from: string
  to: string
  kwh_sent: number
  kwh_delivered: number
  eta: number
}

export interface RoundResult {
  mode: 'pbft' | 'green'
  k: number
  committee: number[]
  leader: number
  messages: number
  verifications: number
  latency_ms: number | null
  finalized: boolean
  malicious_in_committee: number
  cpu_ms: number
}

export interface BlockSummary {
  height: number
  time: string
  hash: string
  prev_hash: string
  kwh_total: number
  ntx: number
  txs: Tx[]
  consensus: {
    k: number
    leader: number
    messages: number
    latency_ms: number | null
    finalized: boolean
    malicious_in_committee: number
    cpu_ms: number
  } | null
}

export interface Scenario {
  id: string
  name: string
  desc: string
}

export interface ConsensusCfg {
  n: number
  malicious_frac: number
  target_risk: number
  delay_min_ms: number
  delay_max_ms: number
  txs_per_block: number
}

export interface EventItem {
  t_abs: number
  time: string
  kind: string
  home: string | null
  text: string
}

export interface Rapl {
  present: boolean
  readable: boolean
  path: string
  hint: string
}

export interface Snapshot {
  time: { t: number; h: number; clock: string; date: string; day: number; speed: number; paused: boolean; tick: number; sunrise: string; sunset: string }
  scenario: Scenario
  weather: { ghi: number; poa: number; cloud: number; wind_ms: number; temp_c: number; sun_elev: number; sun_az: number }
  totals: {
    rooftop_kw: number
    ges_kw: number
    res_kw: number
    prod_kw: number
    load_kw: number
    ev_charging: number
    shared_kw: number
    active_allocs: number
    eta_avg: number
    cbat_pct: number
    cbat_kwh: number
    cbat_kw: number
    cbat_cap: number
    import_kw: number
    export_kw: number
    tr_kw: number
    tr_kva: number
    tr_load_pct: number
    tr_rated_kva: number
    tr_loss_kw: number
    line_loss_kw: number
    tr_oil_c: number
    feeder_a_kw: number
    feeder_b_kw: number
    ges_kwp: number
    res_rated_kw: number
    day: {
      rooftop_kwh: number
      ges_kwh: number
      res_kwh: number
      load_kwh: number
      shared_kwh: number
      import_kwh: number
      export_kwh: number
      loss_kwh: number
      ev_kwh: number
    }
  }
  homes: Home[]
  flows: Flow[]
  ledger: { height: number; tx_total: number; last: BlockSummary[] }
  consensus: {
    n: number
    m: number
    k: number
    cfg: ConsensusCfg
    p_fail: number
    msgs_pbft_model: number
    malicious: number[]
    last: RoundResult | null
  }
  city: City
  events: EventItem[]
  rapl: Rapl
}

export interface Sample {
  t_abs: number
  h: number
  rooftop_kw: number
  ges_kw: number
  res_kw: number
  load_kw: number
  shared_kw: number
  tr_kw: number
  cbat_pct: number
  e07_pv: number
  e07_load: number
  city_load_kw: number
  city_renew_kw: number
  plant_kw: number
  city_import_kw: number
  co2_kg_h: number
}

export interface ModeStats {
  mode: 'pbft' | 'green'
  k: number
  messages_per_block: number
  verifications_per_block: number
  latency_ms_mean: number | null
  latency_ms_p95: number | null
  finalized_pct: number
  cpu_ms_per_block: number
  wall_s: number
  energy_j_per_block: number | null
  energy_net_j_per_block: number | null
}

export interface Stat {
  mean: number
  ci95: number
  n: number
}

export interface ProjectItem {
  id: string
  text: string
  /** kaynaklı | hesaplandı | ölçüldü | model | varsayım */
  tag: string
  refs: string[]
}

export interface ProjectRow {
  id: string
  promise: string
  /** ok | tradeoff | partial | unmeasured | pending | fail */
  status: string
  evidence: string
  tag: string
}

export interface Reference {
  id: string
  cite: string
  url: string
  used: string
  checked: string
}

export interface Project {
  region_id: string
  region_name: string
  question: string
  problem: ProjectItem[]
  solution: ProjectItem[]
  promise: ProjectRow[]
  verdict: { level: 'supported' | 'partial' | 'pending' | 'not_supported'; text: string }
  emission: { source: string; operating_g: number; range: [number, number] | null; lifecycle_g: number | null; basis: string; refs: string[] }[]
  emission_note: string
  limits: ProjectItem[]
  references: Reference[]
}

/** What the energy-aware leader rule contributes on top of the committee (measured on the same committees, random leader as baseline). */
export interface LeaderAblation {
  blocks: number
  surplus_blocks: number
  aware_on_surplus_pct: number
  random_on_surplus_pct: number
  aware_on_surplus_day_pct: number | null
  random_on_surplus_day_pct: number | null
  unit: { sign_us: number; verify_us: number; hash_us: number }
  leader_duty_us: number
  leader_share_pct: number
  work_shift_pp: number
}

/** Fairer references (see crates/gc-core/src/linear.rs): Green's certificate checks and a linear HotStuff-style BFT. */
export interface Baselines {
  cert_verifications_per_block: number
  cert_cpu_ms_per_block: number
  green_with_cert_cpu_ms_per_block: number
  green_with_cert_verifications_per_block: number
  green_with_cert_reduction_pct: Stat | null
  linear: {
    blocks: number
    messages_per_block: number
    verifications_per_block: number
    leader_share_pct: number
    latency_ms_mean: number | null
    latency_ms_p95: number | null
    finalized_pct: number
    cpu_ms_per_block: number
  }
  linear_cpu_vs_pbft_pct: Stat | null
  aggregate: { units: number; verification_units: number; leader_share_pct: number; vs_green_pct: number; vs_pbft_pct: number }[]
}

export interface ExpStatus {
  running: boolean
  progress: number
  blocks: number
  started_at: string | null
  result: {
    blocks: number
    txs_per_block: number
    n: number
    m: number
    k: number
    p_fail: number
    signature: string
    rapl: Rapl
    idle_w: number | null
    pbft: ModeStats
    green: ModeStats
    cpu_reduction_pct: Stat | null
    baselines: Baselines
    energy_reduction_pct: Stat | null
    leader: LeaderAblation
    note: string
  } | null
}

export type AssetId = 'TR-1' | 'GES-1' | 'RES-1' | 'BAT' | 'TM-1' | 'DGKÇS-1' | 'GES-2' | 'RES-2'
export type Pick = { type: 'home'; id: string } | { type: 'building'; id: string } | { type: 'district'; id: string } | { type: 'asset'; id: AssetId }

export interface Building {
  id: string
  kind: 'apartment' | 'tower' | 'mall' | 'school' | 'mosque' | 'factory'
  sub: string
  district: string
  name: string
  x: number
  z: number
  w: number
  d: number
  floors: number
  roof: string
  shops: boolean
  pv_kwp: number
  flats: number
  color: number
  peak_kw: number
}

export interface CityDistrict {
  id: string
  name: string
  load_kw: number
  pv_kw: number
  buildings: number
  flats: number
  shed: number
}

export interface City {
  load_kw: number
  rooftop_kw: number
  ges2_kw: number
  res2_kw: number
  plant_kw: number
  import_kw: number
  export_kw: number
  street_kw: number
  ev_hub_kw: number
  camlik_kw: number
  co2_kg_h: number
  renew_share: number
  tm_mva: number
  tm_rated_mva: number
  plant_rated_kw: number
  ges2_kwp: number
  res2_units: number
  res2_unit_kw: number
  ef_gas: number
  ef_grid: number
  region: string
  day: { load_kwh: number; rooftop_kwh: number; ges2_kwh: number; res2_kwh: number; plant_kwh: number; import_kwh: number; export_kwh: number; co2_kg: number; co2_avoided_kg: number; co2_avoided_avg_kg: number; ev_hub_kwh: number; unserved_kwh: number; curtailed_kwh: number; shifted_kwh: number }
  districts: CityDistrict[]
  /** per building: [load kW, pv kW, running 1/0, shed fraction] */
  buildings: [number, number, number, number][]
  ctl: { plant_enabled: boolean; plant_max_kw: number; ges2_enabled: boolean; res2_enabled: boolean; grid_connected: boolean; demand_response: boolean; smart_ev: boolean }
  /** road traffic intensity 0..1 (a model of the day, not a measurement; it never enters the energy balance) */
  traffic: number
  unserved_kw: number
  curtailed_kw: number
  shift_kw: number
  backlog_kwh: number
}

/** Security analysis of the adaptive committee (GET /api/security): exact tables plus optional Monte Carlo tables. */
export interface SecurityReport {
  n: number
  m: number
  k: number
  target_risk: number
  design_pct: number
  matrix: { design_pct: number; k: number; cells: { actual_pct: number; risk: number; pbft_safe: boolean }[] }[]
  scale: { n: number; k: number; msgs_pbft: number; msgs_green: number; reduction_pct: number }[]
  mc_check: { n: number; m: number; k: number; exact: number; mc: number; trials: number; z: number }[]
  stake: {
    label: string
    exponent: number
    placement: string
    attackers: number
    attacker_stake_pct: number
    top5_stake_pct: number
    k_equal: number
    risk_at_k_equal: number
    risk_at_k_equal_upper95: number
    k_needed: number | null
    target_mc: number
    trials: number
  }[]
  behaviours: {
    behaviour: string
    mode: string
    voters: number
    e_attackers: number
    finalized_pct: number
    e_verifications: number
    e_messages: number
    wasted_verifications: number
    wasted_pct: number
    e_view_changes_random: number
    extra_latency_random_ms: number
    extra_messages_random: number
    e_view_changes_spoofed: number | null
    extra_latency_spoofed_ms: number | null
    extra_messages_spoofed: number | null
  }[]
  timeout_ms: number
  notes: string[]
}

/** Paired no-sharing counterfactual (GET /api/analysis/sharing). */
export interface SharingArm {
  load_kwh: number
  generation_kwh: number
  import_kwh: number
  export_kwh: number
  shared_kwh: number
  loss_kwh: number
  storage_change_kwh: number
  peak_import_kw: number
  peak_export_kw: number
  self_sufficiency_pct: number
  local_use_pct: number
}
export interface SharingImpact {
  scenario: string
  scenario_name: string
  with: SharingArm
  without: SharingArm
  paired_ok: boolean
  homes: { id: string; has_pv: boolean; load_kwh: number; import_with_kwh: number; import_without_kwh: number; export_with_kwh: number; export_without_kwh: number; shared_out_kwh: number; shared_in_kwh: number }[]
  co2_imports_avoided_kg: number
  co2_net_kg: number
  grid_factor_g_per_kwh: number
  money: CommunityMoney
  notes: string[]
}

/** The same paired days in lira under the Turkish residential rules (monthly netting, EPDK table of April 2026). */
export interface HomeMoney {
  id: string
  has_pv: boolean
  base_tl: number
  own_tl: number
  shared_tl: number
  settle_tl: number
  avoided_tl: number
  surplus_tl: number
}
export interface CommunityMoney {
  tariff: { energy_low_kr: number; energy_high_kr: number; distribution_kr: number; tier_kwh_per_day: number; feed_in_fee_kr: number; days: number }
  homes: HomeMoney[]
  base_tl: number
  own_tl: number
  shared_tl: number
  avoided_tl: number
  surplus_tl: number
  internal_price_kr: number
  sharing_gain_tl: number
  margin_low_kr: number
  margin_high_kr: number
  per_kwh: { label: string; kr: number | null; basis: string }[]
  notes: string[]
}

/** Simulated weather and generation against real PVGIS data (GET /api/analysis/validation). */
export interface Validation {
  real: {
    source: string
    url: string
    retrieved: string
    window: string
    years: number[]
    days: number
    yield_mean: number
    yield_p10: number
    yield_p50: number
    yield_p90: number
    yield_top_decile_mean: number
    yield_max: number
    t_mean_c: number
    t_range_c: number
    ws10_mean_ms: number
    ws10_max_ms: number
    wind_cf_115: number
    wind_cf_140: number
  }
  scenarios: { id: string; name: string; yield_mean: number; yield_sd: number; real_percentile: number; t_mean_c: number; t_range_c: number; wind_mean_ms: number; wind_cf: number }[]
  clear_profile: { sim_w: number[]; real_w: number[]; corr: number; nrmse_pct: number; peak_w_sim: number; peak_w_real: number; peak_hour_sim: number; peak_hour_real: number; yield_sim: number; yield_real: number }
  /** Simulated home loads against measured homes (OPSD, Konstanz) and the Turkish consumption distribution. */
  loads: {
    source: string
    url: string
    retrieved: string
    place: string
    window: string
    real_homes: { id: string; description: string; years: number[]; days: number; interpolated_share_pct: number; total_kwh_day: number; base_kwh_day: number; heat_pump_kwh_day: number; ev_kwh_day: number; peak_hour: number }[]
    sim_shape: number[]
    real_shape: number[]
    corr: number
    peak_hour_sim: number
    peak_hour_real: number
    evening_to_day_sim: number
    evening_to_day_real: number
    night_share_sim_pct: number
    night_share_real_pct: number
    sim_base_mean: number
    sim_base_min: number
    sim_base_max: number
    real_base_mean: number
    real_base_min: number
    real_base_max: number
    sim_over_3000_pct: number
    sim_over_4000_pct: number
    tr_over_3000_pct: number
    tr_over_4000_pct: number
    sim_hp_homes: number
    sim_hp_kwh_day_cold: number
    sim_hp_kwh_day_mean: number
    real_hp_kwh_day: number[]
    sim_ev_homes: number
    sim_ev_kwh_day: number
    real_ev_kwh_day: number
    sim_days: number
  }
  findings: { id: string; text: string; status: 'ok' | 'partial' | 'fail' | 'unvalidated' }[]
  notes: string[]
}

/** Scale analysis (GET /api/analysis/scale): the consensus's energy next to the energy it records, scaled up. */
export interface ScaleAnalysis {
  unit_us: number
  active_w: [number, number]
  idle_w: number
  rows: {
    label: string
    n: number
    k: number
    blocks_per_day: number
    homes: number
    managed_kwh_day: number
    pbft_cpu_s_day: number
    green_cpu_s_day: number
    pbft_wh_day: [number, number]
    green_wh_day: [number, number]
    saving_wh_day: [number, number]
    pbft_ppm_of_managed: [number, number]
    idle_wh_day: number
    saving_vs_idle_pct: [number, number]
    pbft_busy_pct: number
    green_busy_pct: number
  }[]
  notes: string[]
}
