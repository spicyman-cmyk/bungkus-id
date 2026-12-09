-- =========================================================================
-- SKRIP INISIALISASI DATABASE BUNGKUS.ID (MICROSOFT SQL SERVER)
-- Jalankan seluruh skrip ini di SQL Server Management Studio (SSMS)
-- =========================================================================

IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = N'bungkus_db')
BEGIN
    CREATE DATABASE bungkus_db;
END
GO

USE bungkus_db;
GO

-- Hapus tabel lama jika ada (urutan anak ke induk agar aman dari FK)
IF OBJECT_ID('dbo.ActivityLogs', 'U') IS NOT NULL DROP TABLE dbo.ActivityLogs;
IF OBJECT_ID('dbo.TransactionItems', 'U') IS NOT NULL DROP TABLE dbo.TransactionItems;
IF OBJECT_ID('dbo.Transactions', 'U') IS NOT NULL DROP TABLE dbo.Transactions;
IF OBJECT_ID('dbo.NegotiationMessages', 'U') IS NOT NULL DROP TABLE dbo.NegotiationMessages;
IF OBJECT_ID('dbo.Negotiations', 'U') IS NOT NULL DROP TABLE dbo.Negotiations;
IF OBJECT_ID('dbo.CartItems', 'U') IS NOT NULL DROP TABLE dbo.CartItems;
IF OBJECT_ID('dbo.Products', 'U') IS NOT NULL DROP TABLE dbo.Products;
IF OBJECT_ID('dbo.Users', 'U') IS NOT NULL DROP TABLE dbo.Users;
GO

-- 1. Tabel Users
CREATE TABLE Users (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nama NVARCHAR(100) NOT NULL,
    email NVARCHAR(120) NOT NULL UNIQUE,
    password NVARCHAR(255) NOT NULL,
    role NVARCHAR(30) NOT NULL DEFAULT 'pembeli',
    status NVARCHAR(30) NOT NULL DEFAULT 'Aktif',
    created_at DATETIME DEFAULT GETDATE()
);

-- 2. Tabel Products
CREATE TABLE Products (
    id INT IDENTITY(1,1) PRIMARY KEY,
    kode NVARCHAR(50) NOT NULL,
    nama NVARCHAR(150) NOT NULL,
    kategori NVARCHAR(80) NOT NULL,
    sub_kategori NVARCHAR(80) NULL,
    ukuran NVARCHAR(30) NULL,
    harga INT NOT NULL,
    stok INT NOT NULL DEFAULT 1,
    is_nego BIT NOT NULL DEFAULT 1,
    min_nego INT NULL,
    condition_score INT NOT NULL DEFAULT 90,
    deskripsi NVARCHAR(MAX) NULL,
    catatan_cacat NVARCHAR(MAX) NULL,
    image1 NVARCHAR(MAX) NULL,
    image2 NVARCHAR(MAX) NULL,
    image3 NVARCHAR(MAX) NULL,
    created_at DATETIME DEFAULT GETDATE()
);

-- 3. Tabel CartItems (Reservasi 1x24 Jam)
CREATE TABLE CartItems (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_email NVARCHAR(120) NOT NULL,
    product_id INT NOT NULL FOREIGN KEY REFERENCES Products(id) ON DELETE CASCADE,
    nego_price INT NOT NULL,
    reserved_until DATETIME NOT NULL
);

-- 4. Tabel Negotiations
CREATE TABLE Negotiations (
    id INT IDENTITY(1,1) PRIMARY KEY,
    product_id INT NOT NULL FOREIGN KEY REFERENCES Products(id) ON DELETE CASCADE,
    buyer_email NVARCHAR(120) NOT NULL,
    original_price INT NOT NULL,
    latest_offer INT NOT NULL,
    last_offer_by NVARCHAR(30) NOT NULL,
    status NVARCHAR(30) NOT NULL DEFAULT 'Aktif',
    unread_for_kasir BIT DEFAULT 1,
    unread_for_buyer BIT DEFAULT 0,
    created_at DATETIME DEFAULT GETDATE()
);

-- 5. Tabel NegotiationMessages
CREATE TABLE NegotiationMessages (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nego_id INT NOT NULL FOREIGN KEY REFERENCES Negotiations(id) ON DELETE CASCADE,
    sender_role NVARCHAR(30) NOT NULL,
    sender_name NVARCHAR(100) NOT NULL,
    message NVARCHAR(MAX) NOT NULL,
    offer_price INT NULL,
    created_at DATETIME DEFAULT GETDATE()
);

