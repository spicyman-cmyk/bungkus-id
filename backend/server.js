const express = require('express');
const cors = require('cors');
const sql = require('mssql');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

// Folder penyimpanan foto upload langsung dari Admin ke public/aset-new/uploads
const uploadDir = path.join(__dirname, '..', 'frontend', 'public', 'aset-new', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const cleanName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9-_]/g, '-');
    cb(null, `${Date.now()}-${cleanName}${ext}`);
  }
});
const upload = multer({ storage });

// Konfigurasi Koneksi Microsoft SQL Server (SSMS)
const dbConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER || 'localhost',
  port: Number(process.env.DB_PORT || 14330),
  database: process.env.DB_NAME || 'bungkus_db',
  options: {
    encrypt: true,
    trustServerCertificate: true
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  }
};

let poolPromise = sql.connect(dbConfig)
  .then(pool => {
    console.log('✅ Terhubung ke SQL Server (SPICYMAN\\SQLEXPRESS -> bungkus_db)');
    return pool;
  })
  .catch(err => {
    console.error('❌ Gagal konek ke SQL Server:', err.message);
  });

async function getPool() {
  const pool = await poolPromise;
  if (!pool) throw new Error('Koneksi SQL Server belum siap. Pastikan SQL Server Express berjalan & TCP/IP aktif.');
  return pool;
}

async function addLog(actor, aksi) {
  try {
    const pool = await getPool();
    await pool.request()
      .input('actor', sql.NVarChar, actor)
      .input('aksi', sql.NVarChar, aksi)
      .query('INSERT INTO ActivityLogs (actor, aksi) VALUES (@actor, @aksi)');
  } catch (e) {
    console.error('Log error:', e.message);
  }
}

// Release otomatis barang yang masa lock 24 jam-nya sudah habis
async function releaseExpiredLocks() {
  try {
    const pool = await getPool();
    await pool.request().query(`
      UPDATE Products
      SET status = 'Tersedia', locked_by_user_id = NULL, locked_price = NULL, locked_until = NULL
      WHERE status = 'Direservasi' AND locked_until IS NOT NULL AND locked_until < GETDATE()
    `);
  } catch (e) {}
}

