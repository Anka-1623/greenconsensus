//! Instant PDF reports (A4) built from the live simulation state. DejaVu Sans is embedded for Turkish text.

use gc_core::consensus::{p_fail, ExperimentResult};
use gc_core::rapl;
use gc_core::sources::{self, Item, Project, Row};
use gc_core::sim::{clock, date_label, Sim, CBAT_KWH, GES_KWP, RES_KW, TR_KVA};
use printpdf::*;
use std::io::Cursor;

const REG: &[u8] = include_bytes!("../assets/DejaVuSans.ttf");
const BOLD: &[u8] = include_bytes!("../assets/DejaVuSans-Bold.ttf");

struct Pdf {
    doc: PdfDocumentReference,
    layer: PdfLayerReference,
    reg: IndirectFontRef,
    bold: IndirectFontRef,
    y: f32,
    page: u32,
    title: String,
}

fn rgb(hex: u32) -> Color {
    Color::Rgb(Rgb::new(((hex >> 16) & 255) as f32 / 255.0, ((hex >> 8) & 255) as f32 / 255.0, (hex & 255) as f32 / 255.0, None))
}

fn tr(v: f64, d: usize) -> String {
    format!("{:.*}", d, v).replace('.', ",")
}

impl Pdf {
    fn new(title: &str, subtitle: &str) -> Result<Pdf, String> {
        let (doc, p, l) = PdfDocument::new(title, Mm(210.0), Mm(297.0), "1");
        let reg = doc.add_external_font(Cursor::new(REG)).map_err(|e| e.to_string())?;
        let bold = doc.add_external_font(Cursor::new(BOLD)).map_err(|e| e.to_string())?;
        let layer = doc.get_page(p).get_layer(l);
        let mut s = Pdf { doc, layer, reg, bold, y: 0.0, page: 1, title: title.to_string() };
        s.header(subtitle);
        Ok(s)
    }

    fn header(&mut self, subtitle: &str) {
        self.rect(0.0, 279.0, 210.0, 18.0, 0x0E1217);
        self.rect(0.0, 279.0, 4.0, 18.0, 0x3DDC97);
        self.text_c(12.0, 289.5, 13.0, true, &format!("GreenConsensus · {}", self.title), 0xFFFFFF);
        self.text_c(12.0, 283.0, 8.5, false, subtitle, 0xAAB6C2);
        self.text_c(184.0, 283.0, 7.5, false, &format!("sayfa {}", self.page), 0xAAB6C2);
        self.y = 270.0;
    }

    fn footer(&mut self) {
        self.text_c(12.0, 8.0, 7.0, false, "Simülasyon verisidir; gerçek elektrik aktarımı veya gerçek blockchain ağı değildir. Rust motoru (gc-core) üretmiştir.", 0x8B98A5);
    }

    fn need(&mut self, h: f32) {
        if self.y - h < 16.0 {
            self.footer();
            let (p, l) = self.doc.add_page(Mm(210.0), Mm(297.0), "1");
            self.layer = self.doc.get_page(p).get_layer(l);
            self.page += 1;
            self.header("devam");
        }
    }

    fn rect(&self, x: f32, y: f32, w: f32, h: f32, color: u32) {
        self.layer.set_fill_color(rgb(color));
        self.layer.add_rect(Rect::new(Mm(x), Mm(y), Mm(x + w), Mm(y + h)).with_mode(path::PaintMode::Fill));
    }

    fn line(&self, pts: &[(f32, f32)], color: u32, w: f32) {
        if pts.len() < 2 {
            return;
        }
        self.layer.set_outline_color(rgb(color));
        self.layer.set_outline_thickness(w);
        self.layer.add_line(Line { points: pts.iter().map(|&(x, y)| (Point::new(Mm(x), Mm(y)), false)).collect(), is_closed: false });
    }

    fn text_c(&self, x: f32, y: f32, size: f32, bold: bool, s: &str, color: u32) {
        self.layer.set_fill_color(rgb(color));
        self.layer.use_text(s, size, Mm(x), Mm(y), if bold { &self.bold } else { &self.reg });
    }

    fn h2(&mut self, s: &str) {
        self.need(14.0);
        self.y -= 4.0;
        self.text_c(12.0, self.y, 11.0, true, s, 0x17181A);
        self.y -= 2.5;
        self.line(&[(12.0, self.y), (198.0, self.y)], 0xD8D1C2, 0.6);
        self.y -= 5.5;
    }

    fn para(&mut self, s: &str) {
        self.para_sized(s, 8.5, 105, 0x3A3F47, false);
    }

    fn para_sized(&mut self, s: &str, size: f32, maxc: usize, color: u32, bold: bool) {
        let step = size * 0.52;
        let mut line = String::new();
        for w in s.split(' ') {
            if line.chars().count() + w.chars().count() > maxc {
                self.need(5.0);
                self.text_c(12.0, self.y, size, bold, &line, color);
                self.y -= step;
                line.clear();
            }
            if !line.is_empty() {
                line.push(' ');
            }
            line.push_str(w);
        }
        if !line.is_empty() {
            self.need(5.0);
            self.text_c(12.0, self.y, size, bold, &line, color);
            self.y -= step;
        }
        self.y -= 1.5;
    }

    /// Numbered claims, each tagged with how it is known and which references back it.
    fn items(&mut self, list: &[Item]) {
        for it in list {
            let refs = if it.refs.is_empty() { String::new() } else { format!(" · {}", it.refs.join(", ")) };
            self.para(&format!("{} [{}{}] {}", it.id, it.tag, refs, it.text));
        }
    }

    fn promises(&mut self, rows: &[Row]) {
        for r in rows {
            let (label, color) = match r.status {
                "ok" => ("karşılandı", 0x1B8F5A),
                "tradeoff" => ("karşılandı, bedeli var", 0xB7791F),
                "partial" => ("kısmen", 0xB7791F),
                "unmeasured" => ("ÖLÇÜLEMEDİ", 0xC0392B),
                "pending" => ("ölçülmedi", 0x6B6F76),
                _ => ("karşılanmadı", 0xC0392B),
            };
            self.need(16.0);
            self.text_c(12.0, self.y, 8.5, true, &format!("{} · {} · {}", r.id, label, r.tag), color);
            self.y -= 4.4;
            self.para_sized(r.promise, 8.5, 105, 0x17181A, true);
            self.para(&format!("Kanıt: {}", r.evidence));
        }
    }

