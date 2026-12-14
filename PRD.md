# Product Requirements Document (PRD)
**Nama Sistem:** Smart Lighting Bandar Lampung (Sistem Informasi Geospasial Inventarisasi & Ticketing Pemeliharaan PJU)  
**Versi Dokumen:** 1.0 (MVP – Fase 1 *Quick-Win*)  
**Instansi Pengelola:** Dinas Perhubungan (Dishub) Kota Bandar Lampung  
**Dimensi Smart City:** Smart Governance (Utama), didukung Smart Living dan Smart Environment  

---

## 1. Ringkasan Eksekutif & Tujuan Produk

### 1.1 Latar Belakang Masalah
Pengelolaan Penerangan Jalan Umum (PJU) di Kota Bandar Lampung menghadapi tingkat kerusakan sekitar 30% (~7.500 unit) dari total 25.000 titik lampu yang tersebar di 20 kecamatan, dengan *backlog* perbaikan mencapai sekitar 5.000 unit. Akar persoalannya terletak pada tata kelola reaktif (*break-and-fix*), ketiadaan basis data inventarisasi tiang ber-ID unik berbasis geospasial, serta saluran pengaduan konvensional yang tidak memiliki nomor tiket maupun target waktu penyelesaian (*Service Level Agreement* / SLA).

### 1.2 Tujuan & Indikator Keberhasilan (KPI)
Produk ini dirancang untuk mentransformasi tata kelola pemeliharaan PJU ke arah **Smart Governance** dengan target terukur berikut:
* **Kecepatan Respon Perbaikan (MTTR):** Maksimal 2x24 jam (48 jam) sejak tiket laporan diverifikasi oleh operator piket Dishub.
* **Efisiensi Triase Laporan:** Menekan duplikasi tiket hingga >90% melalui penyaringan radius spasial otomatis pada titik tiang yang sama.
* **Akuntabilitas Aset & Logistik:** Digitalisasi profil seluruh tiang PJU di 20 kecamatan beserta keterlacakan pemakaian suku cadang gudang secara *real-time*.

---

## 2. Definisi Aktor & Matriks Hak Akses

Sistem ini melibatkan **4 aktor utama** yang terbagi ke dalam **1 peran publik tanpa login** (untuk menghilangkan hambatan pelaporan warga) dan **3 peran terautentikasi** berbasis *Role-Based Access Control* (RBAC).

| No | Nama Aktor | Kode Peran | Mekanisme Akses | Perangkat Utama | Tanggung Jawab Utama |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Masyarakat / Pengguna Jalan** | `PUBLIC_REPORTER` | Tanpa Login (Akses Bebas) | Browser Mobile / Desktop | Melaporkan kerusakan PJU secara instan dan memantau progres perbaikan secara transparan. |
| 2 | **Admin Operasional & Operator Piket Dishub** | `DISHUB_ADMIN` | Login RBAC | Web Dashboard Desktop | Mengelola data master aset tiang, memverifikasi aduan, mendisposisikan regu teknisi, mengawasi SLA, dan mengelola stok suku cadang. |
| 3 | **Regu Teknisi Lapangan** | `FIELD_TECHNICIAN` | Login RBAC | Mobile PWA (Smartphone) | Menerima surat perintah kerja, navigasi ke titik tiang, validasi GPS di lokasi, mengeksekusi perbaikan, dan mengunggah bukti selesai. |
| 4 | **Pimpinan Eksekutif & Mitra Lintas Instansi** *(Wali Kota, Bappeda, PT PLN UP3 Tanjung Karang)* | `EXECUTIVE_PARTNER` | Login RBAC *(Read-Only & Eskalasi)* | Web Dashboard Desktop | Memantau analitik disparitas penerangan 20 kecamatan dan menindaklanjuti eskalasi gangguan jaringan listrik PLN. |

---

## 3. Spesifikasi Fitur per Aktor (Functional Requirements)

### 3.1 Aktor 1: Masyarakat / Pengguna Jalan (`PUBLIC_REPORTER`)