// ==================== AUTH & PROFILE ====================
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const pool = await getPool();
    const result = await pool.request()
      .input('email', sql.NVarChar, email.trim())
      .input('password', sql.NVarChar, password)
      .query('SELECT id, nama, email, telepon, alamat, role FROM Users WHERE email = @email AND password = @password');

    if (result.recordset.length === 0) {
      return res.status(401).json({ message: 'Email atau kata sandi salah.' });
    }
    const user = result.recordset[0];
    await addLog(user.nama, `Login sebagai ${user.role}`);
    res.json({ user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { nama, email, password, telepon, alamat } = req.body;
    if (!nama || !email || !password) {
      return res.status(400).json({ message: 'Nama, email, dan kata sandi wajib diisi.' });
    }
    const pool = await getPool();
    const check = await pool.request()
      .input('email', sql.NVarChar, email.trim())
      .query('SELECT id FROM Users WHERE email = @email');
    if (check.recordset.length > 0) {
      return res.status(400).json({ message: 'Email sudah terdaftar. Silakan gunakan email lain.' });
    }

    const insert = await pool.request()
      .input('nama', sql.NVarChar, nama.trim())
      .input('email', sql.NVarChar, email.trim())
      .input('password', sql.NVarChar, password)
      .input('telepon', sql.NVarChar, telepon || '081200000000')
      .input('alamat', sql.NVarChar, alamat || 'Jakarta, Indonesia')
      .query(`
        INSERT INTO Users (nama, email, password, telepon, alamat, role)
        OUTPUT INSERTED.id, INSERTED.nama, INSERTED.email, INSERTED.telepon, INSERTED.alamat, INSERTED.role
        VALUES (@nama, @email, @password, @telepon, @alamat, 'pembeli')
      `);

    const newUser = insert.recordset[0];
    await addLog(newUser.nama, 'Mendaftarkan akun pembeli baru');
    res.status(201).json({ user: newUser });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.put('/api/users/:id', async (req, res) => {
  try {
    const { nama, telepon, alamat, password } = req.body;
    const pool = await getPool();
    if (password && password.trim() !== '') {
      await pool.request()
        .input('id', sql.Int, req.params.id)
        .input('nama', sql.NVarChar, nama)
        .input('telepon', sql.NVarChar, telepon)
        .input('alamat', sql.NVarChar, alamat)
        .input('password', sql.NVarChar, password)
        .query('UPDATE Users SET nama=@nama, telepon=@telepon, alamat=@alamat, password=@password WHERE id=@id');
    } else {
      await pool.request()
        .input('id', sql.Int, req.params.id)
        .input('nama', sql.NVarChar, nama)
        .input('telepon', sql.NVarChar, telepon)
        .input('alamat', sql.NVarChar, alamat)
        .query('UPDATE Users SET nama=@nama, telepon=@telepon, alamat=@alamat WHERE id=@id');
    }
    const updated = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT id, nama, email, telepon, alamat, role FROM Users WHERE id=@id');
    res.json({ user: updated.recordset[0] });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==================== PRODUCTS & UPLOAD ====================
app.get('/api/products', async (req, res) => {
  try {
    await releaseExpiredLocks();
    const pool = await getPool();
    const result = await pool.request().query('SELECT * FROM Products ORDER BY id DESC');
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Tambah produk baru (mendukung upload 1-3 file gambar sekaligus atau input path manual)
app.post('/api/products', upload.array('images', 3), async (req, res) => {
  try {
    const {
      kode, nama, kategori, sub_kategori, ukuran, harga,
      bisa_nego, harga_min_nego, skor_kondisi, deskripsi,
      image1_manual, image2_manual, image3_manual
    } = req.body;

    const files = req.files || [];
    const img1 = files[0] ? `/aset-new/uploads/${files[0].filename}` : (image1_manual || '/aset-new/baju/baju-boxy/baju-boxy.jpg');
    const img2 = files[1] ? `/aset-new/uploads/${files[1].filename}` : (image2_manual || img1);
    const img3 = files[2] ? `/aset-new/uploads/${files[2].filename}` : (image3_manual || img1);

    const pool = await getPool();
    const hargaNum = Number(harga) || 100000;
    const minNegoNum = Number(harga_min_nego) || Math.round(hargaNum * 0.8);
    const kodeProduk = kode && kode.trim() !== '' ? kode.trim() : `BKS-${Math.floor(1000 + Math.random() * 9000)}`;

    const result = await pool.request()
      .input('kode', sql.NVarChar, kodeProduk)
      .input('nama', sql.NVarChar, nama)
      .input('kategori', sql.NVarChar, kategori)
      .input('sub_kategori', sql.NVarChar, sub_kategori || kategori)
      .input('ukuran', sql.NVarChar, ukuran || 'All Size')
      .input('harga', sql.Int, hargaNum)
      .input('bisa_nego', sql.Bit, bisa_nego === 'true' || bisa_nego === true || bisa_nego === '1' ? 1 : 0)
      .input('harga_min_nego', sql.Int, minNegoNum)
      .input('skor_kondisi', sql.Decimal(3, 1), Number(skor_kondisi) || 9.0)
      .input('deskripsi', sql.NVarChar, deskripsi || 'Kurasi thrift kondisi terawat.')
      .input('image1', sql.NVarChar, img1)
      .input('image2', sql.NVarChar, img2)
      .input('image3', sql.NVarChar, img3)
      .query(`
        INSERT INTO Products (kode, nama, kategori, sub_kategori, ukuran, harga, bisa_nego, harga_min_nego, skor_kondisi, deskripsi, image1, image2, image3, status)
        OUTPUT INSERTED.*
        VALUES (@kode, @nama, @kategori, @sub_kategori, @ukuran, @harga, @bisa_nego, @harga_min_nego, @skor_kondisi, @deskripsi, @image1, @image2, @image3, 'Tersedia')
      `);

    await addLog('Admin', `Menambahkan produk baru: ${nama}`);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Edit produk (bisa sekalian upload gambar pengganti jika ada)
app.put('/api/products/:id', upload.array('images', 3), async (req, res) => {
  try {
    const pool = await getPool();
    const existing = await pool.request().input('id', sql.Int, req.params.id).query('SELECT * FROM Products WHERE id=@id');
    if (existing.recordset.length === 0) return res.status(404).json({ message: 'Produk tidak ditemukan' });
    const old = existing.recordset[0];

    const {
      nama, kategori, sub_kategori, ukuran, harga, bisa_nego,
      harga_min_nego, skor_kondisi, deskripsi, status,
      image1_manual, image2_manual, image3_manual
    } = req.body;

    const files = req.files || [];
    const img1 = files[0] ? `/aset-new/uploads/${files[0].filename}` : (image1_manual || old.image1);
    const img2 = files[1] ? `/aset-new/uploads/${files[1].filename}` : (image2_manual || old.image2);
    const img3 = files[2] ? `/aset-new/uploads/${files[2].filename}` : (image3_manual || old.image3);

    const newStatus = status || old.status;
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('nama', sql.NVarChar, nama || old.nama)
      .input('kategori', sql.NVarChar, kategori || old.kategori)
      .input('sub_kategori', sql.NVarChar, sub_kategori || old.sub_kategori)
      .input('ukuran', sql.NVarChar, ukuran || old.ukuran)
      .input('harga', sql.Int, Number(harga) || old.harga)
      .input('bisa_nego', sql.Bit, bisa_nego === 'true' || bisa_nego === true || bisa_nego === '1' ? 1 : 0)
      .input('harga_min_nego', sql.Int, Number(harga_min_nego) || old.harga_min_nego)
      .input('skor_kondisi', sql.Decimal(3, 1), Number(skor_kondisi) || old.skor_kondisi)
      .input('deskripsi', sql.NVarChar, deskripsi || old.deskripsi)
      .input('image1', sql.NVarChar, img1)
      .input('image2', sql.NVarChar, img2)
      .input('image3', sql.NVarChar, img3)
      .input('status', sql.NVarChar, newStatus)
      .query(`
        UPDATE Products SET
          nama=@nama, kategori=@kategori, sub_kategori=@sub_kategori, ukuran=@ukuran,
          harga=@harga, bisa_nego=@bisa_nego, harga_min_nego=@harga_min_nego,
          skor_kondisi=@skor_kondisi, deskripsi=@deskripsi,
          image1=@image1, image2=@image2, image3=@image3, status=@status,
          locked_by_user_id = CASE WHEN @status = 'Tersedia' THEN NULL ELSE locked_by_user_id END,
          locked_price = CASE WHEN @status = 'Tersedia' THEN NULL ELSE locked_price END,
          locked_until = CASE WHEN @status = 'Tersedia' THEN NULL ELSE locked_until END
        WHERE id=@id
      `);

    await addLog('Admin', `Memperbarui produk: ${nama || old.nama}`);
    res.json({ message: 'Produk diperbarui' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Duplikat / Re-stock Produk yang Terjual menjadi stok baru
app.post('/api/products/:id/duplicate', async (req, res) => {
  try {
    const pool = await getPool();
    const resProd = await pool.request().input('id', sql.Int, req.params.id).query('SELECT * FROM Products WHERE id=@id');
    if (resProd.recordset.length === 0) return res.status(404).json({ message: 'Produk tidak ditemukan' });
    const src = resProd.recordset[0];
    const newKode = `${src.kode}-R${Math.floor(10 + Math.random() * 89)}`;

    await pool.request()
      .input('kode', sql.NVarChar, newKode)
      .input('nama', sql.NVarChar, src.nama)
      .input('kategori', sql.NVarChar, src.kategori)
      .input('sub_kategori', sql.NVarChar, src.sub_kategori)
      .input('ukuran', sql.NVarChar, src.ukuran)
      .input('harga', sql.Int, src.harga)
      .input('bisa_nego', sql.Bit, src.bisa_nego ? 1 : 0)
      .input('harga_min_nego', sql.Int, src.harga_min_nego)
      .input('skor_kondisi', sql.Decimal(3, 1), src.skor_kondisi)
      .input('deskripsi', sql.NVarChar, src.deskripsi)
      .input('image1', sql.NVarChar, src.image1)
      .input('image2', sql.NVarChar, src.image2)
      .input('image3', sql.NVarChar, src.image3)
      .query(`
        INSERT INTO Products (kode, nama, kategori, sub_kategori, ukuran, harga, bisa_nego, harga_min_nego, skor_kondisi, deskripsi, image1, image2, image3, status)
        VALUES (@kode, @nama, @kategori, @sub_kategori, @ukuran, @harga, @bisa_nego, @harga_min_nego, @skor_kondisi, @deskripsi, @image1, @image2, @image3, 'Tersedia')
      `);

    await addLog('Admin', `Re-stock / duplikasi produk: ${src.nama} (${newKode})`);
    res.json({ message: 'Produk berhasil diduplikasi & tersedia di katalog' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const productId = parseInt(req.params.id, 10);
    if (isNaN(productId)) {
      return res.status(400).json({ message: 'ID produk tidak valid' });
    }

    const pool = await sql.connect(dbConfig);

    // 1. Hapus dari CartItems
    await pool.request().input('pid', sql.Int, productId)
      .query('DELETE FROM CartItems WHERE product_id = @pid');

    // 2. Hapus pesan & sesi negosiasi (cari kolom FK apapun yang mengarah ke Negotiations)
    const fkRes = await pool.request().query(`
      SELECT c.name AS col_name
      FROM sys.foreign_key_columns fkc
      JOIN sys.columns c ON fkc.parent_object_id = c.object_id AND fkc.parent_column_id = c.column_id
      WHERE OBJECT_NAME(fkc.parent_object_id) = 'NegotiationMessages'
        AND OBJECT_NAME(fkc.referenced_object_id) = 'Negotiations'
    `);
    if (fkRes.recordset.length > 0) {
      const col = fkRes.recordset[0].col_name;
      await pool.request().input('pid', sql.Int, productId)
        .query(`DELETE FROM NegotiationMessages WHERE [${col}] IN (SELECT id FROM Negotiations WHERE product_id = @pid)`);
    }
    await pool.request().input('pid', sql.Int, productId)
      .query('DELETE FROM Negotiations WHERE product_id = @pid');

    // 3. Putuskan relasi di TransactionItems agar riwayat transaksi tetap utuh
    await pool.request().input('pid', sql.Int, productId)
      .query('UPDATE TransactionItems SET product_id = NULL WHERE product_id = @pid');

    // 4. Hapus produk dari tabel Products
    await pool.request().input('pid', sql.Int, productId)
      .query('DELETE FROM Products WHERE id = @pid');

    res.json({ message: 'Produk berhasil dihapus dari inventaris.' });
  } catch (err) {
    console.error('Gagal hapus produk:', err);
    res.status(500).json({ message: 'Gagal menghapus produk: ' + err.message });
  }
});

// ==================== LIVE CHAT NEGOTIATION (PEMBELI <-> KASIR) ====================
app.get('/api/negotiations', async (req, res) => {
  try {
    const { role, userId } = req.query;
    const pool = await getPool();
    let query = `
      SELECT n.*, p.nama AS product_name, p.harga AS original_price, p.harga_min_nego, p.image1, p.status AS product_status, u.nama AS buyer_name
      FROM Negotiations n
      JOIN Products p ON n.product_id = p.id
      JOIN Users u ON n.buyer_id = u.id
    `;
    const request = pool.request();
    if (role === 'pembeli' && userId) {
      query += ' WHERE n.buyer_id = @userId';
      request.input('userId', sql.Int, Number(userId));
    }
    query += ' ORDER BY n.updated_at DESC';

    const negos = await request.query(query);
    const msgs = await pool.request().query('SELECT * FROM NegotiationMessages ORDER BY id ASC');

    const combined = negos.recordset.map(n => ({
      ...n,
      messages: msgs.recordset.filter(m => m.negotiation_id === n.id)
    }));

    res.json(combined);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Pembeli memulai nego atau mengirim balasan + counter-offer (baik Pembeli maupun Kasir)
app.post('/api/negotiations/message', async (req, res) => {
  try {
    const { negotiationId, productId, buyerId, senderRole, senderName, pesan, offerAmount } = req.body;
    const pool = await getPool();
    let negoId = negotiationId;

    if (!negoId) {
      // Cek apakah sudah ada room aktif untuk produk & pembeli ini
      const existing = await pool.request()
        .input('productId', sql.Int, productId)
        .input('buyerId', sql.Int, buyerId)
        .query("SELECT id FROM Negotiations WHERE product_id=@productId AND buyer_id=@buyerId AND status='Aktif'");

      if (existing.recordset.length > 0) {
        negoId = existing.recordset[0].id;
      } else {
        const created = await pool.request()
          .input('productId', sql.Int, productId)
          .input('buyerId', sql.Int, buyerId)
          .input('offer', sql.Int, Number(offerAmount))
          .query(`
            INSERT INTO Negotiations (product_id, buyer_id, status, latest_offer, last_offer_by, unread_for_kasir, unread_for_buyer)
            OUTPUT INSERTED.id
            VALUES (@productId, @buyerId, 'Aktif', @offer, 'pembeli', 1, 0)
          `);
        negoId = created.recordset[0].id;
      }
    }

    const offerVal = offerAmount ? Number(offerAmount) : null;
    await pool.request()
      .input('negoId', sql.Int, negoId)
      .input('senderRole', sql.NVarChar, senderRole)
      .input('senderName', sql.NVarChar, senderName)
      .input('pesan', sql.NVarChar, pesan)
      .input('offerAmount', sql.Int, offerVal)
      .query(`
        INSERT INTO NegotiationMessages (negotiation_id, sender_role, sender_name, pesan, offer_amount)
        VALUES (@negoId, @senderRole, @senderName, @pesan, @offerAmount)
      `);

    // Update status latest_offer & notifikasi unread
    if (offerVal) {
      await pool.request()
        .input('negoId', sql.Int, negoId)
        .input('offerVal', sql.Int, offerVal)
        .input('senderRole', sql.NVarChar, senderRole)
        .query(`
          UPDATE Negotiations SET
            latest_offer = @offerVal,
            last_offer_by = @senderRole,
            unread_for_kasir = CASE WHEN @senderRole = 'pembeli' THEN unread_for_kasir + 1 ELSE 0 END,
            unread_for_buyer = CASE WHEN @senderRole = 'kasir' THEN unread_for_buyer + 1 ELSE 0 END,
            updated_at = GETDATE()
          WHERE id = @negoId
        `);
    } else {
      await pool.request()
        .input('negoId', sql.Int, negoId)
        .input('senderRole', sql.NVarChar, senderRole)
        .query(`
          UPDATE Negotiations SET
            unread_for_kasir = CASE WHEN @senderRole = 'pembeli' THEN unread_for_kasir + 1 ELSE 0 END,
            unread_for_buyer = CASE WHEN @senderRole = 'kasir' THEN unread_for_buyer + 1 ELSE 0 END,
            updated_at = GETDATE()
          WHERE id = @negoId
        `);
    }

    res.json({ negotiationId: negoId, message: 'Pesan terkirim' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Tandai chat sudah dibaca
app.post('/api/negotiations/:id/read', async (req, res) => {
  try {
    const { role } = req.body;
    const pool = await getPool();
    const col = role === 'kasir' ? 'unread_for_kasir' : 'unread_for_buyer';
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query(`UPDATE Negotiations SET ${col} = 0 WHERE id = @id`);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DEAL atau CANCEL Tawar-Menawar
app.post('/api/negotiations/:id/decide', async (req, res) => {
  try {
    const { action, actorName, actorRole } = req.body; // action: 'deal' | 'cancel'
    const pool = await getPool();
    const negoRes = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('SELECT * FROM Negotiations WHERE id = @id');
    if (negoRes.recordset.length === 0) return res.status(404).json({ message: 'Room tidak ditemukan' });
    const nego = negoRes.recordset[0];

    if (action === 'deal') {
      // 1. Update status nego jadi Deal
      await pool.request()
        .input('id', sql.Int, nego.id)
        .query("UPDATE Negotiations SET status = 'Deal', unread_for_buyer = 1, unread_for_kasir = 0, updated_at = GETDATE() WHERE id = @id");

      // 2. Kunci barang untuk pembeli selama 24 jam dengan harga deal
      await pool.request()
        .input('productId', sql.Int, nego.product_id)
        .input('buyerId', sql.Int, nego.buyer_id)
        .input('dealPrice', sql.Int, nego.latest_offer)
        .query(`
          UPDATE Products SET
            status = 'Direservasi',
            locked_by_user_id = @buyerId,
            locked_price = @dealPrice,
            locked_until = DATEADD(HOUR, 24, GETDATE())
          WHERE id = @productId
        `);

      // 3. Otomatis masukkan ke keranjang pembeli dengan harga deal
      const existCart = await pool.request()
        .input('buyerId', sql.Int, nego.buyer_id)
        .input('productId', sql.Int, nego.product_id)
        .query('SELECT id FROM CartItems WHERE user_id=@buyerId AND product_id=@productId');

      if (existCart.recordset.length > 0) {
        await pool.request()
          .input('id', sql.Int, existCart.recordset[0].id)
          .input('dealPrice', sql.Int, nego.latest_offer)
          .query('UPDATE CartItems SET harga_deal = @dealPrice, is_from_nego = 1 WHERE id = @id');
      } else {
        await pool.request()
          .input('buyerId', sql.Int, nego.buyer_id)
          .input('productId', sql.Int, nego.product_id)
          .input('dealPrice', sql.Int, nego.latest_offer)
          .query('INSERT INTO CartItems (user_id, product_id, harga_deal, is_from_nego) VALUES (@buyerId, @productId, @dealPrice, 1)');
      }

      // 4. Catat pesan sistem di ruang chat
      await pool.request()
        .input('negoId', sql.Int, nego.id)
        .input('senderRole', sql.NVarChar, actorRole)
        .input('senderName', sql.NVarChar, actorName)
        .input('pesan', sql.NVarChar, `DEAL DISETUJUI di harga Rp ${nego.latest_offer.toLocaleString('id-ID')}! Barang dikunci 24 jam dan otomatis masuk keranjang pembeli.`)
        .input('offerAmount', sql.Int, nego.latest_offer)
        .query('INSERT INTO NegotiationMessages (negotiation_id, sender_role, sender_name, pesan, offer_amount) VALUES (@negoId, @senderRole, @senderName, @pesan, @offerAmount)');

      await addLog(actorName, `Deal negosiasi #${nego.id} sebesar Rp ${nego.latest_offer.toLocaleString('id-ID')}`);
      res.json({ message: 'Deal berhasil! Barang dikunci & masuk keranjang pembeli.' });
    } else {
      // CANCEL / TOLAK: Tutup chat dan pastikan barang tetap Tersedia
      await pool.request()
        .input('id', sql.Int, nego.id)
        .query("UPDATE Negotiations SET status = 'Ditolak', unread_for_buyer = 1, unread_for_kasir = 0, updated_at = GETDATE() WHERE id = @id");

      await pool.request()
        .input('productId', sql.Int, nego.product_id)
        .query(`
          UPDATE Products SET status = 'Tersedia', locked_by_user_id = NULL, locked_price = NULL, locked_until = NULL
          WHERE id = @productId AND status = 'Direservasi'
        `);

      await pool.request()
        .input('negoId', sql.Int, nego.id)
        .input('senderRole', sql.NVarChar, actorRole)
        .input('senderName', sql.NVarChar, actorName)
        .input('pesan', sql.NVarChar, `Tawaran dibatalkan / ditutup oleh ${actorName}. Barang kembali tersedia dengan harga normal.`)
        .query('INSERT INTO NegotiationMessages (negotiation_id, sender_role, sender_name, pesan, offer_amount) VALUES (@negoId, @senderRole, @senderName, @pesan, NULL)');

      await addLog(actorName, `Membatalkan negosiasi #${nego.id}`);
      res.json({ message: 'Negosiasi ditutup dan barang tetap tersedia.' });
    }
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==================== KERANJANG & CHECKOUT ====================
app.get('/api/cart/:userId', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('userId', sql.Int, req.params.userId)
      .query(`
        SELECT c.id AS cart_id, c.harga_deal, c.is_from_nego, p.*
        FROM CartItems c
        JOIN Products p ON c.product_id = p.id
        WHERE c.user_id = @userId
      `);
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/cart', async (req, res) => {
  try {
    const { userId, productId } = req.body;
    const pool = await getPool();
    const prodRes = await pool.request().input('id', sql.Int, productId).query('SELECT * FROM Products WHERE id=@id');
    if (prodRes.recordset.length === 0) return res.status(404).json({ message: 'Produk tidak ditemukan' });
    const prod = prodRes.recordset[0];

    if (prod.status === 'Terjual') return res.status(400).json({ message: 'Barang sudah terjual.' });
    if (prod.status === 'Direservasi' && prod.locked_by_user_id !== Number(userId)) {
      return res.status(400).json({ message: 'Barang sedang dikunci oleh pembeli lain yang sudah deal.' });
    }

    const exist = await pool.request()
      .input('userId', sql.Int, userId)
      .input('productId', sql.Int, productId)
      .query('SELECT id FROM CartItems WHERE user_id=@userId AND product_id=@productId');
    if (exist.recordset.length > 0) {
      return res.status(400).json({ message: 'Barang sudah ada di keranjangmu.' });
    }

    const hargaFinal = (prod.status === 'Direservasi' && prod.locked_by_user_id === Number(userId) && prod.locked_price)
      ? prod.locked_price
      : prod.harga;

    await pool.request()
      .input('userId', sql.Int, userId)
      .input('productId', sql.Int, productId)
      .input('hargaDeal', sql.Int, hargaFinal)
      .query('INSERT INTO CartItems (user_id, product_id, harga_deal, is_from_nego) VALUES (@userId, @productId, @hargaDeal, 0)');

    res.json({ message: 'Berhasil masuk keranjang' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.delete('/api/cart/:cartId', async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, req.params.cartId).query('DELETE FROM CartItems WHERE id=@id');
    res.json({ message: 'Dihapus dari keranjang' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/checkout', async (req, res) => {
  try {
    const { userId, namaPembeli, alamatKirim, metodeBayar } = req.body;
    const pool = await getPool();
    const cartRes = await pool.request()
      .input('userId', sql.Int, userId)
      .query(`
        SELECT c.id AS cart_id, c.harga_deal, p.id AS product_id, p.nama, p.kategori, p.image1
        FROM CartItems c
        JOIN Products p ON c.product_id = p.id
        WHERE c.user_id = @userId
      `);

    const items = cartRes.recordset;
    if (items.length === 0) return res.status(400).json({ message: 'Keranjang kosong.' });

    const totalBayar = items.reduce((sum, item) => sum + item.harga_deal, 0);
    const kodeTrx = `TRX-${Date.now().toString().slice(-6)}`;

    const trxInsert = await pool.request()
      .input('kode', sql.NVarChar, kodeTrx)
      .input('userId', sql.Int, userId)
      .input('nama', sql.NVarChar, namaPembeli)
      .input('alamat', sql.NVarChar, alamatKirim)
      .input('metode', sql.NVarChar, metodeBayar)
      .input('total', sql.Int, totalBayar)
      .query(`
        INSERT INTO Transactions (kode_transaksi, user_id, nama_pembeli, alamat_kirim, metode_bayar, total_bayar, status_bayar)
        OUTPUT INSERTED.*
        VALUES (@kode, @userId, @nama, @alamat, @metode, @total, 'Menunggu Verifikasi')
      `);

    const trx = trxInsert.recordset[0];

    for (const item of items) {
      await pool.request()
        .input('trxId', sql.Int, trx.id)
        .input('prodId', sql.Int, item.product_id)
        .input('nama', sql.NVarChar, item.nama)
        .input('kategori', sql.NVarChar, item.kategori)
        .input('harga', sql.Int, item.harga_deal)
        .input('img', sql.NVarChar, item.image1)
        .query('INSERT INTO TransactionItems (transaction_id, product_id, nama_produk, kategori, harga_final, image1) VALUES (@trxId, @prodId, @nama, @kategori, @harga, @img)');

      await pool.request()
        .input('prodId', sql.Int, item.product_id)
        .query("UPDATE Products SET status = 'Terjual', locked_by_user_id = NULL, locked_price = NULL, locked_until = NULL WHERE id = @prodId");
    }

    await pool.request().input('userId', sql.Int, userId).query('DELETE FROM CartItems WHERE user_id = @userId');
    await addLog(namaPembeli, `Checkout pesanan ${kodeTrx} senilai Rp ${totalBayar.toLocaleString('id-ID')}`);

    res.status(201).json(trx);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==================== TRANSACTIONS & REPORTS (KASIR & ADMIN) ====================
app.get('/api/transactions', async (req, res) => {
  try {
    const pool = await getPool();
    const trxs = await pool.request().query('SELECT * FROM Transactions ORDER BY id DESC');
    const items = await pool.request().query('SELECT * FROM TransactionItems');
    const combined = trxs.recordset.map(t => ({
      ...t,
      items: items.recordset.filter(i => i.transaction_id === t.id)
    }));
    res.json(combined);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.put('/api/transactions/:id/verify', async (req, res) => {
  try {
    const { status_bayar, kasirName } = req.body;
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('status', sql.NVarChar, status_bayar)
      .query('UPDATE Transactions SET status_bayar = @status WHERE id = @id');

    await addLog(kasirName || 'Kasir', `Mengubah status transaksi #${req.params.id} menjadi ${status_bayar}`);
    res.json({ message: 'Status transaksi diperbarui' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/admin/overview', async (req, res) => {
  try {
    const pool = await getPool();
    const users = await pool.request().query('SELECT id, nama, email, telepon, alamat, role, created_at FROM Users ORDER BY id DESC');
    const logs = await pool.request().query('SELECT TOP 25 * FROM ActivityLogs ORDER BY id DESC');
    res.json({ users: users.recordset, logs: logs.recordset });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server Bungkus.id berjalan di http://localhost:${PORT}`);
});