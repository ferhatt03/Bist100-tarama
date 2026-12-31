const BISTDecisionEngine = require("./scanner-engine-v2.js");
const { writeFile } = require("node:fs/promises");
// BIST AKILLI TARAMA - Yeni karar motoru
// Teknik ön elemedir; otomatik alım-satım yapmaz.
const PERIYOT = 3600;
const KESISIM_BAKIS = 3;
const TKE_EMA_PERIYODU = 5;
const VERI_ARALIGI = "3mo";
const GRUP_BOYUTU = 3;
const GRUP_BEKLEME = 700;
// BIST evreni: önce KAP'ın aktif ve işlem gören pay kayıtları.
// KAP erişimi engellenirse, KAP verisinden üretilmiş geniş GitHub anlık görüntüsü kullanılır.
const KAP_EVREN_URL = "https://www.kap.org.tr/tr/api/company/items/IGS/A";
const YEDEK_EVREN_URL = "https://raw.githubusercontent.com/mrtndy/bist-radar/main/data/universe.json";
const MIN_BIST_SEMBOL = 580;
let BIST_EVREN_KAYNAGI = "";

// KAP bazı ihraççı kayıtlarında işlem kodunun yanında kurum/üyelik kodunu da
// stockCode alanında virgülle verir. Bunlar ayrı Yahoo .IS payları değildir.
// KAP Sektörler sayfasındaki eşleşmeler esas alınarak alternatif kodlar ayrılır.
const KAP_ALTERNATIF_KODLAR = new Set([
  "ACP", "ALK", "FIN", "GLB", "ICB", "IYF", "IYM", "KLN", "OMD",
  "OYA", "SEK", "SKY", "TGB", "THL", "TIB", "TRA", "TSK", "TVB", "YKB"
]);
const KAP_TEST_KODLARI = new Set(["KTEST"]);
let SON_DISLANAN_KODLAR = [];

function kodlariTekillestir(kodlar) {
  const temiz = [...new Set(kodlar.map(x => String(x || "").trim().toLocaleUpperCase("tr-TR"))
    .filter(x => /^(?=.*[A-Z])[A-Z0-9]{3,6}$/.test(x)))].sort();
  SON_DISLANAN_KODLAR = temiz.filter(x => KAP_ALTERNATIF_KODLAR.has(x) || KAP_TEST_KODLARI.has(x));
  return temiz.filter(x => !KAP_ALTERNATIF_KODLAR.has(x) && !KAP_TEST_KODLARI.has(x));
}