| ID Fitur | Nama Fitur | Deskripsi Fungsional & Aturan Bisnis |
| :--- | :--- | :--- |
| `FR-PUB-01` | **Peta Transparansi Status PJU** | Menampilkan sebaran titik tiang PJU di seluruh Kota Bandar Lampung dengan indikator warna status: **Hijau** (Normal), **Merah** (Rusak/Dilaporkan), **Kuning** (Dalam Perbaikan), dan **Oranye** (Eskalasi Gangguan PLN). |
| `FR-PUB-02` | **Pelaporan Instan *Zero-Friction*** | Formulir laporan tanpa wajib membuat akun. Mendukung dua metode penentuan titik: memindai stiker QR Code pada tiang (`?pole=BDL-XXX-XXXX`) atau penguncian koordinat GPS otomatis (*auto-pinning*) di sekitar lokasi pelapor. |
| `FR-PUB-03` | **Validasi Kamera Langsung (*Live Capture*)** | Mengakses kamera ponsel langsung melalui peramban untuk mengambil foto bukti kerusakan terkini. Sistem memblokir unggahan dari galeri untuk mencegah foto lama atau manipulasi lokasi. |
| `FR-PUB-04` | **Kategorisasi Tingkat Bahaya** | Pelapor memilih jenis gangguan: *Lampu Padam Total*, *Lampu Berkedip/Redup*, *Tiang Miring/Roboh*, atau *Kabel Listrik Menjuntai* (dua kategori terakhir otomatis ditandai sebagai kondisi darurat). |
| `FR-PUB-05` | **Pelacakan Tiket & Notifikasi WhatsApp** | Menghasilkan nomor tiket unik (`TKT-2026-XXXX`) setelah laporan terkirim. Warga dapat melacak linimasa status di halaman publik dan menerima pembaruan status otomatis melalui pesan WhatsApp. |

### 3.2 Aktor 2: Admin Operasional & Operator Piket Dishub (`DISHUB_ADMIN`)

| ID Fitur | Nama Fitur | Deskripsi Fungsional & Aturan Bisnis |
| :--- | :--- | :--- |
| `FR-ADM-01` | **Manajemen Inventaris Aset Geospasial** | Pengelolaan basis data master tiang PJU dengan standar kode unik `BDL-[KodeKecamatan]-[NomorUrut]`, titik koordinat presisi, jenis lampu (LED/konvensional), daya (Watt), tinggi tiang, dan riwayat pemeliharaan. |
| `FR-ADM-02` | **Generator Stiker QR Code Massal** | Fitur ekspor label stiker QR Code siap cetak (format PDF) per kecamatan yang tertaut langsung ke URL pelaporan spesifik masing-masing tiang. |
| `FR-ADM-03` | **Mesin Anti-Duplikasi & *Auto-Priority Scoring*** | Menjalankan validasi radius spasial 15 meter (`ST_DWithin`) saat laporan masuk. Sistem juga menghitung skor urgensi otomatis berdasarkan hierarki jalan (arteri/protokol seperti By-pass Soekarno Hatta lebih diprioritaskan daripada jalan lingkungan), tingkat bahaya fisik, dan jumlah laporan warga pada titik yang sama. |
| `FR-ADM-04` | **Papan Disposisi & Pemantauan SLA** | Antarmuka penugasan tiket ke regu teknisi lapangan yang dilengkapi *countdown timer* batas waktu maksimal 48 jam (2x24 jam) serta peringatan dini (*warning alert*) apabila tiket belum selesai pada jam ke-36. |
| `FR-ADM-05` | **Manajemen Logistik Suku Cadang** | Pencatatan saldo stok gudang (bohlam LED, kontaktor, MCB, kabel jaringan) yang otomatis berkurang saat teknisi menutup tiket, disertai notifikasi batas stok minimum (*low-stock alert*). |

### 3.3 Aktor 3: Regu Teknisi Lapangan (`FIELD_TECHNICIAN`)

