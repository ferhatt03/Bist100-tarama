# BIST Akıllı Tarama — Sürüm 2.0

## Dosyaların yerleri
- `index.html` — GitHub Pages arayüzü
- `scanner.js` — telefondan açılan tarayıcı taraması
- `scanner-node.js` — GitHub Actions taraması
- `.github/workflows/main.yml` — otomatik çalışma akışı
- `report.json` — Actions tarafından otomatik oluşturulur ve depoya kaydedilir; elle düzenlenmez.

## Kurulum
1. Her TXT dosyasının içeriğini ilgili gerçek dosyaya kopyalayın.
2. Workflow içeriğini mevcut `.github/workflows/main.yml` dosyasına koyun. Dosya adınız farklıysa mevcut dosya adını koruyun.
3. `index.html`, `scanner.js`, `scanner-node.js` ve workflow dosyasını aynı GitHub deposunda tutun.
4. GitHub Pages sayfasını açıp taramayı başlatın.

## Korunan sinyal kuralları
- Saatlik EMA8'in EMA20'yi yukarı kesmesi ve TKE'nin sıfırın altından üstüne geçmesi aynı kapanmış mumda olmalıdır.
- Kesişimler son 3 kapanmış saatlik mum içinde aranır.
- `İŞLEM DEĞERLENDİRMESİ`: ana sinyal + 4S TAMAM.
- `ÖNCELİKLİ TAKİP`: güçlü aday + 4S TAMAM.
- Ana sinyal olup 4S teyidi tamamlanmayan sembol `TEYİT BEKLEYEN` grubundadır.
- 4S teyidi, saatlik mumlardan İstanbul saatine göre 10–14 ve 14–18 blokları halinde türetilir; gerçek 4 saatlik borsa verisi değildir.

## Sürüm 2.0 iyileştirmeleri
- Bütün pay evreni korunur; istekler kontrollü paralel gruplar halinde yapılır.
- OHLC tutarsızlıkları ve yinelenen zaman damgaları elenir.
- Son kapanmış mumun yaşı hesaplanır; 7 günden eski veri sinyal üretmeden hata olarak işaretlenir.
- Tarayıcıda tamamlanan raporlar IndexedDB ile aynı telefonda saklanır.
- Node raporuna tarama süresi eklenir.
- `report.json` Actions tarafından otomatik güncellenir.

## Önemli
Bu araç teknik ön elemedir; otomatik alım-satım yapmaz. Yahoo Finance verisi gecikmeli veya eksik olabilir. Paralel istek sayısı veri sağlayıcısının sınırlarına bağlıdır; hız ve hata oranı ilk çalıştırmalarda izlenmelidir. Tarama sonucu tek başına alım kararı değildir.
