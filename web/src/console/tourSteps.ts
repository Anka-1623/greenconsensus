// The six steps of the guided jury tour (shown by ./JuryTour.tsx). Texts are written from live simulation values.
import { kw, kwh, n } from '../format'
import { skyWord } from '../three/skyModel'
import type { Glide } from '../three/View3D'
import type { Snapshot } from '../types'
import type { ViewId } from './Console'

/** seconds per step */
export const STEP_S = 12

const mw = (v: number) => (Math.abs(v) >= 1000 ? `${n(v / 1000, 2)} MW` : `${n(v, 0)} kW`)

/** The home with the largest surplus right now (the phone's home E07 when nobody has one). */
export function sunniestHome(snap: Snapshot): string {
  const best = [...snap.homes].sort((a, b) => b.st.residual_kw - a.st.residual_kw)[0]
  return best && best.st.residual_kw > 0.1 ? best.spec.id : 'E07'
}

export interface Step {
  view: ViewId
  title: string
  text: (snap: Snapshot, homeId: string, buildings: number) => string
  /** where the city camera goes on the overview page */
  camera?: (homeId: string) => Omit<Glide, 'key'>
  pickHome?: boolean
}

export const STEPS: Step[] = [
  {
    view: 'overview',
    title: 'Simüle bir kıyı şehri',
    camera: () => ({ to: null, zoom: 1 }),
    text: (s, _h, nb) => {
      const c = s.city
      const load = c.load_kw + s.totals.load_kw
      const renew = c.rooftop_kw + c.ges2_kw + c.res2_kw + s.totals.rooftop_kw + s.totals.ges_kw + s.totals.res_kw
      const share = load > 0 ? Math.min(100, (renew / load) * 100) : 0
      return `${nb || 42} bina, bir doğalgaz santrali, şehir güneş tarlası (GES-2) ve rüzgâr çiftliği (RES-2). Şehir şu an ${mw(load)} tüketiyor; bunun %${n(share, 0)} kadarını yerel güneş ve rüzgâr karşılıyor. Hava motordan gelir: ${skyWord(s.weather.cloud).toLocaleLowerCase('tr')}, bulutluluk %${n(s.weather.cloud * 100, 0)}, rüzgâr ${n(s.weather.wind_ms)} m/s.`
    },
  },
  {
    view: 'overview',
    title: 'Çamlık: 20 ev, her biri ayrı simüle',
    camera: (id) => ({ to: { type: 'home', id }, zoom: 5.5 }),
    pickHome: true,
    text: (s, id) => {
      const h = s.homes.find((x) => x.spec.id === id)
      const order = 'Fazla enerji önce evin kendi aracına ve bataryasına, sonra komşulara, topluluk bataryasına, en son şebekeye gider.'
      if (s.weather.sun_elev < 3) return `Şu an güneş yok (simüle saat ${s.time.clock}); evler bataryadan ve şebekeden besleniyor. ${order} Gündüzü görmek için üstteki hızı 600× yapabilirsiniz.`
      const surplus = s.homes.filter((x) => x.st.residual_kw > 0.1).length
      if (!surplus) return `Şu an hiçbir evde güneş fazlası yok: üretim evlerin kendi tüketimine gidiyor. ${order}`
      // the camera stays on the home picked when the step began; its surplus can end meanwhile (a car starts charging)
      const lead = h && h.st.residual_kw > 0.1 ? `${id} evi şu an ${kw(h.st.residual_kw)} fazla üretiyor.` : `${id} evinin güneşi şu an kendi tüketimine gidiyor${h && h.st.ev_kw > 0.05 ? ' (araç şarj oluyor)' : ''}.`
      return `${lead} ${order} Şu an ${surplus} evde fazla var; evler arasında ${kw(s.totals.shared_kw)} paylaşılıyor (${s.totals.active_allocs} tahsis). Ev sahibi ekranı aynı evi gösteriyor.`
    },
  },
  {
    view: 'sharing',
    title: 'Kim kime, ne kadar, hangi verimle',
    text: (s) =>
      `Her tahsisin kaynağı, alıcısı, enerjisi ve hat verimi (η) hesaplanır: aynı fiderde 0,97, fiderler arasında 0,95. Bugün evler arasında ${kwh(s.totals.day.shared_kwh)} paylaşıldı. Dürüst not: paylaşım şebekeden alışı azaltır ama enerji tasarrufu sağlamaz, hat kayıpları biraz artar (bu sayfadaki karşı-senaryo).`,
  },
  {
    view: 'ledger',
    title: 'Doğrulanabilir kayıt',
    text: (s) =>
      `Her 15 simüle dakikanın tahsisleri bir bloğa yazılır; her blok bir öncekinin SHA-256 özetini taşır (şu an blok #${s.ledger.height}, toplam ${n(s.ledger.tx_total, 0)} tahsis). Bir kaydı sonradan değiştirmek sonraki bütün özetleri bozar. Blok özetleri Avalanche Fuji test ağına da yazılır.`,
  },
  {
    view: 'consensus',
    title: 'Araştırma sorusu: konsensüsün enerji maliyeti',
    text: (s) =>
      `Standart PBFT'de ${s.consensus.n} doğrulayıcının hepsi her blokta oy verir. GreenConsensus güvenlik hedefini sağlayan en küçük komiteyi (${s.consensus.k} kişi) stake ağırlıklı rastgele seçer; enerji yalnız lider görevini etkiler. Geliştirme dizüstüsünde RAPL sayacıyla ölçüldü: blok başına işlemci paket enerjisi 4,71 J'den 2,22 J'ye indi (−%52,8, 3 × 200 blok); mesaj sayısı da azaldı, onay gecikmesi arttı. “Deneyi çalıştır” mesajı ve işlemci süresini bu tarayıcıda yeniden ölçer; tarayıcı enerji sayacını okuyamaz.`,
  },
  {
    view: 'project',
    title: 'Cevap, kanıt ve sınırlar',
    text: () =>
      'Araştırma sorusunun bugünkü cevabı, her vaadin kanıtı ve sınırlar bu sayfada. Her iddia etiketlidir: kaynaklı, hesaplandı, ölçüldü, model ya da varsayım. Aynı içerik PDF rapor olarak da indirilebilir.',
  },
]