async function bistTumPaylariGetir() {
  const hatalar = [];
  const ortakBasliklar = {
    "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "accept": "application/json",
    "referer": "https://www.kap.org.tr/tr/bildirim-sorgu"
  };

  // 1) Birincil kaynak: KAP aktif şirketler + payları işlem görüyor filtresi.
  try {
    const cevap = await fetch(KAP_EVREN_URL, {
      headers: ortakBasliklar,
      signal: AbortSignal.timeout(25000),
      cache: "no-store"
    });
    if (!cevap.ok) throw new Error("HTTP " + cevap.status);
    const kayitlar = await cevap.json();
    if (!Array.isArray(kayitlar)) throw new Error("KAP yanıtı dizi formatında değil");

    const kodlar = [];
    for (const kayit of kayitlar) {
      if (String(kayit?.kapMemberState) !== "A") continue;
      if (String(kayit?.payIslemDurumu) !== "1") continue;
      const payKodlari = String(kayit?.stockCode || "").split(",");
      for (const kod of payKodlari) kodlar.push(kod);
    }
    const sonuc = kodlariTekillestir(kodlar);
    if (sonuc.length < MIN_BIST_SEMBOL) {
      throw new Error("KAP'tan yalnızca " + sonuc.length + " aktif işlem gören kod geldi; alt sınır " + MIN_BIST_SEMBOL);
    }
    BIST_EVREN_KAYNAGI = "KAP / aktif ve işlem gören paylar";
    await writeFile("bist-universe.json", JSON.stringify({
      source: BIST_EVREN_KAYNAGI,
      updatedAt: new Date().toISOString(),
      count: sonuc.length,
      excludedCount: SON_DISLANAN_KODLAR.length,
      excludedSymbols: SON_DISLANAN_KODLAR,
      symbols: sonuc
    }, null, 2) + "\n", "utf8");
    console.log("KAP pay evreni alındı:", sonuc.length, "benzersiz sembol");
    return sonuc;
  } catch (e) {
    const mesaj = e?.message || "Bilinmeyen hata";
    hatalar.push("KAP: " + mesaj);
    console.warn("KAP evreni alınamadı:", mesaj);
  }

  // 2) Yedek kaynak: KAP'tan derlenmiş geniş sembol anlık görüntüsü.
  try {
    const cevap = await fetch(YEDEK_EVREN_URL, {
      headers: { "user-agent": "Mozilla/5.0 BIST-Scanner/1.0", "accept": "application/json" },
      signal: AbortSignal.timeout(25000),
      cache: "no-store"
    });
    if (!cevap.ok) throw new Error("HTTP " + cevap.status);
    const kayitlar = await cevap.json();
    if (!Array.isArray(kayitlar)) throw new Error("Yedek JSON dizi formatında değil");
    const sonuc = kodlariTekillestir(kayitlar.map(x => x?.symbol));
    if (sonuc.length < MIN_BIST_SEMBOL) {
      throw new Error("Yedek kaynaktan yalnızca " + sonuc.length + " kod geldi; alt sınır " + MIN_BIST_SEMBOL);
    }
    BIST_EVREN_KAYNAGI = "KAP kaynaklı GitHub yedeği (canlı doğrulama değil)";
    await writeFile("bist-universe.json", JSON.stringify({
      source: BIST_EVREN_KAYNAGI,
      generatedAt: new Date().toISOString(),
      freshness: "Anlık görüntü; KAP canlı yanıtı alınamadı.",
      count: sonuc.length,
      excludedCount: SON_DISLANAN_KODLAR.length,
      excludedSymbols: SON_DISLANAN_KODLAR,
      symbols: sonuc
    }, null, 2) + "\n", "utf8");
    console.warn("Yedek pay evreni kullanıldı:", sonuc.length, "sembol; canlı KAP doğrulaması yok.");
    return sonuc;
  } catch (e) {
    const mesaj = e?.message || "Bilinmeyen hata";
    hatalar.push("Yedek: " + mesaj);
  }

  throw new Error("Güvenilir BIST evreni alınamadı. Tarama durduruldu; eksik listeyle tarama yapılmayacak. " + hatalar.join(" | "));
}