    fn verdict(&mut self, v: &sources::Verdict) {
        let color = match v.level {
            "supported" => 0x1B8F5A,
            "partial" | "pending" => 0xB7791F,
            _ => 0xC0392B,
        };
        self.need(24.0);
        self.rect(12.0, self.y - 1.0, 1.6, 5.0, color);
        self.text_c(16.0, self.y, 9.5, true, "Araştırma sorusunun cevabı (şu anki kanıta göre)", color);
        self.y -= 5.5;
        self.para_sized(&v.text, 9.0, 100, 0x17181A, true);
    }

    fn emission_table(&mut self, pr: &Project) {
        let rows: Vec<Vec<String>> = pr
            .emission
            .iter()
            .map(|e| {
                vec![
                    e.source.to_string(),
                    tr(e.operating_g, 1),
                    e.range.map(|(a, b)| format!("{}–{}", tr(a, 0), tr(b, 0))).unwrap_or_else(|| "—".into()),
                    e.lifecycle_g.map(|g| tr(g, 0)).unwrap_or_else(|| "—".into()),
                    e.refs.join(", "),
                ]
            })
            .collect();
        self.table(&[("Kaynak", 62.0), ("İşletme g/kWh", 30.0), ("Aralık", 26.0), ("Yaşam döngüsü*", 38.0), ("Kaynakça", 30.0)], &rows);
        for e in &pr.emission {
            self.para_sized(&format!("• {}: {}", e.source, e.basis), 7.4, 125, 0x6B6F76, false);
        }
        self.para_sized("* Yaşam döngüsü medyanı bilgi içindir; toplamlara girmez.", 7.4, 125, 0x6B6F76, false);
        self.para(&pr.emission_note);
    }

    fn references(&mut self, ids: &[&str]) {
        self.h2("Kaynakça");
        for id in ids {
            if let Some(r) = sources::reference(id) {
                self.need(26.0);
                self.para_sized(&format!("[{}] {}", r.id, r.cite), 8.0, 112, 0x17181A, true);
                self.para_sized(&format!("Kullanım: {}", r.used), 7.6, 118, 0x3A3F47, false);
                self.para_sized(&format!("Doğrulama: {}", r.checked), 7.6, 118, 0x6B6F76, false);
                self.para_sized(r.url, 7.0, 135, 0x2B6CB0, false);
            }
        }
    }

    fn kpis(&mut self, items: &[(&str, String)]) {
        self.need(18.0);
        let w = 186.0 / items.len() as f32;
        for (i, (k, v)) in items.iter().enumerate() {
            let x = 12.0 + i as f32 * w;
            self.rect(x, self.y - 13.0, w - 2.0, 15.0, 0xF4F2EC);
            self.text_c(x + 2.5, self.y - 2.5, 7.0, false, k, 0x6B6F76);
            self.text_c(x + 2.5, self.y - 9.5, 11.0, true, v, 0x17181A);
        }
        self.y -= 19.0;
    }

    fn table(&mut self, cols: &[(&str, f32)], rows: &[Vec<String>]) {
        self.need(10.0);
        let mut x = 12.0;
        self.rect(12.0, self.y - 1.8, 186.0, 6.0, 0x0E1217);
        for (c, w) in cols {
            self.text_c(x + 1.5, self.y, 7.2, true, c, 0xFFFFFF);
            x += w;
        }
        self.y -= 6.2;
        for (ri, r) in rows.iter().enumerate() {
            self.need(5.5);
            if ri % 2 == 1 {
                self.rect(12.0, self.y - 1.6, 186.0, 5.0, 0xF7F5F0);
            }
            let mut x = 12.0;
            for (ci, (_, w)) in cols.iter().enumerate() {
                self.text_c(x + 1.5, self.y, 7.4, ci == 0, r.get(ci).map(|s| s.as_str()).unwrap_or(""), 0x17181A);
                x += w;
            }
            self.y -= 5.0;
        }
        self.y -= 3.0;
    }

    fn chart(&mut self, title: &str, series: &[(&str, u32, Vec<f64>)], xs: &[f64], unit: &str) {
        let h = 48.0;
        self.need(h + 14.0);
        let (x0, y0, w) = (22.0f32, self.y - h, 172.0f32);
        self.text_c(12.0, self.y, 8.5, true, title, 0x17181A);
        let ymax = series.iter().flat_map(|s| s.2.iter()).cloned().fold(1.0, f64::max) * 1.1;
        let xmin = xs.first().cloned().unwrap_or(0.0);
        let xmax = xs.last().cloned().unwrap_or(1.0).max(xmin + 1.0);
        for g in 0..=4 {
            let yy = y0 + (h - 6.0) * g as f32 / 4.0;
            self.line(&[(x0, yy), (x0 + w, yy)], 0xE7E3DA, 0.3);
            self.text_c(12.0, yy - 1.0, 6.5, false, &tr(ymax * g as f64 / 4.0, 0), 0x8B98A5);
        }
        for hh in [0.0, 6.0, 12.0, 18.0, 24.0] {
            if hh >= xmin && hh <= xmax {
                let xx = x0 + ((hh - xmin) / (xmax - xmin)) as f32 * w;
                self.text_c(xx - 3.0, y0 - 4.5, 6.5, false, &format!("{:02}:00", hh as u32), 0x8B98A5);
            }
        }
        for (li, (name, color, ys)) in series.iter().enumerate() {
            let pts: Vec<(f32, f32)> = xs
                .iter()
                .zip(ys)
                .map(|(x, y)| (x0 + ((x - xmin) / (xmax - xmin)) as f32 * w, y0 + ((y / ymax) as f32) * (h - 6.0)))
                .collect();
            self.line(&pts, *color, 1.1);
            let lx = 70.0 + li as f32 * 30.0;
            self.rect(lx, self.y + 0.2, 3.0, 2.0, *color);
            self.text_c(lx + 4.5, self.y, 7.0, false, name, 0x3A3F47);
        }
        self.text_c(x0 + w - 6.0, self.y, 7.0, false, unit, 0x8B98A5);
        self.y = y0 - 9.0;
    }

    fn finish(mut self) -> Result<Vec<u8>, String> {
        self.footer();
        self.doc.save_to_bytes().map_err(|e| e.to_string())
    }
}

fn day_start(s: &Sim) -> f64 {
    (s.day - gc_core::sim::START_DOY) as f64 * 86400.0
}