| ID Fitur | Nama Fitur | Deskripsi Fungsional & Aturan Bisnis |
| :--- | :--- | :--- |
| `FR-TEK-01` | **Daftar Tugas Terurut Prioritas** | Menampilkan daftar surat perintah kerja aktif untuk regu terkait yang diurutkan otomatis berdasarkan skor urgensi tertinggi dan jarak terdekat dari lokasi regu saat ini. |
| `FR-TEK-02` | **Navigasi Lokasi Satu Klik** | Tombol *deep link* yang membuka aplikasi Google Maps atau Waze langsung menuju titik koordinat tiang yang bermasalah. |
| `FR-TEK-03` | **Validasi Kehadiran (*Geofencing Check-In*)** | Tombol **Mulai Perbaikan** hanya dapat ditekan jika jarak koordinat GPS ponsel teknisi berada dalam radius maksimal 40 meter dari titik tiang (`ST_Distance`), mencegah manipulasi laporan dari jarak jauh. |
| `FR-TEK-04` | **Log Penyelesaian & Bukti *After-Photo*** | Formulir penutupan pekerjaan yang mewajibkan unggahan foto kondisi lampu menyala setelah perbaikan (*after*) serta pemilihan komponen suku cadang yang diganti dari daftar inventaris gudang. |
| `FR-TEK-05` | **Mode *Offline-First Queue* (PWA)** | Menyimpan draf laporan penyelesaian ke penyimpanan lokal peramban (*IndexedDB*) saat teknisi bekerja di area pinggiran kota dengan sinyal lemah, lalu melakukan sinkronisasi otomatis begitu koneksi internet pulih. |

### 3.4 Aktor 4: Pimpinan Eksekutif & Mitra Lintas Instansi (`EXECUTIVE_PARTNER`)

| ID Fitur | Nama Fitur | Deskripsi Fungsional & Aturan Bisnis |
| :--- | :--- | :--- |
| `FR-EKS-01` | **Dashboard Analitik Disparitas Kecamatan** | Visualisasi perbandingan rasio lampu menyala vs. padam di seluruh 20 kecamatan menggunakan agregasi poligon spasial (`ST_Contains`) untuk memetakan ketimpangan penerangan jalan. |
| `FR-EKS-02` | **Modul Eskalasi Gangguan Jaringan PLN** | Menampilkan daftar tiket yang sumber kerusakannya teridentifikasi berasal dari jaringan tegangan rendah atau gardu **PT PLN (Persero) UP3 Tanjung Karang**. Selama status ini aktif, timer SLA internal Dishub dijeda secara objektif hingga pasokan listrik pulih. |
| `FR-EKS-03` | **Ekspor Laporan Kinerja & Efisiensi** | Fitur unduh laporan periodik (PDF/Excel) berisi rekapitulasi kepatuhan SLA, tingkat penyelesaian *backlog*, serta estimasi penghematan daya dari transisi lampu LED. |

---

## 4. Alur Kerja Sistem (*End-to-End Workflow*)

### 4.1 Alur Utama (*Happy Path*: Pelaporan Warga hingga Selesai)
1. **Inisiasi Laporan oleh Warga:** Warga menemukan lampu PJU padam, memindai QR Code pada tiang atau membuka portal web, lalu menekan tombol **Lapor Kerusakan**. Sistem mengunci koordinat GPS perangkat.
2. **Validasi Spasial & Penerbitan Tiket:** Warga mengambil foto bukti langsung via kamera, memilih kategori kerusakan, dan memasukkan nomor WhatsApp. Server Next.js memvalidasi radius 15 meter di PostGIS; jika belum ada tiket aktif, sistem menerbitkan nomor tiket (`TKT-2026-XXXX`), menghitung skor prioritas jalan, dan mengubah warna pin tiang di peta publik menjadi **Merah**.
3. **Verifikasi & Disposisi Admin:** Operator piket Dishub memeriksa validitas foto pada *Command Center*, lalu menugaskan tiket ke salah satu regu teknisi lapangan. Detik tiket didisposisikan, *countdown timer* SLA 48 jam mulai berjalan.
4. **Mobilisasi & *Geofencing Check-In* Teknisi:** Regu teknisi membuka PWA di ponsel, menavigasi rute ke lokasi tiang, dan menekan **Mulai Perbaikan** setelah sistem memverifikasi posisi GPS teknisi berada dalam radius ≤ 40 meter dari tiang. Status pin berubah menjadi **Kuning**.
5. **Eksekusi Perbaikan & Pemotongan Stok:** Teknisi memperbaiki instalasi/lampu, mengunggah foto kondisi sesudah perbaikan (*after*), dan mencatat suku cadang yang terpakai. Sistem otomatis mengurangi saldo stok di tabel logistik gudang.
6. **Penutupan Tiket & Umpan Balik Publik:** Sistem menutup tiket (`RESOLVED`), menghentikan timer SLA, mengembalikan warna pin tiang di peta publik menjadi **Hijau**, dan mengirimkan notifikasi WhatsApp berisi foto bukti perbaikan kepada pelapor.