const ortalama = a => { const v=a.filter(Number.isFinite); return v.length?v.reduce((x,y)=>x+y,0)/v.length:NaN; };
function ema(a,p) {
  const out=Array(a.length).fill(NaN), first=a.findIndex(Number.isFinite);
  if(first<0 || a.length-first<p) return out;
  let prev=ortalama(a.slice(first,first+p)); const start=first+p-1;
  out[start]=prev; const k=2/(p+1);
  for(let i=start+1;i<a.length;i++){if(!Number.isFinite(a[i]))continue;prev=a[i]*k+prev*(1-k);out[i]=prev;}
  return out;
}
function rsi(a,p=14){
  const o=Array(a.length).fill(NaN); if(a.length<=p)return o;
  let g=0,l=0; for(let i=1;i<=p;i++){const d=a[i]-a[i-1];if(d>0)g+=d;else l-=d;}
  let ag=g/p,al=l/p; o[p]=al===0?100:100-100/(1+ag/al);
  for(let i=p+1;i<a.length;i++){const d=a[i]-a[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;o[i]=al===0?100:100-100/(1+ag/al);}
  return o;
}
function stochastic(h,l,c,p=14){const o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const hi=Math.max(...h.slice(i-p+1,i+1)),lo=Math.min(...l.slice(i-p+1,i+1));o[i]=hi===lo?50:(c[i]-lo)/(hi-lo)*100;}return o;}
function cci(h,l,c,p=14){const tp=c.map((x,i)=>(h[i]+l[i]+x)/3),o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const a=tp.slice(i-p+1,i+1),m=ortalama(a),d=ortalama(a.map(x=>Math.abs(x-m)));o[i]=d===0?0:(tp[i]-m)/(.015*d);}return o;}
function williamsR(h,l,c,p=14){const o=Array(c.length).fill(NaN);for(let i=p-1;i<c.length;i++){const hi=Math.max(...h.slice(i-p+1,i+1)),lo=Math.min(...l.slice(i-p+1,i+1));o[i]=hi===lo?-50:(hi-c[i])/(hi-lo)*-100;}return o;}
function momentum(c,p=14){return c.map((x,i)=>i<p?NaN:x-c[i-p]);}
function mfi(h,l,c,v,p=14){
  const o=Array(c.length).fill(NaN),tp=c.map((x,i)=>(h[i]+l[i]+x)/3),mf=tp.map((x,i)=>Number.isFinite(v[i])&&v[i]>=0?x*v[i]:NaN);
  for(let i=p;i<c.length;i++){let pos=0,neg=0,bad=false;for(let j=i-p+1;j<=i;j++){if(!Number.isFinite(mf[j])){bad=true;break;}if(tp[j]>tp[j-1])pos+=mf[j];else if(tp[j]<tp[j-1])neg+=mf[j];}if(!bad&&pos+neg>0)o[i]=neg===0?100:100-100/(1+pos/neg);}
  return o;
}
function ultimate(h,l,c){
  const o=Array(c.length).fill(NaN),bp=Array(c.length).fill(0),tr=Array(c.length).fill(0);
  for(let i=1;i<c.length;i++){bp[i]=c[i]-Math.min(l[i],c[i-1]);tr[i]=Math.max(h[i],c[i-1])-Math.min(l[i],c[i-1]);}
  for(let i=28;i<c.length;i++){const ratio=p=>{let b=0,t=0;for(let j=i-p+1;j<=i;j++){b+=bp[j];t+=tr[j];}return t===0?.5:b/t;};o[i]=100*(4*ratio(7)+2*ratio(14)+ratio(28))/7;}
  return o;
}
function tkeHesapla(h,l,c,v){
  const bars=c.map((close,i)=>({open:close,high:h[i],low:l[i],close,volume:v[i]}));
  const t= BISTDecisionEngine.tke2(bars);
  const f=mfi(h,l,c,v);
  return {tke:t,tkeEma:ema(t,TKE_EMA_PERIYODU),mfi:f};
}
function istanbulZaman(ts){if(!Number.isFinite(ts))return "-";return new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(ts*1000));}
function formatFiyat(n){return Number.isFinite(n)?n.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2}):"-";}
function formatOran(n){return Number.isFinite(n)?n.toFixed(2)+"x":"-";}
function yukariKesisim(a,b,bakis=KESISIM_BAKIS){for(let i=Math.max(1,a.length-bakis);i<a.length;i++)if([a[i-1],b[i-1],a[i],b[i]].every(Number.isFinite)&&a[i-1]<=b[i-1]&&a[i]>b[i])return i;return -1;}
function sifirKesisim(a,bakis=KESISIM_BAKIS){for(let i=Math.max(1,a.length-bakis);i<a.length;i++)if(Number.isFinite(a[i-1])&&Number.isFinite(a[i])&&a[i-1]<=0&&a[i]>0)return i;return -1;}
function kesisimIndeksleri(e8,e20,tke){
  const bas=Math.max(1,e8.length-KESISIM_BAKIS), ema=[], tkeSifir=[], ortak=[];
  for(let i=bas;i<e8.length;i++){
    const e=Number.isFinite(e8[i-1])&&Number.isFinite(e20[i-1])&&Number.isFinite(e8[i])&&Number.isFinite(e20[i])&&e8[i-1]<=e20[i-1]&&e8[i]>e20[i];
    const t=Number.isFinite(tke[i-1])&&Number.isFinite(tke[i])&&tke[i-1]<=0&&tke[i]>0;
    if(e)ema.push(i); if(t)tkeSifir.push(i); if(e&&t)ortak.push(i);
  }
  return {ema,tkeSifir,ortak};
}
function anaSinyalKesisim(e8,e20,tke){const k=kesisimIndeksleri(e8,e20,tke);return k.ortak.length?k.ortak[k.ortak.length-1]:-1;}

