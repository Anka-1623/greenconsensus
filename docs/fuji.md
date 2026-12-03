# Kayıtları Avalanche Fuji'ye yazma

Site açık olduğu sürece simüle blokların SHA-256 özetleri **kendiliğinden** Avalanche'ın test ağı Fuji'ye (C-Chain,
chain ID 43113) kaydedilir; kimse bir şeye basmaz. Sayfa açılışında hazır gelen geçmiş bloklar da buna dahildir.

## Kurulu sözleşme (3 Aralık 2026)

| | |
|---|---|
| Sözleşme | [`0x0A09643843E97a416597eB15a098177133A062c2`](https://build.avax.network/explorer/fuji/c-chain/address/0x0A09643843E97a416597eB15a098177133A062c2) |
| Kurulum işlemi | [`0x123dd360…08fc4c`](https://build.avax.network/explorer/fuji/c-chain/tx/0x123dd36016ece61f2f3b2f7fa5373a2a66c35358f19b39e4b83b6338ba08fc4c) (438 337 gaz) |
| İlk yazma | [`0xa8789639…320464`](https://build.avax.network/explorer/fuji/c-chain/tx/0xa8789639e7eab083156f0c1f15181ee6433fbcc43be418ad3ed7748376320464): 54 blok |

**Ölçüldü (tek ölçüm, 3 Aralık, yerel makineden):** 54 blokluk işlem 1 406 383 gaz, gaz fiyatı 160 wei, ücret
≈0,000000000225 AVAX; istekten onaya 3,3 sn. Gaz fiyatı değişir; bu bir kıyaslama ölçümü değildir.

## Ne yazılır, ne anlama gelir

- Zincire yalnız **blok özeti** (ve blok numarası) gider. Hane verisi, adres, kWh değeri gitmez.
- Simüle bloklar Avalanche bloğu **olmaz**; özetleri Fuji'deki bir işlemin içinde saklanır ve Avalanche'ın kendi
  konsensüsüyle onaylanır. Bu projenin PBFT ↔ GreenConsensus deneyi Fuji'de **koşmaz**.
- "✓ Fuji" = bu özet, gösterilen saatten beri zincirde, değişmeden duruyor. Verinin doğru olduğunu göstermez.
- Fuji bir test ağıdır: parasal değeri ve kalıcılık garantisi yoktur.
- Özet, blok numarası, simüle zaman, önceki özet ve tahsislerden hesaplanır. Sayfa açılışında hazır gelen
  **54 blok** (00:00–13:40) her ziyaretçide aynıdır; biri yazdıysa diğeri de "zincirde" görür. **Sonradan üretilen
  blokların özeti ziyaretçiden ziyaretçiye değişir:** motor gerçek geçen süre kadar ilerler, zaman adımları her
  oturumda farklıdır. Her açık sayfa kendi yeni bloklarını yazar; sayfa yenilenince o bloklar yeniden üretilmez.
  (3 Aralık, canlıda denendi: yeni ziyaretçide yalnız #1–#54 işaretli.)

## Cüzdan gerekir mi?

İki ayrı adres vardır:

| Adres | Ne işe yarar | Gizli anahtarı kimde |
|---|---|---|
| **Sahip** `0x818f722f3CE772aD45C8A3375a2a70ccE360Fe61` | Yalnız yazıcıyı değiştirebilir | Kendi cüzdanında. Kurulum ve günlük kullanım için **gerekmez**; kimseyle paylaşılmaz |
| **Yazıcı** (bu iş için üretilen test cüzdanı) | Sözleşmeyi kurar, özetleri yazar, gaz öder | `~/.config/greenconsensus/fuji-writer.env` (yalnız yerel) ve Vercel ortam değişkeni |

Yani evet, bir cüzdan gerekir: yazıcı cüzdan. İçinde **yalnız test AVAX'ı** olmalı. Siteyi ziyaret edenlerin
cüzdana ihtiyacı yoktur.

## Parçalar

```mermaid
flowchart LR
  B["Tarayıcı<br/>Rust motoru (wasm)<br/>blok özetleri"] -- "POST /api/fuji" --> F["Vercel fonksiyonu<br/>web/api/fuji.ts<br/>yazıcı anahtarı"]
  F -- "anchor(özetler)" --> C["GreenLedger sözleşmesi<br/>Fuji"]
  B -- "anchoredAtMany (okuma)" --> C
```

Okuma doğrudan Fuji'nin herkese açık RPC'sine gider; "zincirde" bilgisi bizim sunucumuza güvenmez.

**Ne zaman yazılır** (`web/src/fuji/useAutoAnchor.ts`): hangi ekran açık olursa olsun (telefon görünümü dahil) sayfa
yeni bloklara bakar; eksikleri en eskiden başlayarak tek işlemde toplar. İki yazma arasında en az 10 sn vardır (100'den
fazla blok bekliyorsa hemen sürer). Hata olursa 15–20 sn sonra yeniden dener. Sekme gizliyken ve simülasyon durmuşken
(her şey yazılmışsa) istek gönderilmez. Kayıt defteri sayfası yalnız durumu gösterir.

| Dosya | İçerik |
|---|---|
| `contracts/GreenLedger.sol` | sözleşme |
| `contracts/*.mjs` | derleme, anahtar üretme, kurulum, test |
| `web/src/fuji/deployment.ts` | sözleşme adresi (kurulum betiği yazar) |
| `web/src/fuji/client.ts` · `web/src/console/FujiPanel.tsx` | okuma, yazma isteği, arayüz |
| `web/api/fuji.ts` | Vercel fonksiyonu |

## Kurulum (bir kez)

```bash
# 1. Araçlar
cd web && npm install && cd ../contracts && npm install

# 2. Yazıcı cüzdan (anahtar ekrana basılmaz; varsa üzerine yazılmaz, yalnız adresi gösterir)
npm run new-writer

# 3. Test AVAX: yazıcı adresine gönderin (0,003 AVAX fazlasıyla yeter)
#    https://build.avax.network/console/primary-network/faucet
#    Faucet günlük sınıra takılırsa başka bir Fuji faucet'i kullanın ya da kendi cüzdanınızdan aktarın.
#    LINK gibi tokenlar işe yaramaz: gaz için yerel AVAX gerekir.

# 4. Sözleşmeyi Fuji'ye kurun (web/src/fuji/deployment.ts güncellenir; commit'leyin)
#    Bu depoda yapıldı; yalnız yeni bir sözleşme istenirse tekrarlayın.
npm run deploy

# 5. Anahtarı Vercel'e gizli değişken olarak ekleyin
cd ../web
sed -n 's/^FUJI_WRITER_KEY=//p' ~/.config/greenconsensus/fuji-writer.env | tr -d '\n' \
  | vercel env add FUJI_WRITER_KEY production --sensitive

# 6. Yayınlayın (main güncel ve temizken)
vercel deploy --prod
```

Ortam değişkeni eklendikten sonra yeni bir dağıtım gerekir. PR önizlemesinde de yazma istenirse 5. adım
`preview` için tekrarlanır.

**Kontrol:** sitede Kayıt defteri → panel "otomatik yazılıyor" demeli, bloklarda ✓ Fuji görünmeli; hız 600× iken
"son işlem" bağlantısı explorer'da açılmalı.

## Bakım

- **Test AVAX biterse** panel "Yazıcı cüzdanda test AVAX kalmadı" der; adrese yeniden gönderin.
- **Anahtar kaybolur ya da sızarsa:** yeni anahtar üretin; sahip cüzdanla sözleşmede `setWriter(yeniAdres)` çağırın
  ya da sözleşmeyi yeniden kurun; Vercel değişkenini güncelleyin.
- **Yazmayı kapatmak:** Vercel'den `FUJI_WRITER_KEY` değişkenini silip yeniden yayınlayın.

## Bilinen sınırlar

- Her açık sayfa kendiliğinden işlem gönderir (60× hızda ≈15 sn'de bir); harcama ziyaretçi sayısıyla artar. Test
  AVAX'ı bitebilir; Fuji'nin gaz fiyatı yükselirse çok daha çabuk biter (fiyat tavanı yok).
- Aynı anda çok ziyaretçi varsa istekler sıraya girer, sınıra (örnek başına 60 işlem/dk) ya da işlem numarası
  çakışmasına takılabilir; sayfa yeniden dener. Çok ziyaretçiyle yük testi yapılmadı.
- Sayfa kapanırsa henüz yazılmamış bloklar yazılmadan kalır.
- `POST /api/fuji` herkese açıktır: siteyi açan herkes (ya da bir betik) test parasını harcatabilir ve sözleşmeye
  anlamsız özet ekleyebilir. Gerçek değer riski yoktur, gerçek özetlerin doğrulanmasını etkilemez. Üretimde kimlik
  doğrulama gerekir.
- Bir işlem en çok 100 blok taşır. Yereldeki testte 100 blok ≈2,55 milyon gaz tuttu.
- Yalnız **son 200 blok** listelenir; Fuji'ye uzun süre ulaşılamazsa listeden düşen bloklar yazılmaz.
- Rust sunucusu kipinde (Docker/Railway) `/api/fuji` yoktur; okuma çalışır, yazma kapalıdır.
- Gerçek bir üründe her blok yerine dönemlik tek bir toplu özet (Merkle kökü) yazmak çok daha ucuzdur.

## Test

```bash
cd contracts && npm test   # yerel zincirde (anvil) sözleşme + Vercel fonksiyonu, 13 kontrol
```
