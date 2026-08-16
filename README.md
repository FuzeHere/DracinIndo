# DracinIndo v1.4.0

Aplikasi streaming Drama Pendek (Short Drama), Mini-Series, dan Anime Subtitle Indonesia modern & responsif tanpa iklan.

DracinIndo v1.4.0 hadir dengan arsitektur web modern berbasis **React 18**, **Vite**, **Tailwind & Custom Glassmorphism CSS**, serta didukung oleh **Node.js Express Backend Proxy** dengan multi-provider aggregation (Sansekai API, NunoDrama, NartoDrama).

---

## Fitur Utama

- **Multi-Provider Drama Agregator**:
  - **DramaBox** & **DramaBox (Dub Indo)** (Sulih suara bahasa Indonesia)
  - **PineDrama** (Koleksi trending & for you)
  - **DramaNova** & **GoodShort** (Streaming HD dengan auto-decrypt m3u8)
  - **MeloLo** (Ultra-fast dengan integrasi Sansekai)
  - **MicroDrama**, **SodaReels**, **ReelShort**, **ShortMax**, **WeTV**, **NunoDrama**, **NetShort**, **FreeReels**, **AnimeX**, dan **NartoDrama**
- **Navigasi Kategori Interaktif**:
  - Horizontal drag-to-scroll dengan dukungan mouse drag & touch swipe
  - Tombol navigasi panah kiri-kanan dengan indikator gradien fading
- **Pencarian Cepat & Cerdas**:
  - Pencarian lintas provider dengan pembersihan otomatis format judul
  - Tampilan *Empty State* interaktif dengan tombol rekomendasi pencarian lintas provider
- **Video Player Canggih**:
  - Dukungan streaming HLS (`.m3u8`) & direct MP4
  - Pengatur kualitas video (Auto / 720p / 1080p), kecepatan putar (0.5x - 2x), mode teater & fullscreen
  - Kontrol navigasi episode sebelumnya / berikutnya serta bookmark & riwayat otomatis
- **In-Memory Cache & Anti Rate-Limit**:
  - Mengurangi beban request dan mencegah error HTTP 429 pada upstream API
- **Hot-Reloading & Fail-Safe Resiliency**:
  - Backend `node --watch` untuk pembaruan instan
  - Fallback upstream otomatis saat salah satu server penyedia mengalami gangguan

---

## Panduan Instalasi & Menjalankan Aplikasi

### 1. Prasyarat
- **Node.js**: Versi 18+ (direkomendasikan Node.js 20 atau 22+)
- **NPM**: Sudah terpasang bersama Node.js

### 2. Instalasi Dependensi
Buka terminal di direktori proyek dan jalankan:
```bash
npm install
```

### 3. Menjalankan Aplikasi (Development Mode)
Jalankan perintah berikut:
```bash
npm run dev
```
Atau cukup klik dua kali file **`dracinindo.bat`** di Windows.

Aplikasi akan otomatis berjalan di:
- **Frontend**: [http://localhost:3000](http://localhost:3000)
- **Backend API**: [http://localhost:3001](http://localhost:3001)

### 4. Membangun Bundle Produksi
Untuk mengompilasi frontend menjadi berkas statis siap rilis:
```bash
npm run build
```
Hasil build akan berada di direktori `dist/`.

---

## 🚀 Panduan Deploy ke Vercel

Proyek ini telah dikonfigurasi secara penuh agar mendukung **Vercel Serverless Functions** & **Single Page Application (SPA)**:

1. Push repositori ini ke GitHub / GitLab / Bitbucket.
2. Buka dashboard [Vercel](https://vercel.com) dan klik **Add New Project** -> **Import Git Repository**.
3. Vercel akan otomatis mendeteksi konfigurasi:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Klik tombol **Deploy**.
5. Selesai! Web streaming DracinIndo beserta seluruh API endpoint proxy telah live dan dapat diakses publik.

---

## Struktur Proyek

```
DracinIndo-v0.1/
├── src/
│   ├── components/
│   │   ├── DramaCard.jsx         # Komponen kartu drama & badge provider
│   │   ├── GenrePills.jsx        # Bar filter kategori dengan drag-to-scroll
│   │   ├── Header.jsx           # Navigasi & bilah pencarian responsif
│   │   ├── HeroBanner.jsx       # Spotlight drama unggulan & trailer
│   │   ├── ProviderSelector.jsx # Selektor provider dengan panah navigasi
│   │   └── VideoPlayerModal.jsx # Pemutar video HLS/MP4 & daftar episode
│   ├── App.jsx                  # Main view, state bookmark & riwayat
│   ├── index.css                # Desain sistem & styling glassmorphism
│   └── main.jsx                 # Entry point React
├── server.js                    # Multi-provider Express proxy & in-memory cache
├── dracinindo.bat               # Launcher cepat untuk Windows
├── package.json                 # Konfigurasi dependensi & scripts
└── vite.config.js               # Konfigurasi proxy Vite ke Express
```

---

## Catatan Rilis v1.4.0
- Integrasi provider baru dari **Sansekai API** (`dramabox_dubindo`, `pinedrama`, `dramanova`, `goodshort`).
- Perbaikan isu timeout pada provider MeloLo & DramaBox dengan fallback otomatis.
- Penambahan kontrol scroll drag & arrow buttons pada bilah kategori & genre.
- Penambahan tampilan Empty State interaktif saat pencarian tidak ditemukan.
- Pembersihan file temporary dan pembaruan arsitektur backend ke `node --watch`.

---

## Lisensi & Atribusi
- Dibuat untuk tujuan edukasi dan hiburan personal.
- Menggunakan konten publik dari penyedia katalog drama terkait.