function kesisimAciklamasi(k,mumlar){const e=k.ema.length>0,t=k.tkeSifir.length>0,o=k.ortak.length>0;if(o)return "EMA8/EMA20 ve TKE sıfır yukarı kesişimi aynı kapanmış mumda gerçekleşti ("+istanbulZaman(mumlar[k.ortak[k.ortak.length-1]].zaman)+").";if(e&&t)return "İki kesişim de son 3 kapanmış mumda var; fakat aynı mumda gerçekleşmedi. Ana sinyal oluşmadı.";if(e)return "EMA8/EMA20 yukarı kesişimi var; TKE son 3 kapanmış mumda sıfırın altından üstüne geçmedi.";if(t)return "TKE sıfır yukarı kesişimi var; EMA8/EMA20 son 3 kapanmış mumda yukarı kesmedi.";return "Son 3 kapanmış saatlik mumda EMA veya TKE yukarı kesişimi oluşmadı.";}
function istanbulTarih(ts){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ts*1000)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
function oncekiSeansKapanisiBul(mumlar){const dates=[...new Set(mumlar.map(m=>istanbulTarih(m.zaman)))].sort();if(dates.length<2)return NaN;const prev=dates[dates.length-2],rows=mumlar.filter(m=>istanbulTarih(m.zaman)===prev);return rows.length?rows[rows.length-1].close:NaN;}
function dortSaatlikGrupla(mumlar){
  const gruplar=new Map(),fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
  for(const m of mumlar){const p=Object.fromEntries(fmt.formatToParts(new Date(m.zaman*1000)).map(x=>[x.type,x.value]));const saat=Number(p.hour);if(saat<10||saat>=18)continue;const bas=saat<14?10:14,key=p.year+p.month+p.day+"-"+bas;if(!gruplar.has(key))gruplar.set(key,[]);gruplar.get(key).push(m);}
  const out=[];
  for(const g of gruplar.values()){g.sort((a,b)=>a.zaman-b.zaman);if(g.length<4)continue;const first=g[0],last=g[g.length-1];out.push({zaman:first.zaman,open:first.open,high:Math.max(...g.map(x=>x.high)),low:Math.min(...g.map(x=>x.low)),close:last.close,volume:g.every(x=>Number.isFinite(x.volume))?g.reduce((s,x)=>s+x.volume,0):NaN});}
  return out;
}

const RETRY_429_MS = [5000, 15000, 30000];
async function yahooFetch(url) {
  for (let attempt = 0; attempt <= RETRY_429_MS.length; attempt++) {
    const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 BIST-Scanner/1.0" }, signal: AbortSignal.timeout(30000) });
    if (response.ok) return response;
    if (response.status !== 429 || attempt === RETRY_429_MS.length) throw new Error("Yahoo veri isteği başarısız: " + response.status);
    const jitter = Math.floor(Math.random() * 2500);
    await new Promise(resolve => setTimeout(resolve, RETRY_429_MS[attempt] + jitter));
  }
  throw new Error("Yahoo veri isteği başarısız");
}


