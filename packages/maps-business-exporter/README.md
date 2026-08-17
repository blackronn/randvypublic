# Google Maps İşletme Excel Aktarıcı

Google Maps'te `maltepe berber`, `maltepe tırnakçı` gibi bir arama yapar; Chromium'da görüntülenen işletmeleri kaydırarak toplar ve Excel dosyasına aktarır.

Toplanan başlıca alanlar:

- işletme adı, kategori, adres ve telefon
- puan, yorum sayısı, durum ve çalışma saatleri
- web sitesi ve Google Maps bağlantısı
- web sitesinde doğrulanabilen Instagram bağlantısı
- web sitesinde doğrulanabilen randevu platformu ve randevu bağlantısı
- koordinatlar ve toplanma tarihi

## Kurulum

Proje kök klasöründe:

```bash
pnpm install
pnpm --filter @appointly/maps-business-exporter install:chromium
```

## Kullanım

```bash
pnpm maps:export -- "maltepe berber"
```

Belirli bir dosyaya yazmak için:

```bash
pnpm maps:export -- "maltepe tırnakçı" --max 80 --output ./maltepe-tirnakcilar.xlsx
```

Chromium'u görünmeden çalıştırmak için `--headless`, işletme web sitelerini taramamak için `--no-website-scan` kullanın. Tüm seçenekler:

```bash
pnpm maps:export -- --help
```

Varsayılan çıktılar `packages/maps-business-exporter/outputs/` klasörüne kaydedilir.

## Bilmeniz gereken sınırlar

- Araç yalnızca Google Maps'in o anda Chromium'da gösterdiği sonuçları aktarır. Google'ın tüm veri tabanını veya gösterilmeyen sonuçları garanti etmez.
- Google Maps arayüzü zamanla değiştiğinde seçicilerin güncellenmesi gerekebilir.
- CAPTCHA/olağan dışı trafik ekranı algılanırsa araç durur ve bu kontrolü aşmaya çalışmaz.
- Instagram ve randevu platformu yalnızca işletmenin herkese açık web sitesinde gerçek bir bağlantı bulunduğunda yazılır; tahmin edilmez.
- İşletme verilerini kullanırken Google'ın koşullarına ve yürürlükteki veri/iletişim kurallarına uymak size aittir. Özellikle izinsiz toplu pazarlama yapmayın.
