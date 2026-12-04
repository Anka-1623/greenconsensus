# GreenConsensus

**Mikro şebekede yenilenebilir enerji paylaşımını yöneten, her tahsisi doğrulanabilir bir kayda yazan ve bu kaydı tutan konsensüsün enerji maliyetini *ölçerek* araştıran bir enerji yönetimi platformu prototipi.**

![Rust](https://img.shields.io/badge/engine-Rust-b7410e?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/UI-React%2019%20%2B%20TypeScript-3178c6?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/3D-Three.js-111?logo=threedotjs&logoColor=white)
![Durum](https://img.shields.io/badge/durum-prototip%20%C2%B7%20sim%C3%BClasyon-orange)

**Canlı demo:** [greenconsensus.vercel.app](https://greenconsensus.vercel.app) (Vercel, **motor ziyaretçinin tarayıcısında çalışır**, sunucu ve kullanım kredisi yok; bkz. [4.6](#46-tarayıcıda-çalışan-motor-webassembly)). Rust sunucusunu kullanan sürüm de yedek olarak açık: [greenconsensus-production.up.railway.app](https://greenconsensus-production.up.railway.app) (ücretsiz plan, aylık kredisi sınırlı, boştayken uyur; bkz. [Bölüm 11](#11-çalıştırma)). İkisinde de her cihaz kendi bağımsız simülasyonunu çalıştırır.

![GreenConsensus bölünmüş ekran: solda ev sahibi telefonu, sağda şebeke operatör konsolu](docs/img/01-bolunmus-ekran.jpg)

> [!IMPORTANT]
> Bu bir **simülasyon** prototipidir. Gerçek elektrik aktarılmaz, kendi blockchain ağımız kurulmaz, gerçek enerji tasarrufu iddia edilmez. Canlı sitede blok özetleri Avalanche'ın **test ağı** Fuji'ye yazılır ([docs/fuji.md](docs/fuji.md)).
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


### Gerçek telefonda (mobil düzen)

Masaüstünde ekran bölünmüş bir sahnedir; **telefonda (≤ 820 px genişlik) tek sütuna döner**: ev sahibi uygulaması sahte telefon çerçevesi olmadan tam ekran açılır, üst çubuktaki anahtarla **Ev sahibi ⇄ Operatör** arasında geçilir. Operatör konsolunun yan menüsü yatay kaydırılan yapışkan bir çip şeridine dönüşür; tablolar yatay kaydırılır, kartlar alt alta dizilir, tek hat şeması okunur boyutta kalıp sağa-sola kaydırılır. Ayrıntı [4.7](#47-telefon-düzeni-responsive) bölümünde.

![Telefonda: ev sahibi uygulaması (Evim, Cihazlar) ve operatör konsolu (Genel bakış, Konsensüs)](docs/img/08-mobil.jpg)
---

## 4. Mimari

### 4.1 Genel görünüm

```mermaid
flowchart LR
  subgraph Browser["Tarayıcı · web/ · Vite + React 19 + TypeScript"]
    UI["Telefon (ev sahibi) + Operatör konsolu<br/>12 bölüm · Three.js 3D sahneler"]
    Hooks["api.ts + session.ts<br/>useEngine (SSE) · cihaz kimliği (sid)"]
    UI --- Hooks
  end

  subgraph Server["crates/gc-server · Rust + axum 0.8"]
    Api["axum yönlendirici<br/>/api/stream (SSE, gzip) · /api/* (GET, POST)"]
    Reg["sessions.rs<br/>oturum kaydı · sınırlar · deney kapısı"]
    Tick["250 ms tick<br/>yalnız izlenen oturumları ilerletir"]
    Snap["gc-api · snapshot.rs<br/>JSON anlık görüntü"]
    Pdf["gc-api · report.rs<br/>PDF (printpdf + DejaVu)"]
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

  Hooks <-->|"SSE ↓ komutlar ↑ (?sid=)"| Api
  Api -->|"sid"| Reg
  Reg -->|"cihaz başına bir Sim"| Sim
  Tick --> Reg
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
  Static -.->|"tek port"| Hooks
```

İki katmanlı Rust ayrımının nedeni: **`gc-core` hiçbir G/Ç yapmaz** (dosya, ağ, saat okuması yok; RAPL okuyucusu hariç ve o da izin yoksa boş döner). Tüm simülasyon, tohumdan (seed = 7) deterministik üretilir (aynı zaman adımlarıyla; canlı oturumda adımlar gerçek geçen süreye bağlı olduğundan açılıştaki hazır bölümden sonrası oturumdan oturuma farklılaşır) ve `cargo test` ile ağ olmadan sınanabilir. `gc-server` yalnızca zamanı ilerletir, sonucu yayınlar ve komutları iletir.

### 4.2 Canlı veri akışı

```mermaid
sequenceDiagram
  autonumber
  participant UI as React (tarayıcı)
  participant API as gc-server (axum)
  participant Reg as Oturum kaydı
  participant Sim as Sim (bu cihazın)

  UI->>API: GET /api/stream?sid=… (EventSource)
  API->>Reg: sid'e ait oturumu bul, yoksa oluştur (≈50 ms)
  Reg-->>API: oturum (kayıt doluysa 503)
  loop her 250 ms, yalnız izlenen oturum için
    API->>Sim: advance(0,25 sn × hız)
    API-->>UI: SSE karesi (~55 KB JSON, gzip ile ~15 KB)
  end
  UI->>API: POST /api/home/E07/thermostat?sid=…
  API->>Sim: set_thermostat(...)
  API-->>UI: ok
  Note over UI,Sim: başka cihazların simülasyonu bu değişikliği hiç görmez
```

Arayüz hiçbir yerde durumu kendisi hesaplamaz; tek doğruluk kaynağı Rust'tır. Bağlantı koparsa `EventSource` 5 sn sonra yeniden bağlanır; arayüz "sunucu dolu" (503) ile "sunucuya ulaşılamıyor" durumunu `/api/session` yoklamasıyla ayırt eder. 20 sn'den uzun süre görünmeyen sekme akışı kapatır, sekme geri gelince açılır (bkz. [4.5](#45-oturum-modeli-cihaz-başına-simülasyon)).

### 4.3 Kod yapısı

```text
greenconsensus/
├── Cargo.toml                    # workspace (gc-core, gc-api, gc-wasm, gc-server) + printpdf yaması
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
│   ├── gc-api/                   # sunucunun ve tarayıcı motorunun ORTAK API katmanı
│   │   ├── assets/               # DejaVuSans (PDF'te Türkçe karakterler)
│   │   └── src/                  # ops.rs (Sim üzerindeki işlemler) · engine.rs (ağsız /api yönlendirici) · snapshot.rs · report.rs (PDF)
│   ├── gc-wasm/                  # aynı motorun WebAssembly sarmalayıcısı (wasm-bindgen)
│   └── gc-server/src/            # main.rs (axum uçları, tick) · sessions.rs (cihaz başına oturumlar)
├── vendor/printpdf/              # yamalı printpdf 0.7.0 (tarayıcı için derlenmiyordu; PATCH.md)
├── web/                          # Vite + React + TypeScript
│   └── src/
│       ├── phone/PhoneApp.tsx    # ev sahibi uygulaması (4 sekme)
│       ├── console/              # Console.tsx, views.tsx, GridDiagram.tsx, ProjectView.tsx
│       ├── three/                # models.ts, scenes.ts, cityModels.ts, cityScene.ts, View3D.tsx
│       │                         # trafik: cityRoads.ts (yol listesi) · trafficSim.ts (çizge, araç takibi, ışıklar) · traffic.ts (çizim) · trafficMode.ts
│       ├── ui/LineChart.tsx      # tek eksenli, hover ipuçlu grafik
│       ├── engine/               # local.ts (WebAssembly motoru) · experiment.worker.ts · local.stub.ts
│       ├── wasm/                 # üretilmiş WebAssembly paketi (commit'li; scripts/build-wasm.sh)
│       ├── (tests/traffic.test.mts)  # trafik mantığı testleri, tarayıcısız: npm run test:traffic
│       └── api.ts · session.ts (cihaz kimliği, istek yönlendirme) · mobile.ts (telefon düzeni algılama) · types.ts · format.ts
│   ├── api/fuji.ts               # Vercel fonksiyonu: blok özetlerini Fuji'ye yazar (anahtar yalnız burada)
│   └── vercel.json               # Vercel: VITE_ENGINE=wasm ile derle, hash'li dosyalar değişmez önbellek
├── contracts/                    # GreenLedger.sol (Fuji) · derleme, kurulum, test betikleri
├── docs/
│   ├── img/                      # README görselleri (ekran görüntüleri + SVG grafikler)
│   └── figures/make_figures.py   # SVG grafikleri üretir (Rust formüllerinin birebir portu)
├── mockups/                      # ilk tasarım maketleri (ana kod değil)
├── Dockerfile                    # tek kapsayıcı: motor + derlenmiş arayüz, tek port
└── scripts/                      # dev.sh (motor + arayüz) · build-wasm.sh (WebAssembly paketini üretir)
```

### 4.4 API

Bütün `/api/*` uçları cihazın oturum kimliğini ister: `?sid=<16–64 karakter [A-Za-z0-9_-]>` (veya `x-gc-session` başlığı). Kimlik yoksa/geçersizse `400`, sunucu doluysa `503` döner. Yanıtlardaki durum, o kimliğe ait simülasyondur.

| Uç | Yöntem | Ne yapar |
|---|---|---|
| `/healthz` | GET | sağlık yoklaması (kimlik gerekmez): oturum sayısı, izlenen oturum, sınır, deney durumu |
| `/api/session` | GET | oturum aç/yokla; arayüz "dolu" (503) ile "kapalı" arasındaki farkı buradan anlar |
| `/api/stream` | GET (SSE) | 250 ms'de bir tüm anlık görüntü |
| `/api/state` · `/api/history` · `/api/city` | GET | tek kare · 5 dk'lık örnekler ve senaryolar · 42 binalık yerleşim |
| `/api/control` | POST | duraklat, hız (≤ `GC_MAX_SPEED`), senaryo, `reset` (yalnız çağıran oturumu sıfırlar) |
| `/api/city/control` | POST | santral, GES-2/RES-2, ulusal şebeke kesintisi, OSB talep yönetimi, AVM akıllı şarj, bina durdurma |
| `/api/home/{id}/device/{dev}` | POST | cihaz aç/kapa/planla (`deadline` = "en geç bitiş") |
| `/api/home/{id}/ev` | POST | şarj modu ve `action` = `stay` · `go` · `return` · `times` |
| `/api/home/{id}/thermostat` · `/battery` · `/share` | POST | gündüz/gece hedefi · yedek %10–90 · komşu paylaşımı |
| `/api/home/{id}/history` | GET | evin 24 saatlik örnekleri ve o eve ait olaylar |
| `/api/consensus/risk` · `/config` | GET · POST | komite riski eğrisi · N, saldırgan oranı, hedef risk |
| `/api/analysis/scale` | GET | konsensüs enerjisinin yönetilen enerjiye ölçeği (önce deney gerekir, yoksa `409`) |
| `/api/consensus/experiment` | GET · POST | oturuma özel deney durumu/sonucu · başlat (`blocks`: 2–`GC_MAX_EXPERIMENT_BLOCKS`). Sunucuda aynı anda tek deney çalışır, ikincisi `409` alır |
| `/api/analysis/sharing` | GET | paylaşımsız eşleşmiş karşı-senaryo (`?scenario=clear\|cloudy\|windy\|cold`); iki simüle gün |
| `/api/project` | GET | soru, cevap, problem, çözüm, vaat–kanıt, sınırlar, kaynakça (canlı) |
| `/api/ledger` · `/api/ledger/verify` | GET | son 200 blok · zincir doğrulaması |
| `/api/report/{gunluk\|konsensus\|ev-E07\|ozet}.pdf` | GET | anlık PDF rapor |

### 4.5 Oturum modeli: cihaz başına simülasyon

Önceki sürümde sunucuda **tek bir paylaşılan simülasyon** vardı: bir ziyaretçinin duraklatması, hız değişikliği veya santral kapatması herkesi etkiliyordu. Artık her cihaz **kendi bağımsız simülasyonunu** çalıştırır; başka bir ziyaretçinin yaptığı hiçbir değişiklik sizinkini, sizinki de onunkini etkilemez.

```mermaid
flowchart TB
  subgraph Devices["Cihazlar (her biri kendi sid'ini localStorage'da tutar)"]
    P1["Telefon · sid a1…"]
    L1["Laptop · sid b2…"]
    L2["Başka bir ziyaretçi · sid c3…"]
  end
  subgraph Server["gc-server · Registry"]
    S1["Oturum a1…<br/>Sim + deney durumu + yayın kanalı"]
    S2["Oturum b2…<br/>Sim + deney durumu + yayın kanalı"]
    S3["Oturum c3…<br/>Sim + deney durumu + yayın kanalı"]
    T["tek ticker · 250 ms<br/>yalnız izlenen oturumları ilerletir"]
    G["deney kapısı<br/>aynı anda tek deney"]
  end
  P1 --> S1
  L1 --> S2
  L2 --> S3
  T -.-> S1
  T -.-> S2
  T -.-> S3
  S1 -.-> G
  S2 -.-> G
  S3 -.-> G
```

- **Kimlik.** Tarayıcı rastgele bir kimliği (`crypto.getRandomValues`, 128 bit) `localStorage`'a yazar ve her istekte `?sid=` olarak gönderir (düz bağlantılar ve `EventSource` başlık gönderemediği için sorgu parametresi). Aynı tarayıcı profili = aynı oturum (sekmeler paylaşır, yenileme kaldığı yerden devam eder); başka cihaz, başka tarayıcı veya gizli pencere = yeni oturum.
- **Oluşturma.** İlk istekte oturum kurulur: 00:00 → 13:40 önceden simüle edilir (≈50 ms, ≈1 MB), arayüz açılır açılmaz gün içi grafikler dolu gelir.
- **Yalnız izlenen oturum ilerler.** Açık bir SSE akışı olmayan oturumun zamanı **durur** ve sıfır CPU harcar. Sekmeyi kapatıp dönen kullanıcı kaldığı yerden devam eder; 20 sn'den uzun süre arka planda kalan sekme akışı kendiliğinden keser.
- **Sınırlar.** En çok `GC_MAX_SESSIONS` (60) eşzamanlı oturum; izlenmeyen oturum `GC_SESSION_TTL_MIN` (30 dk) sonra silinir. Sunucu doluysa yeni ziyaretçi `503` ve "Demo şu an dolu" ekranını görür; **izlenen bir oturum asla çıkarılmaz**, yalnızca 60 sn'den uzun süredir boşta olan izlenmeyen oturum yeni gelene yerini bırakabilir.
- **Deney.** Sonuç oturuma özeldir (başkasının ölçümü sizin cevabınıza sızmaz). Deney CPU süresi ölçtüğü için sunucuda **aynı anda tek deney** çalışır; ikincisi `409` ve açıklayıcı mesaj alır. Hızlar ve boyutlar sınırlıdır (`GC_MAX_SPEED` 600×, `GC_MAX_VALIDATORS` 200, `GC_MAX_EXPERIMENT_BLOCKS` 50).
- **Hata yalıtımı.** Bir oturumdaki çökme yakalanır ve yalnız o oturumu kaldırır; tick döngüsü ve diğer oturumlar etkilenmez.

**Maliyet (ölçüldü, geliştirme makinesi AMD Ryzen 5 5500U, yük istemcisi aynı makinede; N cihaz = N ayrı oturum, her biri 4 Hz SSE, hız 60×):**

| Eşzamanlı cihaz | Sunucu CPU (1 çekirdeğin %'si), gzip'siz | gzip (en hızlı) | Bellek (gzip'siz) | Giden trafik (gzip'siz ölçüldü, gzip hesaplandı*) |
|---:|---:|---:|---:|---|
| 10 | 4,5 | — | 20 MB | ≈ 2,2 MB/sn gzip'siz |
| 40 | 17,2 | 22,3 | 49 MB | 8,8 MB/sn gzip'siz → **2,3 MB/sn** gzip ile |
| 90 | 39,6 | 48,6 | 96 MB | 19,8 MB/sn gzip'siz → ≈ 5,3 MB/sn gzip ile |

Tek oturumun kurulumu ≈ 50 ms, bellek ≈ 1 MB, bir tick'in hesabı 0,04–0,11 ms; CPU'nun asıl payı JSON anlık görüntüsünü üretmek ve sıkıştırmaktır. Darboğaz CPU değil **bant genişliğidir**: kare ≈ 55 KB, gzip ile ≈ 15 KB (3,8×, "en hızlı" seviye; "varsayılan" seviye 5,4× verir ama CPU'yu 22 → 38 %'e çıkarır, bu yüzden seçilmedi). Cihaz başına gidiş ≈ 60 KB/sn ≈ saatte 0,2 GB. \* gzip'li toplam trafik doğrudan sayılmadı: tel üzerinde ölçülen kare başına 14,7 KB × 4 Hz × N olarak hesaplandı. Sayılar tek makinede tek ölçümdür; barındırıcıda yeniden ölçülmelidir.

### 4.6 Tarayıcıda çalışan motor (WebAssembly)

Aynı Rust motoru, sunucu olmadan, **ziyaretçinin tarayıcısında** da çalışır: `gc-core` ve `gc-api` WebAssembly'ye derlenir (`gc-wasm`, wasm-bindgen) ve arayüz, `/api/...` isteklerini ağa değil sayfanın kendi motoruna yönlendirir. Böylece Vercel gibi **yalnızca statik dosya sunan** bir barındırıcı yeter: sunucu, kullanım kredisi ve ziyaretçi sınırı yok, her sayfa zaten kendi bağımsız simülasyonunu çalıştırır.

```mermaid
flowchart LR
  subgraph Page["Tarayıcı sayfası (her cihaz/sayfa ayrı)"]
    UI["React arayüzü<br/>apiFetch('/api/...')"]
    Eng["WasmEngine (Rust → WebAssembly)<br/>gc-api::Engine = ağsız /api yönlendirici"]
    Wk["Web Worker<br/>CPU'yu yoran deney (runExperiment)"]
    UI -->|"istek"| Eng
    Eng -->|"anlık görüntü JSON, 250 ms"| UI
    Eng -.->|"deney parametreleri"| Wk
    Wk -.->|"ilerleme, sonuç"| Eng
  end
  CDN["Vercel (statik dosyalar)<br/>HTML · JS · gc_wasm_bg.wasm (≈ 2 MB gzip)"] -->|"bir kez indirilir"| Page
```

| | **Sunucu kipi** (Railway, yerel `dev.sh`) | **Tarayıcı kipi** (Vercel) |
|---|---|---|
| Motor nerede | Rust süreci, oturum başına bir `Sim` | ziyaretçinin sayfasında, WebAssembly |
| Derleme | `npm run build` (varsayılan) | `VITE_ENGINE=wasm npm run build` |
| Barındırıcı gereksinimi | sürekli çalışan süreç, bellek, çıkış trafiği | yalnızca statik dosya |
| Yalıtım | sunucu `sid` ile | zaten her sayfa kendi motoru |
| Yenileyince | oturum devam eder (sunucuda) | simülasyon baştan başlar |
| Deney | sunucu CPU'sunda, bir seferde tek | **ziyaretçinin cihazında**, Web Worker'da |
| PDF | sunucuda üretilir | sayfada üretilir (`printpdf` da WebAssembly'ye derlenir) |

Tek bir uygulama iki taşımayı besler: sunucudaki ve tarayıcıdaki işlemler aynı `gc-api::ops` fonksiyonlarını çağırır, bu yüzden davranış aynıdır (`gc-api` testleri ve sunucu testleri aynı hata kodlarını ve sonuçları doğrular). Uzak kipte derlemede yerel motor modülü boş bir taslakla değiştirilir (`local.stub.ts`), yani Railway imajına WebAssembly girmez.

**Ölçülen (geliştirme makinesi):** motor kurulumu ≈ 130 ms, tick + anlık görüntü ≈ 2 ms, PDF ≈ 40 ms (84–87 KB, sunucudakiyle aynı). Paket: `.wasm` 4,3 MB (gzip 2,0 MB, brotli ile daha küçük); ilk ziyarette iner, hash'li dosya adı ve değişmez önbellek başlığı sayesinde sonra tekrar inmez. **Deney WebAssembly'de yerelden yaklaşık 3–4 kat yavaş** (6 blok ≈ 12 sn, 20 blok ≈ 40 sn bu makinede; telefonda daha uzun), bu yüzden Web Worker'da çalışır ve arayüz donmaz; tarayıcı kipinde seçenekler 6/10/20 blok.

**Bilimsel not:** tarayıcıdaki deney, ziyaretçinin cihazında ve tarayıcı zamanlayıcısıyla ölçülür; RAPL tarayıcıdan okunamaz. Sonuç "tarayıcıda (WebAssembly) ölçüldü" diye etiketlenir ve göreli azalma (dönüşümlü kümelerle eşleştirilmiş) cihazlar arasında karşılaştırılabilir, mutlak ms değerleri değildir. Asıl kanıt, yerel makinedeki yerel (native) ölçümdür (bkz. [Bölüm 6](#6-konsensüs-deneyi)).

### 4.7 Telefon düzeni (responsive)

Masaüstü arayüzü 1800×980'lik sabit bir sahnedir ve telefona sığdırılınca okunmaz olur. Bu yüzden telefon için **ayrı bir kabuk** vardır; masaüstü düzeni hiç değişmez.

| | Masaüstü | Telefon (≤ 820 px, ya da dokunmatik + alçak ekran) |
|---|---|---|
| Kabuk | sabit 1800×980 sahne, pencereye ölçeklenir | `MobileShell`: üst çubuk + tek sütun, tam ekran |
| Ev sahibi | telefon çerçevesi içinde | çerçevesiz, alt sekme çubuğu (güvenli alan payıyla) |
| Operatör | macOS penceresi, 3 sütun | yapışkan çip şeridi + tek kaydırılan sütun; sağ panel altta |
| Tablolar / şema | sığar | yatay kaydırılır (şema okunur boyutta) |
| 3D | tam kalite | dokunmatik cihazda ucuz tarif: 2048² gölge, ortam kapatma (GTAO) kapalı, piksel oranı ≤ 1,5 |
| Dokunma | fare | tek parmakla dikey kaydırma sayfayı kaydırır, yatay sürükleme döndürür, iki parmak yakınlaştırır |

- **Algılama:** `web/src/mobile.ts` (`useIsMobile`). Önizleme için masaüstünde `?m=1` (telefon düzeni) ya da `?m=0` (masaüstü düzeni) eklenebilir.
- **Kalite ayarı düzenden bağımsızdır** (`LOW_POWER`: dokunmatik ve küçük ekran): dar bir masaüstü penceresi tam kalitede kalır, bir telefon ucuz tarifle çizilir. 4096×4096'lık bir gölge haritası ≈ 64 MB tutar ve iki sahne vardır; telefonlarda belleği ve kareyi bu yüzden ucuza çektim.
- **Dikey ekranda 3D kamera** yatay kapsamı korur (`frameHeight`): şehir yanlardan kesilmez. Seçili etiket tuval içinde tutulur, diğer etiketler (üst üste bindiği için) telefonda gizlenir; seçilenin ayrıntısı alttaki kartta.
- iOS'ta odaklanınca sayfanın yakınlaşmaması için giriş alanları 16 px; `dvh` birimleri ve `env(safe-area-inset-*)` ile adres çubuğu ve çentik hesaba katılır; `touch-action: manipulation` ile 300 ms dokunma gecikmesi yok.
- Ev sahnesi tuval boyutu değişince (yatay/dikey çevirme) yeniden boyutlanır.
- **WebGL yoksa uygulama çökmez** (`three/support.ts`, `ui/ErrorBoundary.tsx`): bazı telefonlarda WebGL kapalıdır (donanım hızlandırma, kara listeli GPU, pil tasarrufu) ve eskiden 3D sahne kurulurken fırlatılan hata tüm sayfayı silip boş koyu bir ekran bırakıyordu (gerçek bir telefonda görüldü). Şimdi önce WebGL 2 yoklanır, yoksa 3D yerine bir yer tutucu çıkar ve rakamlar, kontroller, 2D tek hat şeması çalışır; bağlam oluşturma için daha yalın ikinci bir deneme yapılır; her 3D bileşen ve kök bir hata sınırıyla sarılıdır; uygulama hiç açılmazsa `index.html`'deki son çare betiği 15 sn sonra nedeni yazan bir ekran gösterir. `?3d=0` 3D'yi elle kapatır. Bu durum WebGL'i kapatarak (`--disable-3d-apis`) birebir yeniden üretildi ve doğrulandı.

**Doğrulama (gerçek bir telefonda değil):** Chromium'da dokunmatik emülasyonla (390×844, 360×740, 320×568, 844×390 yatay, 768×1024) 16 ekran tek tek görüntü olarak incelendi ve sayfanın yatayda kayıp kaymadığı ölçüldü (kaymıyor). Ham dokunma olaylarıyla 9 işlev doğrulandı: dokunmayla termostat ve cihaz anahtarı, ev seçici, **3D sahnenin üstünde dikey kaydırmanın sayfayı kaydırması** (hem ev hem şehir), menü çipi, duraklat, yatay çevirme. Masaüstü düzeninin değişmediği ekran görüntüsüyle ve 15 kontrollü tarayıcı testiyle doğrulandı. **Doğrulanmayanlar:** gerçek bir telefonun GPU'sunda akıcılık ve bellek (ucuz tarif tahminidir), iOS Safari'deki PDF sekmesi davranışı, gerçek parmakla 3D döndürme hissi.

---

## 5. Simülasyon motoru

Zaman adımı **30 sn**'dir; sunucu her 250 ms'de `hız × 0,25 sn` ilerletir (1×, 60×, 600×). Her oturum kurulurken 27 Kasım 00:00 → 13:40 arası önceden simüle edilir, böylece arayüz açılır açılmaz gün içi grafikler dolu gelir.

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

#### Paylaşım gerçekten ne katıyor? (eşleşmiş karşı-senaryo)

"Enerji paylaşımı verimliliği artırır" iddiası sayıya dökülmemişti. `gc-core/src/counterfactual.rs` aynı günü iki kez simüle eder: aynı tohum, hava, evler, cihazlar ve seferler; tek fark topluluk paylaşımının **kapalı** olması (komşuya aktarım ve topluluk bataryası yok; herkes kendi güneşi, bataryası ve aracından sonra yalnızca şebekeyle alışveriş eder). Üretim ve yük iki kolda birebir aynıdır (testle doğrulanır), yani fark yalnızca paylaşımın etkisidir. Konsolda *Enerji paylaşımı* sayfasında, `GET /api/analysis/sharing` ile, PDF günlük raporda da yer alır.

Bir simüle gün, yerelde ölçüldü (tohum 7, sürümler arasında ± birkaç puan; tarayıcıdaki WebAssembly matematik kütüphanesi yerelden farklı olduğundan sayılar birkaç yüzde oynar, sonuç yönü aynıdır):

| Senaryo | Şebekeden alınan | Şebekeye verilen | Kendine yeterlilik | Zirve çekiş | Hat+trafo kaybı |
|---|---|---|---|---|---|
| Açık gün | 615 → 262 kWh (−%57) | 587 → 247 (−%58) | %24 → %67 | 106 → 97 kW | 17,0 → 22,5 kWh |
| Parçalı bulutlu | 654 → 214 (−%67) | 529 → 99 (−%81) | %22 → %75 | 105 → 92 kW | 16,5 → 25,7 |
| Kapalı ve rüzgârlı | 726 → 69 (−%90) | 837 → 85 (−%90) | %17 → %92 | 105 → 66 kW | 16,1 → 37,9 |
| Soğuk ve açık | 947 → 623 (−%34) | 458 → 148 (−%68) | %20 → %47 | 124 → 121 kW | 17,8 → 22,0 |

**Bulgu:** paylaşım şebeke ile alışverişi %34–90 azaltır, kendine yeterliliği %20 civarından %47–92'ye çıkarır ve zirve çekişi (TR-1 yükü) %3–38 düşürür. Ama **enerji tasarrufu getirmez**: üretim ve yük aynı olduğundan net şebeke konumu yalnızca kayıplar kadar farklıdır ve paylaşım hat kayıplarını *artırır* (17 → 22–38 kWh/gün). Bu yüzden "önlenen CO₂" iddiası **sayma biçimine bağlıdır**: ithal edilmeyen her kWh paylaşıma yazılırsa 60–120 kg/gün önlenmiş görünür (platformun sayma biçimi); ithalat − ihracat alınıp bataryada kalan enerji düzeltilirse fark ≈ 0 (−4…+3 kg), yani kayıpların etkisinden ibarettir. Paylaşımın değeri enerji değil **şebeke akışı ve zirve yükü**; parasal fayda tarife olmadığı için hesaplanmadı.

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

### 5.4 Şehir trafiği

Şehirdeki araçlar artık yola yerleştirilmiş sabit modeller değil, **şeritlerde ilerleyen, ışıklarda duran trafik**tir. İki parça birlikte çalışır:

- **Motor (Rust, `city.rs::traffic_level`):** gün saatine ve hafta içi/sonuna bağlı bir **yoğunluk** (0–1). Hafta içi sabah (≈ 08:00) ve akşam (≈ 18:00) yoğunluğu, öğle omzu, cuma akşamı biraz daha yoğun; hafta sonu tek bir öğleden sonra/akşam tümseği; geceler sakin. Anlık görüntüde `city.traffic` olarak gider ve konsolda "trafik %87 · çok yoğun" etiketi olarak görünür.
- **3D (`web/src/three/trafficSim.ts`, `traffic.ts`):** yol listesinden (`cityRoads.ts`, çizimle aynı liste) bir **şerit çizgesi** kurulur: yol parçası başına iki şerit (sağdan trafik), kavşaklarda dönüş yolları, göbekli kavşakta ada çevresinde dönen yol. Araçlar öndekini takip eder (zaman aralığı), kırmızıda durma çizgisinde durur, yeşilde geçer, sarıda duramayacak kadar yakınsa geçer; solculara karşıdan gelen trafiğe yol verir.

**Işıklar yalnız büyük kavşaklarda** (her dört yollu kavşak ve iki geniş yolun T kavşağı: 8 kavşak). Küçük T kavşaklarda ana yol önceliklidir, yan yol boşluk bekler. Kavşak başına iki faz (yeşil 9 sn, sarı 2,2 sn, tümü kırmızı 1,4 sn), her kavşağın fazı farklı kaydırılmıştır.

| Durum | Davranış |
|---|---|
| Gündüz | normal faz döngüsü |
| **Gece** (23:30–05:00) | ışıklar **sarı yanıp söner**, araçlar kavşaklardan sırayla geçer; trafik yoğunluğu ≈ %5 |
| **Elektrik kesintisi** (ada modunda yük atılıyor: `unserved_kw > 1`) | ışıklar **söner**, kavşaklar sırayla geçilir (etikette "ışıklar söndü") |
| Simülasyon duraklatıldı | araçlar ve ışıklar donar |
| Simülasyon hızı | 1× → 0,6, 60× → 1, 600× → 1,8 kat hızda akar (gerçek zamanlı çizim, simüle saat değil) |

**Doğrulama:** `npm run test:traffic` (tarayıcısız, 20 kontrol): gerçek yol listesinden ağ kurulur ve simüle dakikalarca sürülür. Aynı şeritte araçlar **üst üste binmez**, **kırmızıda kavşağa girilmez**, kilitlenme olmaz (normal, gece ve elektrik kesintisi × birkaç tohum), yoğunluk hedefi izlenir, duraklatınca donar, iki eksen aynı anda yeşil olmaz, göbek yolları adadan geçmez. Gerçek tarayıcıda (`?debug` ile sayaçlar açılır): araçlar yer değiştirir, ışıklar yeşil/kırmızı döner, akşam zirvesinde yoğunluk ≈ 1, gece ≈ 0,05 ve ışıklar yanıp söner. Rust tarafında `traffic_level` ve anlık görüntü alanı testlidir.

**Sınırlar (dürüstlük):** bu bir **görsel modeldir** ve yoğunluk eğrisi bir **varsayımdır**, gerçek trafik verisiyle doğrulanmadı. **Enerji hesabına hiç girmez** (yük, üretim, CO₂ aynı kalır; elektrikli araç şarjı trafikten türetilmez). Basitleştirmeler: şerit değiştirme ve sollama yok, yaya yok, yeşil dalga yok, sola dönüşte yol verme basit bir kuraldır, ışık süreleri keyfidir. En çok 46 araç (telefonda 22); gerçek bir telefon GPU'sunda başarım ölçülmedi.

### 5.5 Gerçek veriyle doğrulama (PVGIS)

Simülasyon modellerden kurulu (açık gökyüzü ışınımı, bulut çarpanı, PV verimi, rüzgâr güç eğrisi); hiçbiri ölçüme uydurulmadı. `gc-core/src/validation.rs` onu **PVGIS** ile (AB Ortak Araştırma Merkezi; uydu ışınımı SARAH2, meteoroloji ERA5) karşılaştırır: Ankara, 12 Kasım – 12 Aralık, 2015–2020, 186 gün; 1 kWp, 30° eğim, güney, %14 kayıp. Veri `scripts/fetch_pvgis.py` ile alınıp küçük bir **türetilmiş özet** olarak kaydedilir (`data/pvgis-ankara-summary.json`, ham saatlik seri yok); çalışma anında ağa çıkılmaz. Konsolda *Araştırma özeti* sayfasında "Gerçek veriyle doğrulama" paneli, `GET /api/analysis/validation`, PDF özette bölüm. **Model bu karşılaştırmaya göre ayarlanmadı**; sapmalar olduğu gibi yazılır.

| Bileşen | Sonuç | Durum |
|---|---|---|
| **PV, açık gün** | günlük verim 4,25 kWh/kWp, gerçekteki en açık %10 günlerin ortalaması 4,58 (**−%7**); saatlik profil korelasyonu **0,992**, tepe 645 ↔ 715 W/kWp, ikisi de öğlen 12'de; RMS fark tepenin %6'sı | uyuyor (hafif ihtiyatlı) |
| **PV, iklim kapsamı** | gerçek Kasım ortalaması 3,03 kWh/kWp/gün; senaryolar gerçek gün dağılımında %69 (açık), %46 (parçalı bulutlu), %28 (kapalı), %90 (soğuk-açık) | kısmen: makul kapsıyor |
| **Sıcaklık** | gerçek ortalama 4,4 °C; açık/bulutlu/kapalı senaryolar +2…+4 K sıcak, soğuk senaryo (0 °C) gerçeğe en yakın | kısmen: ısıtma yükü olduğundan az çıkmış olabilir |
| **Rüzgâr** | gerçek 10 m rüzgârı ortalama 1,6 m/s (en çok 7,7); simülasyonun türbin eğrisinde gerçek kapasite faktörü **%0,6** (en iyimser 1,4× yükseklik çarpanıyla %1,3). Senaryolar ortalama 5,5 / 6,5 / 11 / 3 m/s varsayar: kapasite faktörü %17 / %30 / %94 / %1 | **uyumsuz**: RES-1/RES-2 üretimi bu konum ve mevsimde kat kat fazla (sırt hattı daha rüzgârlı olabilir; bu ölçüm değil varsayım) |
| **Ev yükü biçimi** (taban + cihaz) | ölçülmüş 6 konutla (aşağıda) korelasyon **0,51**; simülasyon tepesi 19:00, gerçekte 12:00; akşam/gündüz oranı 2,46 ↔ 0,97 | **uyumsuz**: akşam tepesi fazla vurgulanmış |
| **Ev yükü büyüklüğü** | taban + cihaz 16,9 kWh/gün (9,4–23,6) ↔ ölçülen 13,6 (7,7–21,0); yıllığa çevrilince simüle evlerin %90'ı 4 000 kWh'yi aşar, Türkiye'de ≈%6 | kısmen: ölçülen aralıkta, Türkiye ortalamasının üstünde |
| **Isı pompası** | soğuk senaryoda 41,5 kWh/gün (4 senaryo ort. 25,7) ↔ ölçülen 25,0 ve 10,0 | **uyumsuz**: fazla |
| **Elektrikli araç şarjı** | 12,3 kWh/gün ↔ ölçülen 3,1 (tek ev) | kısmen: tek ev, yalnız büyüklük kontrolü |
| **Şehir binası yükleri** | apartman blokları, ofis, AVM, fabrika vardiyaları model varsayımı; açık/Türkiye'ye ait veri bulunamadı | **doğrulanmadı** |

**Sonuç:** PV tarafı gerçek veriye iyi uyar. Rüzgâr tarafı uymaz ve sıcaklık senaryoları ılıktır; bu iki bulgu, rüzgâr türbini (RES-1, RES-2) ve ısı pompası çıktılarına dayanan her sayıyı etkiler. Düzeltme (senaryo rüzgârı ve sıcaklığının gerçek dağılıma göre yeniden ayarlanması) demonun görünümünü ve tüm raporlardaki sayıları değiştirir; bu yüzden bu PR'da **yapılmadı**, ayrı bir karar olarak bırakıldı. PVGIS saat damgası yorumu (saatin başı mı ortası mı) ≈ ±20 dk belirsizdir.

**Ev yükleri (Aralık 2026).** Önceki sürümde "veri bulunamadı" diye doğrulanmamış kalan ev yükleri iki gerçek kaynakla karşılaştırıldı:

- **Ölçülmüş evler:** Open Power System Data'nın *Household Data* paketi (CoSSMic projesi, ISC Konstanz; CC-BY 4.0): Konstanz'da 6 konutun saatlik kümülatif sayaçları (şebeke, GES, ısı pompası, elektrikli araç, çamaşır/bulaşık makinesi, buzdolabı). Aynı pencere (12 Kasım – 12 Aralık, 2015–2018), 28–124 gün/konut. `scripts/fetch_household_load.py` türetilmiş özeti yazar (`data/household-load-summary.json`). Sayaç düzeni veriden kontrol edildi: konut 1'in GES'i ve ısı pompası ayrı sayaçtadır (öğlen 5–6 kW GES'te bile şebekeden çekiş düşmez; ısı pompası kış saatlerinin %79'unda ev çekişinden büyüktür), konut 3/4/6 GES'ini öz tüketir (tüketim = çekilen − verilen + GES).
- **Türkiye ölçeği:** saatlik Türk hane profili bulunamadı; yalnız yıllık dağılım var: EPDK'nın sübvansiyonlu tarife limitleri, 2026'da 4 000 kWh (≈43 milyon mesken abonesinin ≈2,5 milyonu aşar, ≈%6) ve 2027'de 3 000 kWh (44,2 milyonun %14,7'si).

Simülasyon tarafı: 20 ev, dört senaryonun her birinde bir gün; ev başına `base_kw + dev_kw` (taban + cihaz), `heat_kw`, `ev_kw` 5 dakikada bir toplanır. Biçim karşılaştırmasında her ev kendi günlük ortalamasına bölünür (1 = ortalama bir saat).

**Sonuç:** model ev yükünü **akşama fazla yığar** (gerçek evlerde gün boyu daha düz bir yük ve öğlen bir tepe var) ve **büyük tutar** (taban + cihaz ölçülen Alman evlerinin üst yarısında, Türkiye ortalamasının açıkça üstünde; ısı pompası gerçeğe en yakın sıcaklıktaki soğuk senaryoda ölçülen evlerin 1,7–4 katı; 20 evden 15'inin ısı pompalı, 13'ünün araçlı olması da bir tasarım varsayımı). Gerçek evler Alman haneleridir; Türk hanelerinin akşam alışkanlığı farklı olabilir, bu yüzden biçim bulgusu kesin hüküm değil kanıttır. Paylaşım sonuçları (kendine yeterlilik %47–75, şebekeyle alışveriş −%34–67) bu sapmalara duyarlıdır, etkinin yönü ayrıca ölçülmedi. Model bu karşılaştırmaya göre **ayarlanmadı**; yük profilinin yeniden ayarlanması rüzgâr/sıcaklık gibi ayrı bir karardır (demonun ve raporların sayılarını değiştirir).

---

## 6. Konsensüs deneyi

### 6.1 İki yöntem

| | **PBFT referansı** | **GreenConsensus** |
|---|---|---|
| Onaylayan | tüm N doğrulayıcı | stake ağırlıklı rastgele **k** kişilik komite |
| Mesaj/blok | N² ile büyür (hazırlık ve onay aşamalarında herkes herkese) | k² ile büyür + (N − k) sertifika mesajı |
| Güvenlik koşulu | kötü niyetli < N/3 (deterministik) | komitede ≥ ⌈k/3⌉ saldırgan çıkma olasılığı ≤ hedef (**hesaplanır**) |
| Lider | blok hash'inden | komite içinde, güneş fazlası en yüksek evdeki dürüst üye (etkisi [6.5](#65-enerji-farkındalıklı-lider-seçimi-tek-başına-ne-katıyor)'te ölçüldü: toplam enerjiyi azaltmaz) |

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

#### Peki ne fark eder? Konsensüsün enerjisi yönettiği enerjinin neresinde?

Konsensüs tasarrufu (≈ −%62 CPU) ürünün neyine yarar? `gc-core/src/scale.rs` bunu hesaplar (Konsensüs ekranında deneyden sonra, `GET /api/analysis/scale`, PDF konsensüs raporunda). Deneyde **ölçülen** CPU süresinden (bir doğrulama ≈ 34 µs yerelde, ≈ 125 µs tarayıcıda) ve kapalı formülden (n² büyümesi) başka havuz boyutlarına ve blok hızlarına ölçeklenir. Enerji için bir güç değeri gerekir; RAPL olmadığından **varsayım**: çalışan bir çekirdek için 2 W (düşük güçlü ağ geçidi) ve 10 W (dizüstü sınıfı), cihaz başına boşta çekiş 2 W. Ağ, bellek ve radyo enerjisi dahil değil.

| Durum (yerel ölçüm birimiyle) | PBFT konsensüs / gün | Green konsensüs / gün | Yönetilen enerji / gün | Tasarruf ÷ cihazların boşta çekişi |
|---|---|---|---|---|
| **Bu demo:** N = 100, 15 dk blok | 0,02–0,12 Wh | 0,01–0,06 Wh | 800 kWh | ≈ %0,0003–0,001 |
| 10 kat: N = 1 000, 15 dk blok *(formül)* | 2,5–12,6 Wh | 0,24–1,2 Wh | 8 000 kWh | %0,005–0,02 |
| N = 1 000, 10 sn blok *(formül)* | 226–1 132 Wh | 21–107 Wh | 8 000 kWh | %0,4–2,1 |
| N = 10 000, 1 sn blok *(formül)* | 227–1 134 kWh | 2,2–10,9 kWh | 80 MWh | **%47–234** |

**Bulgu:** demo boyutunda konsensüsün aktif CPU enerjisi yönettiği enerjinin **milyonda 0,03–0,16'sı** kadardır ve cihazların boşta çekişinin yanında yok sayılır. **Konsensüs tasarrufu bu ürünün değer önerisi değildir.** Komitenin tasarrufu ancak çok büyük havuz ve yüksek blok hızında görünür olur: 10 000 doğrulayıcı ve saniyede bir blokta PBFT her doğrulayıcının bir çekirdeğinin ≈ %45'ini (tarayıcı hızında > %100'ünü) ister, komite %0,45'ini; orada tasarruf cihazların boşta çekişini de aşar. Yani konsensüs bu projede **araştırma bileşenidir**; ürünün değeri enerji yönetimi ve denetlenebilir kayıttır. Büyük ölçek satırları ölçülmedi (formül); Green satırları komite dışı düğümlerin sertifika doğrulamasını içerir, görünüm değişikliği dahil değil.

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

#### Referans ne kadar adil? (sertifika doğrulaması ve doğrusal BFT)

PBFT referansı mesajı n² ile büyür; bu yüzden **her** küçük komite ona karşı kazanır. İki düzeltmeyle daha adil bir karşılaştırma yapılır (`gc-core/src/linear.rs`, aynı deneyde, aynı eşleşmiş kümelerde, gerçek Ed25519):

1. **Sertifika doğrulaması.** Komite dışındaki n − k düğüm bloğu kabul etmeden önce onay sertifikasını doğrular. Ed25519 imzaları toplanamadığı için bu q imzadır (düğüm başına). Ana tabloda bu iş yoktu. Ölçülen: ≈ 1 250 doğrulama, ≈ 44 ms/blok (yerelde). **CPU azalması −%62'den −%53'e düşer** (komite içi −%62,3 ± 1,8 → sertifika dahil −%52,6 ± 1,5). Yani önceki başlık sayı iyimserdi.
2. **Doğrusal (lider-merkezli) BFT, HotStuff tarzı.** Oylar liderde toplanır, lider sertifikayı herkese yayar (3 aşama). Blok başına **≈ 633 mesaj** (PBFT 15 939, Green ≈ 6 040): **mesajda Green'den ≈ 10 kat az**. Ama Ed25519 sertifikası q imza olduğundan her replika q imzayı doğrular: ölçülen CPU **PBFT'den ≈ %26 fazla** (570 ms'ye karşı 453 ms), gecikme 3 oy aşaması yüzünden ≈ 420 ms (PBFT 210, Green 259).

Toplu imza (BLS, eşik imza) olsaydı replika başına tek bir toplu doğrulama gerekirdi. Bu çalışmada böyle bir kütüphane yok; pairing maliyeti **ölçülmedi**, bu yüzden bir **model**: toplu doğrulama = Ed25519'un 10 / 20 / 30 katı varsayımıyla doğrusal protokolün doğrulama işi 2 400 / 4 800 / 7 200 Ed25519-eşdeğeri, yani Green'e (≈ 6 060) göre **−%60 / −%21 / +%19**. Sonuç faktöre bağlıdır; doğruyu bilmek için gerçek bir BLS ölçümü gerekir.

**Dürüst sonuç:** komite fikrinin avantajı *klasik n² PBFT* referansına göredir. Modern bir doğrusal protokole göre mesajda geridedir, CPU'da imza şemasına bağlıdır. Komite örnekleme ile doğrusal protokol ortogonaldir (ikisi birleştirilebilir), ama bu ölçülmedi. Bu bulgu Vaat V8 ve sınır L9 olarak arayüzde yazılıdır. Lider payı da burada önemlidir: doğrusal protokolde lider işin ≈ %1,5'ini (toplu imzada 1/h) yapar; yani bir lider-seçme kuralı (ör. enerji farkındalıklı) burada Green'dekinden çok daha fazla iş kaydırabilir.

### 6.3 Ödünleşim: güvenlik

![Saldırgan sayısı arttıkça komitenin ele geçirilme olasılığı](docs/img/guvenlik-odunlesimi.svg)

| Gerçek saldırgan (100 içinde) | 20 | 21 | 25 | 30 | 33 | 34 |
|---|---:|---:|---:|---:|---:|---:|
| GreenConsensus komitesi ele geçirilir (k = 61) | **0** | 6,0e−6 | 5,1e−3 | 0,16 | 0,44 | 0,54 |
| PBFT güvenli mi? | evet | evet | evet | evet | evet | **hayır** |

Güvenlik *yalnızca saldırgan sayısı tasarım varsayımını (≤ 20) aşmazsa* PBFT kadardır. Bu ödünleşim arayüzde V1 satırında ve sınırlarda açıkça yazılır.

#### Güvenlik taraması (Konsensüs ekranı, `gc-core/src/security.rs`, `GET /api/security`)

Tek bir (N, f) noktasının ötesine geçen beş tablo. İlk üçü **tam** (örnekleme yok, makineden bağımsız, anında), son ikisi Monte Carlo ("Monte Carlo tablolarını hesapla" düğmesi; tarayıcıda ≈ 1,5 sn).

1. **Tasarım varsayımı ↔ gerçek saldırgan.** Komite saldırganın en çok %p olduğu varsayımıyla boyutlanır (p = %10 → k = 28, %20 → 61, %25 → 76, %30 → 91). Gerçek saldırgan varsayımı aşarsa risk hızla artar: k = 61 ile %25 → 5,1e−3, %30 → 0,16. Güvenli kalmak için varsayımı yükseltmek k'yi (yani tasarrufu) azaltır: %30 varsayımı k = 91 ister (N = 100).
2. **Ölçek.** Komite havuzdan yavaş büyür: %20 saldırganla N = 25 / 100 / 400 için k = 16 / 61 / 139, mesaj azalması −%58 / −%62 / −%88 (model). Tasarruf büyük ağlarda daha belirgindir.
3. **Saldırgan davranışı.** Önceki modelde saldırgan yalnızca *sessizdi*. Şimdi geçersiz imza (alıcı bir doğrulama harcar ve atar) ve çifte oy (iki çelişkili imzalı oy, kanıtlanabilir suç) da maliyetlendirilir: dürüst düğümlere boşa doğrulama yaptırırlar (çifte oyda +%51), büyük havuzda (PBFT) mutlak maliyet daha yüksektir. Gerçek Ed25519 ile varsayımların doğru olduğu testle doğrulanır (çelişkili iki oyun ikisi de geçerli imzalıdır; sahte imza reddedilir).
4. **Formül doğru mu?** Hipergeometrik ele geçirme olasılığı 6 farklı (N, f, k) için 100 000 örneklenen komiteyle karşılaştırılır; tümünde |z| < 3 (formül ile örnekleme uyuşuyor).
5. **Eşitsiz stake.** Deneydeki *her doğrulayıcı eşit stake* varsayımı seçimi düzgün yapar. Ağırlıklı örneklemeyle (iadesiz) ve "ele geçirme = saldırgan stake'i komite stake'inin 1/3'ü" ölçütüyle: eşit, hafif yoğun ve saldırganın rastgele dağıldığı yoğun (Zipf) stake'te k = 61 yeter; ama **birkaç büyük doğrulayıcıyı** ele geçiren saldırgan (Zipf, 2 düğüm ≈ %29 stake) komiteyi k = 61'de ≈ %54 olasılıkla ele geçirir; hedef için k ≈ 77 gerekir. Yani **eşit stake varsayımı güvenlik için kritiktir**; gerçek dağıtımda stake yoğunluğu ölçülmeli ya da üst sınır konmalıdır.

**Lider kuralı bir saldırı yüzeyidir.** Enerji farkındalıklı kural lideri herkese açık güneş fazlası sayılarından seçer. Saldırgan beyanını en büyük yaparsa (ya da düğümleri en iyi evlerdeyse) her blokta ilk o seçilir; komitedeki her saldırgan bir görünüm değişikliği (zaman aşımı = 3 × en büyük ağ gecikmesi = 240 ms) harcatır: N = 100, k = 61'de blok başına beklenen ≈ 12 görünüm değişikliği ≈ **2,9 sn** ek gecikme; hash-rastgele sırada yalnızca ≈ 0,25 (≈ 59 ms). Çözüm: beyan yerine sayaç imzalı ölçüm ya da en iyi birkaç adaydan hash-rastgele seçim. Bu, "enerji farkındalıklı" fikrin güvenlik bedelidir ve ölçüm/tasarımda ele alınmalıdır.

**Hâlâ modellenmeyenler:** seçimden sonra düğüm ele geçiren uyarlanabilir saldırgan, ağ bölünmesi, kısmi senkron zaman aşımı ayarı.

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

### 6.5 Enerji farkındalıklı lider seçimi tek başına ne katıyor?

Araştırma sorusu *enerji farkındalıklı* bir mekanizmayı sorar, ama deneydeki azalma (mesaj ve CPU ≈ −%62) komite boyutundan gelir ve bu bilinen bir fikirdir. Enerji farkındalığının kendi payını ayırmak için aynı komiteler üzerinde iki lider kuralı yan yana ölçülür: **enerji farkındalıklı** (güneş fazlası en yüksek evdeki dürüst üye) ve **hash'ten rastgele** dürüst üye. İkisi de yalnızca komite içinden seçer, yani güvenlik aynıdır (karar 3).

- **Gerçek güneş fazlası:** deney, canlı simülasyonla aynı tohum ve senaryoda bir gün simüle eden bir ikiz çalıştırır (`gc-core/src/surplus.rs`, 48 yarım saatlik okuma, 20 ev). Deney bloğu `i`, günün `i/blok` anında koşulur; böylece hem gündüz hem gece kapsanır (eskiden sıfır vektörü veriliyordu).
- **Lider görevi gerçek iştir:** lider öneriyi imzalar, ilk q commit imzasından onay sertifikasını toplayıp özetini imzalar (Ed25519 + SHA-256). Bu iş ölçülen CPU süresine dahildir. Tek bir işlem tarayıcının zaman çözünürlüğünde (≈ 0,1–1 ms) ölçülemeyeceğinden birim maliyetler (imza, doğrulama, özet) birkaç yüz işlemin ortalamasıyla kalibre edilir.
- **Kararlı sayı için 480 sentetik blok:** komite ve lider seçimi kriptosuz olduğundan, kural karşılaştırması deney blok sayısından bağımsız olarak bir simüle gün boyunca 480 komite üzerinde yapılır.

**Bulgu (ölçüldü, bu makinede, açık gün, N = 100):** gündüz, güneş fazlası olan bloklarda enerji farkındalıklı lider **%100** oranında fazlası olan evde çalışır; rastgele lider yaklaşık **%26–44**. Ama lider görevi bir Green bloğunun CPU işinin yalnızca **%0,02**'sidir (≈ 40 µs / 190 ms), yani kuralın güneş fazlasına kaydırabildiği iş toplamın **≈ 0,004 yüzde puanıdır**. **Enerji farkındalıklı lider seçimi bu tasarımda toplam enerjiyi azaltmaz;** etkisi yalnızca liderin iş payı kadar olabilir. Bu, README'deki eski ✱ notunu kapatır: iddia artık kanıtsız değil, **ölçülmüş ve olumsuz** (ihmal edilebilir).

**Ne yapmalı:** enerji farkındalığının anlamlı olması için görev planlamasının daha büyük bir iş payı taşıması gerekir: liderin tüm oyları toplayıp doğruladığı doğrusal bir protokol (HotStuff tarzı) ya da blokların güneş fazlası saatlerine zamanlanması. İkisi de bu çalışmada ölçülmedi; ilki için doğrusal referans ayrı bir PR'da (bkz. yol haritası).

---

## 7. Doğrulanabilir kayıt defteri

Her **15 simüle dakikada** bir blok oluşur; blok o aralıktaki tahsisleri (`from → to, kWh gönderilen, kWh ulaşan, η`) taşır ve komite sonucu ile mühürlenir.

```mermaid
flowchart LR
  B0["Blok h-1<br/>hash(h-1)"] --> B1["Blok h<br/>prev = hash(h-1)<br/>tahsisler: E02→E01, E02→E04 …"]
  B1 --> B2["Blok h+1<br/>prev = hash(h)"]
  B1 -.- F["hash(h) = SHA-256(h, zaman, prev,<br/>tüm tahsisler)"]
```

Bir blokta tek bir tahsis bile değiştirilirse o bloğun hash'i ve sonraki tüm `prev_hash` bağlantıları bozulur; `GET /api/ledger/verify` zinciri baştan sona yeniden hesaplayıp ilk bozuk bloğu bildirir. Zincirin kendisi tek düğümde tutulan hash zincirli bir kayıttır, kamusal blockchain değildir (gerekçe için bkz. [Bölüm 9](#9-mimari-kararlar-ve-gerekçeleri)).

### 7.1 Blok özetlerini Avalanche Fuji'ye yazma

Site açık olduğu sürece blokların (geçmiş olanlar dahil) SHA-256 özetleri Fuji test ağındaki `GreenLedger` sözleşmesine **kendiliğinden** kaydedilir; kimse bir şeye basmaz. Kayıt defterinde her blokta "✓ Fuji" işareti doğrudan zincirden okunur. Sözleşme Fuji'de kurulu: [`0x0A09…62c2`](https://build.avax.network/explorer/fuji/c-chain/address/0x0A09643843E97a416597eB15a098177133A062c2). Yazma yalnız yazıcı anahtarı tanımlı bir Vercel kurulumunda açıktır.

Zincire yalnız özet gider. Simüle bloklar Avalanche bloğu olmaz ve [Bölüm 6](#6-konsensüs-deneyi)'daki deney Fuji'de koşmaz. Kurulum, cüzdanlar, güvenlik sınırları: [docs/fuji.md](docs/fuji.md).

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
| 5 | **Canlı veri** | SSE, her 250 ms'de tam anlık görüntü | Akış tek yönlü; komutlar sıradan POST. `EventSource` otomatik yeniden bağlanır, proxy/dağıtım basittir | ~55 KB × 4/sn ≈ 220 KB/sn istemci başına; fark (delta) gönderimi yok. Bant genişliği 19. kararla azaltıldı |
| 6 | **Arayüz yerleşimi** | Bölünmüş ekran: telefon + macOS penceresinde konsol, 1800×980 sahne pencereye sığacak şekilde ölçeklenir | İki kullanıcı rolünü (ev sahibi / operatör) *aynı canlı simülasyonda* yan yana gösterir | Mobil tarayıcıda gerçek responsive düzen yok |
| 7 | **Kayıt** | Tek düğümde SHA-256 hash zinciri; blok özetleri kendiliğinden Avalanche Fuji'de küçük bir sözleşmeye yazılır | Amaç denetlenebilirlik: özet, kaydın sonradan değişmediğini dışarıdan gösterir. Gerçek varlık/transfer yok | Token ve kendi ağımız yok. Test ağı kalıcılık garantisi vermez; yazma ucu herkese açık ([docs/fuji.md](docs/fuji.md)) |
| 8 | **Güvenlik ağırlığı** | Yalnızca stake; enerji yalnızca görev planlaması | Enerji–güvenlik takası tasarım gereği yok | Lider seçimindeki enerji etkisi küçüktür (bkz. [Bölüm 10](#10-sınırlar-ve-bilinen-boşluklar)) |
| 9 | **Komite riski** | Tam hipergeometrik hesap; k hedeften **türetilir** | "Güvenlik korunur" demek yerine bedeli sayıyla gösterir | Eşit stake ve rastgele dağılım varsayımı |
| 10 | **Komite seçimi** | Blok hash'inden (ChaCha8) deterministik | Basit, herkesçe yeniden üretilebilir | VRF değil: seçimden sonra düğüm ele geçirebilen uyarlanabilir saldırgan modellenmedi (Algorand bunu gizli VRF ile ele alır [K6]) |
| 11 | **Enerji ölçümü** | Parametre değil, RAPL ile *ölçüm* | Döngüsel kanıtı (varsayılan enerji → bulunan enerji) engeller | İzin yoksa enerji boş kalır; bu yüzden cevap "kısmen" |
| 12 | **İddiaların kaynağı** | `sources.rs` tek kaynak, her satıra etiket + K numarası | UI/PDF/test aynı veriyi okur; sapma imkânsız | Metinler Rust sabitinde, çeviri/düzenleme koddan geçer |
| 13 | **Durum saklama** | Bellekte, cihaz başına oturum; veritabanı yok | Prototip; tohumdan yeniden üretilebilir, kurulum ≈ 50 ms | Sunucu yeniden başlarsa bütün oturumlar sıfırlanır; tek süreç (yatay ölçekleme yok) |
| 14 | **PDF** | `printpdf` + gömülü DejaVu, font alt kümeleme | Türkçe karakterler ve ek sistem bağımlılığı olmadan | Sayfa düzeni elle kodlanır |
| 15 | **CO₂ bölgesi** | AB (EU-27), kaynaklı katsayılar; "önlenen" aralık | Kaynaksız katsayı yerine doğrulanabilir değer | Şehir Ankara tabanlı olduğundan bölge uyarlamasıdır |
| 16 | **Mevzuat konumu** | Operatör karar destek platformu | Evden eve doğrudan satış iddiası yok | Hukuki kaynaklar (EUR-Lex) bu ortamdan açılamadı, madde numarası yazılmadı |
| 17 | **Oturum modeli** | Sunucuda, cihaz başına bağımsız `Sim`; kimlik = tarayıcının `localStorage`'ında rastgele `sid` | İstenen izolasyonu (bir ziyaretçi diğerini etkilemez) doğrudan sağlar. Motor ucuz olduğu için pahalı değil: kurulum ≈ 50 ms, ≈ 1 MB, tick 0,04–0,11 ms | Bellek, CPU ve bant genişliği ziyaretçiyle büyür, bu yüzden sınırlar var (4.5). `sid` bir kapasite belirtecidir, kimlik doğrulama değil. **Önceki sürüm:** tek paylaşılan simülasyon, bir ziyaretçi hepsini bozabilirdi |
| 18 | **Dağıtım biçimi (sunucu)** | Tek Docker kapsayıcısı: motor + derlenmiş arayüz, tek port (`Dockerfile`) | Motor uzun ömürlü bir süreç (tick + SSE + bellek içi oturum); Vercel'in sunucusuz işlevlerine uymaz. Tek köken = CORS/çerez sorunu yok, `PORT`/`HOST` ile her konteyner barındırıcısında çalışır | Sürekli çalışan bir barındırıcı gerekir (ücretsiz katmanlar kredi/uyku sınırlı). Tarayıcı kipi bu sınırı kaldırır (karar 20) |
| 19 | **Bant genişliği** | SSE akışına gzip ("en hızlı" seviye) + 20 sn görünmeyen sekmede akışı kapat | Kare ≈ 55 KB → ≈ 15 KB (3,8×); 40 cihazda 8,8 → 2,3 MB/sn. Unutulan sekme sunucuya kare üretirmez | gzip CPU'yu 17 → 22 % (40 cihaz) artırır. Daha yüksek seviye 5,4× verir ama CPU 38 %. Kareyi küçültmek (ör. değişmeyen `ledger`/`events`/`spec` alanlarını atmak) ayrı bir iştir |
| 20 | **Motor nerede çalışır: tarayıcıda (WebAssembly)** | Aynı Rust motoru WebAssembly'ye derlenir; Vercel yalnızca statik dosya sunar. Sunucu kipi yedek olarak durur | Ücretsiz, sınırsız ziyaretçi, sunucu/kredi yok; her sayfa kendi simülasyonunu çalıştırır (yalıtım bedavaya gelir); Vercel'in PR önizleme adresleri "önizleyip onaylayacağım" akışına uyar. Spike: `gc-core` tek satırla derlendi | Deney ziyaretçinin cihazında ve 3–4× yavaş, RAPL yok (bilimsel not 4.6'da). Yenileyince simülasyon baştan başlar. PDF için `printpdf` yamalanıp kopyalandı (`vendor/`). Üretilen `.wasm` (4,3 MB) depoda commit'li. **Dışarıda:** Rust araç zincirini Vercel'de kurmak (yavaş ve kırılgan) |
| 21 | **Ortak API katmanı** (`gc-api`) | Sim üzerindeki işlemler ve ağsız `/api` yönlendirici tek kütüphanede; sunucu ve tarayıcı bunu kullanır | İki taşıma, tek uygulama: davranış sapması olmaz, testler ikisini birden korur | Sunucudaki oturum/kapı mantığı (`sessions.rs`) ayrı kalır; tarayıcıda gerekmez |

---

## 10. Sınırlar ve bilinen boşluklar

Arayüzdeki **Sınırlar** listesi (L1–L6) ile tutarlıdır; ek olarak kod okunarak bulunan iki not eklendi (✱).

- **L1 — Tek makine.** Doğrulayıcılar aynı süreçte simüle edilir, ağ gecikmesi 20–80 ms düzgün dağılımdan örneklenir. Sonuç gerçek dağıtık ağın enerjisini değil, iki yöntemin aynı koşullarda *göreli* maliyetini gösterir.
- **L2 — RAPL kapsamı.** RAPL yalnızca CPU paketini okur; ağ, bellek ve diğer bileşenler kapsam dışıdır. Gerçek ağda mesaj azalması ağ enerjisini de düşürebilir, bunu ölçmedik.
- **L3 — Güvenlik varsayıma bağlıdır.** Saldırgan > 20/100 olursa risk PBFT'den hızlı büyür; eşit olmayan stake'te ve sahte enerji beyanında daha da kötüdür (bkz. [6.3](#63-ödünleşim-güvenlik), Güvenlik taraması). Eşit stake ve rastgele dağılım varsayılır.
- **L4 — Simülasyon.** N = 100 doğrulayıcı simüle edilir; gerçek ağ kurulmadı, gerçek elektrik aktarılmadı.
- **L5 — CO₂ bölgeye bağlıdır.** AB katsayıları; üretim bazlı ortalama (marjinal salım değil); yaşam döngüsü toplamlara girmez.
- **L6 — Özgünlük iddiası yok.** Enerji farkındalıklı doğrulayıcı seçimi ve blockchain mikro şebeke pazarları literatürde var [K9, K10].
- **L10 — Paylaşımın faydası enerji değil, şebeke akışıdır.** Eşleşmiş karşı-senaryo ([5.1](#51-mikro-şebekede-enerji-tahsis-sırası)): paylaşım içe/dışa alışverişi ve zirve çekişi azaltır ama kayıpları artırır; net CO₂ kazancı ≈ 0'dır, "önlenen CO₂" yalnızca ithalat sayılırsa görünür.
- ✱ **Enerji farkındalıklı lider seçimi toplam enerjiyi azaltmaz (ölçüldü, L7).** Deney artık gerçek güneş fazlası kullanır ve iki lider kuralını aynı komitelerde karşılaştırır ([6.5](#65-enerji-farkındalıklı-lider-seçimi-tek-başına-ne-katıyor)): kural görevi gündüz güneş fazlası olan eve kaydırır ama lider görevi bloğun CPU işinin ≈ %0,02'sidir. Ölçülen azalma komite boyutundan gelir, ki bu bilinen bir fikirdir.
- ✱ **Kaynakların bir kısmı tam okunmadı.** K4, K5, K6, K7, K10'un tam metni okunmadı (künyeler doğrulandı); EUR-Lex ve ACM bu ortamdan açılmadı. `sources.rs` her kaynağın *doğrulama* notunu ayrıca taşır.
- ✱ **Üretim ve hava gerçek veriyle karşılaştırıldı, tümü uymuyor ([5.5](#55-gerçek-veriyle-doğrulama-pvgis)).** PV iyi uyar; rüzgâr senaryoları gerçek rüzgârın kat kat üstündedir, sıcaklık senaryoları 2–4 K ılıktır. Ev yükleri ölçülmüş evlerle ve Türkiye dağılımıyla karşılaştırıldı: akşam tepesi fazla, yük büyük, ısı pompası fazla; şehir binası yükleri doğrulanmadı (L11).

**Tarayıcı kipi (Vercel) için bilinen noktalar:**

- **Deney ziyaretçinin cihazında ölçülür** (3–4× yavaş, mutlak süreler cihaza bağlı, RAPL yok); sonuç bu şekilde etiketlenir. Zayıf bir telefonda 20 blok dakikalar sürebilir (Web Worker'da çalışır, arayüz donmaz).
- **Simülasyon sayfa yenilenince baştan başlar** (durum hiçbir yere kaydedilmez).
- **İlk açılışta ≈ 2 MB (gzip) indirilir** ve motor ≈ 130 ms'de kurulur; çok eski tarayıcılarda WebAssembly yoksa arayüz bunu söyler.
- Sunucu tarafı sorunları (kimlik doğrulama, oturum seli, kredi) bu kipte yoktur: sunucu yok.

**Sunucu kipi (Railway) için bilinen noktalar:**

*Çözüldü (bu sürümde):* sunucu artık `HOST` ile `0.0.0.0`'a bağlanabilir; CORS varsayılan olarak **kapalı** (yalnızca `GC_CORS_ORIGIN` ile açılır); paylaşılan simülasyon yok, `reset` dahil her komut yalnız çağıranın oturumunu etkiler (bkz. [4.5](#45-oturum-modeli-cihaz-başına-simülasyon)).

*Hâlâ açık:*

- **Kimlik doğrulama yok.** `sid` bir kapasite belirtecidir: bilen, o oturumu yönetir (yalnızca bir simülasyon, gerçek bir varlık değil). PDF bağlantıları `sid` taşır; paylaşılırsa o oturum paylaşılmış olur.
- **Oturum seli.** Rastgele `sid`'lerle oturum kotası doldurulabilir; IP başına sınır yok (ters vekil arkasında istemci IP'si güvenilir değil). Kota dolunca yeni ziyaretçiler `503` görür; izlenen oturumlar etkilenmez, boşta oturumlar 60 sn sonra yer açar.
- **Deney paylaşımlı CPU'da ölçülür.** Sunucuda aynı anda tek deney çalışır, ama diğer oturumların tick'leri CPU'yu paylaşır. PBFT ve Green kümeleri dönüşümlü koşulduğu için gürültü iki yönteme de eşit dağılır ve *göreli* azalma anlamlıdır; *mutlak* ms değerleri barındırıcıya bağlıdır. Bulutta RAPL okunamaz: bu ortamda enerji **ölçülemedi** kalır ve cevap "kısmen" olur. Enerji kanıtı yalnızca RAPL izni verilmiş yerel makinede üretilebilir. **Ölçülen karşılaştırma (30 Kasım 2026, 20 blok, aynı deney):** yerelde CPU azalması −%62,7 ± 1,4 (443 → 165 ms/blok), Railway'de −%62,7 ± 1,2 (347 → 129 ms/blok). Mutlak değerler makineye göre değişti, göreli azalma iki ortamda aynı çıktı; RAPL ikisinde de okunamadı.
- **Bellek içi, tek süreç.** Sunucu yeniden başlarsa tüm oturumlar sıfırlanır (kimlik tarayıcıda durduğu için ziyaretçi yeni bir oturumla devam eder). Birden çok örnek çalıştırılırsa oturum yapışkanlığı gerekir.
- **Sunucusuz uygun değil** (uzun ömürlü SSE + bellek içi oturum). Seçenek: kapsayıcı barındırıcısı (bkz. [Bölüm 11](#11-çalıştırma)).
- Giden trafik ≈ 60 KB/sn/cihaz: kota veya çıkış ücreti olan barındırıcıda hesaba katılmalıdır.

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

**Kapsayıcı** (canlı demo için önerilen yol): motor ve derlenmiş arayüz tek imajda, tek portta.

```bash
docker build -t greenconsensus .
docker run --rm -p 8080:8080 greenconsensus      # → http://localhost:8080
```

İmaj çok aşamalıdır (Node → Rust → `debian:bookworm-slim`), root olmayan kullanıcıyla çalışır ve barındırıcının verdiği `PORT`'u dinler. Barındırıcının sağlık yoklaması için `GET /healthz` kullanılır. Tek örnek çalıştırın: oturumlar bellektedir (bkz. [4.5](#45-oturum-modeli-cihaz-başına-simülasyon)).

| Ortam değişkeni | Varsayılan | Anlamı |
|---|---|---|
| `PORT` | `8787` (imajda `8080`) | sunucu portu |
| `HOST` | `127.0.0.1` (imajda `0.0.0.0`) | dinlenen adres |
| `WEB_DIST` | `web/dist` | derlenmiş arayüz klasörü |
| `GC_MAX_SESSIONS` | `60` | eşzamanlı oturum sınırı; dolunca `503` |
| `GC_SESSION_TTL_MIN` | `30` | izlenmeyen oturumun silinme süresi (dk) |
| `GC_MAX_SPEED` | `600` | en yüksek simülasyon hızı (×) |
| `GC_MAX_VALIDATORS` | `200` | konsensüs ayarında en çok doğrulayıcı |
| `GC_MAX_EXPERIMENT_BLOCKS` | `50` | tek deneyde en çok blok |
| `GC_CORS_ORIGIN` | (kapalı) | arayüz başka bir kökenden sunulacaksa o kökenin adresi |
| `GC_ENGINE` (Vite) | `http://127.0.0.1:8787` | geliştirmede proxy hedefi |

> `Dockerfile` Railway'in Dockerfile derleyicisinde **ilk denemede hatasız derlendi ve çalıştı** (canlı demo bu imajdır). Yerelde `docker build` çalıştırılmadı (geliştirme makinesinde Docker yok); yerel doğrulama, aynı adımların temiz bir kopyada elle çalıştırılmasıyla yapıldı.

Oturum açılışında motor 00:00 → 13:40 arasını önceden simüle eder (≈50 ms). Konsensüs deneyi için konsolda *Konsensüs → Deneyi çalıştır* (veya `POST /api/consensus/experiment?sid=… ` ile `{"blocks": 20}`).

**Canlı demo: Vercel (tarayıcıda WebAssembly motoru).** Yalnızca statik dosya gerekir; Rust araç zinciri Vercel'de kurulmaz, üretilen paket (`web/src/wasm`) depoda commit'lidir. `web/vercel.json` derleme komutunu (`VITE_ENGINE=wasm npm run build`) ve hash'li dosyalar için değişmez önbellek başlığını verir.

```bash
cd web && vercel link --yes --project greenconsensus   # bir kez
vercel deploy                                          # önizleme adresi
vercel deploy --prod                                   # üretim (greenconsensus.vercel.app)
```

WebAssembly paketini yeniden üretmek (Rust kodu değişince) ve yerelde denemek:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked   # crates/gc-wasm/Cargo.toml'daki sürümle aynı olmalı
./scripts/build-wasm.sh                                     # → web/src/wasm (commit'lenir)
cd web && VITE_ENGINE=wasm npx vite                         # sunucusuz, tarayıcı kipi
```

**Yedek: Railway (ücretsiz plan, Rust sunucusu).** Canlı adres Railway'de çalışır; `Dockerfile` olduğu gibi kullanılır, ek ayar dosyası gerekmez (`PORT`'u Railway verir, imaj `HOST=0.0.0.0` ayarlar).

```bash
railway login                                    # tarayıcıda onay (bir kez)
railway init -n greenconsensus                   # proje
railway add -s greenconsensus -v GC_MAX_SESSIONS=40
railway up -s greenconsensus --detach            # yerel klasörü yükle ve derlet
railway domain -s greenconsensus                 # herkese açık adres
```

Güncelleme için `railway up` yeniden çalıştırılır (yerel klasör yüklenir, `.gitignore`'daki dosyalar gitmez). Derleme yaklaşık bir dakika sürdü. Canlıda doğrulananlar: `/healthz`, arayüz ve PDF, oturumsuz API'nin `400` vermesi, CORS başlığının olmaması, **SSE'nin Railway'in vekil sunucusundan tamponlanmadan geçmesi** (kareler 0,25 sn aralıkla, gzip korunarak, kare başına ≈ 14,6 KB) ve iki ayrı tarayıcıyla oturum yalıtımı (7 kontrol geçti).

**Ücretsiz planın sınırları** (Railway belgelerine göre; ben tahminle yorumluyorum): ayda 1 $ kullanım kredisi, bitince servis dönem sonuna kadar durur ve her fatura döneminde sıfırlanır; servis boşken uyur ve ilk istek onu uyandırır; özel alan adı yok. **Uyanma ölçüldü (30 Kasım 2026):** servis 14 dakika boşta kaldıktan sonra süreç yeniden başlamıştı (`uptime_s: 0`) ve ilk istek uyanma dahil ≈ 1,8 sn'de yanıtlandı. Uyanınca bellekteki oturumlar sıfırlanır; tarayıcı aynı kimlikle yeni bir oturum açar. Yaklaşık maliyet: izleyici başına saat ≈ 0,2 GB çıkış × 0,05 $/GB ≈ 0,01 $, yani aylık kredi kabaca **60–80 izleyici-saatine** yeter (tahmin, ölçülmedi). Yoğun bir halk oylamasında kredi bitebilir. Önlem seçenekleri: kare hızını düşürmek (çıkış trafiğini azaltır), oturum sınırını (`GC_MAX_SESSIONS`) düşürmek, ücretli plana geçmek veya başka bir barındırıcıya taşımak (Dockerfile taşınabilir).

README görsellerini yeniden üretmek için:

```bash
python3 docs/figures/make_figures.py    # SVG grafikler (yalnızca standart kütüphane)
```

---

## 12. Test ve doğrulama

```bash
cargo test --workspace      # gc-core: 4 · gc-api: 5 · gc-server: 6
cd contracts && npm test    # Fuji: sözleşme + Vercel fonksiyonu yerel zincirde, 13 kontrol (önce web/ ve contracts/ içinde npm install)
```

| Test | Neyi güvence altına alır |
|---|---|
| `city_constants_match_the_sourced_values` | şehir CO₂ sabitleri, kaynaklı değerlere (183,4 / 370) eşit |
| `gas_factor_is_consistent_with_fuel_carbon_and_efficiency` | 56 100 kg/TJ ÷ %55 verim, IPCC medyanı 370 ile %2 içinde |
| `decimal_comma_only_between_digits` | Türkçe ondalık virgül yalnızca iki rakam arasındaki noktaya uygulanır |
| `every_cited_reference_exists` | her kaynak bir `https://` adresine sahiptir ve K1/K10 mevcuttur |
| `changes_in_one_session_do_not_reach_another` | **izolasyon:** A duraklatır, 600× yapar, senaryo/termostat/paylaşım/ulusal şebeke değiştirir; B'nin simülasyonu bunların hiçbirini görmez. A'nın `reset`'i B'ye dokunmaz |
| `requests_need_a_valid_session_id` | kimliksiz veya geçersiz kimlik `400`; `/healthz` kimliksiz çalışır |
| `full_server_says_503_and_never_evicts_a_watched_session` | sınır dolunca `503`; izlenen oturum asla çıkarılmaz, izlenmeyen yer açar |
| `only_watched_sessions_advance_and_get_frames` | yalnız izlenen oturum ilerler ve kare alır, izlenmeyen donar |
| `sweep_drops_only_idle_unwatched_sessions` | boşta ve izlenmeyen oturum silinir, izlenen kalır |
| `controls_change_this_engine_and_the_snapshot_shows_it` (gc-api) | tarayıcı motoru: kontroller yalnız bu motoru değiştirir, bağımsız ikinci motor etkilenmez; hız sınırı sunucuyla aynı |
| `errors_use_the_same_status_codes_as_the_server` (gc-api) | 404/400 kodları ve hata gövdeleri sunucuyla aynı |
| `experiment_flow_begin_run_finish_and_the_answer_updates` (gc-api) | deney başlat → çalıştır → bitir; ikinci başlatma 409; cevap ölçümü yansıtır |
| `reports_and_ledger_and_risk_are_served` (gc-api) | dört PDF (`%PDF`), defter doğrulaması, risk eğrisi |
| `limits_cap_speed_validators_and_a_single_experiment_at_a_time` | hız ve doğrulayıcı sınırı; deney kapısı ikinci deneyi `409` ile reddeder, bırakılınca serbest kalır |

`docs/figures/make_figures.py`, Rust formüllerinin Python portunu çalıştırırken uygulamanın gösterdiği değerlere karşı kendini sınar (k = 61, 15 939 → 5 979, 25/30/33 saldırgan için 5,1e−3 / 0,16 / 0,44); biri sapsa betik hata verir.

> Arayüz geliştirme sırasında Playwright betikleriyle sınandı. Oturum yalıtımı gerçek tarayıcıda da doğrulandı (iki ayrı bağlam = iki cihaz: biri duraklatır/600× yapar/senaryo değiştirir, diğeri etkilenmez; yenileme aynı oturumda devam eder; sunucu dolunca "Demo şu an dolu" ekranı; 11 kontrol geçti). **Tarayıcı kipi** de gerçek tarayıcıda, Rust sunucusu **hiç çalışmadan** doğrulandı (15 kontrol, hem yerel statik sunucuda hem canlı Vercel adresinde): iki sayfa bağımsız, PDF sayfada üretilir (`%PDF`), deney Web Worker'da çalışırken arayüz donmaz, sonuç "tarayıcıda ölçüldü" diye etiketlenir, cevap ölçümü yansıtır ve başka sayfanın cevabına sızmaz, hiçbir `/api` isteği ağa çıkmaz. Bu betikler **depoda tutulmuyor, otomatik arayüz test paketi henüz yok**. Konsensüs deneyi Rust'ta birim testle kapsanmamıştır; doğrulama deneyin kendi çıktısıyla (vaat–kanıt tablosu) yapılır.

---

## 13. Yol haritası

- [x] **Cihaz başına simülasyon**, `HOST`/`PORT`/CORS ayarları, `Dockerfile`, `/healthz` (bkz. [4.5](#45-oturum-modeli-cihaz-başına-simülasyon)).
- [x] **Canlıya alma**: Railway (sunucu kipi, yedek) ve Vercel (tarayıcıda WebAssembly, ücretsiz ve sınırsız).
- [ ] **Gerçek telefonda deneme** (iOS Safari ve Android Chrome): akıcılık, bellek, PDF sekmesi; gerekirse 3D kalite tarifi ayarlanır.
- [ ] Vercel'i GitHub'a bağlamak (her PR için önizleme adresi, `main` birleşince otomatik üretim dağıtımı).
- [ ] `.wasm` boyutunu küçültmek (`wasm-opt`, yazı tipi alt kümeleme) ve yerelde `docker build` ile imajı doğrulamak.
- [ ] **Anlık görüntüyü küçült** — değişmeyen `ledger`/`events`/`spec` alanlarını her karede göndermemek (ek ≈ %20–30 tasarruf).
- [ ] **RAPL ölçümü** — okuma izni verilip deney yeniden çalıştırılınca V4 satırı ve genel cevap kanıta göre güncellenir.
- [x] **Lider seçiminin enerji etkisini ölç** — gerçek güneş fazlasıyla ablasyon yapıldı ([6.5](#65-enerji-farkındalıklı-lider-seçimi-tek-başına-ne-katıyor)); etki ihmal edilebilir çıktı. Sıradaki: lider-merkezli doğrusal protokolde (HotStuff tarzı) aynı ölçüm.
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
| **K11** | JRC (2022), PVGIS 5.2 seriescalc (SARAH2, ERA5), Ankara 2015–2020 | PV, sıcaklık ve rüzgârın gerçek veriyle karşılaştırılması | API yanıtı alındı, türetilmiş özet kaydedildi |
| **K12** | Open Power System Data (2020), *Household Data* 2020-04-15 (CoSSMic, ISC Konstanz), CC-BY 4.0 | ev yüklerinin (taban + cihaz, ısı pompası, araç) ölçülmüş 6 konutla karşılaştırılması | CSV indirildi, sayaç düzeni veriden kontrol edildi, türetilmiş özet kaydedildi |
| **K13** | EPDK mesken tüketim limitleri: 2026 4 000 kWh (CNBC-e, 31.10.2025), 2027 3 000 kWh (Daily Sabah, 30.10.2026) | ev yükü büyüklüğünün Türkiye dağılımıyla karşılaştırılması | iki haber sayfası okundu; EPDK kurul kararı okunmadı |

---

## 15. Üçüncü taraf bileşenler

- **DejaVu Sans** (PDF raporlarında Türkçe karakterler için gömülüdür): Bitstream Vera / DejaVu lisansı; telif ve izin metni [`crates/gc-api/assets/DEJAVU-LICENSE.txt`](crates/gc-api/assets/DEJAVU-LICENSE.txt) dosyasındadır.
- **printpdf 0.7.0** (MIT): tarayıcı için derlenmediğinden küçük bir yamayla `vendor/printpdf` altında tutulur; değişiklikler ve gerekçe [`vendor/printpdf/PATCH.md`](vendor/printpdf/PATCH.md) dosyasında, lisansı `vendor/printpdf/LICENSE`. Yukarıdaki kütüphanenin ICC renk profili (`CoatedFOGRA39.icc`) de onunla gelir.
- Rust ve npm bağımlılıkları `Cargo.lock` ve `web/package-lock.json` içinde sabitlenmiştir; kendi lisanslarıyla gelir.
- Görsel referans: tasarım sırasında bir inverter izleme uygulamasının ekran görüntüsüne yalnızca teknik referans olarak bakıldı; hiçbir görsel varlık kopyalanmadı, tüm 3D modeller bu projeye aittir.