function destekDirencBul(mumlar, fiyat, lookback=100) {
  const start=Math.max(0,mumlar.length-lookback), pivots=[];
  for(let i=Math.max(start+2,2);i<mumlar.length-2;i++){
    const m=mumlar[i];
    if(m.high>mumlar[i-1].high&&m.high>mumlar[i-2].high&&m.high>=mumlar[i+1].high&&m.high>=mumlar[i+2].high) pivots.push({tip:"R",fiyat:m.high});
    if(m.low<mumlar[i-1].low&&m.low<mumlar[i-2].low&&m.low<=mumlar[i+1].low&&m.low<=mumlar[i+2].low) pivots.push({tip:"S",fiyat:m.low});
  }
  const tol=Math.max(fiyat*0.006,0.0001), clusters=[];
  for(const p of pivots){let c=clusters.find(x=>x.tip===p.tip&&Math.abs(x.ortalama-p.fiyat)<=tol);if(!c){c={tip:p.tip,toplam:p.fiyat,adet:1,ortalama:p.fiyat};clusters.push(c);}else{c.toplam+=p.fiyat;c.adet++;c.ortalama=c.toplam/c.adet;}}
  const sup=clusters.filter(x=>x.tip==="S"&&x.ortalama<fiyat).sort((a,b)=>b.ortalama-a.ortalama)[0];
  const res=clusters.filter(x=>x.tip==="R"&&x.ortalama>fiyat).sort((a,b)=>a.ortalama-b.ortalama)[0];
  return {destek:Number.isFinite(sup?.ortalama)?sup.ortalama:NaN,destekTest:sup?.adet||0,direnc:Number.isFinite(res?.ortalama)?res.ortalama:NaN,direncTest:res?.adet||0};
}
function erkenFirsatHesapla(e8,e20,tke,i){
  if(i<3||![e8[i],e20[i],e8[i-3],e20[i]].every(Number.isFinite)||!Number.isFinite(tke[i])||!Number.isFinite(tke[i-2]))return {erken:false,puan:0,aciklama:"Yeterli gösterge verisi yok."};
  const mesafe=Math.abs((e20[i]-e8[i])/e20[i])*100;
  const emaYukari=e8[i]>e8[i-1]&&e8[i-1]>e8[i-2];
  const emaYaklasiyor=e8[i]<e20[i]&&mesafe<=0.8;
  const tkeYukari=tke[i]>tke[i-1]&&tke[i-1]>tke[i-2];
  const tkeSifiraYakin=tke[i]>=-20&&tke[i]<=10;
  const puan=[emaYaklasiyor,emaYukari,tkeYukari,tkeSifiraYakin].filter(Boolean).length;
  return {erken:puan>=3,puan,aciklama:`EMA mesafesi %${mesafe.toFixed(2)} · EMA eğimi ${emaYukari?"yukarı":"zayıf"} · TKE eğimi ${tkeYukari?"yukarı":"zayıf"} · ${puan}/4 koşul`};
}
function islemPlaniOlustur(fiyat,saatlik,dortSaatlik,hacimOrani,mumlar){
  const destek=Number.isFinite(saatlik.destek)?saatlik.destek:dortSaatlik.destek;
  const direnc=Number.isFinite(saatlik.direnc)?saatlik.direnc:dortSaatlik.direnc;
  const girisAlt=fiyat*0.997,girisUst=fiyat*1.003,stop=Number.isFinite(destek)?destek*0.995:NaN;
  const hedef=direnc;
  const risk=Number.isFinite(stop)?girisUst-stop:NaN,odul=Number.isFinite(hedef)?hedef-girisUst:NaN;
  const rr=Number.isFinite(risk)&&risk>0&&Number.isFinite(odul)&&odul>0?odul/risk:NaN;
  const onceki=mumlar.slice(-21,-1),oncekiTepe=onceki.length?Math.max(...onceki.map(x=>x.high)):NaN;
  const kirilim=Number.isFinite(oncekiTepe)&&fiyat>oncekiTepe&&Number.isFinite(hacimOrani)&&hacimOrani>=1.5;
  return {girisAlt,girisUst,hedef,stop,riskGetiri:rr,planDurumu:Number.isFinite(rr)?rr>=2?"İZLEMEYE DEĞER":"RİSK/GETİRİ ZAYIF":"SEVİYE EKSİK",direncKirilimi:kirilim,kirilimSeviyesi:oncekiTepe};
}