pub fn build(s: &Sim, kind: &str, exp: Option<&ExperimentResult>) -> Result<Vec<u8>, String> {
    let stamp = format!("{} {} (simüle saat) · senaryo: {}", date_label(s.day), clock(s.hour()), s.scenarios[s.scenario].name);
    match kind {
        "gunluk" => daily(s, &stamp),
        "konsensus" => consensus(s, &stamp, exp),
        "ozet" => summary(s, &stamp, exp),
        k if k.starts_with("ev-") => home(s, &stamp, &k[3..]),
        _ => Err("rapor türü: gunluk, konsensus, ozet, ev-E07".into()),
    }
}

fn daily(s: &Sim, stamp: &str) -> Result<Vec<u8>, String> {
    let mut p = Pdf::new("Günlük şebeke özeti", &format!("Çamlık Mikro Şebekesi · {stamp}"))?;
    let d = &s.day_totals;
    let prod = d.rooftop_kwh + d.ges_kwh + d.res_kwh;
    p.h2("Çamlık · bugün (00:00'dan şu ana)");
    p.kpis(&[
        ("Toplam üretim", format!("{} kWh", tr(prod, 1))),
        ("Toplam tüketim", format!("{} kWh", tr(d.load_kwh, 1))),
        ("Paylaşım", format!("{} kWh", tr(d.shared_kwh, 1))),
        ("Şebekeden alınan", format!("{} kWh", tr(d.import_kwh, 1))),
        ("Şebekeye verilen", format!("{} kWh", tr(d.export_kwh, 1))),
    ]);
    p.para(&format!(
        "Üretimin kaynağı: çatı GES {} kWh, GES-1 ({} kWp) {} kWh, RES-1 ({} kW) {} kWh. Elektrikli araç şarjı {} kWh. Hat ve trafo kayıpları {} kWh. Topluluk bataryası şu an %{} ({} kWh kapasite).",
        tr(d.rooftop_kwh, 1),
        GES_KWP,
        tr(d.ges_kwh, 1),
        RES_KW,
        tr(d.res_kwh, 1),
        tr(d.ev_kwh, 1),
        tr(d.loss_kwh, 1),
        tr(s.cbat_kwh / CBAT_KWH * 100.0, 0),
        CBAT_KWH
    ));
    let c = &s.city;
    let cd = &c.day;
    let pr = sources::project(s, None);
    p.h2("Şehir ve CO₂ (bugün) · bölge: AB (EU-27)");
    p.kpis(&[
        ("Şehir tüketimi", format!("{} MWh", tr(cd.load_kwh / 1000.0, 1))),
        ("Yenilenebilir", format!("{} MWh", tr((cd.rooftop_kwh + cd.ges2_kwh + cd.res2_kwh) / 1000.0, 1))),
        ("Doğalgaz (DGKÇS-1)", format!("{} MWh", tr(cd.plant_kwh / 1000.0, 1))),
        ("CO₂ salımı", format!("{} t", tr(cd.co2_kg / 1000.0, 1))),
        ("Önlenen CO₂ (alt–üst)", format!("{}–{} t", tr(cd.co2_avoided_avg_kg / 1000.0, 1), tr(cd.co2_avoided_kg / 1000.0, 1))),
    ]);
    p.para(&format!(
        "{} bina (apartman, plaza, AVM, okul, cami, OSB fabrikaları) toplu yük profiliyle simüle edilir. Yenilenebilir: GES-2 {} MWh, RES-2 {} MWh, çatılar {} MWh. Ulusal şebekeden alınan {} MWh, verilen {} MWh.",
        c.buildings.len(),
        tr(cd.ges2_kwh / 1000.0, 1),
        tr(cd.res2_kwh / 1000.0, 1),
        tr(cd.rooftop_kwh / 1000.0, 1),
        tr(cd.import_kwh / 1000.0, 1),
        tr(cd.export_kwh / 1000.0, 1),
    ));
    p.para(&format!(
        "Salım = DGKÇS-1 üretimi × {} kg/kWh + şebekeden alınan × {} kg/kWh. Katsayılar varsayım değildir; aşağıdaki kaynaklardan alınmış ve AB (EU-27) bölgesine göre uyarlanmıştır.",
        tr(gc_core::city::EF_GAS, 3),
        tr(gc_core::city::EF_GRID, 3)
    ));
    p.emission_table(&pr);
    p.h2("Çamlık mikro şebekesi");
    let ds = day_start(s);
    let hs: Vec<_> = s.history.iter().filter(|x| x.t_abs >= ds).collect();
    if hs.len() > 2 {
        let xs: Vec<f64> = hs.iter().map(|x| x.h).collect();
        p.chart(
            "Üretim ve tüketim (5 dk örnek)",
            &[
                ("Çatı GES", 0xF2A516, hs.iter().map(|x| x.rooftop_kw).collect()),
                ("GES-1", 0xC47F00, hs.iter().map(|x| x.ges_kw).collect()),
                ("RES-1", 0xA78BFA, hs.iter().map(|x| x.res_kw).collect()),
                ("Tüketim", 0x17181A, hs.iter().map(|x| x.load_kw).collect()),
            ],
            &xs,
            "kW",
        );
    }
    p.h2("Evler");
    let rows: Vec<Vec<String>> = s
        .homes
        .iter()
        .zip(&s.st)
        .map(|(h, st)| {
            let t = &st.today;
            let selfp = if t.pv_kwh > 0.01 { format!("%{}", tr(t.self_kwh / t.pv_kwh * 100.0, 0)) } else { "—".into() };
            vec![
                h.id.clone(),
                if h.pv_kwp > 0.0 { format!("{} kWp", tr(h.pv_kwp, 1)) } else { "yok".into() },
                if h.battery_kwh > 0.0 { format!("{} kWh", tr(h.battery_kwh, 0)) } else { "—".into() },
                h.ev.as_ref().map(|e| e.model.split(' ').take(2).collect::<Vec<_>>().join(" ")).unwrap_or("—".into()),
                tr(t.pv_kwh, 1),
                tr(t.load_kwh, 1),
                tr(t.shared_out_kwh, 2),
                tr(t.shared_in_kwh, 2),
                tr(t.import_kwh, 1),
                selfp,
            ]
        })
        .collect();
    p.table(
        &[("Ev", 12.0), ("Çatı GES", 20.0), ("Batarya", 17.0), ("Araç", 28.0), ("Üretim", 17.0), ("Tüketim", 18.0), ("Verdi", 17.0), ("Aldı", 17.0), ("Şebeke", 18.0), ("Öz tük.", 22.0)],
        &rows,
    );
    p.para("Üretim, tüketim ve şebeke sütunları kWh'tir. Verdi/Aldı: evler arası ve tesislerden gelen paylaşım (teslim edilen enerji).");
    // paired counterfactual: the same day with community sharing off
    let sh = gc_core::counterfactual::sharing_impact(s.seed, s.scenarios[s.scenario].id);
    p.h2("Paylaşımın etkisi (eşleşmiş karşı-senaryo)");
    p.para(&format!(
        "Aynı tohum, hava ({}), evler, cihazlar ve seferler; tek fark topluluk paylaşımının kapalı olması (komşuya aktarım ve topluluk bataryası yok, herkes yalnızca şebekeyle alışveriş eder). \
         Bir simüle gün. Üretim ve yük iki kolda aynıdır.",
        sh.scenario_name
    ));
    let delta = |a: f64, b: f64| format!("{:+}%", ((b / a.max(1e-9) - 1.0) * 100.0).round() as i64);
    p.table(
        &[("Gün boyunca", 60.0), ("Paylaşımsız", 40.0), ("Paylaşımlı", 40.0), ("Fark", 30.0)],
        &[
            vec!["Şebekeden alınan (kWh)".into(), tr(sh.without.import_kwh, 0), tr(sh.with.import_kwh, 0), delta(sh.without.import_kwh, sh.with.import_kwh)],
            vec!["Şebekeye verilen (kWh)".into(), tr(sh.without.export_kwh, 0), tr(sh.with.export_kwh, 0), delta(sh.without.export_kwh, sh.with.export_kwh)],
            vec!["Topluluk içi teslim (kWh)".into(), tr(sh.without.shared_kwh, 0), tr(sh.with.shared_kwh, 0), "—".into()],
            vec!["Kendine yeterlilik".into(), format!("%{}", tr(sh.without.self_sufficiency_pct, 0)), format!("%{}", tr(sh.with.self_sufficiency_pct, 0)), "—".into()],
            vec!["Hat ve trafo kaybı (kWh)".into(), tr(sh.without.loss_kwh, 1), tr(sh.with.loss_kwh, 1), delta(sh.without.loss_kwh, sh.with.loss_kwh)],
            vec!["Zirve şebekeden çekiş (kW)".into(), tr(sh.without.peak_import_kw, 0), tr(sh.with.peak_import_kw, 0), delta(sh.without.peak_import_kw, sh.with.peak_import_kw)],
        ],
    );
    p.para(&format!(
        "CO₂ ({} g/kWh): alınmayan ithalat sayılırsa {} kg önlenmiş görünür (platformun sayma biçimi); net görünümde (ithalat − ihracat, bataryada kalan enerji düzeltilmiş) fark {} kg. Üretim ve yük aynı olduğundan net fark yalnızca kayıplardır ve paylaşım \
         kayıpları artırır; yani paylaşımın değeri enerji tasarrufu değil, şebeke ile alışverişi ve zirve çekişi azaltmaktır.",
        tr(sh.grid_factor_g_per_kwh, 1),
        tr(sh.co2_imports_avoided_kg, 0),
        tr(sh.co2_net_kg, 1)
    ));
    // the same two days in lira under the Turkish residential rules (monthly netting, EPDK April 2026 table)
    let mn = &sh.money;
    let kr = |v: f64| tr(v / 100.0, 2);
    p.h2("Ev kazancı (Türkiye mesken kuralları, model)");
    p.para(&format!(
        "Türkiye'de bir hane elektriğini komşusuna satamaz: ikili anlaşma yapılamaz, üretim yalnız aynı kişiye ait tesiste tüketilir. Meskende mahsuplaşma aylıktır, gün içi saat faturaya yazmaz. \
         Bir kWh çatıdan kendi tüketimini karşılarsa {} TL (düşük kademe) ya da {} TL (yüksek kademe) değerindedir; ay sonunda net fazla olarak şebekeye satılırsa {} TL (vergiler hariç, EPDK 4 Nisan 2026 tablosu, ikincil kaynak).",
        kr(mn.tariff.low_kr()),
        kr(mn.tariff.high_kr()),
        kr(mn.tariff.surplus_kr())
    ));
    p.table(
        &[("20 evin toplam faturası, 30 gün (TL)", 90.0), ("TL", 40.0)],
        &[
            vec!["GES, batarya ve paylaşım yokken".into(), tr(mn.base_tl, 0)],
            vec!["Kendi sistemleriyle (bugünkü hukuk)".into(), tr(mn.own_tl, 0)],
            vec!["   bunun tasarrufu: çatıdan alınmayan fatura".into(), tr(mn.avoided_tl, 0)],
            vec!["   bunun tasarrufu: net fazlanın satış geliri".into(), tr(mn.surplus_tl, 0)],
            vec!["Yasal havuzla (ortak sayaç ya da kooperatif; varsayım)".into(), tr(mn.shared_tl, 0)],
        ],
    );
    p.para("Bir simüle gün (Kasım) 30 gün tekrarlanmıştır; yaz ayları çok farklıdır. Simüle evler Türkiye ortalamasından büyük yüklüdür: mutlak TL değil oranlar anlamlıdır. Havuzun içindeki iç fiyat kanunla belirlenmez, varsayımdır ve toplamı değiştirmez. Vergiler eklenmedi. Fatura değildir, hukuki görüş değildir.");
    p.h2("Trafo ve kayıt defteri");
    let (ok, bad) = s.ledger.verify();
    let tr_kva = (s.import_kw - s.export_kw).abs() / 0.95;
    p.para(&format!(
        "TR-1 {} kVA, anlık {} kVA (%{} yük), akış: {}. Kayıt defteri {} blok, {} tahsis; hash zinciri {}.",
        TR_KVA,
        tr(tr_kva, 1),
        tr(tr_kva / TR_KVA * 100.0, 0),
        if s.export_kw > s.import_kw { "dağıtım şebekesine veriliyor" } else { "şebekeden alınıyor" },
        s.ledger.blocks.len(),
        s.ledger.next_tx,
        if ok { "doğrulandı".to_string() } else { format!("{:?}. blokta bozuk", bad) }
    ));
    p.references(&["K1", "K2", "K3", "K4", "K14", "K15"]);
    p.finish()
}