-- 6. Tabel Transactions
CREATE TABLE Transactions (
    id INT IDENTITY(1,1) PRIMARY KEY,
    trx_code NVARCHAR(50) NOT NULL UNIQUE,
    pickup_code NVARCHAR(30) NOT NULL UNIQUE,
    buyer_email NVARCHAR(120) NOT NULL,
    total_amount INT NOT NULL,
    payment_status NVARCHAR(50) NOT NULL DEFAULT 'Menunggu Pembayaran di Toko',
    pickup_status NVARCHAR(50) NOT NULL DEFAULT 'Menunggu Diambil',
    created_at DATETIME DEFAULT GETDATE()
);

-- 7. Tabel TransactionItems (product_id boleh NULL agar aman saat produk dihapus Admin)
CREATE TABLE TransactionItems (
    id INT IDENTITY(1,1) PRIMARY KEY,
    transaction_id INT NOT NULL FOREIGN KEY REFERENCES Transactions(id) ON DELETE CASCADE,
    product_id INT NULL FOREIGN KEY REFERENCES Products(id) ON DELETE SET NULL,
    product_name NVARCHAR(150) NOT NULL,
    price INT NOT NULL
);

-- 8. Tabel ActivityLogs
CREATE TABLE ActivityLogs (
    id INT IDENTITY(1,1) PRIMARY KEY,
    actor_email NVARCHAR(120) NOT NULL,
    role NVARCHAR(30) NOT NULL,
    action NVARCHAR(80) NOT NULL,
    detail NVARCHAR(MAX) NULL,
    created_at DATETIME DEFAULT GETDATE()
);
GO

-- =========================================================================
-- SEED DATA (AKUN DEMO; GANTI EMAIL DAN PASSWORD SEBELUM DIGUNAKAN)
-- =========================================================================
INSERT INTO Users (nama, email, password, role, status) VALUES
('Admin Bungkus', 'admin@example.com', 'REPLACE_WITH_A_UNIQUE_PASSWORD', 'admin', 'Aktif'),
('Kasir Utama', 'cashier@example.com', 'REPLACE_WITH_A_UNIQUE_PASSWORD', 'kasir', 'Aktif'),
('Pembeli Demo', 'buyer@example.com', 'REPLACE_WITH_A_UNIQUE_PASSWORD', 'pembeli', 'Aktif');

INSERT INTO Products (kode, nama, kategori, sub_kategori, ukuran, harga, stok, is_nego, min_nego, condition_score, deskripsi, catatan_cacat, image1, image2, image3) VALUES
('BKS-JK01', 'Vintage Workwear Canvas Jacket', 'Jaket & Outerwear', 'Work Jacket', 'L', 285000, 1, 1, 230000, 94,
 'Jaket workwear bahan kanvas tebal warna cokelat kayu dengan kerah korduroi klasik.',
 'Fading alami tipis di bagian ujung lengan, tidak ada sobek.',
 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600',
 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600',
 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600'),

('BKS-BJ02', 'Boxy Heavyweight Graphic Tee 90s', 'Baju', 'Kaos', 'XL', 135000, 1, 1, 105000, 90,
 'Kaos katun kombed tebal potongan boxy dengan sablon plastisol vintage.',
 'Retak halus pada sablon depan khas pemakaian.',
 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=600',
 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=600',
 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=600'),

('BKS-CL03', 'Carpentry Double-Knee Denim Pants', 'Celana', 'Jeans', '32', 240000, 1, 0, 240000, 96,
 'Celana denim potongan lurus dengan panel double-knee kokoh.',
 'Kondisi sangat mulus, kancing dan ritsleting asli berfungsi normal.',
 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600',
 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600',
 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600'),

('BKS-AK04', 'Sabuk Tajem Studded Punk Belt', 'Aksesoris', 'Sabuk', '110 cm', 115000, 1, 1, 90000, 92,
 'Sabuk kulit sintetis tebal dengan aksen piramida metalik.',
 'Goresan pemakaian wajar pada kepala gesper.',
 'https://images.unsplash.com/photo-1624222247344-550fb60583dc?w=600',
 'https://images.unsplash.com/photo-1624222247344-550fb60583dc?w=600',
 'https://images.unsplash.com/photo-1624222247344-550fb60583dc?w=600');
GO