### 4.2 Alur Cabang & Pengecualian (*Exception Flows*)
* **Skenario Duplikasi Aduan:** Jika warga B melaporkan titik lampu yang sudah dilaporkan warga A dalam radius ≤ 15 meter dan statusnya masih terbuka, sistem tidak membuat tiket baru. Laporan warga B digabungkan sebagai *upvote* yang menaikkan skor prioritas tiket yang sudah ada, serta menampilkan nomor tiket aktif tersebut agar warga B tetap bisa ikut memantau.
* **Skenario Gangguan Jaringan PLN:** Jika saat pengecekan lapangan teknisi menemukan bahwa fisik lampu PJU normal namun pasokan daya dari jaringan distribusi/trafo **PT PLN (Persero) UP3 Tanjung Karang** padam, teknisi/admin mengubah status menjadi `ESCALATED_PLN`. Timer SLA Dishub otomatis dijeda (*paused*), pin berubah menjadi **Oranye**, dan tiket masuk ke daftar koordinasi mitra PLN.
* **Skenario Laporan Tidak Valid / Spam:** Jika foto yang diunggah tidak relevan atau fiktif, admin mengubah status menjadi `REJECTED` disertai catatan alasan penolakan yang tercatat di sistem.

### 4.3 Matriks Siklus Hidup Tiket (*Ticket State Machine*)

| Status Tiket | Aktor Pemicu | Warna Pin Peta Publik | Status Timer SLA |
| :--- | :--- | :--- | :--- |
| `PENDING` | Warga (Submit Form) | Merah Berkedip | Belum Berjalan (Menunggu Verifikasi) |
| `VERIFIED` | Admin Dishub | Merah Solid | **Berjalan** (Target Maksimal 48 Jam) |
| `IN_PROGRESS` | Regu Teknisi (*Check-In* GPS) | Kuning | **Berjalan** |
| `ESCALATED_PLN` | Admin / Teknisi | Oranye | **Dijeda (*Paused*)** |
| `RESOLVED` | Regu Teknisi (Upload *After-Photo*) | Hijau | **Berhenti** (Tercatat pada Metrik Kinerja) |
| `REJECTED` | Admin Dishub | Kembali ke Status Awal | Dibatalkan |

---

## 5. Arsitektur & Rekomendasi Tech Stack (Next.js Fullstack)

Sistem dibangun dengan pendekatan **Fullstack Monolith Modern berbasis Next.js** untuk menjaga keseragaman tipe data (*end-to-end type safety*), mempercepat siklus pengembangan, serta menyederhanakan proses *deployment*.

### 5.1 Rincian Komponen Teknologi