fn consensus(s: &Sim, stamp: &str, exp: Option<&ExperimentResult>) -> Result<Vec<u8>, String> {
    let mut p = Pdf::new("Konsensüs deney raporu", stamp)?;
    let (n, m, k) = (s.pool.cfg.n, s.pool.m, s.pool.k);
    let pr = sources::project(s, exp);
    p.h2("Araştırma sorusu");
    p.para(pr.question);
    p.verdict(&pr.verdict);
    p.h2("Vaat ve kanıt");
    p.para("Her vaat için durum ve nasıl bilindiği (ölçüldü / hesaplandı / model) yazılıdır. Ölçülemeyen bir şey tahmin edilerek doldurulmaz.");
    p.promises(&pr.promise);
    p.h2("Yöntem");
    p.para(&format!(
        "Referans: her blokta {n} doğrulayıcının tamamının oy verdiği PBFT tarzı BFT. GreenConsensus: blok hash'inden deterministik seçilen k kişilik komite. \
         Her doğrulayıcı eşit stake (1 birim) taşır; seçilme ve güvenlik ağırlığı yalnızca stake'ten gelir. Enerji yalnızca komiteye seçilmiş üyeler arasında \
         lider görevini belirler (güneş fazlası en yüksek evdeki düğüm lider olur)."
    ));
    p.para(&format!(
        "Komite boyutu hedef riskten hesaplanır: N={n}, saldırgan={m}, hedef risk ≤ {:e}. Komitede en az ⌈k/3⌉ saldırgan çıkma olasılığı hipergeometrik dağılımla \
         tam hesaplanır, varsayılmaz. Seçilen k = {k}, risk = {:.3e}.",
        s.pool.cfg.target_risk,
        p_fail(n, m, k)
    ));
    p.h2("Komite boyutu, risk ve mesaj sayısı");
    let mut ks: Vec<usize> = [10, 20, 30, 40, 50, k, 70, 85, n].into_iter().filter(|&x| x <= n).collect();
    ks.sort_unstable();
    ks.dedup();
    let pbft_msgs = ((n - 1) + 2 * (n - m) * (n - 1)) as f64;
    let rows: Vec<Vec<String>> = ks
        .iter()
        .map(|&kk| {
            let h = kk - (m * kk / n);
            let msgs = (kk - 1) + 2 * h * (kk - 1) + (n - kk);
            vec![
                format!("k = {kk}{}", if kk == k { " (seçilen)" } else { "" }),
                format!("{:.2e}", p_fail(n, m, kk)),
                msgs.to_string(),
                format!("%{}", tr((1.0 - msgs as f64 / pbft_msgs) * 100.0, 0)),
            ]
        })
        .collect();
    p.table(&[("Komite", 46.0), ("Başarısızlık olasılığı", 50.0), ("Mesaj / blok (model)", 50.0), ("PBFT'ye göre azalma", 40.0)], &rows);
    // security tables (exact; the Monte Carlo tables are in the console)
    let sec = gc_core::security::analyse(&s.pool.cfg, s.seed, false);
    p.h2("Güvenlik taraması: tasarım varsayımı ve gerçek saldırgan");
    p.para(&format!(
        "Komite, saldırganın en çok verilen payda olacağı varsayımıyla boyutlanır. Gerçek saldırgan daha güçlüyse komitenin ele geçirilme olasılığı (en az ⌈k/3⌉ saldırgan) artar; \
         PBFT ise saldırgan %33'ten azsa güvenlidir. Hedef risk ≤ {:e}. Hipergeometrik, hesaplandı.",
        sec.target_risk
    ));
    let cols: Vec<String> = sec.matrix[0].cells.iter().map(|c| format!("gerçek %{}", tr(c.actual_pct, 0))).collect();
    let rows: Vec<Vec<String>> = sec
        .matrix
        .iter()
        .map(|r| {
            let mut v = vec![format!("≤ %{} (k = {})", tr(r.design_pct, 0), r.k)];
            v.extend(r.cells.iter().map(|c| if c.risk == 0.0 { "0".to_string() } else { format!("{:.1e}", c.risk) }));
            v
        })
        .collect();
    let mut head: Vec<(&str, f32)> = vec![("Tasarım varsayımı", 46.0)];
    head.extend(cols.iter().map(|c| (c.as_str(), 25.0)));
    p.table(&head, &rows);
    p.h2("Saldırgan davranışı ve lider kuralı");
    p.para(&format!(
        "Önceki modelde yalnız sessiz düğüm vardı. Geçersiz imza ve çifte oy (iki çelişkili imzalı oy) dürüst düğümlere boşa doğrulama yaptırır. Lider çökerse görünüm değişikliği gerekir \
         (zaman aşımı {} ms). Enerji farkındalıklı kural lideri herkese açık güneş fazlası sayılarından seçer: saldırgan beyanını en büyük yaparsa her blokta ilk o seçilir ve komitedeki her \
         saldırgan bir görünüm değişikliği harcatır; hash-rastgele sırada beklenen değer yalnızca b/(h+1). Maliyetler sayılır, zamanlanmaz.",
        tr(sec.timeout_ms, 0)
    ));
    let rows: Vec<Vec<String>> = sec
        .behaviours
        .iter()
        .filter(|b| b.mode.starts_with("Green") && b.behaviour != "Saldırgan yok (temiz)")
        .map(|b| {
            vec![
                b.behaviour.to_string(),
                format!("%{}", tr(b.finalized_pct, 1)),
                tr(b.e_verifications, 0),
                tr(b.wasted_verifications, 0),
                tr(b.e_view_changes_random, 2),
                b.e_view_changes_spoofed.map(|v| tr(v, 1)).unwrap_or_else(|| "—".into()),
            ]
        })
        .collect();
    p.table(&[("Davranış (Green komitesi)", 56.0), ("Blok onayı", 26.0), ("Doğrulama/blok", 32.0), ("Boşa doğrulama", 30.0), ("Görünüm değ. (rastgele)", 30.0), ("(sahte beyan)", 24.0)], &rows);
    p.h2("Ölçülen deney");
    match exp {
        None => p.para("Deney henüz çalıştırılmadı. Konsensüs ekranındaki 'Deneyi çalıştır' düğmesi aynı iş yükünü iki yöntemde Ed25519 imzalarıyla çalıştırır."),
        Some(e) => {
            let fmt_e = |v: Option<f64>| v.map(|x| format!("{} J", tr(x, 3))).unwrap_or_else(|| "ölçülemedi".into());
            let rows = vec![
                vec!["Blok başına mesaj".into(), tr(e.pbft.messages_per_block, 0), tr(e.green.messages_per_block, 0)],
                vec!["İmza doğrulama / blok".into(), tr(e.pbft.verifications_per_block, 0), tr(e.green.verifications_per_block, 0)],
                vec!["CPU süresi / blok".into(), format!("{} ms", tr(e.pbft.cpu_ms_per_block, 1)), format!("{} ms", tr(e.green.cpu_ms_per_block, 1))],
                vec!["Finalite gecikmesi (ort.)".into(), format!("{} ms", tr(e.pbft.latency_ms_mean, 0)), format!("{} ms", tr(e.green.latency_ms_mean, 0))],
                vec!["Finalite gecikmesi (p95)".into(), format!("{} ms", tr(e.pbft.latency_ms_p95, 0)), format!("{} ms", tr(e.green.latency_ms_p95, 0))],
                vec!["Onaylanan blok".into(), format!("%{}", tr(e.pbft.finalized_pct, 0)), format!("%{}", tr(e.green.finalized_pct, 0))],
                vec!["CPU paket enerjisi / blok (RAPL)".into(), fmt_e(e.pbft.energy_j_per_block), fmt_e(e.green.energy_j_per_block)],
                vec!["Boşta tüketim düşülmüş".into(), fmt_e(e.pbft.energy_net_j_per_block), fmt_e(e.green.energy_net_j_per_block)],
            ];
            let c1 = format!("PBFT (n={})", e.n);
            let c2 = format!("GreenConsensus (k={})", e.k);
            p.table(&[("Metrik", 70.0), (&c1, 58.0), (&c2, 58.0)], &rows);
            let l = &e.leader;
            p.h2("Enerji farkındalıklı lider seçimi (ablasyon)");
            p.para(&format!(
                "Aynı komiteler üzerinde iki lider kuralı yan yana: enerji farkındalıklı (güneş fazlası en yüksek evdeki dürüst üye) ve hash'ten rastgele dürüst üye. \
                 {} blok, bir simüle gün boyunca eşit aralıklı. Her iki kural da yalnızca komite içinden seçer; güvenlik aynıdır."
                , l.blocks
            ));
            let pc = |v: Option<f64>| v.map(|x| format!("%{}", tr(x, 0))).unwrap_or_else(|| "—".into());
            p.table(
                &[("Ölçü", 92.0), ("Enerji farkındalıklı", 50.0), ("Rastgele", 40.0)],
                &[
                    vec!["Lider güneş fazlası olan evde (tüm bloklar)".into(), format!("%{}", tr(l.aware_on_surplus_pct, 1)), format!("%{}", tr(l.random_on_surplus_pct, 1))],
                    vec!["Lider güneş fazlası olan evde (yalnız fazla olan bloklar)".into(), pc(l.aware_on_surplus_day_pct), pc(l.random_on_surplus_day_pct)],
                ],
            );
            p.para(&format!(
                "Lider görevi: öneriyi imzalamak ve onay sertifikasını toplayıp imzalamak (≈ {} µs; imza {} µs, sertifika özeti {} µs, bu cihazda ölçüldü). Bu, Green bloğunun toplam CPU işinin %{}'idir. \
                 Kuralın güneş fazlasına kaydırabildiği iş toplamın {} yüzde puanıdır: enerji farkındalıklı lider seçimi toplam enerjiyi azaltmaz, azalmanın tamamı komite boyutundan gelir.",
                tr(l.leader_duty_us, 0),
                tr(l.unit.sign_us, 0),
                tr(l.unit.hash_us, 1),
                tr(l.leader_share_pct, 3),
                tr(l.work_shift_pp, 4)
            ));
            let b = &e.baselines;
            let l = &b.linear;
            p.h2("Daha adil referanslar: sertifika doğrulaması ve doğrusal BFT");
            p.para(
                "PBFT referansı mesajı n² ile büyür; bu yüzden her küçük komite ona karşı kazanır. İki düzeltme: (1) komite dışındaki düğümler bloğu kabul etmeden önce onay sertifikasını (q Ed25519 imzası) \
                 doğrular, bu iş ana tabloda yoktu; (2) lider üzerinden oy toplayan doğrusal bir BFT (HotStuff tarzı, 3 aşama, gerçek Ed25519, dürüst lider) referans olarak eklendi."
            );
            let red = |a: f64, x: f64| format!("{}%{}", if x <= a { "−" } else { "+" }, tr(((1.0 - x / a) * 100.0).abs(), 0));
            p.table(
                &[("Blok başına", 50.0), ("PBFT", 34.0), ("Green (komite içi)", 38.0), ("Green + sertifika", 38.0), ("Doğrusal BFT", 34.0)],
                &[
                    vec!["Mesaj".into(), tr(e.pbft.messages_per_block, 0), tr(e.green.messages_per_block, 0), tr(e.green.messages_per_block, 0), tr(l.messages_per_block, 0)],
                    vec!["İmza doğrulama".into(), tr(e.pbft.verifications_per_block, 0), tr(e.green.verifications_per_block, 0), tr(b.green_with_cert_verifications_per_block, 0), tr(l.verifications_per_block, 0)],
                    vec![
                        "CPU süresi (ms)".into(),
                        tr(e.pbft.cpu_ms_per_block, 1),
                        format!("{} ({})", tr(e.green.cpu_ms_per_block, 1), red(e.pbft.cpu_ms_per_block, e.green.cpu_ms_per_block)),
                        format!("{} ({})", tr(b.green_with_cert_cpu_ms_per_block, 1), red(e.pbft.cpu_ms_per_block, b.green_with_cert_cpu_ms_per_block)),
                        format!("{} ({})", tr(l.cpu_ms_per_block, 1), red(e.pbft.cpu_ms_per_block, l.cpu_ms_per_block)),
                    ],
                    vec!["Gecikme (ort., ms)".into(), tr(e.pbft.latency_ms_mean, 0), tr(e.green.latency_ms_mean, 0), tr(e.green.latency_ms_mean, 0), tr(l.latency_ms_mean, 0)],
                ],
            );
            let rows: Vec<Vec<String>> = b
                .aggregate
                .iter()
                .map(|a| vec![format!("{}× Ed25519", tr(a.units, 0)), tr(a.verification_units, 0), format!("{:+}%", a.vs_green_pct.round() as i64), format!("{:+}%", a.vs_pbft_pct.round() as i64), format!("%{}", tr(a.leader_share_pct, 2))])
                .collect();
            p.para("Toplu imza (BLS) modeli: pairing maliyeti ölçülmedi, Ed25519'un 10–30 katı bir VARSAYIMDIR. Sonuç bu faktöre bağlıdır.");
            p.table(&[("Toplu doğrulama maliyeti", 52.0), ("Doğrulama (Ed25519 eşdeğeri)", 52.0), ("Green'e göre", 30.0), ("PBFT'ye göre", 30.0), ("Lider payı", 24.0)], &rows);
            p.para(&format!(
                "Sonuç: sertifika doğrulaması dahil Green CPU azalması {}; mesajda doğrusal protokol Green'den ≈ {} kat azdır. Green'in avantajı klasik PBFT referansına göredir; \
                 komite fikri doğrusal bir protokolle birleştirilebilir (ölçülmedi).",
                b.green_with_cert_reduction_pct.as_ref().map(|c| format!("−%{} ± {}", tr(c.mean, 1), tr(c.ci95, 1))).unwrap_or_else(|| "ölçülemedi".into()),
                tr(e.green.messages_per_block / l.messages_per_block.max(1.0), 0)
            ));
            p.para(&format!(
                "{} blok, blok başına {} işlem, imza: {}. RAPL: {}{}. {}",
                e.blocks,
                e.txs_per_block,
                e.signature,
                if e.rapl.readable { "okundu" } else { "okunamadı (izin yok); enerji satırları boş" },
                e.idle_w.map(|w| format!(", boşta {} W", tr(w, 2))).unwrap_or_default(),
                e.note
            ));
        }
    }
    if let Some(e) = exp {
        let sa = gc_core::scale::scale_analysis(e, crate::ops::community_kwh_day(s), s.homes.len());
        p.h2("Ölçek: konsensüsün enerjisi yönettiği enerjinin neresinde?");
        p.para(&format!(
            "Deneyde ölçülen CPU süresinden (bir doğrulama ≈ {} µs) ve kapalı formülden başka havuz boyutlarına ve blok hızlarına ölçeklendi. Enerji = CPU saniyesi × VARSAYILAN çekirdek gücü ({} W düşük güçlü ağ geçidi, {} W dizüstü sınıfı); RAPL olmadığı için güç ölçülmedi. Ağ, bellek ve radyo enerjisi dahil değil. \
             Yönetilen enerji = simüle topluluğun günlük tüketimi, ev sayısına orantılı.",
            tr(sa.unit_us, 0),
            tr(sa.active_w[0], 0),
            tr(sa.active_w[1], 0)
        ));
        let rows: Vec<Vec<String>> = sa
            .rows
            .iter()
            .map(|r| {
                vec![
                    r.label.clone(),
                    format!("{}", r.k),
                    format!("{} kWh", tr(r.managed_kwh_day, 0)),
                    format!("{}–{} Wh", tr(r.pbft_wh_day[0], 2), tr(r.pbft_wh_day[1], 2)),
                    format!("{}–{} Wh", tr(r.green_wh_day[0], 2), tr(r.green_wh_day[1], 2)),
                    format!("%{}–{}", tr(r.saving_vs_idle_pct[0], 3), tr(r.saving_vs_idle_pct[1], 3)),
                    format!("%{} / %{}", tr(r.pbft_busy_pct, 2), tr(r.green_busy_pct, 3)),
                ]
            })
            .collect();
        p.table(&[("Durum", 50.0), ("k", 10.0), ("Yönetilen / gün", 28.0), ("PBFT / gün", 30.0), ("Green / gün", 28.0), ("Tasarruf ÷ boşta çekiş", 28.0), ("Çekirdek meşguliyeti (PBFT / Green)", 34.0)], &rows);
        let d = &sa.rows[0];
        let big = sa.rows.last().unwrap();
        p.para(&format!(
            "Sonuç: bu demonun boyutunda ({} doğrulayıcı, 15 dk blok) konsensüsün aktif CPU enerjisi yönettiği enerjinin milyonda {}–{}'sı kadardır ve cihazların boşta çekişinin yanında yok sayılır (tasarruf boşta çekişin %{}–{}'ı). Komitenin tasarrufu ancak çok büyük havuz ve yüksek blok hızında görünür olur: {} doğrulayıcı ve saniyede bir blokta PBFT her doğrulayıcının bir çekirdeğinin %{}'ini ister, komite %{}'ini. \
             Yani konsensüs tasarrufu bu ürünün değer önerisi değildir; değer enerji yönetiminin kendisi ve denetlenebilir kayıttır. Büyük ölçek satırları ölçülmedi, kapalı formülden ölçeklendi.",
            d.n,
            tr(d.pbft_ppm_of_managed[0], 2),
            tr(d.pbft_ppm_of_managed[1], 2),
            tr(d.saving_vs_idle_pct[0], 4),
            tr(d.saving_vs_idle_pct[1], 4),
            big.n,
            tr(big.pbft_busy_pct, 0),
            tr(big.green_busy_pct, 2)
        ));
    }
    let st = rapl::status();
    if !st.readable {
        p.para(&format!("RAPL ölçümünü açmak için: {} (yeniden başlatınca sıfırlanır).", st.hint));
    }
    p.h2("Sınırlar");
    p.items(&pr.limits);
    p.references(&["K5", "K6", "K7", "K8", "K9", "K10"]);
    p.finish()
}

