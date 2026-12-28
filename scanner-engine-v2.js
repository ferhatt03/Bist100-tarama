/* BIST Akilli Tarama - Ortak karar motoru v2
 * Saf analiz fonksiyonlari. Otomatik emir gondermez.
 * Mumlar eski->yeni sirada ve {time, open, high, low, close, volume} seklinde olmalidir.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BISTDecisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 'TKE2-DECISION-2.1';
  const n = v => Number.isFinite(Number(v)) ? Number(v) : null;
  const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const ema = (values, period) => {
    const out = Array(values.length).fill(null), k = 2 / (period + 1);
    let seed = [];
    for (let i = 0; i < values.length; i++) {
      const v = n(values[i]); if (v == null) continue;
      if (out[i - 1] == null) {
        seed.push(v);
        if (seed.length === period) out[i] = avg(seed);
      } else out[i] = v * k + out[i - 1] * (1 - k);
    }
    return out;
  };
  function rsi(c, p=14) {
    const out=Array(c.length).fill(null); if(c.length<=p) return out;
    let g=0,l=0; for(let i=1;i<=p;i++){const d=c[i]-c[i-1];g+=Math.max(d,0);l+=Math.max(-d,0);}
    g/=p;l/=p; out[p]=l===0?100:100-100/(1+g/l);
    for(let i=p+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(p-1)+Math.max(d,0))/p;l=(l*(p-1)+Math.max(-d,0))/p;out[i]=l===0?100:100-100/(1+g/l);}
    return out;
  }
  function mfi(b,p=14){const out=Array(b.length).fill(null), pos=[],neg=[];for(let i=0;i<b.length;i++){const tp=(b[i].high+b[i].low+b[i].close)/3, flow=tp*(n(b[i].volume)||0);if(i){const prev=(b[i-1].high+b[i-1].low+b[i-1].close)/3;pos.push(tp>prev?flow:0);neg.push(tp<prev?flow:0);}if(i>=p){const ps=pos.slice(-p).reduce((a,x)=>a+x,0),ns=neg.slice(-p).reduce((a,x)=>a+x,0);out[i]=ns===0?100:100-100/(1+ps/ns);}}return out;}
  function stoch(b,p=14){const out=Array(b.length).fill(null);for(let i=p-1;i<b.length;i++){const s=b.slice(i-p+1,i+1),lo=Math.min(...s.map(x=>x.low)),hi=Math.max(...s.map(x=>x.high));out[i]=hi===lo?50:100*(b[i].close-lo)/(hi-lo);}return out;}
  function cci(b,p=20){const out=Array(b.length).fill(null),tp=b.map(x=>(x.high+x.low+x.close)/3);for(let i=p-1;i<b.length;i++){const s=tp.slice(i-p+1,i+1),m=avg(s),md=avg(s.map(x=>Math.abs(x-m)));out[i]=md===0?0:(tp[i]-m)/(.015*md);}return out;}
  function williams(b,p=14){const out=Array(b.length).fill(null);for(let i=p-1;i<b.length;i++){const s=b.slice(i-p+1,i+1),hi=Math.max(...s.map(x=>x.high)),lo=Math.min(...s.map(x=>x.low));out[i]=hi===lo?-50:-100*(hi-b[i].close)/(hi-lo);}return out;}
  function ultimate(b){const out=Array(b.length).fill(null),bp=[],tr=[];for(let i=0;i<b.length;i++){const prev=i?b[i-1].close:b[i].close;bp[i]=b[i].close-Math.min(b[i].low,prev);tr[i]=Math.max(b[i].high,b[i-1]?.close??b[i].close)-Math.min(b[i].low,b[i-1]?.close??b[i].close);if(i>=27){const ratio=p=>bp.slice(i-p+1,i+1).reduce((a,x)=>a+x,0)/Math.max(1e-12,tr.slice(i-p+1,i+1).reduce((a,x)=>a+x,0));out[i]=100*(4*ratio(7)+2*ratio(14)+ratio(28))/7;}}return out;}
  function atr(b,p=14){const tr=b.map((x,i)=>{const pc=i?b[i-1].close:x.close;return Math.max(x.high-x.low,Math.abs(x.high-pc),Math.abs(x.low-pc));});const out=Array(b.length).fill(null);if(b.length<=p)return out;let v=avg(tr.slice(1,p+1));out[p]=v;for(let i=p+1;i<b.length;i++){v=(v*(p-1)+tr[i])/p;out[i]=v;}return out;}
  function dmi(b,p=14){const tr=[],plus=[],minus=[];for(let i=0;i<b.length;i++){if(!i){tr.push(0);plus.push(0);minus.push(0);continue;}const up=b[i].high-b[i-1].high,down=b[i-1].low-b[i].low;plus.push(up>down&&up>0?up:0);minus.push(down>up&&down>0?down:0);tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));}
    const sm=(a)=>{const o=Array(a.length).fill(null);if(a.length<=p)return o;let s=a.slice(1,p+1).reduce((x,y)=>x+y,0);o[p]=s;for(let i=p+1;i<a.length;i++){s=s-s/p+a[i];o[i]=s;}return o;};
    const st=sm(tr),sp=sm(plus),sn=sm(minus),pdi=[],mdi=[],dx=[];for(let i=0;i<b.length;i++){pdi[i]=st[i]?100*sp[i]/st[i]:null;mdi[i]=st[i]?100*sn[i]/st[i]:null;dx[i]=(pdi[i]!=null&&mdi[i]!=null&&pdi[i]+mdi[i]!==0)?100*Math.abs(pdi[i]-mdi[i])/(pdi[i]+mdi[i]):null;}
    const adx=Array(b.length).fill(null);let seed=[];for(let i=0;i<dx.length;i++){if(dx[i]==null)continue;if(seed.length<p){seed.push(dx[i]);if(seed.length===p)adx[i]=avg(seed);}else adx[i]=(adx[i-1]*(p-1)+dx[i])/p;}return {plusDI:pdi,minusDI:mdi,adx};}
  function tke2(b){const c=b.map(x=>x.close), rr=rsi(c), ss=ema(stoch(b),5), mf=mfi(b), cc=cci(b), ww=williams(b), uu=ultimate(b), mom=Array(c.length).fill(null);for(let i=14;i<c.length;i++)mom[i]=100*(c[i]/c[i-14]-1);const out=Array(c.length).fill(null);
    for(let i=0;i<c.length;i++){const parts=[rr[i]==null?null:rr[i]-50,ss[i]==null?null:ss[i]-50,mf[i]==null?null:mf[i]-50,cc[i]==null?null:50*Math.tanh(cc[i]/200),ww[i]==null?null:ww[i]+50,uu[i]==null?null:uu[i]-50,mom[i]==null?null:50*Math.tanh(mom[i]/2)].filter(x=>x!=null&&Number.isFinite(x));if(parts.length>=5)out[i]=avg(parts);}return out;}
  function pivots(b,lookback=120){const s=b.slice(-lookback), lows=[],highs=[];for(let i=2;i<s.length-2;i++){if(s[i].low<=s[i-1].low&&s[i].low<=s[i-2].low&&s[i].low<s[i+1].low&&s[i].low<s[i+2].low)lows.push(s[i].low);if(s[i].high>=s[i-1].high&&s[i].high>=s[i-2].high&&s[i].high>s[i+1].high&&s[i].high>s[i+2].high)highs.push(s[i].high);}return {supports:lows,resistances:highs};}
  function nearestLevel(levels,price,side){const a=levels.filter(x=>side==='below'?x<price:x>price);return a.length?(side==='below'?Math.max(...a):Math.min(...a)):null;}
  function analyze(bars,opts={}){
    const b=(bars||[]).filter(x=>['open','high','low','close'].every(k=>Number.isFinite(n(x[k])))).map(x=>({...x,volume:n(x.volume)||0}));
    if(b.length<60)return {version:VERSION,status:'VERI_YETERSIZ',reason:'En az 60 geçerli saatlik mum gerekli.'};
    const i=b.length-1,c=b.map(x=>x.close),e8=ema(c,8),e20=ema(c,20),tk=tke2(b),at=atr(b),dm=dmi(b),lv=pivots(b.slice(0,-1)),price=c[i];
    const last=b[i],prior=b[i-1],atrNow=at[i];
    if(!(atrNow>0))return {version:VERSION,status:'VERI_YETERSIZ',reason:'ATR hesaplanamadı.'};
    const support=nearestLevel(lv.supports,price,'below');
    const resistanceAbove=nearestLevel(lv.resistances,price,'above');
    const resistanceCrossed=nearestLevel(lv.resistances,price,'below');
    const tkeUp=tk[i]!=null&&tk[i-1]!=null&&tk[i-2]!=null&&tk[i]>tk[i-1]&&tk[i-1]>=tk[i-2];
    const vols=b.slice(Math.max(0,i-20),i).map(x=>x.volume).filter(x=>x>0);
    const volRatio=vols.length&&last.volume>0?last.volume/avg(vols):null;
    const adxUp=dm.adx[i]!=null&&dm.adx[i-1]!=null&&dm.adx[i]>dm.adx[i-1];
    const range=last.high-last.low,closeLocation=range>0?(last.close-last.low)/range:0;
    const directionalUp=dm.plusDI[i]!=null&&dm.minusDI[i]!=null&&dm.plusDI[i]>dm.minusDI[i];
    const trendConfirmed=directionalUp&&dm.adx[i]!=null&&dm.adx[i]>=15;
    const supportTouch=support!=null&&last.low<=support+atrNow*.25&&last.close>support&&last.close>last.open&&closeLocation>=.6;
    const bounce=supportTouch&&tkeUp&&tk[i]>-5&&e8[i]>e8[i-1]&&trendConfirmed;
    const nearResistance=resistanceAbove!=null&&(resistanceAbove-price)/price<=.018;
    const recent=b.slice(-8),priorRange=b.slice(-24,-8);
    const compression=nearResistance&&priorRange.length>=8&&(Math.max(...recent.map(x=>x.high))-Math.min(...recent.map(x=>x.low)))<(Math.max(...priorRange.map(x=>x.high))-Math.min(...priorRange.map(x=>x.low)))*.75&&e8[i]>e8[i-3]&&tkeUp;

    // Detect a recent close-through of a pivot resistance. The previous code
    // compared the current close against a resistance strictly ABOVE current price,
    // so its breakout condition could never be true.
    const breakoutEvents=[];
    for(const level of lv.resistances){
      for(let j=Math.max(1,i-7);j<=i;j++){
        const priorAtr=at[j-1]||0,currentAtr=at[j]||0;
        const buffer=Math.max(currentAtr*.15,b[j].close*.0015);
        if(b[j-1].close<=level+priorAtr*.10&&b[j].close>level+buffer)breakoutEvents.push({level,index:j});
      }
    }
    breakoutEvents.sort((a,b)=>b.index-a.index||Math.abs(price-a.level)-Math.abs(price-b.level));
    const breakoutEvent=breakoutEvents[0]||null;
    const crossedLevel=breakoutEvent?breakoutEvent.level:null;
    const crossIndex=breakoutEvent?breakoutEvent.index:-1;
    let retestIndex=-1;
    if(crossedLevel!=null&&crossIndex<i){
      for(let j=crossIndex+1;j<=i;j++)if(at[j]!=null&&b[j].low<=crossedLevel+at[j]*.30&&b[j].close>=crossedLevel)retestIndex=j;
    }
    const breakoutNow=!!breakoutEvent&&crossIndex===i&&volRatio!=null&&volRatio>=1.5&&e8[i]>e20[i]&&tk[i]>0&&tkeUp&&directionalUp&&dm.adx[i]!=null&&dm.adx[i]>=18&&adxUp;
    const retest=crossedLevel!=null&&crossIndex<i&&retestIndex===i&&last.close>last.open&&last.close>crossedLevel&&last.low<=crossedLevel+atrNow*.35&&volRatio!=null&&volRatio>=1.0&&e8[i]>e20[i]&&tk[i]>0&&tkeUp&&trendConfirmed;

    let setup='YOK',entryStatus='GIRIS_YOK',entry=null,stop=null,target=null,rr=null,reason='Uygun kurulum teyit edilmedi.';
    if(retest){setup='KIRILIM_RETEST';entryStatus='TEYITLI_GIRIS_ADAYI';entry=price;stop=Math.min(crossedLevel-atrNow*.5,last.low-atrNow*.25);target=nearestLevel(lv.resistances,price,'above');reason='Önceki direnç kapanışla aşılmış, sonraki retest tutulmuş ve son mum toparlanmış.';}
    else if(bounce){setup='DESTEK_TEPKISI';entryStatus='TEYITLI_GIRIS_ADAYI';entry=price;stop=Math.min(support-atrNow*.5,last.low-atrNow*.25);target=resistanceAbove;reason='Destek bölgesinden yukarı kapanış ve momentum toparlanması.';}
    else if(breakoutNow){setup='KIRILIM_RETEST_BEKLIYOR';entryStatus='KOVALAMA_YOK';reason='Direnç üstünde hacimli kapanış var; retest bekleniyor, fiyat kovalanmıyor.';}
    else if(compression){setup='DIRENC_SIKISMASI';entryStatus='IZLE';reason='Direnç yakınında daralan fiyat aralığı var; kırılım teyidi yok.';}
    if(entry!=null&&stop!=null&&target!=null&&entry>stop&&target>entry)rr=(target-entry)/(entry-stop);
    if(entry!=null&&(!rr||rr<1.5)){entryStatus='RISK_GETIRI_UYGUN_DEGIL';reason+=' Hedef bulunamadı veya risk/getiri 1,5 altında.';}
    if(entry!=null&&(!target||target<=entry)){entryStatus='RISK_GETIRI_UYGUN_DEGIL';rr=null;}
    const riskTL=n(opts.maxRiskTL),qty=(entry&&stop&&riskTL>0)?Math.floor(riskTL/(entry-stop)):null;
    return {version:VERSION,status:'OK',price,ema8:e8[i],ema20:e20[i],tke:tk[i],tkePrevious:tk[i-1],tkeRising:tkeUp,atr:atrNow,plusDI:dm.plusDI[i],minusDI:dm.minusDI[i],adx:dm.adx[i],adxRising:adxUp,volumeRatio:volRatio,support,resistance:resistanceAbove,brokenResistance:crossedLevel??resistanceCrossed,setup,entryStatus,entry,stop,target,riskReward:rr,positionSizeShares:qty,positionRiskTL:qty&&entry&&stop?qty*(entry-stop):null,reason,signal:{supportBounce:bounce,compression,breakout:breakoutNow,retest},note:'TKE2 eski TKE ölçeğiyle karşılaştırılamaz. Hacim oranı son 20 saatlik mum ortalamasına göredir; seans saatine göre normalize değildir. Gerçek işlem öncesi veri tazeliği ve işlem maliyeti ayrıca kontrol edilmelidir.'};
  }
  function buildNextDayPool(rows, createdAt=new Date().toISOString()) {
    const candidates=[];
    for(const x of (rows||[])){
      if(!x||!x.sembol)continue;
      const types=[],setup=x.stratejiTipi||'YOK',entryStatus=x.stratejiGirisDurumu||'GIRIS_YOK';
      const rr=Number.isFinite(x.stratejiRiskGetiri)?x.stratejiRiskGetiri:null;
      if(setup==='DESTEK_TEPKISI'||x.stratejiSinyalleri?.supportBounce)types.push('DESTEK TEPKİSİ');
      if(setup==='KIRILIM_RETEST'||x.stratejiSinyalleri?.retest)types.push('DİRENÇ KIRILIMI + RETEST');
      if(setup==='KIRILIM_RETEST_BEKLIYOR'||x.stratejiSinyalleri?.breakout)types.push('HACİMLİ KIRILIM · RETEST BEKLE');
      if(setup==='DIRENC_SIKISMASI'||x.stratejiSinyalleri?.compression)types.push('DİRENÇ SIKIŞMASI');
      if(x.direncKirilimi)types.push('20 MUM TEPE KIRILIMI');
      if(x.anaSinyal&&x.teyit4s==='TAMAM')types.push('ANA SİNYAL + 4S TEYİT');
      if(x.erkenFirsat&&x.erkenFirsatPuani>=3&&x.tkeYon==='YUKARI'&&x.teyit4s!=='ZAYIF')types.push('ERKEN FIRSAT / HAZIRLIK');
      if(!types.length)continue;
      const confirmed=(setup==='DESTEK_TEPKISI'||setup==='KIRILIM_RETEST')&&entryStatus==='TEYITLI_GIRIS_ADAYI'&&rr!=null&&rr>=1.5;
      let status='HAZIRLIK ADAYI · SABAH TEYİDİ GEREKLİ';
      if(entryStatus==='RISK_GETIRI_UYGUN_DEGIL'||(rr!=null&&rr<1.5))status='RİSK/GETİRİ ZAYIF · İŞLEM ADAYI DEĞİL';
      else if(confirmed)status='KURULUM TEYİTLİ · SABAH YENİDEN KONTROL';
      else if(types.some(t=>t.includes('KIRILIM')&&t.includes('RETEST BEKLE')))status='KIRILIM VAR · RETEST BEKLENİYOR';
      else if(types.includes('DİRENÇ SIKIŞMASI'))status='SIKIŞMA VAR · KIRILIM TEYİDİ YOK';
      else if(x.anaSinyal&&x.teyit4s==='TAMAM')status='ANA SİNYAL VAR · SABAH TEKRAR TEYİT';
      let score=0;
      if(confirmed)score+=4;
      if(x.teyit4s==='TAMAM')score+=2;else if(x.teyit4s==='BEKLİYOR')score+=1;
      if(Number.isFinite(x.hacimOrani)&&x.hacimOrani>=1.5)score+=2;else if(Number.isFinite(x.hacimOrani)&&x.hacimOrani>=1)score+=1;
      if(x.tkeYon==='YUKARI')score+=1;
      if(Number.isFinite(x.ema8)&&Number.isFinite(x.ema20)&&x.ema8>x.ema20)score+=1;
      if(Number.isFinite(x.adx14)&&x.adx14>=18&&Number.isFinite(x.plusDI)&&Number.isFinite(x.minusDI)&&x.plusDI>x.minusDI)score+=1;
      if(rr!=null&&rr>=2)score+=2;else if(rr!=null&&rr<1.5)score-=2;
      if(Number.isFinite(x.mfi)&&x.mfi>=80)score-=1;
      if(x.teyit4s==='ZAYIF')score-=2;
      candidates.push({...x,havuzTurleri:[...new Set(types)],havuzDurumu:status,havuzPuani:score,havuzRiskGetiri:rr});
    }
    candidates.sort((a,b)=>b.havuzPuani-a.havuzPuani||((Number.isFinite(b.hacimOrani)?b.hacimOrani:0)-(Number.isFinite(a.hacimOrani)?a.hacimOrani:0)));
    return {version:VERSION,createdAt,adaySayisi:candidates.length,candidates,sabahTeyidiGerekli:true,not:'Bu liste son tarama/kapanış verisinden oluşturulan izleme havuzudur. Ertesi seans açılışında veri, fiyat, hacim, destek/direnç ve risk/getiri yeniden doğrulanmadan işlem kararı verilmez. Otomatik emir üretmez.'};
  }
  return {VERSION,ema,rsi,atr,dmi,tke2,analyze,buildNextDayPool};
});
