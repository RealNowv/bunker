<div align="center">
  <img src="public/icon-192.png" alt="Bunker Logo" width="96" height="96" />
  <h1>Bunker</h1>
  <p><strong>Arkadaş grupları ve oyuncular için yeni nesil sesli sohbet, ekran paylaşımı, müzik botu ve ortak oyun platformu.</strong></p>

  <p>
    <a href="https://bunker.cloud.run"><strong>Canlı Uygulama (bunker.cloud.run)</strong></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
    <img src="https://img.shields.io/badge/WebRTC-Opus_48kHz-EF4444?style=flat-square&logo=webrtc&logoColor=white" alt="WebRTC" />
    <img src="https://img.shields.io/badge/Supabase-Postgres_%26_Realtime-3ECF8E?style=flat-square&logo=supabase&logoColor=black" alt="Supabase" />
    <img src="https://img.shields.io/badge/Electron-Windows_Desktop-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
    <img src="https://img.shields.io/badge/Android-Native_APK-3DDC84?style=flat-square&logo=android&logoColor=black" alt="Android" />
  </p>
</div>

---

## Bunker Nedir?

**Bunker**, arkadaş gruplarının ve oyuncuların tek bir çatı altında buluşması için geliştirilmiş; **hızlı, reklamsız, tamamen kontrol edilebilir** bir sesli/yazılı sohbet ve eğlence uygulamasıdır. Web tarayıcısı, Windows masaüstü uygulaması (`.exe`), Android uygulaması (`.apk`) ve iOS/iPadOS PWA üzerinden her cihazda kesintisiz çalışır.

## Neyi Amaçlar?

- **Yüksek Kaliteli ve Kesintisiz İletişim:** Ücretli abonelik veya yapay kalite sınırları olmadan 48 kHz Opus ses kalitesi ve 1080p/1440p 60–120 FPS ekran paylaşımı sunmak.
- **Bağlantı Sorunlarını Ortadan Kaldırmak:** CGNAT / Simetrik NAT arkasında kalan kullanıcılar arasında P2P bağlantı kurulamadığında otomatik devreye giren **WebSocket ses köprüsü** sayesinde herkesin birbirini duymasını sağlamak.
- **Oyun Odaklı Deneyim:** Masaüstü uygulamasında oynanan oyunu otomatik algılamak, profilde gerçek oyun kapak fotoğrafını göstermek ve oyun içindeyken sol üstte hafif, tıklama geçiren bir ses overlay'i sunmak.
- **Sadece Sohbet Değil, Birlikte Vakit Geçirme:** Sohbetten çıkmadan **Çiz & Bil** oynamak, **Bunker DJ** ile birlikte müzik dinlemek, kanal içinde canlı oylamalı etkinlikler düzenlemek ve ortak video izlemek.
- **Tam Yetki ve Gizlilik:** Oda sahiplerinin ve yöneticilerin roller, özel kanallar, rozetler ve moderasyon üzerinde tam kontrol sahibi olmasını sağlamak.

---

## Öne Çıkan Özellikler

### Sesli Sohbet ve Yayın
- **48 kHz Opus + Web Audio DSP:** Yüksek/alçak geçiren filtre, yayın EQ, dinamik kompresör, uyarlanabilir gürültü kapısı ve kişi bazlı %0–200 ses ayarı.
- **Otomatik CGNAT Ses Köprüsü:** İki kullanıcı arasında doğrudan WebRTC ICE bağlantısı kurulamazsa 5 saniye içinde otomatik 16 kHz WebSocket ses köprüsüne geçer; P2P bağlandığında normale döner.
- **Yüksek Kaliteli Ekran & Kamera Paylaşımı:** Masaüstünde 720p/1080p/1440p ve 30/60/120 FPS desteği; mobil tarayıcılarda ve Android uygulamasında (native `MediaProjection`) ekran paylaşımı.
- **Ses Efektleri:** Telsiz ses paketleri ve özel bildirim sesi.

