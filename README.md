# Bungkus.id — Sistem Informasi Thrifting Pakaian Online (Click-and-Collect)

**Bungkus.id** adalah aplikasi sistem informasi berbasis web untuk penjualan pakaian thrift satuan (*one-of-one*) dengan model layanan **Click-and-Collect** (pesan dan reservasi secara daring, bayar dan ambil langsung di toko fisik). Proyek ini disusun sebagai Tugas Proyek Akhir Mata Kuliah **Rekayasa Perangkat Lunak Multimedia**, Program Studi Teknik Multimedia Desain, Jurusan Teknik Informatika dan Komputer, **Politeknik Negeri Jakarta (2026)**[cite: 3, 4].

---

## Tim Pengembang (Kelas TMD 3C)

| Peran | Nama Mahasiswa | NIM |
| :--- | :--- | :--- |
| **Ketua Kelompok** | Unggul Cahaya Aura Arasy | 2507431068 |
| **Anggota 1** | Muhammad Alif Rakasya | 2507431025 |
| **Anggota 2** | Karina Chika Wulandari | 2507431020 |
| **Anggota 3** | Ayko Praysila Zai | 2507431059 |

**Dosen Pengampu:** Muhammad Abdul Hadi, S.Si., M.T.I.[cite: 3, 4]

---

## Fitur Utama Sistem

* **Autentikasi Multi-Peran (Role-Based Access):** Pengalihan ruang kerja otomatis untuk **Pembeli**, **Kasir**, dan **Admin**[cite: 3, 4].
* **Katalog & Transparansi Kondisi Barang:** Pencarian *real-time*, filter kategori & sub-kategori, penanda status *Bisa Nego* / *Harga Pas*, galeri 3 sudut foto dengan fitur *zoom* layar penuh, nilai *Condition Score*, dan catatan kondisi/cacat fisik.
* **Reservasi Otomatis 1×24 Jam:** Barang yang masuk keranjang otomatis terkunci (`stok = 0`) selama 24 jam untuk mencegah transaksi ganda, dan otomatis kembali tersedia jika batas waktu habis[cite: 4].
* **Ruang Tawar-Menawar (Negosiasi) 2 Arah:** Obrolan negosiasi langsung antara Pembeli dan Kasir dengan aturan tombol **DEAL simetris** (hanya pihak penerima tawaran terakhir yang dapat menyetujui kesepakatan)[cite: 4].
* **Checkout & Verifikasi Click-and-Collect:** Penerbitan kode transaksi dan kode pengambilan unik untuk diverifikasi pelunasan serta serah-terima barangnya oleh Kasir di toko[cite: 4].
* **Manajemen Inventaris & Laporan Admin:** Tambah, ubah, *restock*, dan hapus produk beserta unggah hingga 3 foto produk, pengelolaan peran pengguna, log aktivitas, serta ringkasan omzet penjualan[cite: 4].

---

## Teknologi yang Digunakan

* **Frontend:** React.js, CSS3 Custom Properties (*Warm Woody Boutique Theme*)[cite: 4]
* **Backend:** Node.js, Express.js, CORS, Multer (unggahan gambar)[cite: 4]
* **Basis Data:** Microsoft SQL Server Express (`bungkus_db`) menggunakan pustaka `mssql`[cite: 4]

---

## Struktur Repositori

```text
bungkus.id/
├── database/
│   └── bungkus_db.sql      # Skrip SQL pembuatan database, tabel, relasi FK, dan data awal
├── backend/
│   ├── uploads/            # Direktori penyimpanan foto produk yang diunggah Admin
│   ├── server.js           # RESTful API & koneksi database SQL Server
│   └── package.json
├── frontend/
│   ├── public/             # Aset statis & ilustrasi logo-bungkus.png
│   ├── src/                # Komponen React (App.js, App.css)
│   └── package.json
└── README.md
