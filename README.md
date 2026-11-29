# GreenConsensus

**Mikro şebekede yenilenebilir enerji paylaşımını yöneten, her tahsisi doğrulanabilir bir kayda yazan ve bu kaydı tutan konsensüsün enerji maliyetini *ölçerek* araştıran bir enerji yönetimi platformu prototipi.**

![Rust](https://img.shields.io/badge/engine-Rust-b7410e?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/UI-React%2019%20%2B%20TypeScript-3178c6?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/3D-Three.js-111?logo=threedotjs&logoColor=white)
![Durum](https://img.shields.io/badge/durum-prototip%20%C2%B7%20sim%C3%BClasyon-orange)

![GreenConsensus bölünmüş ekran: solda ev sahibi telefonu, sağda şebeke operatör konsolu](docs/img/01-bolunmus-ekran.jpg)

> [!IMPORTANT]
> Bu bir **simülasyon** prototipidir. Gerçek elektrik aktarılmaz, gerçek bir blockchain ağı kurulmaz, gerçek enerji tasarrufu iddia edilmez.
> Gerçek olanlar: hesaplamalar (güneş geometrisi, enerji dengesi, hipergeometrik risk), SHA-256 hash zinciri, konsensüs deneyindeki Ed25519 imzaları ve izin verildiğinde RAPL sayacından okunan CPU enerjisi.
> Her sayı ve cümle `kaynaklı / hesaplandı / ölçüldü / model / varsayım` etiketlerinden birini taşır (bkz. [Bölüm 8](#8-her-iddia-etiketli-ve-kaynaklı)).

**İçindekiler**
1. [Araştırma sorusu ve bugünkü cevap](#1-araştırma-sorusu-ve-bugünkü-cevap)
2. [Problem ve çözüm](#2-problem-ve-çözüm)
3. [Neler var: ürün turu](#3-neler-var-ürün-turu)
4. [Mimari](#4-mimari)
5. [Simülasyon motoru](#5-simülasyon-motoru)
6. [Konsensüs deneyi](#6-konsensüs-deneyi)
7. [Doğrulanabilir kayıt defteri](#7-doğrulanabilir-kayıt-defteri)
8. [Her iddia etiketli ve kaynaklı](#8-her-iddia-etiketli-ve-kaynaklı)
9. [Mimari kararlar ve gerekçeleri](#9-mimari-kararlar-ve-gerekçeleri)
10. [Sınırlar ve bilinen boşluklar](#10-sınırlar-ve-bilinen-boşluklar)
11. [Çalıştırma](#11-çalıştırma)
12. [Test ve doğrulama](#12-test-ve-doğrulama)
13. [Yol haritası](#13-yol-haritası)
14. [Kaynakça](#14-kaynakça)
15. [Üçüncü taraf bileşenler](#15-üçüncü-taraf-bileşenler)

---

## 1. Araştırma sorusu ve bugünkü cevap

> **Enerji paylaşımı odaklı bir blockchain ağında, enerji tüketimini dikkate alan uyarlanabilir bir PoS-BFT mekanizması, standart PoS-BFT'ye kıyasla güvenlik ve işlem performansını koruyarak daha az enerji tüketebilir mi?**

Arayüzdeki **Araştırma özeti** sayfası bu cevabı canlı hesaplar; son ölçümde (100 doğrulayıcı, 20 saldırgan, 20 blok, Ed25519):

| Vaat | Sonuç | Durum | Etiket |
|---|---|---|---|
| **V1** Güvenlik hedefi korunur | k = 61 komitesini ele geçirmek için ⌈61/3⌉ = 21 saldırgan gerekir, oysa 20 var → risk tam 0. **Yalnızca "saldırgan ≤ 20" varsayımı altında.** Varsayım aşılırsa risk artar, PBFT ise 33'e kadar güvenli. | ödünleşim | hesaplandı |
| **V2** Blok başına mesaj azalır | 15 939 → 5 979 (**−%62**) | sağlandı | ölçüldü (sayıldı) |
| **V3** CPU işi (süre) azalır | 442 → 165 ms/blok, **−%62,7 ± 1,4** (%95 güven aralığı, 10 eşleşmiş küme) | sağlandı | ölçüldü |
| **V4** CPU paket **enerjisi** azalır (RAPL) | **ÖLÇÜLEMEDİ**: bu makinede RAPL okuma izni verilmedi | ölçülemedi | ölçüldü |
| **V5** İşlem başarısı korunur | PBFT %100, GreenConsensus %100 blok onaylandı | sağlandı | ölçüldü |
| **V6** Gecikme artışı sınırlı | ortalama 210 → 259 ms (**+49 ms**), p95 214 → 286 ms | ödünleşim | model |

**Bugünkü cevap: "Kısmen destekleniyor."** Mesaj ve CPU süresi belirgin azalıyor; ama sorunun kendisi olan *enerji* henüz ölçülmedi ve CPU süresi enerjinin yerine geçmez. Güvenlik "kayıpsız korunur" denemez: PBFT'nin deterministik 1/3 sınırı, tasarım varsayımına (≤ 20/100) bağlı olasılıksal bir güvenceyle değiştirilir. Arayüz ve PDF'ler bu cümleyi aynen böyle gösterir; RAPL izni verilip deney yeniden çalıştırıldığında cevap kanıta göre kendiliğinden güncellenir.

<p align="center">
  <img src="docs/img/04-arastirma-ozeti.jpg" alt="Araştırma özeti sayfası: soru, canlı cevap, problem ve çözüm" width="92%">
</p>

---

## 2. Problem ve çözüm

**Problem** (kaynaklı; ayrıntı ve künyeler Araştırma özeti sayfasında):

- **P1** AB elektriğinin karbon yoğunluğu 1990'da 500,6 g CO₂e/kWh iken 2024'te **183,4**'e düştü (−%63) [K1]. Yenilenebilirin yerelde, fazlası boşa gitmeden kullanılması bu kazancın devamıdır.
- **P2** AB, 2024 elektrik piyasası reformuyla (Directive (EU) 2024/1711) tüketicilerin enerji paylaşımı sözleşmeleri yapabilmesini düzenledi [K4]; blockchain tabanlı mahalle pazarları da denendi (Brooklyn Microgrid) [K9]. "Kim kime ne zaman ne kadar enerji verdi" sorusunun tarafsız, doğrulanabilir bir kaydı gerekir (bu çıkarım bize ait).
- **P3** Bu kaydı tutan konsensüsün enerji maliyeti tasarıma bağlıdır: PBFT'de her blokta doğrulayıcıların hepsi birbirine mesaj gönderir (n² büyüme) [K5]; Ethereum'un iş kanıtından stake kanıtına geçişi tahmini yıllık elektriği 22,9 TWh'tan 2 600 MWh'a indirdi [K8]. Mikro şebekede bu seçimi **ölçen** bir karşılaştırma gerekir.

**Çözüm:**

1. **Enerji paylaşım platformu (S1):** Rust motoru 20 evlik "Çamlık" mikro şebekesini ve 42 binalı bir şehri simüle eder; evler çatı GES, batarya, elektrikli araç ve ısıtma cihazlarıyla enerjiyi önce kendi içinde, sonra komşularla paylaşır.
2. **Doğrulanabilir kayıt (S2):** Her enerji tahsisi SHA-256 hash zincirine yazılır, zincir her an doğrulanabilir.
3. **Uyarlanabilir komite (S3):** Bloklar tüm N doğrulayıcıyla değil, stake ağırlıklı rastgele **k kişilik komiteyle** onaylanır. k, hedef güvenlik riskinden hipergeometrik dağılımla **hesaplanır**, varsayılmaz.
4. **Ölçülen enerji (S4):** Enerji beyan edilmez, ölçülür: aynı iş yükü iki yöntemde gerçek Ed25519 imzalarıyla çalıştırılır, CPU paket enerjisi RAPL sayacından okunur. İzin yoksa enerji satırı boş kalır, tahmin yazılmaz.
5. **Kaynaklı CO₂ (S5):** AB (EU-27) katsayılarıyla yapılır; her katsayının kaynağı raporda yer alır.

**Konumlandırma:** Türkiye'de evden eve doğrudan satış iddia edilmez; ürün, yetkili işletmecinin (ör. dağıtım şirketi) kullanacağı bir **karar destek platformudur**. "İlk biz yaptık" da denmez: enerji farkındalıklı doğrulayıcı seçimi ve mikro şebeke konsensüs karşılaştırmaları literatürde var [K6, K9, K10]. Katkı, *aynı iş yükünde PBFT ile yan yana ölçülmüş* enerji, güvenlik riski ve gecikme ödünleşimidir.

---

## 3. Neler var: ürün turu

Arayüz **bölünmüş ekrandır**: solda ev sahibinin telefonu (açık tema), sağda şebeke operatörünün konsolu (koyu tema, macOS penceresi: kırmızı/sarı düğme küçültür, yeşil düğme tam ekran yapar). İkisi **aynı canlı simülasyonu** gösterir; telefondan bir cihazı kapatınca konsoldaki tüketim anında değişir.

### Operatör konsolu

12 bölüm: *Genel bakış · Şebeke haritası · Evler · Üretim tesisleri · Trafo ve hatlar · Enerji paylaşımı* — *Araştırma özeti · Konsensüs · Kayıt defteri · Senaryolar* — *Raporlar (PDF) · Ayarlar*.

| | |
|---|---|
| ![Şebeke haritası: canlı tek hat şeması](docs/img/02-sebeke-haritasi.jpg) | ![Konsensüs laboratuvarı](docs/img/03-konsensus.jpg) |
| **Şebeke haritası.** 154 kV → TM-1 → 34,5 kV bara → bölge fiderleri → TR-1 → 0,4 kV Çamlık. Kesik çizgiler akış yönünde hareket eder, kalınlık güce göre değişir; kesicilere tıklanınca hat açılıp kapanır. | **Konsensüs laboratuvarı.** Doğrulayıcı havuzu, bu bloğun komitesi ve lideri, risk–maliyet eğrileri ve PBFT ↔ GreenConsensus karşılaştırma tablosu (her satırda kaynak etiketi). |

**Genel bakış** sayfasında şehrin izometrik 3D görünümü vardır: apartman mahalleleri, plazalar, OSB fabrikaları, cami, AVM + şarj istasyonu, DGKÇS-1 doğalgaz santrali, TM-1 trafo merkezi, GES-2 tarlası, RES-2 rüzgâr çiftliği ve Çamlık'ın 20 müstakil evi. Gece pencereler ve minare yanar, santral dumanı üretimle büyür, türbinler döner, binalara tıklanınca bilgi kartı açılır.

**Operatör kontrolleri:** santral aç/kapa ve üst sınır, GES-2 arızası, RES-2 bakımı, ulusal şebeke kesintisi (**ada modu**), OSB talep yönetimi (fabrika yükünün %25'i kaydırılır), AVM akıllı şarj, bina/fabrika durdurma, senaryo ve hız seçimi (1×, 60×, 600×). Olaylar UYARI / OPERATÖR olarak kayda geçer.

**Raporlar (PDF):** günlük şebeke özeti, konsensüs deney raporu, ev enerji raporu ve 4 sayfalık araştırma özeti (soru, cevap, problem, çözüm, vaat–kanıt, CO₂ tablosu, sınırlar, kaynakça). Hepsi anlık simülasyondan üretilir.

### Ev sahibi telefonu

| | |
|---|---|
| ![Telefon, Evim sekmesi](docs/img/06-telefon-evim.jpg) | ![Telefon, Cihazlar sekmesi](docs/img/07-telefon-cihazlar.jpg) |
| **Evim:** tek ev 3D (çatı GES, batarya, ısı pompası, güneş panelli otopark, şarj olan araç), hızlı termostat, araç durumu, "güneş enerjisi şu an nereye gidiyor", günlük üretim–tüketim grafiği, son olaylar. | **Cihazlar:** termostat (gündüz/gece), batarya yedek seviyesi, cihazları aç/kapa veya **güneş saatine planla** ("en geç bitiş" saatiyle), araç planı. **Paylaşım** sekmesinde komşu paylaşımı anahtarı (kapalıyken fazla enerji şebekeye gider). |

Araç günleri gerçekçi akar: hafta içi ~%88 ihtimalle işe gider, izin günlerinde veya hafta sonlarında evde kalır ya da gezmeye çıkar; yolda şarj düzeyi kilometreye göre düşer ve araç yoldayken telefondaki 3D evde görünmez.

---

## 4. Mimari

### 4.1 Genel görünüm

```mermaid
flowchart LR
  subgraph Browser["Tarayıcı · web/ · Vite + React 19 + TypeScript"]
    UI["Telefon (ev sahibi) + Operatör konsolu<br/>12 bölüm · Three.js 3D sahneler"]
    Hooks["api.ts<br/>useEngine (SSE) · useHistory"]
    UI --- Hooks
  end

  subgraph Server["crates/gc-server · Rust + axum 0.8 · :8787"]
    Api["axum yönlendirici<br/>/api/stream (SSE) · /api/* (GET, POST)"]
    Tick["250 ms tick<br/>sim.advance(dt)"]
    Snap["snapshot.rs<br/>JSON anlık görüntü"]
    Pdf["report.rs<br/>PDF (printpdf + DejaVu)"]
    Static["web/dist<br/>statik sunum"]
  end

  subgraph Core["crates/gc-core · Rust · G/Ç yok, saf hesap"]
    Sim["sim.rs<br/>mikro şebeke · cihazlar · araçlar"]
    City["city.rs<br/>42 bina · santral · ada modu"]
    Wx["weather.rs<br/>güneş · bulut · rüzgâr"]
    Led["ledger.rs<br/>SHA-256 hash zinciri"]
    Cons["consensus.rs<br/>PBFT ↔ komite · deney"]
    Rapl["rapl.rs<br/>CPU enerji sayacı"]
    Src["sources.rs<br/>iddialar · katsayılar · kaynakça"]
  end

  Hooks <-->|"SSE akışı ↓ komutlar ↑"| Api
  Api -->|"komutlar"| Sim
  Tick -->|"advance"| Sim
  Tick --> Snap
  Snap -->|"yayın"| Api
  Api --> Pdf
  Pdf --> Src
  Sim --> City
  Sim --> Wx
  Sim --> Led
  Led --> Cons
  Cons --> Rapl
  Sim --> Src
  Static -.->|"üretimde tek port"| Hooks
```

İki katmanlı Rust ayrımının nedeni: **`gc-core` hiçbir G/Ç yapmaz** (dosya, ağ, saat okuması yok; RAPL okuyucusu hariç ve o da izin yoksa boş döner). Tüm simülasyon, tohumdan (seed = 7) deterministik üretilir ve `cargo test` ile ağ olmadan sınanabilir. `gc-server` yalnızca zamanı ilerletir, sonucu yayınlar ve komutları iletir.

### 4.2 Canlı veri akışı

```mermaid
sequenceDiagram
  autonumber
  participant UI as React (tarayıcı)
  participant API as gc-server (axum)
  participant Sim as gc-core::Sim

  UI->>API: GET /api/stream (EventSource)
  loop her 250 ms
    API->>Sim: advance(0,25 sn × hız)
    Note right of Sim: 30 sn'lik alt adımlar:<br/>hava, cihazlar, tahsis, defter
    API->>API: snapshot(sim) → JSON (~55 KB)
    API-->>UI: SSE mesajı (broadcast kanalı)
  end
  UI->>API: POST /api/home/E07/thermostat
  API->>Sim: set_thermostat(...)
  API-->>UI: ok
  Note over UI: sonraki SSE karesi yeni durumu taşır
```

Arayüz hiçbir yerde durumu kendisi hesaplamaz; tek doğruluk kaynağı Rust'tır. Bağlantı koparsa `EventSource` 1,5 sn sonra yeniden bağlanır ve arayüz "Rust motoruna bağlanılamadı" ekranına düşer.

### 4.3 Kod yapısı

```text
greenconsensus/
├── Cargo.toml                    # workspace (gc-core, gc-server)
├── crates/
│   ├── gc-core/src/              # simülasyon motoru, G/Ç yok
│   │   ├── sim.rs                # mikro şebeke: tahsis sırası, cihazlar, araç günleri, bloklar
│   │   ├── spec.rs               # 20 ev: seed'li rastgele ekipman profilleri (2026 piyasası)
│   │   ├── weather.rs            # NOAA güneş konumu, Haurwitz, Kasten-Czeplak, rüzgâr eğrisi, 4 senaryo
│   │   ├── city.rs               # 42 bina, yük profilleri, santral, GES-2/RES-2, ada modu, CO₂
│   │   ├── consensus.rs          # PBFT referansı, komite, hipergeometrik risk, deney (Ed25519)
│   │   ├── ledger.rs             # hash zinciri ve doğrulama
│   │   ├── rapl.rs               # Linux powercap (RAPL) okuyucu
│   │   └── sources.rs            # iddialar, CO₂ katsayıları, K1–K10 (tek doğruluk kaynağı)
│   └── gc-server/
│       ├── assets/               # DejaVuSans (PDF'te Türkçe karakterler)
│       └── src/                  # main.rs (axum, tick, SSE) · snapshot.rs · report.rs (PDF)
├── web/                          # Vite + React + TypeScript
│   └── src/
│       ├── phone/PhoneApp.tsx    # ev sahibi uygulaması (4 sekme)
│       ├── console/              # Console.tsx, views.tsx, GridDiagram.tsx, ProjectView.tsx
│       ├── three/                # models.ts, scenes.ts, cityModels.ts, cityScene.ts, View3D.tsx
│       ├── ui/LineChart.tsx      # tek eksenli, hover ipuçlu grafik
│       └── api.ts · types.ts · format.ts
├── docs/
│   ├── img/                      # README görselleri (ekran görüntüleri + SVG grafikler)
│   └── figures/make_figures.py   # SVG grafikleri üretir (Rust formüllerinin birebir portu)
├── mockups/                      # ilk tasarım maketleri (ana kod değil)
└── scripts/dev.sh                # motoru derler, iki sunucuyu açar
```

### 4.4 API

| Uç | Yöntem | Ne yapar |
|---|---|---|
| `/api/stream` | GET (SSE) | 250 ms'de bir tüm anlık görüntü |
| `/api/state` · `/api/history` · `/api/city` | GET | tek kare · 5 dk'lık örnekler ve senaryolar · 42 binalık yerleşim |
| `/api/control` | POST | duraklat, hız, senaryo |
| `/api/city/control` | POST | santral, GES-2/RES-2, ulusal şebeke kesintisi, OSB talep yönetimi, AVM akıllı şarj, bina durdurma |
| `/api/home/{id}/device/{dev}` | POST | cihaz aç/kapa/planla (`deadline` = "en geç bitiş") |
| `/api/home/{id}/ev` | POST | şarj modu ve `action` = `stay` · `go` · `return` · `times` |
| `/api/home/{id}/thermostat` · `/battery` · `/share` | POST | gündüz/gece hedefi · yedek %10–90 · komşu paylaşımı |
| `/api/home/{id}/history` | GET | evin 24 saatlik örnekleri ve o eve ait olaylar |
| `/api/consensus/risk` · `/config` | GET · POST | komite riski eğrisi · N, saldırgan oranı, hedef risk |
| `/api/consensus/experiment` | GET · POST | deney durumu/sonucu · başlat (`blocks`: 2–200) |
| `/api/project` | GET | soru, cevap, problem, çözüm, vaat–kanıt, sınırlar, kaynakça (canlı) |
| `/api/ledger` · `/api/ledger/verify` | GET | son 200 blok · zincir doğrulaması |
| `/api/report/{gunluk\|konsensus\|ev-E07\|ozet}.pdf` | GET | anlık PDF rapor |

---

## 5. Simülasyon motoru

Zaman adımı **30 sn**'dir; sunucu her 250 ms'de `hız × 0,25 sn` ilerletir (1×, 60×, 600×). Başlangıçta 27 Kasım 00:00 → 13:40 arası önceden simüle edilir, böylece arayüz açılır açılmaz gün içi grafikler dolu gelir.

### 5.1 Mikro şebekede enerji tahsis sırası

20 ev (fider A: E01–E10, fider B: E11–E20) 400 kVA'lık TR-1 trafosuna bağlıdır; ortak varlıklar GES-1 (60 kWp), RES-1 (30 kW rüzgâr) ve 200 kWh / 100 kW topluluk bataryasıdır.

```mermaid
flowchart LR
  A["1 · kendi çatı GES'i<br/>yükü karşılar"] --> B["2 · kendi elektrikli aracı<br/>şarj modu: güneş · gece · hemen · kapalı"]
  B --> C["3 · kendi bataryası<br/>yedek seviyesine kadar"]
  C --> D["4 · komşular + GES-1 + RES-1<br/>orantılı paylaşım"]
  D --> E["5 · topluluk bataryası"]
  E --> F["6 · TR-1 üzerinden<br/>şehir / ulusal şebeke"]
  D -.- N["iletim verimi η<br/>0,97 aynı fider · 0,95 çapraz fider<br/>0,96 tesis"]
```

Her başarılı tahsis (kim → kim, gönderilen kWh, ulaşan kWh, η) hash zincirine yazılır. Ev sahibi paylaşımı kapatırsa o evin fazla enerjisi komşulara değil şebekeye gider.

**Cihazlar:** ısıtma (ısı pompası / kombi / klima), çamaşır makinesi ("güneş saatinde" başlamak üzere bekler), bulaşık makinesi, fırın, termosifon. Her birinin programı ve kW değeri vardır; cihazlara "en geç bitiş" saati verilebilir.

**Ekipman profilleri** `spec.rs` içinde tohumdan (seed 7) üretilir: çatı GES 3–10 kWp (435 W panel), batarya 0/5/10/15 kWh LFP, ~%30 evde çatı GES yok (kiracı/gölge), bazı evlerde elektrikli araç (Togg T10X 52,4/88,5 kWh, Tesla Model Y, BYD Atto 3, Renault Megane E-Tech) ve 7,4/11 kW şarj.

### 5.2 Hava ve üretim modeli

| Girdi | Model |
|---|---|
| Güneş konumu, gündoğumu/batımı | NOAA güneş geometrisi, konum Ankara |
| Açık gökyüzü ışınımı | Haurwitz |
| Bulut etkisi | Kasten–Czeplak |
| Panel | 30° güneye bakan, ışınım → kWp başına kW |
| Rüzgâr | kübik güç eğrisi: devreye giriş 3 m/s, anma 11,5 m/s, kesme 25 m/s (hız ×1,15 göbek yüksekliği çarpanı) |
| Senaryolar | *Kasım · açık gün* · *parçalı bulutlu* · *kapalı ve rüzgârlı* · *soğuk ve açık* (ayazda ısı pompaları yüklenir) |

### 5.3 Şehir ve ada modu

`city.rs`, 42 binalı şehri tek kaynak olarak tutar (`/api/city` ile arayüze gider): 29 apartman (506 daire), 6 plaza, 4 OSB fabrikası (tekstil, gıda, lojistik, metal), cami, AVM (6 × 22 kW şarj) ve okul. Yük profilleri hafta içi/hafta sonu ayrılır: konut akşam tepesi, ofis 08–19, fabrika vardiyaları, AVM 10–22; camide namaz saatleri güneşten hesaplanır, cuma öğlesi daha yoğundur.

```mermaid
flowchart TD
  L["Şehir talebi"] --> R["1 · yerel yenilenebilir<br/>GES-2 4 MWp · RES-2 4×2,5 MW"]
  R --> G["2 · DGKÇS-1 doğalgaz<br/>24 MW kapasite sınırı"]
  G --> N["3 · ulusal şebeke<br/>TM-1 154/34,5 kV · 50 MVA"]
  N -. "ulusal şebeke kesintisi" .-> I{"Ada modu"}
  I -- "arz yetmezse" --> SH["yük atılır<br/>OSB → plaza → AVM → merkez → yeni → toki"]
  I -- "yenilenebilir fazlası varsa" --> OK["fazla kısılır"]
```

**CO₂ hesabı** santralden ve şebekeden alınan enerjiyi *salım*, yerel yenilenebilir üretimi *önlenen* olarak sayar. "Önlenen CO₂" **aralık** olarak verilir: alt sınır yenilenebilirin yerini AB şebeke ortalamasının (183,4 g/kWh), üst sınır marjinal doğalgazın (370 g/kWh) alması varsayımıdır. Yaşam döngüsü salımı (PV 41–48, rüzgâr 11, gaz 490 g/kWh) toplamlara girmez, raporda bilgi olarak yazılır.

---

## 6. Konsensüs deneyi

### 6.1 İki yöntem

| | **PBFT referansı** | **GreenConsensus** |
|---|---|---|
| Onaylayan | tüm N doğrulayıcı | stake ağırlıklı rastgele **k** kişilik komite |
| Mesaj/blok | N² ile büyür (hazırlık ve onay aşamalarında herkes herkese) | k² ile büyür + (N − k) sertifika mesajı |
| Güvenlik koşulu | kötü niyetli < N/3 (deterministik) | komitede ≥ ⌈k/3⌉ saldırgan çıkma olasılığı ≤ hedef (**hesaplanır**) |
| Lider | blok hash'inden | komite içinde, güneş fazlası en yüksek evdeki dürüst üye |

```mermaid
sequenceDiagram
  participant L as Lider
  participant C as Komite üyeleri (k)
  participant R as Havuzun geri kalanı (N-k)
  Note over L,C: komite = blok hash'inden seçilen k kişi.<br/>Eşit stake olduğu için seçim düzgün örneklemedir.
  L->>C: pre-prepare (k-1 mesaj)
  C->>C: prepare (herkes herkese, ≈ k²)
  C->>C: commit (herkes herkese, ≈ k²)
  C->>R: onay sertifikası (N-k mesaj)
  Note over R: PBFT referansında k = N, sertifika yok
```

**Güvenlik ağırlığı yalnızca stake'ten gelir.** Enerji, güvenliği belirlemez; yalnızca güvenlik şartını zaten sağlayan komite üyeleri arasında *görev planlamasını* (lider seçimini) etkiler. Bu, "enerjiyi güvenlikle takas etme" tuzağını (az enerjili düğüm = az güvenlik) tasarımdan çıkarır.

### 6.2 Komite boyutu hesaplanır

N doğrulayıcının m'si kötü niyetliyse ve k kişilik komite düzgün çekiliyorsa, komitede en az ⌈k/3⌉ saldırgan çıkma olasılığı **tam hipergeometrik** toplamdır (`consensus::p_fail`). Komite boyutu, hedef riski sağlayan en küçük k'dir (`k_for_target`). Varsayılan: N = 100, m = 20 (%20), hedef ≤ 1e-6 → **k = 61**.

![Blok başına mesaj sayısı, doğrulayıcı sayısına göre](docs/img/mesaj-karsilastirma.svg)

| N | saldırgan (%20) | k | PBFT mesaj/blok | GreenConsensus | fark |
|---:|---:|---:|---:|---:|---:|
| 20 | 4 | 13 | 627 | 283 | −%55 |
| 50 | 10 | 31 | 3 969 | 1 549 | −%61 |
| **100** | **20** | **61** | **15 939** | **5 979** | **−%62** |
| 200 | 40 | 97 | 63 879 | 15 175 | −%76 |

*(Model değerleri; N = 100 satırı deneyde sayılan değerle birebir aynıdır. N = 10 ev ölçeğinde komite örneklemenin anlamı yoktur, bu yüzden deney 100 simüle doğrulayıcıyla yapılır.)*

### 6.3 Ödünleşim: güvenlik

![Saldırgan sayısı arttıkça komitenin ele geçirilme olasılığı](docs/img/guvenlik-odunlesimi.svg)

| Gerçek saldırgan (100 içinde) | 20 | 21 | 25 | 30 | 33 | 34 |
|---|---:|---:|---:|---:|---:|---:|
| GreenConsensus komitesi ele geçirilir (k = 61) | **0** | 6,0e−6 | 5,1e−3 | 0,16 | 0,44 | 0,54 |
| PBFT güvenli mi? | evet | evet | evet | evet | evet | **hayır** |

Güvenlik *yalnızca saldırgan sayısı tasarım varsayımını (≤ 20) aşmazsa* PBFT kadardır. Bu ödünleşim arayüzde V1 satırında ve sınırlarda açıkça yazılır.

### 6.4 Deney protokolü

```mermaid
flowchart LR
  P["Aynı doğrulayıcı havuzu<br/>aynı Ed25519 anahtarları<br/>aynı sentetik iş yükü<br/>50 işlem/blok"] --> C1["Küme 1 (2 blok)<br/>PBFT → Green"]
  C1 --> C2["Küme 2 (2 blok)<br/>Green → PBFT"]
  C2 --> C3["Küme 3 ...<br/>sıra her kümede değişir"]
  C3 --> S["Küme başına azalma eşleştirilir<br/>%95 güven aralığı (Student t)"]
```

- Her blokta gerçek **Ed25519 imzası** atılır ve doğrulanır; CPU süresi (`Instant`) ve RAPL paket enerjisi küme başına okunur.
- PBFT ve Green kümeleri **dönüşümlü** koşulur (sıra her kümede değişir): ısınma, frekans değişimi ve arka plan yükü iki yönteme de eşit dağılır.
- Her kümede azalma yüzdesi hesaplanır; ortalama ve **%95 güven aralığı** (Student t, n ≤ 30 için tablo) raporlanır.
- RAPL okunabiliyorsa boşta güç (800 ms) ölçülür ve net enerji de hesaplanır. Okunamıyorsa enerji alanı **boş kalır**, tahmin yazılmaz.
- Canlı zincirde (ucuz olsun diye) imza yerine SHA-256 kullanılır; imzalı ölçüm yalnızca deneydedir.

RAPL'ı açmak (yeniden başlatmada sıfırlanır):

```bash
sudo chmod a+r /sys/class/powercap/intel-rapl:0/energy_uj
```

---

## 7. Doğrulanabilir kayıt defteri

Her **15 simüle dakikada** bir blok oluşur; blok o aralıktaki tahsisleri (`from → to, kWh gönderilen, kWh ulaşan, η`) taşır ve komite sonucu ile mühürlenir.

```mermaid
flowchart LR
  B0["Blok h-1<br/>hash(h-1)"] --> B1["Blok h<br/>prev = hash(h-1)<br/>tahsisler: E02→E01, E02→E04 …"]
  B1 --> B2["Blok h+1<br/>prev = hash(h)"]
  B1 -.- F["hash(h) = SHA-256(h, zaman, prev,<br/>tüm tahsisler)"]
```

Bir blokta tek bir tahsis bile değiştirilirse o bloğun hash'i ve sonraki tüm `prev_hash` bağlantıları bozulur; `GET /api/ledger/verify` zinciri baştan sona yeniden hesaplayıp ilk bozuk bloğu bildirir. Bu bir **kamusal blockchain değil**, tek düğümde tutulan hash zincirli bir kayıttır (gerekçe için bkz. [Bölüm 9](#9-mimari-kararlar-ve-gerekçeleri)).

<p align="center">
  <img src="docs/img/05-kayit-defteri.jpg" alt="Kayıt defteri sayfası" width="92%">
</p>

---

## 8. Her iddia etiketli ve kaynaklı

`crates/gc-core/src/sources.rs` projenin **tek doğruluk kaynağıdır**: problem, çözüm, vaat–kanıt satırları, sınırlar, CO₂ katsayıları ve K1–K10 kaynakçası orada tanımlıdır. PDF'ler ve arayüz aynı veriyi okur; bir sayı veya künye iki yerde farklı olamaz.

```mermaid
flowchart LR
  S["sources.rs<br/>iddialar · katsayılar · K1–K10"] --> A["GET /api/project"]
  S --> P["PDF raporlar"]
  S --> C["city.rs CO₂ katsayıları<br/>(testle eşitlik kontrolü)"]
  A --> U["Araştırma özeti sayfası"]
  X["son deney sonucu + canlı simülasyon"] --> S
```

| Etiket | Anlamı |
|---|---|
| `kaynaklı` | bir kaynaktan alındı (K numarasıyla) |
| `hesaplandı` | tam olarak hesaplandı (ör. hipergeometrik risk) |
| `ölçüldü` | bu makinede ölçüldü (mesaj sayısı, CPU süresi, RAPL) |
| `model` | simülasyon çıktısı (ör. simüle ağ gecikmesi) |
| `varsayım` | varsayıldı, kanıtlanmadı |

**CO₂ katsayıları** (bölge: AB, EU-27):

| Kaynak | g CO₂e/kWh | Dayanak |
|---|---:|---|
| Şebekeden alınan elektrik | **183,4** | EEA, EU-27, 2024 [K1] (2025 erken tahmini 178,5) |
| Doğalgaz kombine çevrim (doğrudan) | **370** (350–490) | IPCC AR5 Annex III Tablo A.III.2 medyanı [K2] |
| Çapraz kontrol | 367 | 56 100 kg/TJ [K3] ÷ %55 verim; `cargo test` ±%2 içinde doğrular |

Simüle şehir hâlâ **Ankara hava/yük tabanlıdır**; bu yüzden AB katsayıları "bölge uyarlaması"dır ve Türkiye şebeke katsayısı kullanılmaz. Bu, raporda yazılıdır.

---

## 9. Mimari kararlar ve gerekçeleri

| # | Karar | Seçilen | Neden | Bedeli / dışarıda bırakılan |
|---|---|---|---|---|
| 1 | **Ürünün merkezi** | Enerji paylaşım/verimlilik platformu; konsensüs ürünün *içinde ölçülen* araştırma bileşeni | Kullanıcıya görünen değer enerji yönetimi; konsensüs sorusu da yanıtlanabilir kalır | Konsensüs tek başına bir ürün olarak sunulmaz |
| 2 | **Simülasyon motoru** | Rust, iki crate (`gc-core` saf hesap, `gc-server` ağ) | Konsensüs deneyi *gerçek CPU işi* ölçer; ölçülen iş, yorumlayıcı değil kriptografidir. Tohumlu, deterministik, ağsız test edilebilir | Python'a göre daha yavaş prototipleme |
| 3 | **Arayüz framework'ü** | Vite + React 19 + TypeScript | İstemci tarafı canlı panel; sunucu tarafı render/yönlendirme gerekmez. Rust `web/dist`'i doğrudan sunar → **tek port** | Next.js dışarıda (SSR gereksiz). Düz HTML/JS dışarıda (ölçek) |
| 4 | **3D** | Three.js (vanilla), React bileşeni içinde | Sahneler kare kare imperatif güncellenir (güneş yönü, akış noktaları, gölge önbelleği, ~30 fps sınırı, yavaş GPU'da GTAO kapanır) | react-three-fiber kullanılmadı; sahne kodu React dışında yaşar |
| 5 | **Canlı veri** | SSE, her 250 ms'de tam anlık görüntü | Akış tek yönlü; komutlar sıradan POST. `EventSource` otomatik yeniden bağlanır, proxy/dağıtım basittir | ~55 KB × 4/sn ≈ 220 KB/sn istemci başına; fark (delta) gönderimi yok |
| 6 | **Arayüz yerleşimi** | Bölünmüş ekran: telefon + macOS penceresinde konsol, 1800×980 sahne pencereye sığacak şekilde ölçeklenir | İki kullanıcı rolünü (ev sahibi / operatör) *aynı canlı simülasyonda* yan yana gösterir | Mobil tarayıcıda gerçek responsive düzen yok |
| 7 | **Kayıt** | Tek düğümde SHA-256 hash zinciri | Amaç denetlenebilirlik; gerçek varlık/transfer yok, akıllı sözleşme gerekmez | Kamusal zincir, token, dağıtık düğüm yok |
| 8 | **Güvenlik ağırlığı** | Yalnızca stake; enerji yalnızca görev planlaması | Enerji–güvenlik takası tasarım gereği yok | Lider seçimindeki enerji etkisi küçüktür (bkz. [Bölüm 10](#10-sınırlar-ve-bilinen-boşluklar)) |
| 9 | **Komite riski** | Tam hipergeometrik hesap; k hedeften **türetilir** | "Güvenlik korunur" demek yerine bedeli sayıyla gösterir | Eşit stake ve rastgele dağılım varsayımı |
| 10 | **Komite seçimi** | Blok hash'inden (ChaCha8) deterministik | Basit, herkesçe yeniden üretilebilir | VRF değil: seçimden sonra düğüm ele geçirebilen uyarlanabilir saldırgan modellenmedi (Algorand bunu gizli VRF ile ele alır [K6]) |
| 11 | **Enerji ölçümü** | Parametre değil, RAPL ile *ölçüm* | Döngüsel kanıtı (varsayılan enerji → bulunan enerji) engeller | İzin yoksa enerji boş kalır; bu yüzden cevap "kısmen" |
| 12 | **İddiaların kaynağı** | `sources.rs` tek kaynak, her satıra etiket + K numarası | UI/PDF/test aynı veriyi okur; sapma imkânsız | Metinler Rust sabitinde, çeviri/düzenleme koddan geçer |
| 13 | **Durum saklama** | Bellekte, veritabanı yok | Prototip; tohumdan yeniden üretilebilir | Yeniden başlatma durumu sıfırlar, çok kullanıcılı kalıcılık yok |
| 14 | **PDF** | `printpdf` + gömülü DejaVu, font alt kümeleme | Türkçe karakterler ve ek sistem bağımlılığı olmadan | Sayfa düzeni elle kodlanır |
| 15 | **CO₂ bölgesi** | AB (EU-27), kaynaklı katsayılar; "önlenen" aralık | Kaynaksız katsayı yerine doğrulanabilir değer | Şehir Ankara tabanlı olduğundan bölge uyarlamasıdır |
| 16 | **Mevzuat konumu** | Operatör karar destek platformu | Evden eve doğrudan satış iddiası yok | Hukuki kaynaklar (EUR-Lex) bu ortamdan açılamadı, madde numarası yazılmadı |

---

## 10. Sınırlar ve bilinen boşluklar

Arayüzdeki **Sınırlar** listesi (L1–L6) ile tutarlıdır; ek olarak kod okunarak bulunan iki not eklendi (✱).

- **L1 — Tek makine.** Doğrulayıcılar aynı süreçte simüle edilir, ağ gecikmesi 20–80 ms düzgün dağılımdan örneklenir. Sonuç gerçek dağıtık ağın enerjisini değil, iki yöntemin aynı koşullarda *göreli* maliyetini gösterir.
- **L2 — RAPL kapsamı.** RAPL yalnızca CPU paketini okur; ağ, bellek ve diğer bileşenler kapsam dışıdır. Gerçek ağda mesaj azalması ağ enerjisini de düşürebilir, bunu ölçmedik.
- **L3 — Güvenlik varsayıma bağlıdır.** Saldırgan > 20/100 olursa risk PBFT'den hızlı büyür (bkz. [6.3](#63-ödünleşim-güvenlik)). Eşit stake ve rastgele dağılım varsayılır.
- **L4 — Simülasyon.** N = 100 doğrulayıcı simüle edilir; gerçek ağ kurulmadı, gerçek elektrik aktarılmadı.
- **L5 — CO₂ bölgeye bağlıdır.** AB katsayıları; üretim bazlı ortalama (marjinal salım değil); yaşam döngüsü toplamlara girmez.
- **L6 — Özgünlük iddiası yok.** Enerji farkındalıklı doğrulayıcı seçimi ve blockchain mikro şebeke pazarları literatürde var [K9, K10].
- ✱ **Deneyde "güneş fazlasına göre lider" ölçülmüyor.** `run_experiment` lider seçimine güneş fazlası olarak sıfır vektörü verir; yani ölçülen azalma **komite boyutundan** (uyarlanabilir k) gelir. Sorudaki *enerji farkındalıklı* bileşen (lider = güneş fazlası en yüksek ev) yalnızca canlı zincirde çalışır ve enerjiye etkisi ayrıca ölçülmemiştir. Dolayısıyla "enerji farkındalıklı seçim enerjiyi azaltır" iddiası bugün **kanıtsızdır**; kanıtlanan, komite küçültmenin mesaj ve CPU süresini azalttığıdır.
- ✱ **Kaynakların bir kısmı tam okunmadı.** K4, K5, K6, K7, K10'un tam metni okunmadı (künyeler doğrulandı); EUR-Lex ve ACM bu ortamdan açılmadı. `sources.rs` her kaynağın *doğrulama* notunu ayrıca taşır.

**Canlıya alma öncesi bilinen noktalar** (henüz çözülmedi):

- Sunucu `127.0.0.1`'e sabit bağlanır (`main.rs`); bir barındırma ortamı için `0.0.0.0` / `HOST` ayarı gerekir.
- `CorsLayer::permissive()` açıktır ve durum değiştiren `POST` uçlarında kimlik doğrulama yoktur. **Tek bir paylaşılan simülasyon** vardır: herkesin duraklatması, hız değişikliği, santral kapatması ve `POST /api/control` ile `{"reset": true}` göndererek tüm simülasyonu sıfırlaması herkesi etkiler.
- Motor uzun ömürlü bir süreçtir (tick döngüsü + SSE), sunucusuz (serverless) fonksiyonlara doğrudan uymaz.
- Her SSE istemcisi saniyede 4 × ~55 KB alır; çok sayıda eşzamanlı izleyicide bant genişliği hesaba katılmalıdır.

---

## 11. Çalıştırma

**Gereksinimler:** Rust (stable, 2021 edition) ve Node.js ≥ 22.

```bash
# geliştirme: motoru derler, 8787'de açar, Vite'ı 5173'te başlatır
./scripts/dev.sh
# → http://127.0.0.1:5173
```

`dev.sh` varsayılan olarak `~/.cargo/bin/cargo` kullanır (`CARGO` ortam değişkeniyle değiştirilebilir). Vite, `/api` isteklerini Rust sunucusuna proxy'ler.

**Tek port (üretim benzeri):** Rust sunucusu derlenmiş arayüzü doğrudan sunar.

```bash
cargo build --release -p gc-server
(cd web && npm ci && npx vite build)
WEB_DIST=web/dist PORT=8787 ./target/release/gc-server
# → http://127.0.0.1:8787
```

| Ortam değişkeni | Varsayılan | Anlamı |
|---|---|---|
| `PORT` | `8787` | sunucu portu |
| `WEB_DIST` | `web/dist` | derlenmiş arayüz klasörü |
| `GC_ENGINE` (Vite) | `http://127.0.0.1:8787` | geliştirmede proxy hedefi |

İlk açılışta motor 00:00 → 13:40 arasını önceden simüle eder (birkaç saniye). Konsensüs deneyi için konsolda *Konsensüs → Deneyi çalıştır* (veya `POST /api/consensus/experiment` `{"blocks": 20}`).

README görsellerini yeniden üretmek için:

```bash
python3 docs/figures/make_figures.py    # SVG grafikler (yalnızca standart kütüphane)
```

---

## 12. Test ve doğrulama

```bash
cargo test -p gc-core      # 4 test
```

| Test | Neyi güvence altına alır |
|---|---|
| `city_constants_match_the_sourced_values` | şehir CO₂ sabitleri, kaynaklı değerlere (183,4 / 370) eşit |
| `gas_factor_is_consistent_with_fuel_carbon_and_efficiency` | 56 100 kg/TJ ÷ %55 verim, IPCC medyanı 370 ile %2 içinde |
| `decimal_comma_only_between_digits` | Türkçe ondalık virgül yalnızca iki rakam arasındaki noktaya uygulanır |
| `every_cited_reference_exists` | her kaynak bir `https://` adresine sahiptir ve K1/K10 mevcuttur |

`docs/figures/make_figures.py`, Rust formüllerinin Python portunu çalıştırırken uygulamanın gösterdiği değerlere karşı kendini sınar (k = 61, 15 939 → 5 979, 25/30/33 saldırgan için 5,1e−3 / 0,16 / 0,44); biri sapsa betik hata verir.

> Arayüz geliştirme sırasında Playwright betikleriyle sınandı (telefon kontrolleri, uçtan uca konsol akışı); ancak bu betikler **depoda tutulmuyor, otomatik arayüz test paketi henüz yok**. Konsensüs deneyi Rust'ta birim testle kapsanmamıştır; doğrulama deneyin kendi çıktısıyla (vaat–kanıt tablosu) yapılır.

---

## 13. Yol haritası

- [ ] **Canlıya alma** — barındırma yeri kararı açık (motor uzun ömürlü Rust süreci; bkz. [Bölüm 10](#10-sınırlar-ve-bilinen-boşluklar)). Önce `HOST`/`PORT`, kimlik doğrulama ve oturum başına simülasyon kararı.
- [ ] **RAPL ölçümü** — okuma izni verilip deney yeniden çalıştırılınca V4 satırı ve genel cevap kanıta göre güncellenir.
- [ ] **Lider seçiminin enerji etkisini ölç** — deneye gerçek güneş fazlası vektörü verip "enerji farkındalıklı" bileşenin tek başına etkisini ayrı raporla; sınırlara ekle.
- [ ] **"Gece tarifesi" araçları** 00:00'da aynı anda şarja başlıyor (~130 kW tepe); şarjları zamana yay.
- [ ] Otomatik arayüz testleri (Playwright) ve motor için daha fazla birim test (tahsis dengesi, ledger doğrulaması, deney istatistiği).
- [ ] Kaynakların tam metin doğrulaması (K4–K7, K10).

**Yarışma bağlamı:** Proje, *Hackat10 — İklim Değişikliği Hackathonu* için hazırlanan bir yarışma projesidir; organizatörlerin (Enerjisa, EduCat Skills) resmî bir ürünü değildir ve onlarla bağlantılı veya onlar tarafından onaylanmış olduğu iddia edilmez. Teslim için 14 sayfalık pitch deck ayrıca hazırlanır; iddia ve istatistikler bu depodaki kaynaklı verilerden alınır.

---

## 14. Kaynakça

Tam künyeler, "bu projenin aldığı şey" ve "nasıl doğrulandı" notlarıyla birlikte `crates/gc-core/src/sources.rs` içinde ve arayüzdeki *Araştırma özeti → Kaynakça* bölümündedir.

| | Kaynak | Kullanım | Doğrulama |
|---|---|---|---|
| **K1** | EEA (2026), *GHG emission intensity of electricity generation in Europe* | şebeke 183,4 g/kWh (EU-27, 2024) | veri dosyası (CSV) indirilip okundu |
| **K2** | Schlömer vd. (2014), IPCC AR5 WG III, Annex III, Tablo A.III.1–2 | gaz 370 g/kWh (350–490), yaşam döngüsü medyanları, verim %55 | PDF indirilip iki tablo okundu |
| **K3** | IPCC (2006), Vol. 2 Energy, Ch. 2, Tablo 2.2 | doğalgaz 56 100 kg/TJ, çapraz kontrol | PDF indirilip tablo okundu |
| **K4** | Directive (EU) 2024/1711 | AB elektrik piyasası ve enerji paylaşımı çerçevesi | yasama özeti görüldü, EUR-Lex açılamadı |
| **K5** | Castro & Liskov (1999), *Practical Byzantine Fault Tolerance*, OSDI '99 | PBFT referansı, n² mesaj | makale sayfası açıldı, tam metin okunmadı |
| **K6** | Gilad vd. (2017), *Algorand*, SOSP '17 | stake ağırlıklı komiteli BFT literatürde var | DOI çözüldü, tam metin okunmadı |
| **K7** | Khan vd. (2018), *RAPL in Action*, ACM TOMPECS | RAPL ile CPU enerjisi ölçümü ve sınırları | künye arama sonucuyla doğrulandı |
| **K8** | CCRI (2022), *The Merge* | konsensüs tasarımının enerjiye etkisi (−%99,988) | PDF indirilip tablolar okundu (sipariş edilmiş rapor) |
| **K9** | Mengelkamp vd. (2018), *Brooklyn Microgrid*, Applied Energy 210 | blockchain mikro şebeke pazarı öncülü | DOI çözüldü, tam metin okunmadı |
| **K10** | Saleh & Cevik (2025), Sensors 25(21) 6622 | enerji farkındalıklı doğrulayıcı seçimi önceden önerilmiş | yalnızca arama özeti görüldü |

---

## 15. Üçüncü taraf bileşenler

- **DejaVu Sans** (PDF raporlarında Türkçe karakterler için gömülüdür): Bitstream Vera / DejaVu lisansı; telif ve izin metni [`crates/gc-server/assets/DEJAVU-LICENSE.txt`](crates/gc-server/assets/DEJAVU-LICENSE.txt) dosyasındadır.
- Rust ve npm bağımlılıkları `Cargo.lock` ve `web/package-lock.json` içinde sabitlenmiştir; kendi lisanslarıyla gelir.
- Görsel referans: tasarım sırasında bir inverter izleme uygulamasının ekran görüntüsüne yalnızca teknik referans olarak bakıldı; hiçbir görsel varlık kopyalanmadı, tüm 3D modeller bu projeye aittir.