/// Project statement, evidence table and the full reference list on one document.
fn summary(s: &Sim, stamp: &str, exp: Option<&ExperimentResult>) -> Result<Vec<u8>, String> {
    let mut p = Pdf::new("Proje özeti ve kaynakça", stamp)?;
    let pr = sources::project(s, exp);
    p.h2("Araştırma sorusu");
    p.para(pr.question);
    p.verdict(&pr.verdict);
    p.h2("Problem");
    p.items(&pr.problem);
    p.h2("Çözüm");
    p.items(&pr.solution);
    p.h2("Vaat ve kanıt");
    p.para("Her satırda vaat, durumu ve nasıl bilindiği yazılıdır. Köşeli parantezdeki etiket: kaynaklı = bir kaynaktan alındı; hesaplandı = kesin hesap (ör. hipergeometrik risk); ölçüldü = bu bilgisayarda ölçüldü; model = simülasyon; varsayım = kabul. K1… numaraları kaynakçaya gider.");
    p.promises(&pr.promise);
    p.h2("CO₂ yöntemi ve katsayılar · bölge: AB (EU-27)");
    p.emission_table(&pr);
    // simulated weather and generation against real data (PVGIS)
    let val = gc_core::validation::validate(s.seed);
    p.h2("Gerçek veriyle doğrulama (PVGIS, Ankara; ölçülmüş evler, Konstanz)");
    p.para(&format!(
        "Simüle hava ve üretim, PVGIS'in {} yıllarına ait {} günlük gerçek verisiyle ({}) karşılaştırıldı. Model bu karşılaştırmaya göre ayarlanmadı; sapmalar olduğu gibi yazılır.",
        val.real.years.iter().map(|y| y.to_string()).collect::<Vec<_>>().join("–"),
        val.real.days,
        val.real.window
    ));
    let rows: Vec<Vec<String>> = val
        .scenarios
        .iter()
        .map(|r| {
            vec![
                r.name.clone(),
                format!("{} ± {}", tr(r.yield_mean, 2), tr(r.yield_sd, 2)),
                format!("%{}", tr(r.real_percentile, 0)),
                format!("{} °C", tr(r.t_mean_c, 1)),
                format!("{} m/s · %{}", tr(r.wind_mean_ms, 1), tr(r.wind_cf * 100.0, 0)),
            ]
        })
        .collect();
    p.table(&[("Senaryo", 56.0), ("PV (kWh/kWp/gün)", 42.0), ("Gerçek dağılımda", 34.0), ("Sıcaklık", 26.0), ("Rüzgâr · kapasite faktörü", 40.0)], &rows);
    p.para(&format!(
        "Gerçek: PV {} kWh/kWp/gün (en açık %10: {}), sıcaklık {} °C, 10 m rüzgâr {} m/s ve türbin eğrisinde kapasite faktörü %{}.",
        tr(val.real.yield_mean, 2),
        tr(val.real.yield_top_decile_mean, 2),
        tr(val.real.t_mean_c, 1),
        tr(val.real.ws10_mean_ms, 1),
        tr(val.real.wind_cf_115 * 100.0, 1)
    ));
    for f in &val.findings {
        p.para(&format!("[{}] {}", f.id, f.text));
    }
    p.h2("Sınırlar");
    p.items(&pr.limits);
    let ids: Vec<&str> = pr.references.iter().map(|r| r.id).collect();
    p.references(&ids);
    p.finish()
}

