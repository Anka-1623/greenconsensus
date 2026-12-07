//! Single source of truth for the project's claims, CO2 factors and references.
//!
//! The PDF reports and the web console both read from here, so a number or a citation can
//! never differ between them. Every claim carries a tag saying how it is known:
//! `kaynaklı` (taken from a source), `hesaplandı` (computed exactly), `ölçüldü` (measured on this
//! machine), `model` (simulated) or `varsayım` (assumed). Reference ids (K1…) point into [`REFERENCES`].

use crate::consensus::{p_fail, ExperimentResult};
use crate::rapl;
use crate::sim::Sim;
use serde::Serialize;

/// The region the CO2 factors are adapted to.
pub const REGION_ID: &str = "EU-27";
pub const REGION_NAME: &str = "Avrupa Birliği (EU-27)";

/// Grid electricity, g CO2e per kWh: EEA, EU-27, 2024 (K1). 2025 early estimate: 178.5; 1990: 500.6.
pub const GRID_G_KWH: f64 = 183.4;
/// Gas combined cycle, direct (stack) emissions, g CO2 per kWh: IPCC AR5 Annex III Table A.III.2 median (K2).
pub const GAS_G_KWH: f64 = 370.0;
/// Range of the same row (min / max).
pub const GAS_G_KWH_RANGE: (f64, f64) = (350.0, 490.0);
/// Natural gas CO2 content, kg per TJ: IPCC 2006 Guidelines Vol. 2 Table 2.2 (K3).
pub const GAS_KG_TJ: f64 = 56_100.0;
/// Median plant efficiency of gas combined cycle: IPCC AR5 Annex III Table A.III.1 (K2).
pub const GAS_ETA: f64 = 0.55;
/// Life-cycle medians, g CO2e per kWh: IPCC AR5 Annex III Table A.III.2 (K2).
pub const LCA_GAS: f64 = 490.0;
pub const LCA_PV_ROOF: f64 = 41.0;
pub const LCA_PV_UTILITY: f64 = 48.0;
pub const LCA_WIND_ON: f64 = 11.0;

/// The recorded RAPL measurement of the native engine. A browser cannot read RAPL, so on such a device the answer
/// quotes this run instead of leaving energy empty, and says that it was measured elsewhere.
pub struct RecordedEnergy {
    pub date: &'static str,
    pub machine: &'static str,
    pub runs: usize,
    pub blocks: usize,
    /// Validators and committee size of the run: the record only applies to the same configuration.
    pub n: usize,
    pub k: usize,
    /// CPU package energy per block, idle included (mean of the runs), J.
    pub pbft_j: f64,
    pub green_j: f64,
    /// Paired per-chunk reduction of package energy, percent (mean of the runs) and the widest 95 % half-width.
    pub reduction_pct: f64,
    pub ci95: f64,
    /// Lowest and highest run.
    pub run_range: (f64, f64),
    pub idle_w: f64,
}

/// 6 December 2026, 03:00, nothing else running; `docs/consensus.md` has the full table.
pub const RECORDED_RAPL: RecordedEnergy = RecordedEnergy {
    date: "6 Aralık 2026",
    machine: "AMD Ryzen 5 5500U dizüstü, yerel motor",
    runs: 3,
    blocks: 200,
    n: 100,
    k: 61,
    pbft_j: 4.71,
    green_j: 2.22,
    reduction_pct: 52.8,
    ci95: 0.3,
    run_range: (52.7, 52.8),
    idle_w: 2.3,
};

impl RecordedEnergy {
    pub fn summary(&self) -> String {
        format!(
            "{}, {}, {} koşu × {} blok: CPU paket enerjisi {:.2} → {:.2} J/blok, −%{:.1} ± {:.1} (%95 güven aralığı; koşular %{:.1}–{:.1}; boşta {:.1} W)",
            self.date, self.machine, self.runs, self.blocks, self.pbft_j, self.green_j, self.reduction_pct, self.ci95, self.run_range.0, self.run_range.1, self.idle_w
        )
    }
}

