// BIST AKILLI TARAMA - GitHub Actions / Node.js sürümü
// Teknik ön elemedir; otomatik alım-satım yapmaz.
const { writeFile } = require("node:fs/promises");

const PERIYOT = 3600;
const KESISIM_BAKIS = 3;
const TKE_EMA_PERIYODU = 5;
const VERI_ARALIGI = "3mo";
const GRUP_BOYUTU = 5;
const GRUP_BEKLEME = 500;
const YAHOO_429_BEKLEMELERI = [2000, 5000, 10000];
const TAM_BIST_SAYFA = "https://bistsirketleri.com/bist-hisseleri/";

// Yalnızca gerçek tablo veri satırlarının İLK hücresinden pay kodu alır.
// Başlık satırındaki "Pazar" sütunu hiçbir zaman sembol olarak değerlendirilmez.
async function bistTumPaylariGetir() {
  const cevap = await fetch(TAM_BIST_SAYFA + "?_=" + Date.now(), { cache: "no-store" });
  if (!cevap.ok) throw new Error("BIST pay listesi alınamadı: " + cevap.status);

  const html = await cevap.text();
  if (!html || html.length < 10000) {
    throw new Error("BIST liste sayfası eksik geldi.");
  }

  const kodlar = new Set();
  const satirlar = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];

  for (const satir of satirlar) {
    const hucreler = [...satir.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map(m => m[1]
        .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#0*160;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&#0*39;|&apos;/gi, "'")
        .replace(/&#0*45;|&ndash;|&mdash;/gi, "-")
        .replace(/\s+/g, " ")
        .trim()
        .toLocaleUpperCase("tr-TR"));

    // Başlık veya boş satırları ele.
    if (hucreler.length < 2) continue;

    // Kritik düzeltme: sembol yalnızca birinci hücreden alınır.
    // Diğer sütunlardaki "PAZAR", şirket türü veya açıklama sembol olamaz.
    const ilkHucre = hucreler[0];
    if (!ilkHucre || ilkHucre === "PAZAR" || ilkHucre === "HİSSE KODU" ||
        ilkHucre === "KOD" || ilkHucre === "SEMBOL" || ilkHucre === "BORSA KODU") {
      continue;
    }

    // İlk hücrede yalnızca geçerli biçimdeki pay kodu varsa kabul et.
    const kodEslesmesi = ilkHucre.match(/^([A-Z0-9]{3,6})$/);
    if (!kodEslesmesi) continue;
    const kod = kodEslesmesi[1];

    // Başlık kelimesi veya başlık benzeri içerik hiçbir koşulda alınmaz.
    if (kod === "PAZAR") continue;

    const tum = hucreler.join(" ");
    if (/BORSA YATIRIM FONU|\bBYF\b|YATIRIM FONU|PORTFOY|PORTFÖY|VARANT|SERTIFIKA|SERTİFİKA|ETF/.test(tum)) {
      continue;
    }

    kodlar.add(kod);
  }

  const sonuc = [...kodlar].sort();

  if (sonuc.length < 300) {
    throw new Error(
      "Yeterli pay kodu çıkarılamadı: " + sonuc.length +
      ". Kaynak HTML yapısı değişmiş olabilir; tarama güvenlik için durduruldu."
    );
  }

  if (sonuc.includes("PAZAR")) {
    throw new Error("Pay listesi doğrulaması başarısız: PAZAR sembol olarak algılandı.");
  }

  console.log("BIST kaynak listesinden " + sonuc.length + " benzersiz pay kodu alındı.");
  return sonuc;
}

const ortalama = a => { const v = a.filter(Number.isFinite); return v.length ? v.reduce((x,y) => x+y,0)/v.length : NaN; };
function ema(a,p) { const out=Array(a.length).fill(NaN), first=a.findIndex(Number.isFinite); if(first<0||a.length-first<p)return out; let prev=ortalama(a.slice(first,first+p)); const start=first+p-1; out[start]=prev; const k=2/(p+1); for(let i=start+1;i<a.length;i++){if(!Number.isFinite(a[i]))continue;prev=a[i]*k+prev*(1-k);out[i]=prev;} return out; }
function rsi(a,p=14) { const o=Array(a.length).fill(NaN); if(a.length<=p)return o; let g=0,l=0; for(let i=1;i<=p;i++){const d=a[i]-a[i-1];if(d>0)g+=d;else l-=d;} let ag=g/p,al=l/p; o[p]=al===0?100:100-100/(1+ag/al); for(let i=p+1;i<a.length;i++){const d=a[i]-a[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;o[i]=al===0?100:100-100/(1+ag/al);} return o; }
function stochastic(h,l,c,p=14){const o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const hi=Math.max(...h.slice(i-p+1,i+1)),lo=Math.min(...l.slice(i-p+1,i+1));o[i]=hi===lo?50:(c[i]-lo)/(hi-lo)*100;}return o;}
function cci(h,l,c,p=14){const tp=c.map((x,i)=>(h[i]+l[i]+x)/3),o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const a=tp.slice(i-p+1,i+1),m=ortalama(a),d=ortalama(a.map(x=>Math.abs(x-m)));o[i]=d===0?0:(tp[i]-m)/(.015*d);}return o;}
function williamsR(h,l,c,p=14){const o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const hi=Math.max(...h.slice(i-p+1,i+1)),lo=Math.min(...l.slice(i-p+1,i+1));o[i]=hi===lo?-50:(hi-c[i])/(hi-lo)*-100;}return o;}
function momentum(c,p=14){return c.map((x,i)=>i<p?NaN:x-c[i-p]);}
function mfi(h,l,c,v,p=14){const o=Array(c.length).fill(NaN),tp=c.map((x,i)=>(h[i]+l[i]+x)/3),mf=tp.map((x,i)=>Number.isFinite(v[i])&&v[i]>=0?x*v[i]:NaN);for(let i=p;i<c.length;i++){let pos=0,neg=0,bad=false;for(let j=i-p+1;j<=i;j++){if(!Number.isFinite(mf[j])){bad=true;break;}if(tp[j]>tp[j-1])pos+=mf[j];else if(tp[j]<tp[j-1])neg+=mf[j];}if(!bad&&pos+neg>0)o[i]=neg===0?100:100-100/(1+pos/neg);}return o;}
function ultimate(h,l,c){const o=Array(c.length).fill(NaN),bp=Array(c.length).fill(0),tr=Array(c.length).fill(0);for(let i=1;i<c.length;i++){bp[i]=c[i]-Math.min(l[i],c[i-1]);tr[i]=Math.max(h[i],c[i-1])-Math.min(l[i],c[i-1]);}for(let i=28;i<c.length;i++){const ratio=p=>{let b=0,t=0;for(let j=i-p+1;j<=i;j++){b+=bp[j];t+=tr[j];}return t===0?.5:b/t;};o[i]=100*(4*ratio(7)+2*ratio(14)+ratio(28))/7;}return o;}
function tkeHesapla(h,l,c,v){const r=rsi(c),s=ema(stochastic(h,l,c),6),f=mfi(h,l,c,v),cc=cci(h,l,c),w=williamsR(h,l,c),mo=momentum(c),u=ultimate(h,l,c);const t=c.map((_,i)=>{const a=[r[i],s[i],f[i],cc[i],w[i],mo[i],u[i]];return a.every(Number.isFinite)?ortalama(a):NaN;});return {tke:t,tkeEma:ema(t,TKE_EMA_PERIYODU),mfi:f};}
function istanbulZaman(ts){if(!Number.isFinite(ts))return "-";return new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(ts*1000));}
function istanbulTarih(ts){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ts*1000)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
function oncekiSeansKapanisiBul(mumlar){const tarihler=[...new Set(mumlar.map(m=>istanbulTarih(m.zaman)))].sort();if(tarihler.length<2)return NaN;const onceki=tarihler[tarihler.length-2],oncekiMumlar=mumlar.filter(m=>istanbulTarih(m.zaman)===onceki);return oncekiMumlar.length?oncekiMumlar[oncekiMumlar.length-1].close:NaN;}
function yukariKesisim(a,b,bakis=KESISIM_BAKIS){for(let i=Math.max(1,a.length-bakis);i<a.length;i++)if([a[i-1],b[i-1],a[i],b[i]].every(Number.isFinite)&&a[i-1]<=b[i-1]&&a[i]>b[i])return i;return -1;}
function sifirKesisim(a,bakis=KESISIM_BAKIS){for(let i=Math.max(1,a.length-bakis);i<a.length;i++)if(Number.isFinite(a[i-1])&&Number.isFinite(a[i])&&a[i-1]<=0&&a[i]>0)return i;return -1;}
function anaSinyalKesisim(e8,e20,tke){for(let i=Math.max(1,e8.length-KESISIM_BAKIS);i<e8.length;i++){const e=Number.isFinite(e8[i-1])&&Number.isFinite(e20[i-1])&&Number.isFinite(e8[i])&&Number.isFinite(e20[i])&&e8[i-1]<=e20[i-1]&&e8[i]>e20[i];const t=Number.isFinite(tke[i-1])&&Number.isFinite(tke[i])&&tke[i-1]<=0&&tke[i]>0;if(e&&t)return i;}return -1;}
function kesisimAciklamasi(emaIndex,tkeIndex){const e=emaIndex>=0,t=tkeIndex>=0;if(e&&t&&emaIndex===tkeIndex)return "EMA8/EMA20 yukarı kesişimi ve TKE sıfır yukarı kesişimi aynı kapanmış mumda gerçekleşti.";if(e&&t)return "İki kesişim de son 3 kapanmış mumda var; ancak aynı mumda gerçekleşmediği için ana sinyal oluşmadı.";if(e)return "EMA8, EMA20'yi yukarı kesti; fakat TKE son 3 kapanmış mumda sıfırın altından üstüne geçmedi.";if(t)return "TKE sıfırı yukarı kesti; fakat EMA8, EMA20'yi son 3 kapanmış mumda yukarı kesmedi.";return "Son 3 kapanmış saatlik mumda gerekli yukarı kesişimlerden hiçbiri oluşmadı.";}
function dortSaatlikGrupla(mumlar){const gruplar=new Map(),fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});for(const m of mumlar){const p=Object.fromEntries(fmt.formatToParts(new Date(m.zaman*1000)).map(x=>[x.type,x.value]));const saat=Number(p.hour);if(saat<10||saat>=18)continue;const bas=saat<14?10:14,key=p.year+p.month+p.day+"-"+bas;if(!gruplar.has(key))gruplar.set(key,[]);gruplar.get(key).push(m);}const out=[];for(const g of gruplar.values()){g.sort((a,b)=>a.zaman-b.zaman);if(g.length<4)continue;const first=g[0],last=g[g.length-1];out.push({zaman:first.zaman,open:first.open,high:Math.max(...g.map(x=>x.high)),low:Math.min(...g.map(x=>x.low)),close:last.close,volume:g.every(x=>Number.isFinite(x.volume))?g.reduce((s,x)=>s+x.volume,0):NaN});}return out;}
async function yahooVeriGetir(url){for(let deneme=0;deneme<=YAHOO_429_BEKLEMELERI.length;deneme++){const cevap=await fetch(url,{cache:"no-store"});if(cevap.ok)return cevap;if(cevap.status!==429||deneme===YAHOO_429_BEKLEMELERI.length)throw new Error("Yahoo veri isteği başarısız: HTTP "+cevap.status);await new Promise(resolve=>setTimeout(resolve,YAHOO_429_BEKLEMELERI[deneme]));}throw new Error("Yahoo veri isteği başarısız");}
async function hisseAnaliz(sembol){
  const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(sembol)+".IS?range="+VERI_ARALIGI+"&interval=1h&includePrePost=false&_="+Date.now();
  const cevap=await yahooVeriGetir(url),json=await cevap.json();
  if(json?.chart?.error){const e=json.chart.error;throw new Error("Yahoo sembol/veri hatası: "+(e.code||"Bilinmiyor")+" - "+(e.description||"Açıklama yok"));}
  const res=json?.chart?.result?.[0];
  if(!res?.timestamp?.length)throw new Error("Yahoo saatlik mum verisi döndürmedi (sembol mevcut olabilir, fakat 1 saatlik geçmiş veri yok). Kod: "+sembol+".IS");
  const q=res.indicators?.quote?.[0];if(!q)throw new Error("Yahoo mum verileri bulunamadı");
  const now=Math.floor(Date.now()/1000),raw=[];
  for(let i=0;i<res.timestamp.length;i++){const [open,high,low,close,volume]=[q.open?.[i],q.high?.[i],q.low?.[i],q.close?.[i],q.volume?.[i]];if([open,high,low,close].every(Number.isFinite))raw.push({zaman:res.timestamp[i],open,high,low,close,volume:Number.isFinite(volume)?volume:NaN});}
  const mumlar=raw.filter(m=>m.zaman+PERIYOT<=now&&m.open>0&&m.high>0&&m.low>0&&m.close>0&&m.high>=Math.max(m.open,m.close,m.low)&&m.low<=Math.min(m.open,m.close,m.high)).sort((a,b)=>a.zaman-b.zaman).filter((m,i,a)=>i===0||m.zaman!==a[i-1].zaman);
  if(mumlar.length<40)throw new Error("Yeterli geçerli kapanmış saatlik mum yok: "+mumlar.length);
  const sonKapanmisYas=(now-(mumlar[mumlar.length-1].zaman+PERIYOT))/60;
  if(sonKapanmisYas>7*24*60)throw new Error("Eski veri: son kapanmış mum "+Math.round(sonKapanmisYas/60)+" saat önce. Sinyal üretilemedi.");
  const c=mumlar.map(x=>x.close),h=mumlar.map(x=>x.high),l=mumlar.map(x=>x.low),v=mumlar.map(x=>x.volume),e8=ema(c,8),e20=ema(c,20),ind=tkeHesapla(h,l,c,v),z=c.length-1,last=mumlar[z];
  const emaCross=yukariKesisim(e8,e20),tkeCross=sifirKesisim(ind.tke),sig=anaSinyalKesisim(e8,e20,ind.tke);
  const age=(now-(last.zaman+PERIYOT))/60,prevV=v.slice(Math.max(0,z-20),z).filter(x=>Number.isFinite(x)&&x>0),avgV=ortalama(prevV),volumeRatio=Number.isFinite(last.volume)&&last.volume>0&&avgV>0?last.volume/avgV:NaN;
  const tke=ind.tke[z],tkePrev=ind.tke[z-1],tkeDir=Number.isFinite(tke)&&Number.isFinite(tkePrev)?tke>tkePrev?"YUKARI":tke<tkePrev?"AŞAĞI":"YATAY":"HESAPLANAMADI";
  const prevClose=oncekiSeansKapanisiBul(mumlar),gunlukDegisim=Number.isFinite(prevClose)&&prevClose!==0?(last.close/prevClose-1)*100:NaN;
  const four=dortSaatlikGrupla(mumlar);let teyit4s="VERİ YETERSİZ",e84=NaN,e204=NaN,tke4=NaN,tkeDir4="-",close4=NaN;
  if(four.length>=40){const c4=four.map(x=>x.close),h4=four.map(x=>x.high),l4=four.map(x=>x.low),v4=four.map(x=>x.volume),a=ema(c4,8),b=ema(c4,20),t=tkeHesapla(h4,l4,c4,v4).tke,j=c4.length-1;e84=a[j];e204=b[j];tke4=t[j];close4=c4[j];tkeDir4=Number.isFinite(t[j])&&Number.isFinite(t[j-1])?t[j]>t[j-1]?"YUKARI":t[j]<t[j-1]?"AŞAĞI":"YATAY":"-";const score=(e84>e204?1:0)+(close4>e204?1:0)+(tke4>20?1:0)+(tkeDir4==="YUKARI"?1:0);teyit4s=score===4?"TAMAM":score>=2?"BEKLİYOR":"ZAYIF";}
  return {sembol,kapanis:last.close,canliFiyat:Number.isFinite(res.meta?.regularMarketPrice)?res.meta.regularMarketPrice:last.close,oncekiSeansKapanisi:prevClose,gunlukDegisim,gunlukDegisimYuzde:gunlukDegisim,ema8:e8[z],ema20:e20[z],emaDurum:e8[z]>e20[z]?"EMA8 ÜSTTE":"EMA8 ALTTA",fiyatEma20Ustu:last.close>e20[z],tke,tkeYon:tkeDir,tkeDurumu:Number.isFinite(tke)?"GEÇERLİ":"HESAPLANAMADI",mfi:Number.isFinite(ind.mfi[z])?ind.mfi[z]:NaN,mfiDurumu:Number.isFinite(ind.mfi[z])?"GEÇERLİ":"HACİM VERİSİ EKSİK",hacim:last.volume,hacimOrani:volumeRatio,ema8YukariKesisim:emaCross>=0,tkeSifirYukariKesisim:tkeCross>=0,ema8KesisimZamani:emaCross>=0?mumlar[emaCross].zaman:NaN,tkeSifirKesisimZamani:tkeCross>=0?mumlar[tkeCross].zaman:NaN,anaSinyal:sig>=0,anaSinyalZamani:sig>=0?mumlar[sig].zaman:NaN,anaSinyalAciklama:kesisimAciklamasi(emaCross,tkeCross),sonMumZamani:last.zaman,sonHamZaman:raw[raw.length-1].zaman,hamVeriYasi:age,kapanmisMumSayisi:mumlar.length,mumSayisi4s:four.length,teyit4s,ema84s:e84,ema204s:e204,tke4s:tke4,tkeYon4s:tkeDir4,fiyat4sUstu:close4>e204};
}
function siniflandir(x){if(x.anaSinyal)return "ANA SİNYAL";const checks=[Number.isFinite(x.ema8)&&Number.isFinite(x.ema20)&&x.ema8>x.ema20,x.fiyatEma20Ustu,x.tkeYon==="YUKARI",Number.isFinite(x.tke)&&x.tke>0,x.mfiDurumu==="GEÇERLİ",Number.isFinite(x.hacimOrani)&&x.hacimOrani>=1];const score=checks.filter(Boolean).length;return score===6?"GÜÇLÜ ADAY":score>=3?"TAKİP LİSTESİ":"ZAYIF";}
function kararGrubu(x){if(x.anaSinyal&&x.teyit4s==="TAMAM")return "İŞLEM DEĞERLENDİRMESİ";if(siniflandir(x)==="GÜÇLÜ ADAY"&&x.teyit4s==="TAMAM")return "ÖNCELİKLİ TAKİP";if(x.anaSinyal)return "TEYİT BEKLEYEN";return siniflandir(x);}
function sayiSira(a,b){return (Number.isFinite(b.tke4s)?b.tke4s:-Infinity)-(Number.isFinite(a.tke4s)?a.tke4s:-Infinity)||((Number.isFinite(b.hacimOrani)?b.hacimOrani:-Infinity)-(Number.isFinite(a.hacimOrani)?a.hacimOrani:-Infinity));}
async function bistTarama(){const symbols=await bistTumPaylariGetir(),results=[],errors=[],total=Math.ceil(symbols.length/GRUP_BOYUTU);for(let start=0;start<symbols.length;start+=GRUP_BOYUTU){const group=symbols.slice(start,start+GRUP_BOYUTU),batch=await Promise.allSettled(group.map(hisseAnaliz));batch.forEach((r,i)=>r.status==="fulfilled"?results.push(r.value):errors.push({sembol:group[i],hata:r.reason?.message||"Bilinmeyen hata"}));const done=results.length+errors.length;console.log(`Tarama: ${done}/${symbols.length} · ${Math.floor(start/GRUP_BOYUTU)+1}/${total} grup · ${errors.length} hata`);if(start+GRUP_BOYUTU<symbols.length)await new Promise(r=>setTimeout(r,GRUP_BEKLEME));}const groups={"İŞLEM DEĞERLENDİRMESİ":[],"ÖNCELİKLİ TAKİP":[],"TEYİT BEKLEYEN":[],"TAKİP LİSTESİ":[],"ZAYIF":[]};const enriched=results.map(x=>({...x,sinif:siniflandir(x),karar:kararGrubu(x)}));for(const x of enriched){if(groups[x.karar])groups[x.karar].push(x);}groups["İŞLEM DEĞERLENDİRMESİ"].sort(sayiSira);groups["ÖNCELİKLİ TAKİP"].sort(sayiSira);const report={taramaSaati:new Date().toISOString(),taramaSaatiTR:new Date().toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",hour12:false}),toplam:symbols.length,basarili:results.length,hata:errors.length,sonuclar:enriched,gruplar:groups,hatalar:errors};await writeFile("report.json",JSON.stringify(report,null,2),"utf8");console.log(`Tarama tamamlandı · ${results.length}/${symbols.length} başarılı · ${errors.length} hata`);console.log("Rapor report.json dosyasına yazıldı.");return report;}
bistTarama().catch(e=>{console.error("Tarama durdu:",e);process.exitCode=1;});