async function hisseAnaliz(sembol){
  const url="https://query1.finance.yahoo.com/v8/finance/chart/"+sembol+".IS?range="+VERI_ARALIGI+"&interval=1h&includePrePost=false&_="+Date.now();
  const cevap=await yahooFetch(url);
  const json=await cevap.json(),res=json?.chart?.result?.[0];if(!res?.timestamp?.length)throw new Error("Yahoo verisi bulunamadı");
  const q=res.indicators?.quote?.[0];if(!q)throw new Error("Mum verileri bulunamadı");
  const now=Math.floor(Date.now()/1000),raw=[];
  for(let i=0;i<res.timestamp.length;i++){const [open,high,low,close,volume]=[q.open?.[i],q.high?.[i],q.low?.[i],q.close?.[i],q.volume?.[i]];if([open,high,low,close].every(Number.isFinite))raw.push({zaman:res.timestamp[i],open,high,low,close,volume:Number.isFinite(volume)?volume:NaN});}
  const mumlar=raw.filter(m=>m.zaman+PERIYOT<=now&&m.open>0&&m.high>0&&m.low>0&&m.close>0&&m.high>=Math.max(m.open,m.close,m.low)&&m.low<=Math.min(m.open,m.close,m.high)).sort((a,b)=>a.zaman-b.zaman).filter((m,i,a)=>i===0||m.zaman!==a[i-1].zaman);if(mumlar.length<40)throw new Error("Yeterli kapanmış saatlik mum yok: "+mumlar.length);
  const c=mumlar.map(x=>x.close),h=mumlar.map(x=>x.high),l=mumlar.map(x=>x.low),v=mumlar.map(x=>x.volume),e8=ema(c,8),e20=ema(c,20),ind=tkeHesapla(h,l,c,v),z=c.length-1,last=mumlar[z];
  const sonKapanmisYas=(now-(last.zaman+PERIYOT))/60;if(sonKapanmisYas>7*24*60)throw new Error("Eski veri: son kapanmış mum "+Math.round(sonKapanmisYas/60)+" saat önce. Sinyal üretilemedi.");
  const crosses=kesisimIndeksleri(e8,e20,ind.tke),emaCross=crosses.ema.length?crosses.ema[crosses.ema.length-1]:-1,tkeCross=crosses.tkeSifir.length?crosses.tkeSifir[crosses.tkeSifir.length-1]:-1,sig=crosses.ortak.length?crosses.ortak[crosses.ortak.length-1]:-1;
  const sinyalGuncel=sig>=0&&istanbulTarih(mumlar[sig].zaman)===istanbulTarih(now);
  const erken=erkenFirsatHesapla(e8,e20,ind.tke,z);
  const seviye1s=destekDirencBul(mumlar,last.close,100);
  const age=(now-(last.zaman+PERIYOT))/60;
  const prevV=v.slice(Math.max(0,z-20),z).filter(x=>Number.isFinite(x)&&x>0),avgV=ortalama(prevV);
  const volumeRatio=Number.isFinite(last.volume)&&last.volume>0&&avgV>0?last.volume/avgV:NaN;
  const prevClose=oncekiSeansKapanisiBul(mumlar),gunlukDegisim=Number.isFinite(prevClose)&&prevClose!==0?(last.close/prevClose-1)*100:NaN;
  const tke=ind.tke[z],tkePrev=ind.tke[z-1],tkeDir=Number.isFinite(tke)&&Number.isFinite(tkePrev)?tke>tkePrev?"YUKARI":tke<tkePrev?"AŞAĞI":"YATAY":"HESAPLANAMADI";
  const four=dortSaatlikGrupla(mumlar);let teyit4s="VERİ YETERSİZ",e84=NaN,e204=NaN,tke4=NaN,tkeDir4="-",close4=NaN;
  if(four.length>=40){const c4=four.map(x=>x.close),h4=four.map(x=>x.high),l4=four.map(x=>x.low),v4=four.map(x=>x.volume),a=ema(c4,8),b=ema(c4,20),t=tkeHesapla(h4,l4,c4,v4).tke,j=c4.length-1;e84=a[j];e204=b[j];tke4=t[j];close4=c4[j];tkeDir4=Number.isFinite(t[j])&&Number.isFinite(t[j-1])?t[j]>t[j-1]?"YUKARI":t[j]<t[j-1]?"AŞAĞI":"YATAY":"-";const score=(e84>e204?1:0)+(close4>e204?1:0)+(tke4>0?1:0)+(tkeDir4==="YUKARI"?1:0);teyit4s=score===4?"TAMAM":score>=2?"BEKLİYOR":"ZAYIF";}
  const seviye4s=dortSaatlikGrupla(mumlar).length>=5?destekDirencBul(dortSaatlikGrupla(mumlar),last.close,100):{destek:NaN,destekTest:0,direnc:NaN,direncTest:0};
  const plan=islemPlaniOlustur(last.close,seviye1s,seviye4s,volumeRatio,mumlar);
  const strateji=BISTDecisionEngine.analyze(mumlar.map(m=>({time:m.zaman,open:m.open,high:m.high,low:m.low,close:m.close,volume:m.volume})));
  return {sembol,kapanis:last.close,canliFiyat:Number.isFinite(res.meta?.regularMarketPrice)?res.meta.regularMarketPrice:last.close,oncekiSeansKapanisi:prevClose,gunlukDegisim,gunlukDegisimYuzde:gunlukDegisim,ema8:e8[z],ema20:e20[z],emaDurum:e8[z]>e20[z]?"EMA8 ÜSTTE":"EMA8 ALTTA",fiyatEma20Ustu:last.close>e20[z],tke,tkeYon:tkeDir,tkeDurumu:Number.isFinite(tke)?"GEÇERLİ":"HESAPLANAMADI",mfi:Number.isFinite(ind.mfi[z])?ind.mfi[z]:NaN,mfiDurumu:Number.isFinite(ind.mfi[z])?"GEÇERLİ":"HACİM VERİSİ EKSİK",hacim:last.volume,hacimOrani:volumeRatio,ema8YukariKesisim:emaCross>=0,tkeSifirYukariKesisim:tkeCross>=0,ema8KesisimZamani:emaCross>=0?mumlar[emaCross].zaman:NaN,tkeSifirKesisimZamani:tkeCross>=0?mumlar[tkeCross].zaman:NaN,anaSinyal:sinyalGuncel,gecmisAnaSinyal:sig>=0,anaSinyalGuncelMi:sinyalGuncel,sinyalYasiMum:sig>=0?z-sig:NaN,anaSinyalZamani:sig>=0?mumlar[sig].zaman:NaN,anaSinyalAciklama:kesisimAciklamasi(crosses,mumlar),emaKesisimIndeksleri:crosses.ema.map(i=>mumlar[i].zaman),tkeKesisimIndeksleri:crosses.tkeSifir.map(i=>mumlar[i].zaman),ortakKesisimIndeksleri:crosses.ortak.map(i=>mumlar[i].zaman),sonMumZamani:last.zaman,sonHamZaman:raw[raw.length-1].zaman,hamVeriYasi:age,sonMumKapanisZamani:last.zaman+PERIYOT,sonHamVeriYasiDakika:(now-raw[raw.length-1].zaman)/60,kapanmisMumSayisi:mumlar.length,mumSayisi4s:four.length,teyit4s,ema84s:e84,ema204s:e204,tke4s:tke4,tkeYon4s:tkeDir4,fiyat4sUstu:close4>e204,erkenFirsat:erken.erken,erkenFirsatPuani:erken.puan,erkenFirsatAciklama:erken.aciklama,destek1s:seviye1s.destek,destekTest1s:seviye1s.destekTest,direnc1s:seviye1s.direnc,direncTest1s:seviye1s.direncTest,destek4s:seviye4s.destek,destekTest4s:seviye4s.destekTest,direnc4s:seviye4s.direnc,direncTest4s:seviye4s.direncTest,girisAlt:plan.girisAlt,girisUst:plan.girisUst,hedef:plan.hedef,stop:plan.stop,riskGetiri:plan.riskGetiri,planDurumu:plan.planDurumu,direncKirilimi:plan.direncKirilimi,kirilimSeviyesi:plan.kirilimSeviyesi,
    kararMotoruSurumu: BISTDecisionEngine.VERSION, stratejiDurumu: strateji.status, stratejiTipi: strateji.setup,
    stratejiGirisDurumu: strateji.entryStatus, stratejiGiris: strateji.entry, stratejiStop: strateji.stop,
    stratejiHedef: strateji.target, stratejiRiskGetiri: strateji.riskReward, atr14: strateji.atr,
    adx14: strateji.adx, plusDI: strateji.plusDI, minusDI: strateji.minusDI,
    stratejiHacimOrani: strateji.volumeRatio, stratejiDestek: strateji.support,
    stratejiDirenc: strateji.resistance, stratejiAciklama: strateji.reason,
    stratejiNotu: strateji.note, stratejiSinyalleri: strateji.signal};
}
function siniflandir(x){
  if(x.anaSinyal)return "ANA SİNYAL";
  if(x.erkenFirsat)return "ERKEN FIRSAT";
  const checks=[Number.isFinite(x.ema8)&&Number.isFinite(x.ema20)&&x.ema8>x.ema20,x.fiyatEma20Ustu,x.tkeYon==="YUKARI",Number.isFinite(x.tke)&&x.tke>0,x.mfiDurumu==="GEÇERLİ",Number.isFinite(x.hacimOrani)&&x.hacimOrani>=1];
  const score=checks.filter(Boolean).length;return score===6?"GÜÇLÜ ADAY":score>=3?"TAKİP LİSTESİ":"ZAYIF";
}
function kararGrubu(x){if(x.anaSinyal&&x.teyit4s==="TAMAM")return "İŞLEM DEĞERLENDİRMESİ";if(x.anaSinyal)return "TEYİT BEKLEYEN";if(x.erkenFirsat)return "ERKEN FIRSAT";const sinif=siniflandir(x);if(sinif==="GÜÇLÜ ADAY"&&x.teyit4s==="TAMAM")return "ÖNCELİKLİ TAKİP";if(sinif==="GÜÇLÜ ADAY")return "TAKİP LİSTESİ";return sinif;}
function sayiSira(a,b){return (Number.isFinite(b.tke4s)?b.tke4s:-Infinity)-(Number.isFinite(a.tke4s)?a.tke4s:-Infinity)||((Number.isFinite(b.hacimOrani)?b.hacimOrani:-Infinity)-(Number.isFinite(a.hacimOrani)?a.hacimOrani:-Infinity));}