| Layer / Komponen | Teknologi Pilihan | Justifikasi Teknis & Kesesuaian Kasus |
| :--- | :--- | :--- |
| **Core Framework** | **Next.js (App Router) + TypeScript** | Menggunakan *React Server Components* (RSC) untuk mempercepat muat awal dashboard analitik, serta *Server Actions* untuk memproses pengajuan tiket warga dan laporan teknisi tanpa boilerplate REST API manual. |
| **Styling & UI** | **Tailwind CSS + shadcn/ui** | Membangun antarmuka *mobile-first* yang ringan dan responsif di peramban ponsel warga maupun layar desktop *Command Center* Dishub. |
| **Web-GIS & Peta Interaktif** | **MapLibre GL JS (`react-map-gl`)** | Mendukung rendering akselerasi GPU (WebGL) dan fitur *native marker clustering*, sehingga sanggup merender 25.000 titik lampu di Bandar Lampung secara mulus tanpa membebani memori ponsel. Dimuat dengan `next/dynamic` (`ssr: false`). |
| **Database & Spasial** | **PostgreSQL + Ekstensi PostGIS** *(Hosted via Supabase / Neon)* | Menyediakan fungsi geospasial tingkat lanjut seperti `ST_DWithin` (deteksi duplikasi laporan dalam radius 15 meter), `ST_Distance` (validasi *geofencing* teknisi 40 meter), dan `ST_Contains` (agregasi otomatis per poligon 20 kecamatan). |
| **ORM & Query Builder** | **Prisma ORM / Drizzle ORM** | Menangani operasi CRUD standar dengan tipe data aman, dikombinasikan dengan *raw SQL query* untuk eksekusi fungsi geometri PostGIS. |
| **Autentikasi & Otorisasi** | **Auth.js (NextAuth v5) / Better Auth** | Mengamankan rute `/admin` dan `/teknisi` menggunakan `middleware.ts` berbasis peran (RBAC), sementara rute publik tetap terbuka tanpa login. |
| **PWA & Offline Sync** | **Next.js `manifest.ts` + Serwist / IndexedDB** | Memungkinkan aplikasi di-install langsung ke *home screen* HP teknisi dan menyimpan draf bukti kerja saat bertugas di titik sinyal lemah. |
| **Object Storage Media** | **Cloudflare R2 / Supabase Storage** | Menyimpan ribuan foto bukti kerusakan *before-after* menggunakan mekanisme *Presigned URL* agar unggahan foto langsung menuju *storage* tanpa membebani memori server Next.js. |
| **Notifikasi Eksternal** | **WhatsApp Gateway API** *(Fonnte / Wablas)* | Mengirimkan nomor tiket otomatis dan notifikasi status perbaikan secara *real-time* ke nomor WhatsApp pelapor. |

### 5.2 Struktur Direktori Proyek (`src/`)

```text
src/
├── app/
│   ├── (public)/                  # Portal publik tanpa login
│   │   ├── page.tsx               # Peta transparansi PJU & tombol lapor cepat
│   │   ├── lapor/page.tsx         # Form aduan (mendukung query ?pole=BDL-XXX dari QR)
│   │   └── lacak/[code]/page.tsx  # Halaman linimasa progres tiket warga
│   ├── (dashboard)/               # Area terproteksi middleware auth
│   │   ├── admin/
│   │   │   ├── page.tsx           # Command Center, heatmap kerusakan, & pantauan SLA
│   │   │   ├── aset/page.tsx      # Manajemen inventaris tiang PJU & cetak stiker QR
│   │   │   └── disposisi/page.tsx # Penugasan tiket ke regu teknisi & manajemen stok
│   │   └── teknisi/
│   │       ├── page.tsx           # Daftar tugas lapangan aktif & tombol navigasi Maps
│   │       └── tugas/[id]/page.tsx# Validasi check-in GPS & upload foto after
│   ├── api/
│   │   ├── poles/geojson/route.ts # Endpoint GeoJSON teroptimasi (cached) untuk 25.000 titik
│   │   └── webhooks/wa/route.ts   # Integrasi notifikasi status tiket ke WhatsApp pelapor
│   └── manifest.ts                # Konfigurasi Progressive Web App (PWA)
├── server/
│   ├── actions/                   # Server Actions (createReport, assignTeam, closeTicket)
│   └── queries/                   # Query PostGIS (deduplikasi radius & agregasi kecamatan)
└── components/
    ├── map/                       # Komponen MapLibre GL JS + Marker Clustering
    └── ui/                        # Komponen antarmuka (Tailwind CSS + shadcn/ui)
```

---

## 6. Kebutuhan Non-Fungsional (Non-Functional Requirements)

* **Performa Rendering Peta:** Endpoint `/api/poles/geojson` menggunakan mekanisme *Next.js Data Cache* yang hanya di-invalidasi (`revalidateTag`) saat terjadi perubahan status lampu, dipadukan dengan *marker clustering* pada MapLibre GL JS agar tampilan tetap berjalan di ≥ 60 FPS pada perangkat seluler kelas menengah.
* **Optimasi Media & Bandwidth:** Foto bukti kerusakan dari kamera ponsel dikompresi secara otomatis di sisi klien (*client-side canvas compression*) hingga ukuran maksimal 300 KB sebelum diunggah ke *Object Storage* agar tetap cepat terkirim di jaringan seluler 3G/4G.
* **Keamanan & Privasi Data:** Nomor WhatsApp pelapor dienkripsi dan disamarkan (*masking*, contoh: `0812-XXXX-8910`) pada tampilan pelacakan publik untuk mematuhi perlindungan data pribadi.