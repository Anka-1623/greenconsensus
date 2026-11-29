# CLAUDE.md — GreenConsensus

Bu dosya, bu klasörde çalışan Claude Code oturumları için proje bağlamını tutar.
**Kural: Her karar, kapsam değişikliği veya tamamlanan aşamadan sonra bu dosya güncellenir.**

## Proje

GreenConsensus: mikro şebekede (10 ev) yenilenebilir enerji paylaşımını ve verimliliğini yöneten,
enerji tahsis işlemlerini doğrulanabilir kayıtlarla izleyen ve konsensüsün enerji maliyetini
ölçülebilir biçimde azaltmayı **araştıran** bir enerji yönetimi platformu prototipi.

Araştırma sorusu: "Enerji paylaşımı odaklı bir blockchain ağında, enerji tüketimini dikkate alan
uyarlanabilir bir PoS-BFT mekanizması, standart PoS-BFT'ye kıyasla güvenlik ve işlem performansını
koruyarak daha az enerji tüketebilir mi?"

## Yarışma

- **Hackat10 — İklim Değişikliği Hackathonu** (Enerjisa + EduCat Skills), hubcup.educathub.com.tr (turnuva id 457).
  Eski "IMPACT / Karaman Dernekler Yerleşkesi Ideathonu (20–21 Kasım)" ile KARIŞTIRMA: o farklı ve geçmiş bir etkinlik.
- Lise öğrencileri 14–18, tek kişi veya 2–5 kişilik takım, kodlama şartı yok, 6 temadan biri seçilir.
- Değerlendirme: finalistler Enerjisa üst yönetimine sunar + halk oylaması (7 Ara 10:00 – 12 Ara 12:00).
- **Ön başvuru: 28 Kasım 2026 23:59.**
- **Proje teslimi: 30 Kasım 2026 esas alınıyor.** Sitenin takvim alanı 6 Aralık diyor, katılım koşulları metni
  30 Kasım diyor; organizatörden yazılı teyit gelene kadar 30 Kasım.
- Teslim şablonu: 14 sayfalık pitch deck (EduCat/Enerjisa). Sayfalar: Kapak (proje adı + tek cümle),
  Problem (+ istatistikler), Çözüm (+ katma değer), Hedef Market x3 (ihtiyaç duyan kişi sayısı, hedeflenen pay,
  pazar büyüklüğü + yıllık büyüme), Rekabet Analizi (Siz / Rakip A / Rakip B), Ürününüz x2 (web + mobil ekran
  görüntüleri), Gelir Modeli (abonelik / reklam), Ekip, Gelecek Planları (zamanlı), Neye ihtiyacın var
  (yatırım, ekip arkadaşı, network, işbirliği), İletişim.

## Alınan kararlar

1. Ürünün merkezi enerji paylaşım/verimlilik platformu; konsensüs ürünün içinde ölçülen bir araştırma bileşeni.
2. Konsensüs karşılaştırması **kapsamda** (kullanıcı kararı, 27 Kasım). Döngüsel olmaması şart (aşağıya bak).
3. Güvenlik: seçilme/güvenlik ağırlığı yalnızca stake'ten gelir. Enerji, yalnızca güvenlik şartını zaten
   sağlayan doğrulayıcılar arasında görev planlamasını etkiler. Enerji değeri beyan edilmez, ölçülür.