/// Independent check of the gas factor: fuel CO2 content divided by plant efficiency, g per kWh of electricity.
pub fn gas_factor_from_fuel() -> f64 {
    // kg/TJ × 3.6e6 J/kWh ÷ 1e12 J/TJ = kg per kWh of fuel heat; ÷ efficiency = per kWh of electricity; × 1000 = g
    GAS_KG_TJ * 3.6e6 / 1e12 / GAS_ETA * 1000.0
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Reference {
    pub id: &'static str,
    pub cite: &'static str,
    pub url: &'static str,
    /// What this project takes from it.
    pub used: &'static str,
    /// How the reference was checked while preparing this report (each note carries its own date).
    pub checked: &'static str,
}

pub const REFERENCES: &[Reference] = &[
    Reference {
        id: "K1",
        cite: "European Environment Agency (2026). Greenhouse gas emission intensity of electricity generation in Europe, EU-27, 1990–2025 (EEA indicator; yayın 14 Eki 2026, güncelleme 9 Kas 2026).",
        url: "https://www.eea.europa.eu/en/analysis/indicators/greenhouse-gas-emission-intensity-of-1",
        used: "Şebekeden alınan elektrik: 183,4 gCO₂e/kWh (EU-27, 2024). 2025 erken tahmini 178,5; 1990 değeri 500,6 (−%63).",
        checked: "EEA'nın yayımladığı veri dosyası (CSV) indirilip okundu.",
    },
    Reference {
        id: "K2",
        cite: "Schlömer, S. ve ark. (2014). Annex III: Technology-specific cost and performance parameters. IPCC AR5, Working Group III, Tablo A.III.1 ve A.III.2. Cambridge University Press.",
        url: "https://www.ipcc.ch/site/assets/uploads/2018/02/ipcc_wg3_ar5_annex-iii.pdf",
        used: "Doğalgaz kombine çevrim: doğrudan salım 370 g/kWh (350–490), yaşam döngüsü 490 (410–650), verim %55 (41–60). Yaşam döngüsü medyanları: çatı PV 41, şebeke ölçekli PV 48, kara rüzgârı 11 g/kWh.",
        checked: "IPCC'nin PDF'i indirilip iki tablo okundu.",
    },
    Reference {
        id: "K3",
        cite: "IPCC (2006). 2006 Guidelines for National Greenhouse Gas Inventories, Vol. 2 Energy, Ch. 2 Stationary Combustion, Tablo 2.2.",
        url: "https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/2_Volume2/V2_2_Ch2_Stationary_Combustion.pdf",
        used: "Doğalgazın CO₂ içeriği 56 100 kg/TJ (54 300–58 300). Bağımsız çapraz kontrol: 56,1 g/MJ × 3,6 ÷ 0,55 verim = 367 g/kWh, K2'deki 370 ile uyumlu (testle doğrulanır).",
        checked: "IPCC'nin PDF'i indirilip tablo okundu.",
    },
    Reference {
        id: "K4",
        cite: "Directive (EU) 2024/1711 of the European Parliament and of the Council of 13 June 2024 amending Directives (EU) 2018/2001 and (EU) 2019/944 (electricity market design). OJ L, 26.6.2024.",
        url: "https://eur-lex.europa.eu/eli/dir/2024/1711/oj",
        used: "Bölge AB olduğu için hukuki çerçeve: enerji paylaşımı sözleşmeleri AB elektrik piyasası kurallarının parçasıdır. Ürün işletmeci için karar desteğidir, ticari alım satım yapmaz.",
        checked: "Avrupa Parlamentosu'nun yasama özeti arama sonucunda görüldü; EUR-Lex metni bu ortamdan açılamadı, madde numarası yazılmadı.",
    },
    Reference {
        id: "K5",
        cite: "Castro, M., Liskov, B. (1999). Practical Byzantine Fault Tolerance. Proc. 3rd Symposium on Operating Systems Design and Implementation (OSDI '99), s. 173–186.",
        url: "https://www.usenix.org/legacy/publications/library/proceedings/osdi99/full_papers/castro/castro_html/castro.html",
        used: "PBFT referans protokolü: hazırlık ve onay aşamalarında doğrulayıcıların hepsi birbirine mesaj gönderir, mesaj sayısı n² ile büyür. Bu projedeki PBFT referansı bu yapıyı modeller.",
        checked: "Makale sayfası açıldı (künye doğrulandı); tam metin okunmadı.",
    },
    Reference {
        id: "K6",
        cite: "Gilad, Y., Hemo, R., Micali, S., Vlachos, G., Zeldovich, N. (2017). Algorand: Scaling Byzantine Agreements for Cryptocurrencies. SOSP '17. doi:10.1145/3132747.3132757",
        url: "https://doi.org/10.1145/3132747.3132757",
        used: "Stake ağırlıklı rastgele komiteyle BFT fikri literatürde var; GreenConsensus bunu 'ilk biz yaptık' diye sunmaz. Algorand komiteyi gizli (VRF) seçer; bizimki hash'ten herkesçe öngörülebilir seçilir (Sınırlar bölümüne bakın).",
        checked: "DOI çözüldü (ACM); tam metin okunmadı.",
    },
    Reference {
        id: "K7",
        cite: "Khan, K. N., Hirki, M., Niemi, T., Nurminen, J. K., Ou, Z. (2018). RAPL in Action: Experiences in Using RAPL for Power Measurements. ACM TOMPECS 3(2). doi:10.1145/3177754",
        url: "https://doi.org/10.1145/3177754",
        used: "CPU paket enerjisini RAPL sayacından okuma yöntemi ve sınırları: toplam sistem gücünü yaklaşık yansıtır, ağ ve diğer bileşenleri kapsamaz.",
        checked: "Künye arama sonucuyla doğrulandı; tam metin okunmadı.",
    },
    Reference {
        id: "K8",
        cite: "Crypto Carbon Ratings Institute (2022). The Merge – Implications on the Electricity Consumption and Carbon Footprint of the Ethereum Network. ConsenSys siparişi.",
        url: "https://carbon-ratings.com/dl/eth-report-2022",
        used: "Konsensüs tasarımının enerjiye etkisi büyüktür: Ethereum'un iş kanıtından stake kanıtına geçişinde yıllık elektrik 22 900 320 MWh → 2 600,86 MWh (−%99,988). Sipariş edilmiş bir rapordur; bağımsız Cambridge güncellemesi de >%99,9 azalma bildirir.",
        checked: "CCRI'nin PDF'i indirilip tablolar okundu. Cambridge güncellemesi yalnızca arama özetinden görüldü.",
    },
    Reference {
        id: "K9",
        cite: "Mengelkamp, E., Gärttner, J., Rock, K., Kessler, S., Orsini, L., Weinhardt, C. (2018). Designing microgrid energy markets: A case study: The Brooklyn Microgrid. Applied Energy 210, 870–880. doi:10.1016/j.apenergy.2017.06.054",
        url: "https://doi.org/10.1016/j.apenergy.2017.06.054",
        used: "Blockchain tabanlı yerel enerji pazarı öncülü vardır. Bu proje pazarı yeniden icat etmez; kayıt ve konsensüsün enerji maliyetine odaklanır.",
        checked: "DOI çözüldü (Elsevier); tam metin okunmadı.",
    },
    Reference {
        id: "K10",
        cite: "Saleh, Cevik (2025). Blockchain-Integrated Secure Authentication Framework for Smart Grid IoT Using Energy-Aware Consensus Mechanisms. Sensors 25(21), 6622.",
        url: "https://www.mdpi.com/1424-8220/25/21/6622",
        used: "Enerji farkındalıklı doğrulayıcı seçimi akıllı şebeke bağlamında önceden önerilmiş (yazarlar doğrulayıcı enerjisinde %18 düşüş bildiriyor; yazar iddiası, doğrulamadık). Bu yüzden özgünlük iddiası yapılmaz.",
        checked: "Yalnızca arama sonucu özeti görüldü; tam metin okunmadı.",
    },
    Reference {
        id: "K11",
        cite: "European Commission, Joint Research Centre. PVGIS 5.2: hourly PV power, air temperature and 10 m wind (seriescalc), radiation database SARAH2, meteorology ERA5. Ankara (39,93 N, 32,86 E), 2015-2020.",
        url: "https://re.jrc.ec.europa.eu/pvg_tools/en/",
        used: "Simüle PV üretimini, sıcaklığı ve rüzgârı gerçek veriyle karşılaştırmak (Doğrulama paneli, data/pvgis-ankara-summary.json): 1 kWp, 30° eğim, güney, %14 kayıp; 12 Kasım - 12 Aralık, 186 gün.",
        checked: "API yanıtı bu çalışmada alındı (2 Aralık 2026) ve türetilmiş özet olarak kaydedildi (scripts/fetch_pvgis.py); ham saatlik seri depoda yok. Veri lisansı ve atıf koşulları tam okunmadı.",
    },
    Reference {
        id: "K12",
        cite: "Open Power System Data (2020). Data Package Household Data, version 2020-04-15. Primary data: CoSSMic project, ISC Konstanz. CC-BY 4.0.",
        url: "https://data.open-power-system-data.org/household_data/2020-04-15/",
        used: "Simüle ev yüklerini (taban + cihaz, ısı pompası, elektrikli araç şarjı) Konstanz'daki 6 konutun saatlik sayaç verisiyle karşılaştırmak (Doğrulama paneli, data/household-load-summary.json): 12 Kasım - 12 Aralık, 2015-2018.",
        checked: "60 dakikalık CSV bu çalışmada indirildi (4 Aralık 2026) ve türetilmiş özet olarak kaydedildi (scripts/fetch_household_load.py); ham seri depoda yok. Sayaç düzeni veriden kontrol edildi: residential1'in GES'i ve ısı pompası ayrı sayaçta, residential3/4/6 GES'i öz tüketiyor. Lisans datapackage.json'dan okundu (CC-BY 4.0).",
    },
    Reference {
        id: "K13",
        cite: "EPDK, son kaynak tedarik tarifesi mesken tüketim limitleri: 2026 için 4 000 kWh (≈2,5 milyon / ≈43 milyon mesken abonesi etkilenir; CNBC-e, 31.10.2025) ve 2027 için 3 000 kWh (44,2 milyon mesken abonesinin %14,7'si; Daily Sabah, 30.10.2026).",
        url: "https://www.dailysabah.com/business/economy/turkiye-lowers-electricity-subsidy-limit-affecting-65m-households",
        used: "Simüle ev yüklerinin büyüklüğünü Türkiye'deki mesken tüketim dağılımıyla karşılaştırmak (limitleri aşan abone payı).",
        checked: "İki haber sayfası okundu; rakamlar EPDK'ya atfediliyor, EPDK kurul kararının kendisi okunmadı. Ortalama hane tüketimi için resmî bir sayı bulunamadı.",
    },
    Reference {
        id: "K14",
        cite: "Elektrik Piyasasında Lisanssız Elektrik Üretim Yönetmeliği, 19/10/2026 tarihli birleşik metin (RG 19/10/2026-33405 ve RG 2/4/2026-33212 değişiklikleri işlenmiş); uygulama usulü EPDK Kurul Kararı 14531 (30/4/2026, RG 5/5/2026-33244).",
        url: "https://www.alomaliye.com/wp-content/uploads/2019/05/elektrik-piy-lisanssiz-19-10-2026.pdf",
        used: "Türkiye'de bir hanenin elektrik geliri: mesken aboneliği için aylık mahsuplaşma (md. 26/1, 26/20), mahsuplaşma sonrası fazlanın görevli tedarik şirketince 10 yıl alınması (md. 26/4), yalnız mesken tüketim tesislerinde fazla fiyatının yüksek kademe tarifeden belirlenmesi (md. 28/11), ikili anlaşmanın yasak olması (md. 24/5), üretimin yalnız aynı kişiye ait tesiste tüketilmesi (md. 28/1), ortak sayaçla tüketim birleştirme ve kooperatif (md. 29), depodan verilen enerjiye ödeme yapılmaması.",
        checked: "Birleşik metin (PDF) 7 Aralık 2026'da bu çalışmada indirilip ilgili maddeleri okundu. Resmî Gazete'nin kendisi ve mevzuat.gov.tr okunmadı: üçüncü taraf bir sitedeki birleşik metindir. Mesken özelinde EPDK Kurul Kararı 14531'in metni okunmadı. Hukuki görüş değildir.",
    },
    Reference {
        id: "K15",
        cite: "EPDK elektrik tarife tablosu, 4 Nisan 2026 (Kurul Kararı 14461): mesken AG tek terimli aktif enerji 49,4065 kr/kWh (günlük ort. 8 kWh'e kadar) ve 189,5808 kr/kWh (üstü), dağıtım bedeli 242,49 kr/kWh, vergiler hariç; veriş yönlü dağıtım bedeli Lisanssız Üretici-2 65,6008 kr/kWh.",
        url: "https://gesatlasi.com.tr/rehber/elektrik-tarifesi-nasil-okunur",
        used: "Hane faturası ve fazla elektrik geliri hesabındaki tarife (Enerji paylaşımı ekranı, Ev kazancı bölümü): düşük kademe 291,90, yüksek kademe 432,07, net fazla 123,98 kr/kWh.",
        checked: "EPDK'nın tablo dosyası açılamadı. Enerji bedelleri iki ikincil kaynakta tutarlı (Çatı GES Atlası; Enerji Ekonomisi haberi EPDK'ya atıfla, 4 Nisan 2026 %25 zam), dağıtım bedeli 242,49 EPDK endeksini yansıtan hakedis.org tablosuyla örtüşüyor (Nisan–Aralık 2026 aynı). 65,6008 kr/kWh veriş bedeli yalnız ikincil kaynaklarda var ve iki haber bu bedelin düşüşünü (208,1 → 65,6) 10 yılını dolduran tesisler için anlatıyor: mesken yeni tesis için geçerliliği doğrulanmadı. Temmuz/Ekim 2026 güncellemesinde enerji bedelinin değişip değişmediği doğrulanmadı.",
    },
];

pub fn reference(id: &str) -> Option<&'static Reference> {
    REFERENCES.iter().find(|r| r.id == id)
}