fn home(s: &Sim, stamp: &str, id: &str) -> Result<Vec<u8>, String> {
    let i = s.home_index(id).ok_or("ev bulunamadı")?;
    let (h, st) = (&s.homes[i], &s.st[i]);
    let mut p = Pdf::new(&format!("Ev {} enerji raporu", &h.id[1..]), stamp)?;
    p.h2("Ekipman");
    p.para(&format!(
        "{} kişilik hane, fider {}. Çatı GES: {}. Ev bataryası: {}. Isıtma: {}. Elektrikli araç: {}.",
        h.occupants,
        h.feeder,
        if h.pv_kwp > 0.0 { format!("{} kWp ({} × 435 W)", tr(h.pv_kwp, 2), h.panels) } else { "yok".into() },
        if h.battery_kwh > 0.0 { format!("{} kWh LFP, {} kW", tr(h.battery_kwh, 0), tr(h.battery_kw, 1)) } else { "yok".into() },
        h.heating_label,
        h.ev.as_ref().map(|e| format!("{} · {} kWh, {} kW şarj", e.model, tr(e.capacity_kwh, 1), tr(e.charger_kw, 1))).unwrap_or("yok".into())
    ));
    let t = &st.today;
    p.h2("Bugün");
    p.kpis(&[
        ("Üretim", format!("{} kWh", tr(t.pv_kwh, 1))),
        ("Tüketim", format!("{} kWh", tr(t.load_kwh, 1))),
        ("Komşuya verilen", format!("{} kWh", tr(t.shared_out_kwh, 2))),
        ("Komşudan alınan", format!("{} kWh", tr(t.shared_in_kwh, 2))),
        ("Öz tüketim", if t.pv_kwh > 0.01 { format!("%{}", tr(t.self_kwh / t.pv_kwh * 100.0, 0)) } else { "—".into() }),
    ]);
    if i == 6 {
        let ds = day_start(s);
        let hs: Vec<_> = s.history.iter().filter(|x| x.t_abs >= ds).collect();
        if hs.len() > 2 {
            let xs: Vec<f64> = hs.iter().map(|x| x.h).collect();
            p.chart("Üretim ve tüketim", &[("Güneş", 0xF2A516, hs.iter().map(|x| x.e07_pv).collect()), ("Tüketim", 0x17181A, hs.iter().map(|x| x.e07_load).collect())], &xs, "kW");
        }
    }
    p.h2("Şu an");
    p.para(&format!(
        "Güneş {} kW → ev {} kW, araç {} kW, batarya {} kW, komşular {} kW, şebeke/topluluk {} kW. Ev bataryası {}{}.",
        tr(st.pv_kw, 2),
        tr(st.solar.house, 2),
        tr(st.solar.ev, 2),
        tr(st.solar.battery, 2),
        tr(st.solar.neighbors, 2),
        tr(st.solar.grid, 2),
        if h.battery_kwh > 0.0 { format!("%{}", tr(st.soc_kwh / h.battery_kwh * 100.0, 0)) } else { "yok".into() },
        h.ev.as_ref().map(|e| format!(", araç %{}", tr(st.ev_soc_kwh / e.capacity_kwh * 100.0, 0))).unwrap_or_default()
    ));
    let rows: Vec<Vec<String>> = st
        .devices
        .iter()
        .map(|d| {
            let state = match &d.state {
                gc_core::sim::DevState::Off => "kapalı".to_string(),
                gc_core::sim::DevState::On => "açık".to_string(),
                gc_core::sim::DevState::Waiting { deadline_h } => format!("güneşi bekliyor (en geç {})", clock(*deadline_h)),
                gc_core::sim::DevState::Running { remaining_min } => format!("çalışıyor, {} dk kaldı", remaining_min.round()),
            };
            vec![d.name.clone(), state, format!("{} kW", tr(d.kw, 2))]
        })
        .collect();
    p.table(&[("Cihaz", 60.0), ("Durum", 90.0), ("Anlık", 36.0)], &rows);
    let hid = h.id.clone();
    let mine: Vec<Vec<String>> = s
        .ledger
        .blocks
        .iter()
        .rev()
        .flat_map(|b| b.txs.iter().filter(|t| t.from == hid || t.to == hid).map(move |t| (b, t)))
        .take(14)
        .map(|(b, t)| vec![format!("#{}", t.id), b.time.clone(), format!("{} → {}", t.from, t.to), format!("{} kWh", tr(t.kwh_delivered, 3)), format!("blok {}", b.height)])
        .collect();
    p.h2("Son tahsisler (kayıt defteri)");
    if mine.is_empty() {
        p.para("Bu evle ilgili tahsis kaydı yok.");
    } else {
        p.table(&[("Tahsis", 22.0), ("Zaman", 44.0), ("Yön", 50.0), ("Teslim", 36.0), ("Blok", 34.0)], &mine);
    }
    p.finish()
}
