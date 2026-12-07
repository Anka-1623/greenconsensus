// What a household pays, saves or earns in lira under the Turkish residential rules, on top of the paired sharing days.
import { n } from '../format'
import type { SharingImpact } from '../types'
import { Panel } from './views'

const tl = (v: number, d = 0) => `${n(v, d)} TL`
/** kuruş per kWh -> lira per kWh. */
const kr = (v: number) => `${n(v / 100, 2)} TL/kWh`
// the console's table cells do not wrap by default; these carry sentences
const wrap: React.CSSProperties = { whiteSpace: 'normal' }

export function HomeMoneyPanel({ r, scenario, busy }: { r: SharingImpact; scenario: string; busy: boolean }) {
  const m = r.money
  const homes = [...m.homes].sort((a, b) => b.own_tl - b.shared_tl - (a.own_tl - a.shared_tl))
  const saved = m.base_tl - m.own_tl
  return (
    <Panel title="Ev kazancı · Türkiye mesken kuralları, TL / 30 gün" right={<span className="pill model">model</span>}>
      <div className="note" style={{ marginBottom: 6 }}>
        <b>Önemli:</b> Türkiye'de bir hane elektriğini komşusuna satamaz (ikili anlaşma yapılamaz, üretim yalnız aynı kişiye ait tesiste tüketilir). Hanenin parası üç yerden gelir: <b>çatıdan kullandığı kWh'nin almadığı faturası</b>, ay sonunda <b>net fazlanın görevli tedarik şirketine satışı</b> ve (yalnız yasal bir havuz kurulursa) <b>paylaşımın payı</b>. Meskende mahsuplaşma <b>aylıktır</b>: gün içi saat faturaya yazmaz.
      </div>
      <table style={{ opacity: busy ? 0.5 : 1 }}>
        <thead><tr><th>1 kWh nereye giderse (altta dayanağı)</th><th className="num">Değeri</th></tr></thead>
        <tbody>
          {m.per_kwh.map((v) => (
            <tr key={v.label}>
              <td style={wrap}>{v.label}<div className="mu" style={{ fontSize: 11 }}>{v.basis}</div></td>
              <td className={`num ${v.kr === null ? 'rd' : ''}`}>{v.kr === null ? 'satılamaz' : kr(v.kr)}</td>
            </tr>
          ))}
          <tr>
            <td style={wrap}>Yasal havuzda paylaşılan 1 kWh'nin toplam değeri: alanın kaçırmadığı alış − verenin kaçırmadığı satış<div className="mu" style={{ fontSize: 11 }}>hesaplandı: 2,92 − 1,24 ve 4,32 − 1,24</div></td>
            <td className="num ok">{kr(m.margin_low_kr)} – {kr(m.margin_high_kr)}</td>
          </tr>
        </tbody>
      </table>
      <div className="note" style={{ margin: '6px 0' }}>
        <b>Sonuç:</b> bir kWh'yi şebekeye satmak, aynı kWh'yi kendi faturandan düşmenin yarısından azını kazandırır ({kr(m.tariff.energy_high_kr - m.tariff.feed_in_fee_kr)} karşı {kr(m.tariff.energy_low_kr + m.tariff.distribution_kr)} – {kr(m.tariff.energy_high_kr + m.tariff.distribution_kr)}). Hane için en iyi kullanım kendi tüketimidir; satış en kötü kullanımdır.
      </div>
      <table style={{ opacity: busy ? 0.5 : 1 }}>
        <thead><tr><th style={wrap}>Bu simüle toplulukta 20 evin toplam faturası ({r.scenario_name})</th><th className="num">TL / 30 gün</th></tr></thead>
        <tbody>
          <tr><td style={wrap}>Hiç GES, batarya ve paylaşım yokken</td><td className="num">{tl(m.base_tl)}</td></tr>
          <tr><td style={wrap}>Kendi sistemleriyle (<b>bugünkü hukuk</b>): çatıdan alınmayan fatura {tl(m.avoided_tl)}, fazla satışı geliri {tl(m.surplus_tl)}</td><td className="num ok">{tl(m.own_tl)} <span className="mu">(−{tl(saved)})</span></td></tr>
          <tr><td style={wrap}>Yasal havuzla (ortak sayaç ya da kooperatif kurulsaydı; <span className="pill model">varsayım</span>)</td><td className="num ok">{tl(m.shared_tl)} <span className="mu">(−{tl(m.sharing_gain_tl)} daha)</span></td></tr>
        </tbody>
      </table>
      {scenario === 'windy' && (
        <div className="note am" style={{ marginTop: 6 }}>
          Bu senaryoda rüzgâr gerçek verinin çok üstündedir (Doğrulama paneli): burada çıkan TL sayısına güvenmeyin; açık gün ya da soğuk gün senaryosuna bakın.
        </div>
      )}
      <table style={{ marginTop: 8, opacity: busy ? 0.5 : 1 }}>
        <thead><tr><th>Ev (havuzdan en çok kazanan önce)</th><th>GES</th><th className="num">GES'siz fatura</th><th className="num">Kendi sistemiyle</th><th className="num">Havuzla</th><th className="num">Havuz içi ödeme</th></tr></thead>
        <tbody>
          {homes.slice(0, 8).map((h) => (
            <tr key={h.id}>
              <td>{h.id}</td><td>{h.has_pv ? 'var' : 'yok'}</td>
              <td className="num">{tl(h.base_tl)}</td>
              <td className="num">{tl(h.own_tl)}</td>
              <td className="num ok">{tl(h.shared_tl)}</td>
              <td className={`num ${h.settle_tl < -0.5 ? 'ok' : ''}`}>{h.settle_tl < -0.5 ? `alır ${tl(-h.settle_tl)}` : h.settle_tl > 0.5 ? `öder ${tl(h.settle_tl)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note" style={{ marginTop: 4 }}>
        Havuz içi ödeme iç fiyattan hesaplanır ({kr(m.internal_price_kr)}: şebekenin fazlaya verdiği fiyat ile en ucuz alış fiyatının ortası). Bu fiyatı kanun belirlemez, <b>varsayımdır</b>; yalnız parayı evler arasında bölüştürür, toplamı değiştirmez. Veren ev şebekeye satsaydı {kr(m.tariff.energy_high_kr - m.tariff.feed_in_fee_kr)} alırdı.
      </div>
      <ul className="note" style={{ margin: '4px 0 0', paddingLeft: 16 }}>
        {m.notes.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </Panel>
  )
}