#[derive(Clone, Debug, Serialize)]
pub struct Item {
    pub id: &'static str,
    pub text: String,
    /// kaynaklı | hesaplandı | ölçüldü | model | varsayım
    pub tag: &'static str,
    pub refs: Vec<&'static str>,
}

/// Turkish decimal comma: "183.4" → "183,4" (only a dot between two digits is touched).
pub fn dec(s: &str) -> String {
    let c: Vec<char> = s.chars().collect();
    c.iter()
        .enumerate()
        .map(|(i, &ch)| if ch == '.' && i > 0 && c[i - 1].is_ascii_digit() && c.get(i + 1).is_some_and(|n| n.is_ascii_digit()) { ',' } else { ch })
        .collect()
}

fn item(id: &'static str, tag: &'static str, refs: &[&'static str], text: impl Into<String>) -> Item {
    Item { id, text: dec(&text.into()), tag, refs: refs.to_vec() }
}

#[derive(Clone, Debug, Serialize)]
pub struct Row {
    pub id: &'static str,
    pub promise: &'static str,
    /// ok | tradeoff | partial | unmeasured | pending | fail
    pub status: &'static str,
    pub evidence: String,
    pub tag: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct Verdict {
    /// supported | partial | pending | not_supported
    pub level: &'static str,
    pub text: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct EmissionRow {
    pub source: &'static str,
    /// Operating (direct) emissions used in the simulation, g CO2e/kWh.
    pub operating_g: f64,
    pub range: Option<(f64, f64)>,
    /// Life-cycle median (not included in the totals), g CO2e/kWh.
    pub lifecycle_g: Option<f64>,
    pub basis: &'static str,
    pub refs: Vec<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Project {
    pub region_id: &'static str,
    pub region_name: &'static str,
    pub question: &'static str,
    pub problem: Vec<Item>,
    pub solution: Vec<Item>,
    pub promise: Vec<Row>,
    pub verdict: Verdict,
    pub emission: Vec<EmissionRow>,
    pub emission_note: String,
    pub limits: Vec<Item>,
    pub references: &'static [Reference],
}

pub const QUESTION: &str = "Enerji paylaşımı odaklı bir blockchain ağında, enerji tüketimini dikkate alan uyarlanabilir bir PoS-BFT mekanizması, standart PoS-BFT'ye kıyasla güvenlik ve işlem performansını koruyarak daha az enerji tüketebilir mi?";

/// Messages per block for a committee of `k` out of `n` with `m` malicious (same model as the live ledger).
pub fn model_messages(n: usize, m: usize, k: usize) -> u64 {
    if k >= n {
        return ((n - 1) + 2 * (n - m) * (n - 1)) as u64;
    }
    let h = k - (m * k / n);
    ((k - 1) + 2 * h * (k - 1) + (n - k)) as u64
}

pub fn emission_rows() -> Vec<EmissionRow> {
    vec![
        EmissionRow { source: "Şebekeden alınan elektrik", operating_g: GRID_G_KWH, range: None, lifecycle_g: None, basis: "EU-27 ortalaması, 2024, üretim bazlı (GHG)", refs: vec!["K1"] },
        EmissionRow { source: "DGKÇS-1 doğalgaz santrali", operating_g: GAS_G_KWH, range: Some(GAS_G_KWH_RANGE), lifecycle_g: Some(LCA_GAS), basis: "kombine çevrim, doğrudan (baca) salımı, medyan", refs: vec!["K2", "K3"] },
        EmissionRow { source: "Çatı GES (evler, binalar)", operating_g: 0.0, range: None, lifecycle_g: Some(LCA_PV_ROOF), basis: "işletmede salım yok; yaşam döngüsü medyanı", refs: vec!["K2"] },
        EmissionRow { source: "GES-1, GES-2 (tarla)", operating_g: 0.0, range: None, lifecycle_g: Some(LCA_PV_UTILITY), basis: "işletmede salım yok; yaşam döngüsü medyanı", refs: vec!["K2"] },
        EmissionRow { source: "RES-1, RES-2 (rüzgâr)", operating_g: 0.0, range: None, lifecycle_g: Some(LCA_WIND_ON), basis: "işletmede salım yok; yaşam döngüsü medyanı", refs: vec!["K2"] },
    ]
}

pub fn emission_note() -> String {
    dec(&format!(
        "Bölge: {REGION_NAME}. Katsayılar AB verisine göre uyarlanmıştır; senaryo hava durumu ve yük profilleri Ankara tabanlı simülasyondur, Türkiye şebekesi için ayrı bir katsayı kullanılmamıştır. \
         Toplamlar yalnızca işletme (baca) salımını sayar; üretim ve kurulumdan gelen yaşam döngüsü salımı dahil değildir (tablodaki IPCC medyanları: çatı PV {LCA_PV_ROOF:.0}, tarla PV {LCA_PV_UTILITY:.0}, rüzgâr {LCA_WIND_ON:.0}, doğalgaz CC {LCA_GAS:.0} g/kWh). \
         'Önlenen CO₂' bir karşı-olgusal hesaptır ve tabanına bağlıdır: yenilenebilirin yerini marjinal doğalgaz santralinin ({GAS_G_KWH:.0} g/kWh) aldığı varsayılırsa üst sınır, AB şebeke ortalamasının ({GRID_G_KWH:.1} g/kWh) aldığı varsayılırsa alt sınır elde edilir; ikisi birlikte verilir."
    ))
}

/// The security limit, with numbers from the exact tables of [`crate::security`] (no sampling: cheap enough for every request).
fn security_limit(s: &Sim) -> String {
    let r = crate::security::analyse(&s.pool.cfg, s.seed, false);
    let design = r.matrix.iter().find(|x| (x.design_pct - r.design_pct).abs() < 0.5);
    let stress = design
        .map(|d| d.cells.iter().filter(|c| c.actual_pct > r.design_pct + 0.5 && c.actual_pct < 33.0).map(|c| format!("%{:.0} → {:.1e}", c.actual_pct, c.risk)).collect::<Vec<_>>().join(", "))
        .unwrap_or_default();
    let green = r.behaviours.iter().find(|b| b.behaviour == "Sessiz" && b.mode.starts_with("Green"));
    let spoof = green
        .and_then(|g| g.e_view_changes_spoofed.map(|sp| format!("Sahte enerji beyanıyla saldırgan her blokta ilk lider seçilirse blok başına ≈ {:.0} görünüm değişikliği (≈ {:.1} sn), hash-rastgele sırada ≈ {:.2}.", sp, g.extra_latency_spoofed_ms.unwrap_or(0.0) / 1000.0, g.e_view_changes_random)))
        .unwrap_or_default();
    format!(
        "Güvenlik taraması (Konsensüs ekranı): k = {} saldırganın en çok %{:.0} olacağı varsayımıyla boyutlanır; gerçek saldırgan daha güçlüyse komite ele geçirme olasılığı artar ({stress}), PBFT ise %33'e kadar güvenlidir. Eşit stake varsayımı gevşerse k büyümelidir (Monte Carlo, Konsensüs ekranında). {spoof} Sessiz, geçersiz imzalı ve çifte oy veren düğümler modellendi; seçimden sonra düğüm ele geçiren uyarlanabilir saldırgan ve ağ bölünmesi modellenmedi.",
        r.k, r.design_pct
    )
}

/// What the comparison with real data found, in one sentence each (numbers from [`crate::validation`]).
fn validation_limit(s: &Sim) -> String {
    let v = crate::validation::validate(s.seed);
    let c = v.scenarios.iter().find(|r| r.id == "clear");
    let (p, r) = (&v.clear_profile, &v.real);
    let wind = c.map(|c| format!("rüzgâr senaryoları ortalama {:.1} m/s varsayar (açık gün kapasite faktörü %{:.0}), gerçek ERA5 10 m rüzgârıyla aynı türbin eğrisinde %{:.1}: rüzgâr üretimi kat kat fazladır", c.wind_mean_ms, c.wind_cf * 100.0, r.wind_cf_115 * 100.0)).unwrap_or_default();
    let temp = c.map(|c| format!("açık/bulutlu senaryolar gerçek Kasım ortalamasından ({:.1} °C) {:.0} K kadar sıcaktır", r.t_mean_c, c.t_mean_c - r.t_mean_c)).unwrap_or_default();
    let l = &v.loads;
    format!(
        "Gerçek veriyle doğrulama (PVGIS, Ankara, 12 Kasım - 12 Aralık 2015-2020; Doğrulama paneli): PV iyi uyuyor (açık gün verimi gerçekteki en açık günlere göre {:+.0}%, saatlik profil korelasyonu {:.3}); {temp}; {wind}. Ev yükleri ölçülmüş 6 Alman konutuyla (OPSD) ve Türkiye tüketim dağılımıyla karşılaştırıldı: simülasyon akşam tepesini fazla vurgular (biçim korelasyonu {:.2}, tepe saati {} ↔ {}), taban + cihaz yükü yüksektir (günde {:.1} ↔ {:.1} kWh; yıllığa çevrilince simüle evlerin %{:.0}'ı 4 000 kWh'yi aşar, Türkiye'de ≈%{:.0}), ısı pompası soğuk senaryoda {:.1} kWh/gün (ölçülen {}). Şehir binalarının yükleri doğrulanmadı. Model bu karşılaştırmalara göre ayarlanmadı.",
        (p.yield_sim / p.yield_real - 1.0) * 100.0,
        p.corr,
        l.corr,
        l.peak_hour_sim,
        l.peak_hour_real,
        l.sim_base_mean,
        l.real_base_mean,
        l.sim_over_4000_pct,
        l.tr_over_4000_pct,
        l.sim_hp_kwh_day_cold,
        l.real_hp_kwh_day.iter().map(|x| format!("{:.0}", x)).collect::<Vec<_>>().join(" ve ")
    )
}

pub fn limits(s: &Sim) -> Vec<Item> {
    let n = s.pool.cfg.n;
    vec![
        item("L1", "model", &["K7"], "Ölçüm tek bilgisayarda yapılır; doğrulayıcılar aynı süreçte simüle edilir ve ağ gecikmesi düzgün dağılımdan örneklenir. Sonuç gerçek dağıtık ağın enerjisini göstermez, iki yöntemin aynı koşullarda göreli maliyetini gösterir."),
        item("L2", "model", &["K7"], "RAPL yalnızca CPU paketinin enerjisini okur; ağ, bellek ve diğer bileşenler kapsam dışıdır. Gerçek ağda mesaj azalması ağ enerjisini de azaltabilir, bunu ölçmedik."),
        item("L3", "hesaplandı", &["K5", "K6"], format!("Güvenlik varsayıma bağlıdır: PBFT, kötü niyetli düğümler < n/3 olduğu sürece güvenlidir; GreenConsensus ise komiteyi saldırgan sayısının ≤ {} olduğu varsayımına göre boyutlandırır (hedef risk ≤ {:.0e}). Bu varsayım aşılırsa komitenin ele geçirilme riski PBFT'den hızlı büyür (Vaat V1'deki sayılar). Eşit stake ve rastgele dağılım varsayılır; komite blok hash'inden herkesçe öngörülebilir seçildiği için seçimden sonra düğüm ele geçirebilen uyarlanabilir saldırgan modellenmedi (Algorand gizli VRF seçimiyle bunu ele alır).", s.pool.m, s.pool.cfg.target_risk)),
        item("L4", "varsayım", &[], format!("N = {n} doğrulayıcı simüle edilir; gerçek bir ağ kurulmadı, gerçek elektrik aktarılmadı. Ekipman profilleri seed'li rastgele üretilir.")),
        item("L5", "varsayım", &["K1", "K2"], "CO₂ hesabı bölgeye bağlıdır (AB katsayıları). Yaşam döngüsü salımı toplamlara girmez. Elektrik şebekesi için üretim bazlı ortalama kullanılır, marjinal salım değil."),
        item("L6", "kaynaklı", &["K10", "K9"], "Enerji farkındalıklı doğrulayıcı seçimi ve blockchain tabanlı mikro şebeke pazarları literatürde var; özgünlük iddiası yoktur. Katkı, aynı iş yükünde PBFT ile yan yana ölçülmüş enerji, güvenlik riski ve gecikme ödünleşimidir."),
        item("L7", "ölçüldü", &[], "Enerji farkındalıklı lider seçimi, bu tasarımda toplam enerjiyi azaltmaz: lider yalnızca öneriyi ve onay sertifikasını imzalar, bu bloğun CPU işinin binde birinden azdır (Vaat V7'deki ölçüm). Deneydeki azalma komite boyutundan (uyarlanabilir k) gelir; bu fikir (komite örnekleme) literatürde bilinir. Enerji farkındalığının anlamlı olması için liderin ya da görev planlamasının daha büyük bir iş payı taşıması gerekir (ör. toplayıcı lider, blok zamanlaması); bu ölçülmedi."),
        item("L8", "hesaplandı", &[], security_limit(s)),
        item("L9", "ölçüldü", &["K5"], "Referans, mesajı n² ile büyüyen klasik PBFT referansıdır; bu referansa karşı herhangi bir küçük komite kazanır. Modern doğrusal BFT protokolleri (HotStuff gibi) oyları lider üzerinden topladığı için blok başına çok daha az mesaj gönderir; GreenConsensus mesaj avantajı bu referansta yoktur (Vaat V8). CPU karşılaştırması imza şemasına bağlıdır: Ed25519 imzaları toplanamadığından doğrusal protokol de q imza doğrular; toplu imza (BLS) için yalnızca bir model (varsayım) var, pairing maliyeti ölçülmedi. GreenConsensus CPU azalması, sertifikanın komite dışındaki düğümlerce doğrulanması dahil edildiğinde daha küçüktür."),
        item("L10", "hesaplandı", &["K1", "K2"], "Enerji paylaşımının faydası paylaşımsız bir karşı-senaryoyla ölçülür (Enerji paylaşımı ekranı, aynı gün iki kez simüle edilir): paylaşım şebekeyle alışverişi ve zirve çekişi azaltır, kendine yeterliliği artırır, ama üretim ve yük aynı kaldığından enerji tasarrufu getirmez ve hat kayıplarını artırır. Bu yüzden önlenen CO₂ yalnızca ithal edilmeyen kWh sayıldığında görünür; net (ithalat − ihracat, bataryada kalan düzeltilmiş) kazanç kayıplardan ibarettir ve sıfıra yakındır. Parasal karşılığı ayrıca, Türkiye mesken kurallarıyla hesaplanır (L13)."),
        item("L11", "hesaplandı", &["K11", "K12", "K13"], validation_limit(s)),
        item("L12", "model", &[], "Konsensüsün kendi enerjisi, bu ölçekte yönettiği enerjiye göre ihmal edilebilir: demo boyutunda (100 doğrulayıcı, 15 dk blok) aktif CPU enerjisi günde bir Wh'in çok altındadır, yönetilen enerjinin milyonda biri mertebesindedir ve cihazların boşta çekişi bunun çok üstündedir (Ölçek analizi, Konsensüs ekranı; güç değeri varsayımdır, RAPL yok). Komitenin tasarrufu ancak çok büyük havuz ve yüksek blok hızında görünür olur. Bu yüzden konsensüs tasarrufu bu ürünün değer önerisi değildir; araştırma bileşenidir."),
        item("L13", "model", &["K14", "K15"], "Ev kazancı (TL) bir model hesabıdır, fatura değildir: tek simüle gün (Kasım) 30 gün tekrarlanır; aylık mahsuplaşmada yalnız aylık net önemlidir, bu yüzden meskende yük kaydırma ve gün içi batarya faturaya para yazmaz. Tarife EPDK 4 Nisan 2026 mesken tablosudur, vergiler hariç ve ikincil kaynaklıdır (K15). Komşuya doğrudan satış yasal değildir (K14 md. 24/5, 28/1): komşular arası paylaşımın parası yalnız yasal bir havuz (ortak sayaç, kooperatif) kurulursa vardır ve havuzun içindeki iç fiyat (veren ile alan arasında) bir varsayımdır. Simüle evler Türkiye ortalamasından büyük yüklüdür (L11), mutlak TL değil oranlar anlamlıdır; 'kapalı ve rüzgârlı' senaryosunda rüzgâr gerçek verinin çok üstünde olduğu için TL sayısı şişiktir. Saatlik mahsuplaşma (mesken dışı) hesaplanmadı."),
    ]
}

/// Builds the live, evidence-tagged project statement from the current simulation and the last experiment.
pub fn project(s: &Sim, exp: Option<&ExperimentResult>) -> Project {
    let (n, m, k) = (s.pool.cfg.n, s.pool.m, s.pool.k);
    let target = s.pool.cfg.target_risk;
    let p = p_fail(n, m, k);
    let (pm, gm) = (model_messages(n, m, n), model_messages(n, m, k));
    let msg_red = (1.0 - gm as f64 / pm as f64) * 100.0;
    let (chain_ok, _) = s.ledger.verify();
    let rapl_st = rapl::status();
    let decarb = (1.0 - GRID_G_KWH / 500.56) * 100.0;

    let problem = vec![
        item("P1", "kaynaklı", &["K1"], format!("AB elektriğinin karbon yoğunluğu 1990'da 500,6 g CO₂e/kWh iken 2024'te {GRID_G_KWH:.1} g'a düştü (−%{decarb:.0}). EEA bu düşüşü yenilenebilir üretim artışına bağlıyor. Yenilenebilir enerjinin yerelde, fazlasını boşa atmadan kullanılması bu kazancın devamıdır.")),
        item("P2", "kaynaklı", &["K4", "K9"], "AB 2024 elektrik piyasası reformuyla (Directive (EU) 2024/1711) tüketicilerin enerji paylaşımı sözleşmeleri yapabilmesini düzenledi; blockchain tabanlı mahalle pazarları da denendi (Brooklyn Microgrid). Kim kime ne zaman ne kadar enerji verdi sorusunun tarafsız doğrulanabilir bir kaydı gerekir (bu çıkarım bizimdir)."),
        item("P3", "kaynaklı", &["K5", "K8"], "Bu kaydı tutan konsensüsün enerji maliyeti tasarıma bağlıdır: PBFT'de her blokta doğrulayıcıların hepsi birbirine mesaj gönderir (n² büyüme); Ethereum'un iş kanıtından stake kanıtına geçişi tahmini yıllık elektriği 22,9 TWh'tan 2 600 MWh'a indirdi (−%99,988, sipariş edilmiş rapor). Konsensüs seçimi enerjiyi belirler; mikro şebekede bunu ölçen bir karşılaştırma gerekir."),
    ];

    let solution = vec![
        item("S1", "model", &[], "Rust motoru 20 evlik Çamlık mikro şebekesini ve 42 binalı şehri 30 sn adımlarla simüle eder. Sıra: kendi GES → kendi araç → kendi batarya → komşular ve tesisler (kayıplı) → topluluk bataryası → ulusal şebeke. Ürün, yetkili işletmecinin kullanacağı karar destek platformudur; evden eve satış yapmaz."),
        item("S2", "ölçüldü", &[], format!("Her enerji tahsisi SHA-256 hash zincirine yazılır; zincir her an doğrulanabilir. Şu an {} blok, {} tahsis, zincir {}.", s.ledger.blocks.len(), s.ledger.next_tx, if chain_ok { "doğrulandı" } else { "BOZUK" })),
        item("S3", "hesaplandı", &["K5", "K6"], format!("Bloklar, PBFT'deki gibi {n} doğrulayıcının hepsiyle değil, stake ağırlıklı rastgele k = {k} kişilik komiteyle onaylanır. k, hedef güvenlik riskinden (≤ {target:.0e}, saldırgan {m}/{n}) hipergeometrik dağılımla hesaplanır, varsayılmaz. Enerji yalnızca komite içinde lider seçimini etkiler; güvenlik ağırlığı yalnızca stake'ten gelir.")),
        item("S4", "ölçüldü", &["K7"], "Enerji beyan edilmez, ölçülür: aynı iş yükü iki yöntemde Ed25519 imzalarıyla çalıştırılır, CPU paket enerjisi RAPL sayacından okunur. İzin yoksa enerji satırı boş kalır, tahmin yazılmaz; tarayıcı RAPL okuyamadığı için cevapta yerel motorun kayıtlı ölçümü, nerede ölçüldüğü yazılarak gösterilir."),
        item("S5", "kaynaklı", &["K1", "K2", "K3"], format!("CO₂ hesabı {REGION_NAME} katsayılarıyla yapılır ve her katsayının kaynağı raporda yer alır (şebeke {GRID_G_KWH:.1}, doğalgaz {GAS_G_KWH:.0} g/kWh).")),
    ];

    // ---- promise vs. evidence
    // How fast the guarantee degrades when the attacker is stronger than the design assumed.
    let m_pbft = (n - 1) / 3;
    let mut stress = Vec::new();
    for m2 in [(n as f64 * 0.25).round() as usize, (n as f64 * 0.30).round() as usize, m_pbft] {
        if m2 > m && !stress.iter().any(|(x, _)| *x == m2) {
            stress.push((m2, p_fail(n, m2, k)));
        }
    }
    let stress_txt = stress.iter().map(|(m2, pf)| format!("{m2}/{n} saldırgan → {pf:.1e}")).collect::<Vec<_>>().join("; ");
    let thr = k.div_ceil(3);
    let mut promise = vec![Row {
        id: "V1",
        promise: "Güvenlik hedefi korunur: komitenin ele geçirilme olasılığı hedefin altında kalır.",
        status: if p <= target { "tradeoff" } else { "fail" },
        evidence: if p == 0.0 {
            format!("k = {k} komitesinin ele geçirilmesi için en az ⌈k/3⌉ = {thr} saldırgan gerekir, oysa toplam saldırgan {m} olduğundan olasılık tam 0'dır (hipergeometrik). Bu, saldırgan sayısının ≤ {m} olduğu varsayımı altında PBFT kadar güvenlidir. Varsayım aşılırsa risk artar ({stress_txt}); PBFT ise {m_pbft}/{n} saldırganı kaldırır. Güvenlik, PBFT'nin 1/3 sınırından tasarım varsayımına (≤ {m}/{n}) çekilir: bu bir ödünleşimdir.")
        } else {
            format!("k = {k} için olasılık {p:.2e} ≤ hedef {target:.0e} (hipergeometrik, saldırgan {m}/{n}). Saldırgan daha güçlüyse risk artar ({stress_txt}); PBFT ise {m_pbft}/{n} saldırganı kaldırır. PBFT'de bu olasılık 0'dır; GreenConsensus deterministik güvenceyi olasılıksal güvenceyle değiştirir: bu bir ödünleşimdir.")
        },
        tag: "hesaplandı",
    }];
    promise.push(Row {
        id: "V2",
        promise: "Blok başına mesaj sayısı azalır.",
        status: if gm < pm { "ok" } else { "fail" },
        evidence: match exp {
            Some(r) => format!("Modelde {pm} → {gm} (−%{msg_red:.0}). Deneyde sayılan: {:.0} → {:.0} (−%{:.0}).", r.pbft.messages_per_block, r.green.messages_per_block, (1.0 - r.green.messages_per_block / r.pbft.messages_per_block) * 100.0),
            None => format!("Modelde {pm} → {gm} (−%{msg_red:.0}). Deney henüz çalıştırılmadı."),
        },
        tag: if exp.is_some() { "ölçüldü" } else { "hesaplandı" },
    });
    promise.push(match exp {
        None => Row { id: "V3", promise: "CPU işi (süre) azalır.", status: "pending", evidence: "Deney çalıştırılmadı; ölçüm yok.".into(), tag: "ölçüldü" },
        Some(r) => {
            let (a, b) = (r.pbft.cpu_ms_per_block, r.green.cpu_ms_per_block);
            match &r.cpu_reduction_pct {
                Some(st) => Row {
                    id: "V3",
                    promise: "CPU işi (süre) azalır.",
                    status: if st.mean - st.ci95 > 0.0 { "ok" } else { "partial" },
                    evidence: format!(
                        "{a:.1} → {b:.1} ms/blok: −%{:.1} ± {:.1} (%95 güven aralığı, {} eşleşmiş blok kümesi, sıra dönüşümlü). Komite dışındaki düğümlerin sertifikayı doğrulaması (q imza/düğüm) dahil edilirse: {}.",
                        st.mean,
                        st.ci95,
                        st.n,
                        match &r.baselines.green_with_cert_reduction_pct {
                            Some(c) => format!("−%{:.1} ± {:.1} ({:.1} ms/blok)", c.mean, c.ci95, r.baselines.green_with_cert_cpu_ms_per_block),
                            None => "ölçülemedi".to_string(),
                        }
                    ),
                    tag: "ölçüldü",
                },
                None => Row { id: "V3", promise: "CPU işi (süre) azalır.", status: "partial", evidence: format!("{a:.1} → {b:.1} ms/blok; güven aralığı için en az 4 blok gerekir."), tag: "ölçüldü" },
            }
        }
    });
    promise.push(match exp {
        None => Row { id: "V4", promise: "CPU paket enerjisi azalır (RAPL).", status: "pending", evidence: "Deney çalıştırılmadı.".into(), tag: "ölçüldü" },
        Some(r) if !r.rapl.readable && r.n == RECORDED_RAPL.n && r.k == RECORDED_RAPL.k => Row {
            id: "V4",
            promise: "CPU paket enerjisi azalır (RAPL).",
            status: "ok",
            evidence: format!("Bu cihazda ölçülemedi (RAPL okunamıyor; tarayıcı hiç okuyamaz). Aynı yapılandırmanın kayıtlı ölçümü: {}.", RECORDED_RAPL.summary()),
            tag: "ölçüldü",
        },
        Some(r) if !r.rapl.readable => Row {
            id: "V4",
            promise: "CPU paket enerjisi azalır (RAPL).",
            status: "unmeasured",
            evidence: format!("ÖLÇÜLEMEDİ: RAPL okuma izni yok, enerji satırı boş. CPU süresi enerjinin yalnızca yaklaşık göstergesidir, yerine geçmez. Kayıtlı ölçüm başka bir yapılandırmaya ait (n = {}, k = {}). Açmak için: {}", RECORDED_RAPL.n, RECORDED_RAPL.k, rapl_st.hint),
            tag: "ölçüldü",
        },
        Some(r) => match (&r.energy_reduction_pct, r.pbft.energy_j_per_block, r.green.energy_j_per_block) {
            (Some(st), Some(a), Some(b)) => Row {
                id: "V4",
                promise: "CPU paket enerjisi azalır (RAPL).",
                status: if st.mean - st.ci95 > 0.0 { "ok" } else { "partial" },
                evidence: format!("{a:.3} → {b:.3} J/blok: −%{:.1} ± {:.1} (%95 güven aralığı, {} eşleşmiş küme).", st.mean, st.ci95, st.n),
                tag: "ölçüldü",
            },
            _ => Row { id: "V4", promise: "CPU paket enerjisi azalır (RAPL).", status: "partial", evidence: "RAPL okundu ama güven aralığı için yeterli küme yok; blok sayısını artırın.".into(), tag: "ölçüldü" },
        },
    });
    promise.push(match exp {
        None => Row { id: "V5", promise: "İşlem başarısı korunur (onaylanan blok oranı).", status: "pending", evidence: "Deney çalıştırılmadı.".into(), tag: "ölçüldü" },
        Some(r) => Row {
            id: "V5",
            promise: "İşlem başarısı korunur (onaylanan blok oranı).",
            status: if r.green.finalized_pct + 0.5 >= r.pbft.finalized_pct { "ok" } else { "fail" },
            evidence: format!("PBFT %{:.0}, GreenConsensus %{:.0} blok onaylandı ({} blok, saldırgan {}/{}).", r.pbft.finalized_pct, r.green.finalized_pct, r.blocks, r.m, r.n),
            tag: "ölçüldü",
        },
    });
    promise.push(match exp {
        None => Row { id: "V6", promise: "Gecikme artışı sınırlı kalır.", status: "pending", evidence: "Deney çalıştırılmadı.".into(), tag: "model" },
        Some(r) => {
            let (a, b) = (r.pbft.latency_ms_mean, r.green.latency_ms_mean);
            Row {
                id: "V6",
                promise: "Gecikme artışı sınırlı kalır.",
                status: "tradeoff",
                evidence: format!("Ortalama {a:.0} → {b:.0} ms ({:+.0} ms), p95 {:.0} → {:.0} ms. Sertifikanın komite dışına ek bir ağ adımıyla gitmesi gecikmeyi artırır; ödünleşim gizlenmez. Gecikme simüle ağ modelidir.", b - a, r.pbft.latency_ms_p95, r.green.latency_ms_p95),
                tag: "model",
            }
        }
    });

    promise.push(match exp {
        None => Row { id: "V7", promise: "Enerji farkındalıklı lider seçimi, görevi güneş fazlası olan eve kaydırır.", status: "pending", evidence: "Deney çalıştırılmadı.".into(), tag: "ölçüldü" },
        Some(r) => {
            let l = &r.leader;
            let day = match (l.aware_on_surplus_day_pct, l.random_on_surplus_day_pct) {
                (Some(a), Some(b)) => format!("Güneş fazlasının olduğu bloklarda lider fazlası olan evde: enerji farkındalıklı kural %{a:.0}, rastgele dürüst üye %{b:.0}. "),
                _ => "Bu deneyde hiçbir blokta güneş fazlası yoktu. ".to_string(),
            };
            Row {
                id: "V7",
                promise: "Enerji farkındalıklı lider seçimi, görevi güneş fazlası olan eve kaydırır.",
                // the shift is real but its size is capped by the leader's share of the work
                status: "partial",
                evidence: format!(
                    "{day}Ama lider görevi (öneriyi ve onay sertifikasını imzalamak: ≈ {:.0} µs) bloğun toplam CPU işinin yalnızca %{:.3}'idir; bu yüzden kuralın kaydırabildiği iş toplamın {:.4} yüzde puanıdır ve toplam enerjiyi azaltmaz. Ölçülen azalmanın tamamı komite boyutundan gelir. Ölçüm: {} blokluk bir gün boyunca aynı komiteler üzerinde iki kural yan yana (Ed25519 birim maliyetleri bu cihazda: imza {:.0} µs, doğrulama {:.0} µs).",
                    l.leader_duty_us, l.leader_share_pct, l.work_shift_pp, l.blocks, l.unit.sign_us, l.unit.verify_us
                ),
                tag: "ölçüldü",
            }
        }
    });

    promise.push(match exp {
        None => Row { id: "V8", promise: "Avantaj, daha adil bir referansa (doğrusal BFT) karşı da sürer.", status: "pending", evidence: "Deney çalıştırılmadı.".into(), tag: "ölçüldü" },
        Some(r) => {
            let b = &r.baselines;
            let l = &b.linear;
            let agg = b.aggregate.iter().map(|a| format!("{:.0}× → Green'e göre {:+.0}%", a.units, a.vs_green_pct)).collect::<Vec<_>>().join("; ");
            Row {
                id: "V8",
                promise: "Avantaj, daha adil bir referansa (doğrusal BFT) karşı da sürer.",
                status: if l.messages_per_block < r.green.messages_per_block { "fail" } else { "ok" },
                evidence: format!(
                    "Lider-merkezli doğrusal protokol (HotStuff tarzı, 3 aşama, gerçek Ed25519): blok başına {:.0} mesaj; GreenConsensus {:.0}, PBFT {:.0}. Yani mesajda doğrusal protokol Green'den ≈ {:.0} kat azdır; Green'in mesaj avantajı yalnızca n² referansa göre geçerlidir. CPU'da: Ed25519 imzaları toplanamadığı için her replika q imzayı doğrular, ölçülen {:.1} ms/blok (PBFT'ye göre {}). Toplu imza (BLS) modelinde, doğrulama maliyeti Ed25519'un {} katı varsayımlarıyla: {agg}. Gecikme {:.0} ms (PBFT {:.0}, Green {:.0}). Komite fikri doğrusal protokolle ortogonaldir; birleştirilebilir ama bu ölçülmedi.",
                    l.messages_per_block,
                    r.green.messages_per_block,
                    r.pbft.messages_per_block,
                    r.green.messages_per_block / l.messages_per_block.max(1.0),
                    l.cpu_ms_per_block,
                    match &b.linear_cpu_vs_pbft_pct {
                        Some(x) => format!("{:+.0}% ({})", -x.mean, if x.mean < 0.0 { "daha fazla iş" } else { "daha az iş" }),
                        None => "ölçülemedi".to_string(),
                    },
                    b.aggregate.iter().map(|a| format!("{:.0}", a.units)).collect::<Vec<_>>().join("/"),
                    l.latency_ms_mean,
                    r.pbft.latency_ms_mean,
                    r.green.latency_ms_mean,
                ),
                tag: "ölçüldü",
            }
        }
    });

    // ---- overall answer, strictly from the evidence above
    let verdict = match exp {
        None => Verdict { level: "pending", text: format!("Bu oturumda deney çalıştırılmadı: mesaj azalması hesaplandı (−%{msg_red:.0}), CPU ve enerji için \"Deneyi çalıştır\". Kayıtlı ölçüm: {}.", RECORDED_RAPL.summary()) },
        Some(r) if !r.rapl.readable && r.n == RECORDED_RAPL.n && r.k == RECORDED_RAPL.k && r.green.finalized_pct + 0.5 >= r.pbft.finalized_pct && p <= target => Verdict {
            level: "supported",
            text: format!("Bu deney koşullarında destekleniyor, ama sorudaki nedenle değil. Enerji bu cihazda ölçülemedi (RAPL okunamıyor); aynı yapılandırmanın kayıtlı ölçümü: {}. Bu cihazda ölçülen: mesaj −%{:.0}, CPU süresi {}, işlem başarısı korundu, gecikme {:+.0} ms. Azalmanın kaynağı uyarlanabilir komite boyutudur; 'enerji farkındalıklı' lider seçiminin payı toplam işin yüzde puanının binde birinden azıdır (Vaat V7). Referans n² mesajlı PBFT'dir; lider-merkezli doğrusal bir BFT çok daha az mesaj gönderir (Vaat V8). Güvenlik yalnızca saldırgan ≤ {m}/{n} varsayımı altında PBFT kadardır. Kapsam: tek makine, simüle ağ, yalnızca CPU paketi.", RECORDED_RAPL.summary(), (1.0 - r.green.messages_per_block / r.pbft.messages_per_block) * 100.0, match &r.cpu_reduction_pct { Some(c) => format!("−%{:.0} ± {:.0}", c.mean, c.ci95), None => "azaldı".into() }, r.green.latency_ms_mean - r.pbft.latency_ms_mean),
        },
        Some(r) if !r.rapl.readable => {
            let cpu = match (&r.cpu_reduction_pct, &r.baselines.green_with_cert_reduction_pct) {
                (Some(c), Some(w)) => format!("CPU süresi −%{:.0} ± {:.0} (sertifika doğrulaması dahil −%{:.0} ± {:.0})", c.mean, c.ci95, w.mean, w.ci95),
                (Some(c), None) => format!("CPU süresi −%{:.0} ± {:.0}", c.mean, c.ci95),
                _ => "CPU süresi azaldı".into(),
            };
            Verdict {
                level: "partial",
                text: format!("Kısmen destekleniyor. Ölçülen: mesaj −%{:.0}, {cpu}, {}. Ölçülemeyen: enerjinin kendisi (RAPL izni yok). Bu yüzden 'daha az enerji tüketir' iddiası henüz kanıtlanmış değildir; CPU süresi yalnızca yaklaşık göstergedir. Azalmanın kaynağı komite boyutudur; 'enerji farkındalıklı' lider seçiminin payı ölçüldü ve toplam işin yüzde puanının binde birinden azıdır (Vaat V7). Referans n² mesajlı PBFT referansıdır; lider-merkezli doğrusal bir BFT blok başına çok daha az mesaj gönderir (Vaat V8). Güvenlik yalnızca varsayılan saldırgan sınırı ({m}/{n}) içinde PBFT kadar güvenlidir, sınır aşılırsa azalır; gecikme biraz artar.", (1.0 - r.green.messages_per_block / r.pbft.messages_per_block) * 100.0, if r.green.finalized_pct + 0.5 >= r.pbft.finalized_pct { "işlem başarısı korundu" } else { "işlem başarısı düştü" }),
            }
        }
        Some(r) => match &r.energy_reduction_pct {
            Some(e) if e.mean - e.ci95 > 0.0 && r.green.finalized_pct + 0.5 >= r.pbft.finalized_pct && p <= target => Verdict {
                level: "supported",
                text: format!("Bu deney koşullarında destekleniyor: CPU paket enerjisi −%{:.1} ± {:.1} (RAPL, %95 güven aralığı), işlem başarısı korundu, güvenlik riski ≤ {target:.0e}, gecikme {:+.0} ms. Güvenlik yalnızca saldırgan ≤ {m}/{n} varsayımı altında PBFT kadardır. Kapsam: tek makine, simüle ağ, yalnızca CPU paketi.", e.mean, e.ci95, r.green.latency_ms_mean - r.pbft.latency_ms_mean),
            },
            Some(e) => Verdict { level: "not_supported", text: format!("Bu koşullarda enerji azalması kanıtlanamadı: −%{:.1} ± {:.1}. Blok sayısını artırıp tekrarlayın.", e.mean, e.ci95) },
            None => Verdict { level: "partial", text: "RAPL okundu ama güven aralığı için yeterli küme yok; blok sayısını artırıp tekrarlayın.".into() },
        },
    };

    let promise: Vec<Row> = promise.into_iter().map(|mut r| { r.evidence = dec(&r.evidence); r }).collect();
    let verdict = Verdict { level: verdict.level, text: dec(&verdict.text) };

    Project {
        region_id: REGION_ID,
        region_name: REGION_NAME,
        question: QUESTION,
        problem,
        solution,
        promise,
        verdict,
        emission: emission_rows(),
        emission_note: emission_note(),
        limits: limits(s),
        references: REFERENCES,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::city::{EF_GAS, EF_GRID};

    #[test]
    fn city_constants_match_the_sourced_values() {
        assert!((EF_GRID * 1000.0 - GRID_G_KWH).abs() < 0.05, "EF_GRID must equal the EEA value");
        assert!((EF_GAS * 1000.0 - GAS_G_KWH).abs() < 0.5, "EF_GAS must equal the IPCC AR5 direct median");
    }

    #[test]
    fn gas_factor_is_consistent_with_fuel_carbon_and_efficiency() {
        // 56 100 kg/TJ ÷ 0.55 efficiency, in g/kWh_el, must agree with the IPCC AR5 median within 2 %
        let from_fuel = gas_factor_from_fuel();
        assert!((from_fuel - GAS_G_KWH).abs() / GAS_G_KWH < 0.02, "fuel-based check {from_fuel:.1} g/kWh vs {GAS_G_KWH}");
    }

    #[test]
    fn decimal_comma_only_between_digits() {
        assert_eq!(dec("183.4 g. Sonra 5.1e-3 ve v. 2"), "183,4 g. Sonra 5,1e-3 ve v. 2");
    }

    #[test]
    fn the_recorded_energy_run_is_consistent() {
        let r = &RECORDED_RAPL;
        // the paired reduction and the ratio of the means must tell the same story (within a point)
        let ratio = (1.0 - r.green_j / r.pbft_j) * 100.0;
        assert!((ratio - r.reduction_pct).abs() < 1.0, "{ratio:.1} vs {}", r.reduction_pct);
        assert!(r.run_range.0 <= r.reduction_pct && r.reduction_pct <= r.run_range.1);
        assert_eq!((r.n, r.k), (100, 61), "the default configuration");
        assert!(dec(&r.summary()).contains("−%52,8 ± 0,3"));
    }

    #[test]
    fn every_cited_reference_exists() {
        for r in REFERENCES {
            assert!(r.url.starts_with("https://"), "{}", r.id);
        }
        assert!(reference("K1").is_some() && reference("K10").is_some() && reference("K14").is_some() && reference("K15").is_some());
    }
}