### Yazılı Sohbet ve Topluluk
- **Anlık Mesajlaşma:** 0 ms iyimser (optimistic) mesaj gönderimi, yanıtlama, düzenleme, sabitleme, emoji reaksiyonları, görsel/dosya paylaşımı ve yazıyor göstergesi.
- **Arkadaşlık & Özel Mesajlar (DM):** Arkadaş ekleme, çevrimiçi durum takibi ve birebir mesajlaşma.
- **Rol Tabanlı Kanal İzinleri:** Özel metin/ses kanalları, rol bazlı görme ve yazma/bağlanma yetkileri; gizli ses kanalına çekilen kullanıcılar kanalda bulunduğu sürece kanalı görür, çıkınca gizlenir.
- **Canlı Etkinlik Oylamaları:** Sohbet üstünde sabitlenen, kimin hangi seçeneğe oy verdiğini avatar ve isimle anlık gösteren oylama kartları.
- **Zengin Profiller & Rozetler:** Özel banner, biyografi, tema seçenekleri, yönetici paneli ve kazanılabilir rozetler.

### Bunker DJ Müzik Botu
- Üye listesinin altında yer alan **✓ BOT** rozetli özel bot profili.
- Metin kanallarından `!play`, `!skip`, `!pause`, `!devam`, `!stop`, `!loop` komutlarıyla kontrol ve sohbet içi bot yanıtları.

### Oyunlar ve Ortak İzle
- **Çiz & Bil (Gartic Klasik):** 3 sütunlu oyun düzeni, tam ekran tuval, 1.566 kelimelik tekrarsız deste ve anlık skor tablosu.
- **Ortak İzle & Mini Oyunlar:** Ses kanalındaki arkadaşlarla eş zamanlı video izleme ve hızlı mini oyunlar.

### Çoklu Platform Desteği
- **Web:** Modern tarayıcılarda kurulum gerektirmeden çalışır.
- **Windows Masaüstü (`desktop/`):** Electron tabanlı taşınabilir `.exe`, oyun içi ses overlay'i (`Ctrl+Shift+O`), canlı oyun algılama, sistem tepsisi (tray) desteği ve **yerleşik otomatik güncelleyici**.
- **Android (`android/`):** Telefon ve tablet uyumlu, mikrofon/kamera/Bluetooth izinleri ve native `MediaProjection` ekran paylaşımı içeren hafif `.apk`.
- **iOS / iPadOS (PWA):** Safari üzerinden "Ana Ekrana Ekle" ile tam ekran, safe-area uyumlu mobil/tablet deneyimi.

---

## Proje Yapısı

```text
bunker/
├── src/                    # React + Vite ön yüz (sohbet, WebRTC, oyunlar, bileşenler)
│   ├── components/         # VoiceStage, ChannelEventCard, UserProfilePopout, MiniGames, Modals...
│   ├── webrtc.js           # WebRTC Mesh, Opus/DSP ses motoru ve WS ses köprüsü
│   ├── soundboard.js       # Telsiz ve bildirim ses motoru
│   └── App.jsx             # Ana uygulama akışı
├── server.js               # Express + WebSocket sunucusu (sinyalizasyon, oyunlar, Bunker DJ, API)
├── public/                 # PWA manifest, ikonlar ve ses dosyaları (sfx/)
├── desktop/                # Windows Electron masaüstü uygulaması ve oyun içi overlay
├── android/                # Native Android WebView + MediaProjection APK projesi
└── supabase/               # PostgreSQL tablo şemaları ve RLS politikaları
```

---

## Yerel Kurulum ve Çalıştırma

### Gereksinimler
- Node.js 22+
- Bir [Supabase](https://supabase.com/) projesi (şema dosyaları `supabase/` klasöründedir)

### Geliştirme Ortamı

```bash
# Bağımlılıkları yükle
npm install

# Ön yüzü geliştirme modunda başlat (Vite)
npm run dev

# Sunucuyu başlat (Express + WebSocket)
node server.js
```

### Üretim Derlemesi

```bash
npm run build
node server.js
```

### Masaüstü (Windows `.exe`) ve Android (`.apk`) Derleme

```bash
# Windows taşınabilir .exe (desktop/dist/)
cd desktop && npm install && npm run build:win

# Android imzalı .apk (android/dist/)
bash android/build-apk.sh
```

---

## Teknoloji Yığını

- **Ön Yüz:** React, Vite, Lucide Icons, WebRTC API, Web Audio API
- **Arka Yüz:** Node.js, Express, `ws` (WebSocket)
- **Veritabanı & Gerçek Zamanlı Senkronizasyon:** Supabase (PostgreSQL, Auth, Realtime, Storage)
- **Dağıtım:** Google Cloud Run
- **İstemciler:** Electron (Windows), Android SDK WebView + MediaProjection (Android), PWA (iOS/iPadOS/Web)