4. Mevzuat: Türkiye'de evden eve doğrudan satış iddia edilmez; ürün yetkili işletmecinin (ör. Enerjisa)
   kullanacağı karar destek platformu olarak konumlanır. (GPT'nin kaynakları doğrulanmadı.)
5. "İlk biz yaptık" denmez: enerji farkındalıklı doğrulayıcı seçimi ve mikro şebeke konsensüs karşılaştırmaları
   literatürde var. Rakip: Power Ledger (P2P enerji ticareti, blockchain).

6. **20 ev** (10 değil). Ekipman profilleri 2026 piyasasına göre rastgele (seed'li) üretilir: çatı GES 3–10 kWp
   (435 W panel), batarya 0/5/10/15 kWh LFP, bazı evlerde elektrikli araç (Togg T10X 52,4/88,5 kWh, Tesla Model Y,
   BYD Atto 3, Renault Megane E-Tech) ve 7,4/11 kW şarj, ısıtma (ısı pompası / kombi / klima).
   Şebeke: TR-1 400 kVA 34,5/0,4 kV trafo, fider A (E01–E10) ve B (E11–E20), GES-1 60 kWp, RES-1 30 kW rüzgâr,
   200 kWh topluluk bataryası. Konsensüs deneyinde 100 simüle doğrulayıcı.
7. **Simülasyon motoru Rust** (Python değil). Arayüz web.
8. **Arayüz: bölünmüş ekran (split screen).**
   - Sol, telefon (ev sahibi uygulaması, açık tema): ev çizimi, panel üretimi, batarya, güneş enerjisinin nereye
     gittiği, cihazlar (aç/kapa, güneş saatine planlama), bağlı elektrikli araç ve şarj durumu.
   - Sağ, laptop (operatör konsolu, koyu tema): yan menü (Genel bakış, Şebeke haritası, Evler, Üretim tesisleri,
     Trafo ve hatlar, Enerji paylaşımı | Teknik: Konsensüs, Kayıt defteri, Senaryolar | Çıktılar: Raporlar (PDF),
     Ayarlar); tüm simüle şebekenin haritası; trafo / rüzgâr / GES bilgi kartları; anlık PDF rapor.
   - **3D görünüm (Three.js, izometrik ortografik kamera):** telefonda tek ev (çatı GES, batarya, ısı pompası,
     güneş panelli otopark, şarj olan araç), konsolda tüm mikro şebeke (20 ev, TR-1, RES-1 rüzgâr türbini, GES-1
     tarlası, topluluk bataryası, OG direği, renkli enerji akış hatları + HTML etiketler). Görsel referans:
     kullanıcının gönderdiği GoodWe SEMS+ görüntüsü; yalnızca teknik referans, varlıkları kopyalanmaz, modeller kendi.
     Maket kodu: `mockups/scene3d.js`. Yerelde `file://` ile modül yüklenmez; `python3 -m http.server` ile sun.
     **v2 (27 Kasım, kullanıcı v1'i yetersiz buldu):** RoomEnvironment ortam ışığı, yuvarlatılmış kenarlı geometri
     (RoundedBoxGeometry), 4096 yumuşak gölge, GTAO ortam kapatması, emissive hatlarda bloom, NeutralToneMapping.
     Ev: çatı ızgarası + panel çerçeveleri, oluk, baca, pencere kasaları, ahşap ek bina, duvar bataryası, ısı pompası,
     bevelli profilden araç, ağaç/çit/bahçe diyoraması. Şebeke: kafes direk, radyatörlü trafo + çit, kanat profilli
     türbin, raflı GES, nervürlü batarya konteyneri, sokak lambaları. Ekran görüntüsü: Playwright + chromium-1234
     (`executablePath`), `window.__ready` beklenir. Daha ileri adım gerekirse: Blender'da modellenmiş glTF.
   - Maket: `mockups/mockup.html` (?view=grid|consensus|homes, ?only=phone|console), görseller `mockups/*.png`.
     Maket ana kod değildir; değerler örnektir.

9. **Arayüz framework'ü: Vite + React + TypeScript** (kullanıcı kararı, 27 Kasım akşam). Düz HTML/CSS/JS
   yazılmaz, Next.js de kullanılmaz (önce Next.js denmişti, kullanıcı soruya "Vite + React" diye cevap verdi).
   - Klasör `web/`. Telefon ve konsol ayrı React bileşenleri; yan menü bölümleri ayrı görünümler.
   - 3D: Three.js (vanilla, React bileşeni içinde); onaylanan v2 sahnesi (`mockups/scene3d.js`) taşınır.
   - Motor Rust: `crates/gc-core` (simülasyon) + `crates/gc-server` (axum API + SSE, PDF rapor).
     Geliştirmede Vite `/api` isteklerini Rust sunucusuna proxy'ler; derlenmiş arayüzü (`web/dist`) Rust sunucusu
     doğrudan sunabilir, tek port.
   - Rust araç zinciri `~/.cargo/bin` (PATH'te değil, tam yolla çağrılır).

10. **Bölge AB (EU-27); CO₂ katsayıları kaynaklı** (kullanıcı kararı, 28 Kasım). Şebeke 183,4 gCO₂e/kWh (EEA, EU-27, 2024;
    2025 erken tahmini 178,5), doğalgaz kombine çevrim 370 g/kWh (IPCC AR5 Annex III Tablo A.III.2 doğrudan salım
    medyanı, aralık 350–490; IPCC 2006 yakıt verisi 56 100 kg/TJ ÷ %55 verimle 367 g/kWh çapraz kontrol, `cargo test`
    doğrular). Yaşam döngüsü (PV 41–48, rüzgâr 11, gaz 490) toplamlara girmez, raporda bilgi olarak yazılır.
    "Önlenen CO₂" aralık olarak verilir: alt sınır AB şebeke ortalamasının, üst sınır marjinal doğalgazın yerini
    almasıdır. Simüle şehir hâlâ Ankara hava/yük tabanlıdır; Türkiye şebeke katsayısı kullanılmaz, raporda yazılır.
11. **Her iddia etiketli ve kaynaklı:** `crates/gc-core/src/sources.rs` tek doğruluk kaynağıdır (problem, çözüm, vaat–kanıt,
    sınırlar, 10 kaynak K1–K10, her kaynağın "doğrulama" notu). PDF'ler ve arayüz aynı veriyi okur. Etiketler:
    kaynaklı / hesaplandı / ölçüldü / model / varsayım. Doğrulanamayan kaynak "doğrulanamadı" diye yazılır
    (EUR-Lex ve ACM bu ortamdan açılmadı; K4, K5, K6, K7, K10 tam metin okunmadı).
12. **GitHub ve çalışma akışı** (kullanıcı kararı, 29 Kasım): depo https://github.com/Anka-1623/greenconsensus (özel).
    `main` ilk push ile oluşturuldu (e818897). **Bundan sonra her değişiklik ayrı dal + Pull Request ile gider**;
    kullanıcı PR'ı önizleyip onaylar. `main`'e doğrudan push yok, PR'ı Claude birleştirmez. Birbirine bağlı işler
    yığılı (stacked) PR olur (ikinci PR'ın tabanı birincinin dalıdır). Canlıya alma, README PR'ları birleştikten sonra.
13. **README** (29 Kasım): tüm projeyi anlatır: soru ve canlı cevap, problem/çözüm, ürün turu (gerçek ekran görüntüleri),
    Mermaid mimari şemaları, tohumlu simülasyon, konsensüs deneyi + SVG grafikler, kayıt defteri, etiket sistemi,
    16 mimari karar tablosu, sınırlar, çalıştırma, yol haritası, K1–K10. Görseller `docs/img/`; SVG'ler
    `docs/figures/make_figures.py` ile üretilir (Rust formüllerinin Python portu, uygulamanın değerlerine karşı kendini sınar).
    Ekran görüntüleri Playwright ile (chromium-1234) `web/dist` + `gc-server` tek portundan alınır. Mermaid blokları
    yayından önce tarayıcıda ayrıştırılarak doğrulandı. README, `sources.rs`'teki iddialarla tutarlı kalmalıdır.

## Konsensüs deneyi — döngüsel olmayan tasarım (taslak, onay bekliyor)

- Referans: tüm n doğrulayıcının her blokta oy verdiği PBFT tarzı BFT (mesaj ~ n²).
- GreenConsensus: stake ağırlıklı rastgele k kişilik komite; k yük ve güvenlik hedefine göre uyarlanır.
- Ölçülenler: blok başına mesaj, gecikme, işlem başarısı ve **gerçek CPU enerjisi** (RAPL, aynı dizüstünde,
  aynı iş yükü). Enerji parametre olarak verilmez.
- Güvenlik maliyeti hesaplanır, varsayılmaz: saldırgan oranı f iken k kişilik komitede ≥ k/3 kötü niyetli
  çıkma olasılığı (hipergeometrik).
- n=10 ile komite örneklemenin anlamı yok; deneyde 50–100 simüle doğrulayıcı kullanılmalı.
- RAPL sayaçları mevcut (AMD Ryzen 5 5500U, /sys/class/powercap/intel-rapl:0) ama root olmadan okunamıyor;
  ölçüm öncesi kullanıcının sudo ile okuma izni vermesi gerekir (yeniden başlatmada sıfırlanır).
- Sınır: tek makinede ölçüm, gerçek dağıtık ağı temsil etmez; böyle raporlanır.
- **Güvenlik bulgusu (28 Kasım, hesaplandı):** varsayılan N=100, 20 saldırgan, hedef 1e-6 → k=61. Komiteyi ele geçirmek için
  ⌈61/3⌉=21 saldırgan gerekir, oysa 20 var; risk tam 0. Yani güvenlik yalnız "saldırgan ≤ 20" varsayımı altında PBFT kadar.
  Varsayım aşılırsa risk artar (25 → 5,1e-3; 30 → 0,16; 33 → 0,44), PBFT ise 33'e kadar güvenli. Bu ödünleşim
  V1 satırında ve sınırlarda açıkça yazılır; "güvenlik kayıpsız korunur" denmez.
- **Deney artık hata payı verir:** blok kümeleri (2 blok) dönüşümlü PBFT/Green koşulur, küme başına azalma eşleştirilir,
  %95 güven aralığı (Student t) yazılır. İlk ölçüm (20 blok): mesaj −%62 (15 939 → 5 979), CPU süresi −%62,8 ± 1,4
  (437 → 163 ms/blok), onaylanan blok %100/%100, gecikme +49 ms (210 → 259). **Enerji (RAPL) hâlâ ölçülemedi**:
  `sudo chmod a+r /sys/class/powercap/intel-rapl:0/energy_uj` gerekli. Bu yapılana kadar sorunun cevabı "kısmen"dir;
  CPU süresi enerjinin yerine geçmez, arayüz ve PDF bunu yazar. Cevap metni canlı hesaplanır (`sources::project`).
  29 Kasım'da yeniden ölçüldü (20 blok): mesaj −%62, CPU −%62,7 ± 1,4 (442 → 165 ms), gecikme +49 ms; RAPL hâlâ izinsiz.
- **Bulgu (29 Kasım, README yazılırken, henüz sınırlara eklenmedi):** `run_experiment` lider seçimine güneş fazlası yerine
  sıfır vektörü veriyor (`zeros`). Yani ölçülen azalma **komite boyutundan** (uyarlanabilir k) geliyor; sorudaki
  "enerji farkındalıklı" bileşen (lider = güneş fazlası en yüksek ev) yalnız canlı zincirde çalışıyor ve enerjiye
  etkisi ölçülmedi. "Enerji farkındalıklı seçim enerjiyi azaltır" iddiası bugün kanıtsız. README'de yazıldı;
  `sources.rs` sınırlarına (L7) ve deneye gerçek güneş fazlası eklenmesi ayrı bir PR olarak önerildi.

## Dürüstlük kuralları

- Gerçek elektrik aktarımı, gerçek enerji tasarrufu veya gerçek blockchain ağı kurulduğu iddia edilmez.
- Örnek değerler sonuç gibi gösterilmez; ölçülmeyen enerji "tahmini" diye etiketlenir.
- Pitch deck istatistikleri kaynaklı olur (EPDK, TEİAŞ, ETKB vb.); uydurma sayı yok.

## Kullanılacak global skill'ler

Global skill'ler (~/.claude/skills, 83 adet) her klasörde zaten yüklü; kopyalamaya gerek yok.
Bu proje için ilgili olanlar: `anthropic-skills:pptx` (şablonu doldurmak), `dataviz` (grafikler),
`hallmark` / `impeccable` / `design-taste-frontend` (demo arayüzü), `investigate` (hata ayıklama),
`review` / `code-review` (teslim öncesi kontrol), `vercel:deploy` (canlı demo linki).

## Durum

- 27 Kasım: klasör ve bu dosya oluşturuldu. Henüz ana kod yok (kullanıcı "kod yazma" dedi).
- 27 Kasım: arayüz maketi hazırlandı (4 görsel), kullanıcı onayı bekleniyor.
- 27 Kasım: 3D v2 yapıldı (01–06 görseller; 05 ev yakın plan, 06 şebeke yakın plan), kullanıcı onayı bekleniyor.
- 27 Kasım akşam: kullanıcı v2 3D'yi beğendi, "kodla, localhost'ta yayına al" dedi. **Ana kod v0.1 yazıldı, yerelde çalışıyor.**
  Kullanıcı ekran ekran geri bildirim verecek; değişiklikler onun yorumlarıyla ilerler.
- **28 Kasım: ön başvuru yapıldı (27 Kasım), takımın onaylanması bekleniyor.** Takım olarak katılınıyor; üyeler ve
  roller Ekip sayfası için henüz bilinmiyor.
- Kayıt: git, `origin` = GitHub (karar 12). Kimlik: Anka-1623 + GitHub noreply (yalnız bu depoda, global ayara dokunulmadı).
- **29 Kasım: GitHub'a yüklendi.** `main` = v0.5 (e818897). PR 1 (`feat/kaynakli-co2-arastirma-ozeti`): kaynaklı CO₂,
  Araştırma özeti, dürüst konsensüs raporlaması. PR 2 (`docs/readme-mimari`, PR 1'in üstünde): README + şemalar + görseller.
  Kullanıcı ikisini önizleyip onaylayacak; **canlıya alma ondan sonra.**
- Canlıya alma öncesi bilinenler (README Bölüm 10): sunucu 127.0.0.1'e sabit bağlı; CORS açık; kontrol uçlarında kimlik
  doğrulama yok, `/api/control {reset:true}` herkese açık; tek paylaşılan simülasyon; SSE ~55 KB × 4/sn istemci başına;
  uzun ömürlü süreç, serverless'a doğrudan uymaz.
- Sıradaki: PR onayları → canlıya alma kararı (barındırma yeri); teslim (30 Kasım) için 14 sayfalık pitch deck.
- Açık sorular: takım üyeleri ve rolleri; hangi tema (öneri: evde enerji verimliliği veya iklim/yenilenebilir).

## Kod yapısı (v0.1)

- `crates/gc-core` (Rust, I/O yok):
  - `spec.rs`: 20 ev, seed 7. Evlerin ~%30'unda çatı GES yok (kiracı/gölge); E07 telefon evi sabit
    (19×435 W, 10 kWh, Togg 52,4, ısı pompası), E11 GES'siz.
  - `weather.rs`: NOAA güneş konumu, Haurwitz açık gökyüzü, Kasten-Czeplak bulut, 30° güney panel, rüzgâr güç eğrisi.
    Konum Ankara. 4 senaryo: açık, parçalı bulutlu, kapalı + rüzgârlı, soğuk.
  - `sim.rs`: 30 sn'lik alt adımlar. Sıra: kendi PV → kendi EV → kendi batarya → komşular + GES-1/RES-1 orantılı
    (η 0,97 aynı fider / 0,95 çapraz / 0,96 tesis) → topluluk bataryası → TR-1.
    Cihazlar: ısıtma, çamaşır ("güneş saatinde" bekler), bulaşık, fırın. Günlük planlar. 15 dk'da bir blok.
  - `sources.rs`: bölge, katsayılar, kaynakça (K1–K10), problem/çözüm/vaat–kanıt/sınır metinleri, canlı cevap (`project`).
  - `ledger.rs`: SHA-256 hash zinciri + doğrulama.
  - `consensus.rs`: eşit stake → hipergeometrik risk tam. k = hedef riski sağlayan en küçük komite
    (varsayılan 1e-6 → k=61). Lider = güneş fazlası en yüksek evdeki üye. Canlı zincir SHA-256 kullanır;
    deney gerçek Ed25519 imzası kullanır.
  - `rapl.rs`: RAPL okuma (izin yoksa enerji boş kalır, tahmin yazılmaz).
- `crates/gc-server` (axum 0.8, port 8787):
  - 250 ms tick, `/api/stream` SSE.
  - `/api/control`, `/api/home/{id}/device/{dev}`, `/api/home/{id}/ev`.
  - `/api/consensus/{risk,config,experiment}`, `/api/ledger[/verify]`, `/api/history`.
  - `/api/report/{gunluk|konsensus|ev-E07}.pdf`: printpdf 0.7, DejaVu, font alt kümeleme açık.
  - Başlangıçta 00:00 → 13:40 arası önceden simüle edilir. `web/dist` varsa onu da sunar.
- `web/` (Vite 8 + React 19 + TS 7, port 5173, `/api` → 8787 proxy):
  - `phone/PhoneApp.tsx`: Evim / Cihazlar / Paylaşım / Hesap.
  - `console/Console.tsx` + `console/views.tsx`: 11 menü bölümü.
  - `three/models.ts` + `three/scenes.ts`: v2 sahneleri canlı. Güneş yönü simülasyondan gelir, gece pencere ve
    lamba ışıkları yanar, akış noktaları hareket eder, türbin döner. OrbitControls ve tıklayarak seçim var.
    Yavaş GPU'da GTAO otomatik kapanır.
  - `ui/LineChart.tsx`: tek eksen, hover tooltip.
  - Grafik paleti dataviz doğrulayıcısından geçti (koyu: #d18612 #9a7ef0 #27b37a #3a9fd8).
- Çalıştırma: `./scripts/dev.sh` (motoru derler, iki sunucuyu açar) → http://127.0.0.1:5173
- İlk ölçüm (RAPL izni yok, 6 blok): CPU/blok PBFT 436 ms, GreenConsensus 167 ms. Mesaj 15 939 → 6 059.
  Gecikme Green'de biraz daha yüksek (sertifika için ek ağ adımı); bu ödünleşim gizlenmez.
- 27 Kasım gece: kullanıcı v0.1'i beğendi. "Şehri büyüt: Türkiye şartları, apartmanlar, gökdelenler, fosil santral,
  gerçek mini şehir; önce görsel göster, sonra koda geçir" dedi.
  - Görsel maket: `web/mockups/city.html` + `city.ts`. Ana uygulamaya bağlı değil; Vite'ta
    `/mockups/city.html?view=overview|plant|center|mahalle|camlik` adresiyle açılır.
  - Görseller: `mockups/sehir-*.png`.
  - Düzen:
    - Kuzeyde deniz kıyısı.
    - Arka solda plazalar (6 kule, 16–38 kat).
    - Arka sağda kıyıda DGKÇS-1 doğalgaz santrali (2 baca, 2 soğutma kulesi, şalt sahası) ve hemen yanında
      TM-1 154/34,5 kV trafo merkezi.
    - Doğu tepelerinde 4 türbinli rüzgâr çiftliği.
    - Ortada apartman mahalleleri (kiremit veya düz çatı + güneşli su ısıtıcısı, altta dükkânlar) ve cami.
    - Önde GES-1, topluluk bataryası, AVM + şarj istasyonu, park, 14 katlı toplu konut, okul + saha ve
      Çamlık'ın 20 müstakil evi (kendi TR-1'iyle).
  - Kullanıcı düzeltmeleri (27 Kasım gece): güneş tarlası şehir merkezinde olmasın, sahildeki ağaçların yerine
    şezlong olsun, fabrikalar eklensin; sonra "sisteme yap, localde yayına al".
  - **v0.2 uygulandı (sistemde, localde çalışıyor):**
    - `crates/gc-core/src/city.rs`: 42 binalık yerleşim (Rust'ta tek kaynak, `/api/city` ile arayüze gider).
      - Binalar: apartmanlar (506 daire), 6 plaza, cami, AVM + 6×22 kW şarj, okul, OSB'de 4 fabrika
        (tekstil, gıda, lojistik, metal).
      - Toplu yük profilleri: konut akşam tepesi, ofis 08–19, fabrika vardiyaları, AVM 10–22, okul.
        Camide namaz saatleri güneşten hesaplanır, cuma öğlesi daha yoğundur. Hafta içi ve hafta sonu ayrılır.
      - Tesisler: GES-2 4 MWp (batıda, şehir dışında, yeşil kuşağın ötesinde), RES-2 4×2,5 MW (doğu tepeleri),
        DGKÇS-1 24 MW doğalgaz santrali, TM-1 50 MVA.
      - Dağıtım sırası: yenilenebilir → doğalgaz → ulusal şebeke.
      - CO₂ hesabı: santral ve şebekeden alınan enerji salım olarak, yerel yenilenebilir ise "önlenen" olarak sayılır.
        Katsayılar 28 Kasım'da kaynaklı AB değerleriyle değiştirildi (aşağıda karar 10); eski varsayımlar (0,37 / 0,44) kalktı.
    - Çamlık mikro şebekesi aynen korunur. TR-1 üzerinden şehre bağlanır; GES-1, RES-1 ve BAT evlerin yanına taşındı.
    - Arayüz:
      - `web/src/three/cityModels.ts` + `cityScene.ts`: eski GridScene kaldırıldı.
      - Gece pencere ve minare ışıkları yanar. 34,5 kV fider akışları ve doğalgaz hattı canlı gösterilir.
        Santral dumanı üretime göre büyür; fabrika dumanı vardiyada görünür.
      - Binalar tıklanınca seçilir. Sahilde şezlong, şemsiye ve cankurtaran kulesi var.
      - Performans: ~30 fps sınırı; gölgeler yalnızca güneş yön değiştirince yeniden hesaplanır.
        Mahalle etiketleri yalnızca yakınlaşınca görünür.
    - Konsol:
      - KPI'lar şehir düzeyinde: tüketim, yenilenebilir, doğalgaz, CO₂, ulusal şebeke.
      - Seçim kartları: DGKÇS-1, TM-1, GES-2, RES-2 ve her bina.
      - Üretim tesisleri sayfasına şehir karışımı ve CO₂ grafikleri eklendi.
      - Günlük PDF'e "Şehir ve CO₂" bölümü eklendi.
    - `web/mockups/city.*` artık yalnızca eski taslaktır.
- 27 Kasım gece, v0.3. Kullanıcı: "simülasyon parçaları çalışmıyor, eksik ve çalışmayan arayüzleri düzelt; konsolu
  laptop yerine macOS penceresine al, üstteki başlık ve 'Rust motoru canlı' etiketi silinsin, konsola daha çok yer ver".
  - Şehir operatör kontrolleri:
    - Rust'ta `CityCtl` + `POST /api/city/control`.
    - Kontroller: santral aç/kapa ve üst sınır, GES-2 arızası, RES-2 bakımı, ulusal şebeke kesintisi (ada modu),
      OSB talep yönetimi (fabrika yükünün %25'i kaydırılır), AVM akıllı şarj, bina/fabrika durdurma.
    - Ada modunda arz yetmezse yük atılır. Sıra: OSB → plaza → AVM → merkez → yeni → toki.
      Yenilenebilir fazlası kısılır. Bunlar UYARI ve OPERATÖR olayları olarak kayda geçer.
  - Arayüz:
    - Konsol macOS penceresinde. Kırmızı ve sarı düğme küçültür (dock'tan geri açılır), yeşil düğme tam ekran yapar.
    - Alarm çubuğu var. Haritada kesinti olan bölgeler kırmızı etiketle gösterilir, binaları gece kararır.
    - Varlık ve bina kartlarında kontrol düğmeleri var. Senaryolar sayfasında "Olaylar" paneli var.
    - Evler sayfasına "Şehir binaları" sekmesi eklendi (42 bina). Trafo ve hatlar sayfasına TM-1, bölge fiderleri
      ve şebeke grafiği eklendi.
  - 28 Kasım: kullanıcı "Şebeke haritası'nda 3D şehir tekrar gerekmez, 2D hatları göster" dedi. Şebeke haritası
    artık 2D canlı tek hat şeması (`web/src/console/GridDiagram.tsx`), 3D şehir yalnız Genel bakış'ta.
    - Hatlar: 154 kV (ulusal şebeke + DGKÇS-1) → TM-1 → 34,5 kV bara (GES-2, RES-2, 6 bölge fideri, Çamlık)
      → TR-1 → 0,4 kV (GES-1, RES-1, BAT, fider A/B, 20 ev).
    - Kesik çizgiler akış yönünde hareket eder, kalınlık güce göre değişir.
    - Kesiciler (şebeke, santral, GES-2, RES-2) tıklanınca açılıp kapanır. Yük atılan fider kırmızı görünür.
    - Kutulara tıklayınca seçilir; bölge (district) seçim kartı eklendi.
  - 28 Kasım, telefon (kullanıcı: "evimizi yönetemiyoruz, araç bataryası hep aynı ve hep şarjda, menü butonları
    bir şey değiştirmiyor").
    - Araç günleri (Rust, `plan_trips`):
      - Hafta içi ~%88 ihtimalle işe gider; E07 08:00–17:00, diğerleri kendi saatlerinde.
      - Rastgele izin günlerinde, cumartesilerin ~%50'sinde ve pazarların ~%65'inde evde kalır;
        diğer hafta sonlarında gezmeye çıkar.
      - Yolda SoC km'ye göre düşer (0,165 kWh/km). Çıkış ve dönüş olay olarak kaydedilir.
      - Araç yoldayken telefondaki 3D evde görünmez.
      - E07'nin varsayılan şarj modu artık "gece + güneş".
    - Yeni ev kontrolleri (API):
      - `/api/home/{id}/thermostat` (gündüz/gece hedef sıcaklık)
      - `/battery` (yedek seviyesi %10–90)
      - `/share` (komşu paylaşımı aç/kapa; kapalıyken fazla enerji şebekeye gider)
      - `/ev` içinde `action` = stay / go / return / times (kalkış ve dönüş saati)
      - Cihazlara `deadline` ("en geç bitiş")
      - Yeni cihaz: termosifon.
      - `/history`: evin 24 saatlik örnekleri ve o eve ait olaylar.
    - Telefon:
      - Evim: hızlı termostat, araç durumu, günlük grafik, son olaylar.
      - Cihazlar: termostat, batarya yedeği, cihaz zamanlama, araç planı.
      - Paylaşım: paylaşım anahtarı.
      - Hesap: günlük özet.
    - Playwright telefon testi: 14 kontrolün 14'ü etkili.
  - Uçtan uca Playwright testi: 40 kontrolün 40'ı çalışıyor. Konsensüs deneyi testte 9 sn'de bitmedi ama sonradan
    tamamlandı, hata değil.
- **28 Kasım, problem–çözüm–cevap denetimi.** Kullanıcı "vaat ettiğimiz ve sorumuzun cevabını yansıtmış mıyız" diye sordu.
  Bulgu: arayüzde ve raporlarda problem, çözüm, araştırma sorusu ve cevap hiç yoktu; CO₂ katsayıları "varsayım" idi.
  Yapılanlar:
  - `sources.rs` (yukarıda karar 11), `GET /api/project`, `GET /api/report/ozet.pdf` (4 sayfa: soru, cevap, problem, çözüm,
    vaat–kanıt, CO₂ tablosu, sınırlar, kaynakça).
  - Günlük PDF: AB'ye uyarlanmış CO₂ bölümü, katsayı tablosu, "önlenen" aralığı, K1–K4. Konsensüs PDF: en üstte soru + cevap
    + vaat–kanıt, en altta sınırlar ve K5–K10.
  - Konsol: yeni "Araştırma özeti" sayfası (Teknik grubunda, `console/ProjectView.tsx`), Üretim tesisleri ve DGKÇS-1 kartındaki
    "varsayım" notları kaynaklı metinle değişti, KPI'da önlenen CO₂ aralık.
  - Test: `cargo test -p gc-core` 4/4 (katsayılar kaynak değerlerine eşit, gaz çapraz kontrolü %2 içinde, ondalık virgül).
  - **Prod'a alma bekliyor (kullanıcı: "sonra prod'a alacağız").** Motor Rust/axum + SSE, Vercel'e doğrudan çıkmaz;
    barındırma yeri kararı açık. Derleme hazır: `cargo build --release -p gc-server`, `cd web && npx vite build`,
    sunucu `web/dist`'i tek porttan sunar (`PORT`, `WEB_DIST` ortam değişkenleri).
- Bilinen bulgu: "gece tarifesi" araçları 00:00'da aynı anda şarja başlıyor (~130 kW tepe). İleride şarjlar
  zamana yayılabilir.