async function bistTarama(){
  const baslangicTarama=Date.now();
  const fs = await import("node:fs/promises");
  const symbols = await bistTumPaylariGetir(), results = [], errors = [];
  const total = Math.ceil(symbols.length / GRUP_BOYUTU);
  for (let start = 0; start < symbols.length; start += GRUP_BOYUTU) {
    const group = symbols.slice(start, start + GRUP_BOYUTU);
    const batch = await Promise.allSettled(group.map(hisseAnaliz));
    batch.forEach((r, i) => r.status === "fulfilled" ? results.push(r.value) : errors.push({sembol:group[i], hata:r.reason?.message || "Bilinmeyen hata"}));
    const done = results.length + errors.length;
    console.log(`Tarama: ${done}/${symbols.length} · ${Math.floor(start/GRUP_BOYUTU)+1}/${total} grup · ${errors.length} hata`);
    if (start + GRUP_BOYUTU < symbols.length) await new Promise(resolve => setTimeout(resolve, GRUP_BEKLEME));
  }
  const groups = {"İŞLEM DEĞERLENDİRMESİ":[],"ÖNCELİKLİ TAKİP":[],"TEYİT BEKLEYEN":[],"ERKEN FIRSAT":[],"TAKİP LİSTESİ":[],"ZAYIF":[],"ERTESİ GÜN HAVUZU":[]};
  const enriched=results.map(x=>({...x,sinif:siniflandir(x),karar:kararGrubu(x)}));
  for (const x of enriched) { const g=x.karar; if (groups[g]) groups[g].push(x); }
  groups["İŞLEM DEĞERLENDİRMESİ"].sort(sayiSira); groups["ÖNCELİKLİ TAKİP"].sort(sayiSira);
  const taramaSaati=new Date().toISOString();
  const nextDayPool=BISTDecisionEngine.buildNextDayPool(enriched,taramaSaati);
  groups["ERTESİ GÜN HAVUZU"]=nextDayPool.candidates;
  const report = {sureSaniye:Math.round((Date.now()-baslangicTarama)/1000),taramaSaati,taramaSaatiTR:new Date(taramaSaati).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",hour12:false}),toplam:symbols.length,basarili:results.length,hata:errors.length,evrenKaynak:BIST_EVREN_KAYNAGI,sonuclar:enriched,gruplar:groups,nextDayPool,hatalar:errors};
  await fs.writeFile("report.json", JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Tamamlandı: ${results.length}/${symbols.length} başarılı · ${errors.length} hata`);
  return report;
}

bistTarama().catch(error => { console.error(error); process.exitCode = 1; });
