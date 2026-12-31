/* BIST AKILLI TARAMA - Tarayıcı rapor yükleyicisi
 * Analizler GitHub Actions üzerinde scanner-node.js tarafından yapılır.
 * Bu dosya yalnızca son raporu yükler; otomatik emir göndermez.
 */
(function () {
  "use strict";

  const RAPOR_URL = "report.json";

  async function bistTarama() {
    if (window.taramaDevamEdiyor) return;
    window.taramaDevamEdiyor = true;

    const btn = document.querySelector("#tarama-butonu");
    const status = document.querySelector("#durum");
    const eskiMetin = btn ? btn.textContent : "TARAMAYI BAŞLAT";

    if (btn) {
      btn.disabled = true;
      btn.textContent = "SON RAPOR YÜKLENİYOR...";
    }
    if (status) status.textContent = "GitHub'daki son tarama raporu alınıyor...";

    try {
      const cevap = await fetch(RAPOR_URL + "?ts=" + Date.now(), {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin"
      });

      if (!cevap.ok) {
        throw new Error("Rapor alınamadı (HTTP " + cevap.status + "). Önce GitHub Actions taramasını çalıştır.");
      }

      const rapor = await cevap.json();
      const gecerli = rapor &&
        Array.isArray(rapor.sonuclar) &&
        rapor.gruplar &&
        typeof rapor.gruplar === "object" &&
        Number.isFinite(Number(rapor.toplam));

      if (!gecerli) throw new Error("report.json biçimi beklenen rapor yapısında değil.");

      window.bistSonRapor = rapor;
      window.dispatchEvent(new CustomEvent("bist-tarama-tamamlandi", { detail: rapor }));

      if (status) {
        const zaman = rapor.taramaSaatiTR || rapor.taramaSaati || "zaman bilgisi yok";
        status.textContent = "Son rapor yüklendi · " + zaman + " · " +
          (rapor.basarili ?? rapor.sonuclar.length) + "/" + rapor.toplam + " başarılı · " +
          (rapor.hata ?? (rapor.hatalar || []).length) + " hata";
      }
      return rapor;
    } catch (hata) {
      const mesaj = hata && hata.message ? hata.message : "Bilinmeyen hata";
      if (status) status.textContent = "Rapor yüklenemedi: " + mesaj;
      alert("Son tarama raporu yüklenemedi:\n" + mesaj);
      return null;
    } finally {
      window.taramaDevamEdiyor = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = eskiMetin === "TARAMA YAPILIYOR..." ? "SON RAPORU YÜKLE" : "SON RAPORU YÜKLE";
      }
    }
  }

  // Sayfadaki mevcut buton ve arayüz olayları bu fonksiyonu kullanır.
  window.bistTarama = bistTarama;

  // Hisse arama, index.html içindeki yüklü raporun tüm sonuçlarında çalışır.
  // Bu yardımcı, eski kodla uyumluluk için son rapordaki hisseyi döndürür.
  window.hisseAnaliz = async function (sembol) {
    const kod = String(sembol || "").trim().toLocaleUpperCase("tr-TR");
    const rapor = window.bistSonRapor;
    const hisse = rapor && Array.isArray(rapor.sonuclar)
      ? rapor.sonuclar.find(x => String(x.sembol || "").toLocaleUpperCase("tr-TR") === kod)
      : null;
    if (!hisse) throw new Error(kod + " son tarama raporunda bulunamadı.");
    return hisse;
  };
})();
