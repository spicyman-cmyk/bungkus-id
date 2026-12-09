import React, { useState, useEffect, useCallback } from 'react';
import './App.css';

const API = 'http://localhost:5000/api';
const formatRp = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

function App() {
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authForm, setAuthForm] = useState({ nama: '', email: '', password: '', telepon: '', alamat: '' });
  const [authError, setAuthError] = useState('');

  // Data utama dari SQL Server
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [negotiations, setNegotiations] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [adminOverview, setAdminOverview] = useState({ users: [], logs: [] });

  // Navigasi halaman
  const [page, setPage] = useState('katalog');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [zoomPhoto, setZoomPhoto] = useState(null);

  // Filter Katalog
  const [catFilter, setCatFilter] = useState('Semua');
  const [subFilter, setSubFilter] = useState('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  // Form Nego Awal di Halaman Detail
  const [negoOffer, setNegoOffer] = useState('');
  const [negoMsg, setNegoMsg] = useState('');

  // Active Chat Room
  const [activeNegoId, setActiveNegoId] = useState(null);
  const [chatText, setChatText] = useState('');
  const [chatOffer, setChatOffer] = useState('');

  // Checkout Form
  const [checkoutForm, setCheckoutForm] = useState({ alamat: '', metode: 'QRIS / Transfer Bank' });

  // Profile Form
  const [profileForm, setProfileForm] = useState({ nama: '', telepon: '', alamat: '', password: '' });

  // Admin Product Modal / Form
  const [editingId, setEditingId] = useState(null);
  const [prodForm, setProdForm] = useState({
    kode: '', nama: '', kategori: 'Jaket & Outerwear', sub_kategori: 'Outerwear Workwear',
    ukuran: 'L', harga: '', bisa_nego: true, harga_min_nego: '', skor_kondisi: '9.0',
    deskripsi: '', image1_manual: '', image2_manual: '', image3_manual: '', status: 'Tersedia'
  });
  const [uploadFiles, setUploadFiles] = useState([]);

  const fetchAllData = useCallback(async (currentUser) => {
    try {
      const pRes = await fetch(`${API}/products`);
      if (pRes.ok) {
        const pData = await pRes.json();
        setProducts(Array.isArray(pData) ? pData : []);
      }

      if (!currentUser) return;

      const nRes = await fetch(`${API}/negotiations?role=${currentUser.role}&userId=${currentUser.id}`);
      if (nRes.ok) setNegotiations(await nRes.json());

      if (currentUser.role === 'pembeli') {
        const cRes = await fetch(`${API}/cart/${currentUser.id}`);
        if (cRes.ok) setCart(await cRes.json());
      }

      if (currentUser.role === 'kasir' || currentUser.role === 'admin') {
        const tRes = await fetch(`${API}/transactions`);
        if (tRes.ok) setTransactions(await tRes.json());
      }

      if (currentUser.role === 'admin') {
        const aRes = await fetch(`${API}/admin/overview`);
        if (aRes.ok) setAdminOverview(await aRes.json());
      }
    } catch (err) {
      console.error('Fetch error:', err);
    }
  }, []);

  useEffect(() => {
    fetchAllData(user);
    if (!user) return;
    const timer = setInterval(() => fetchAllData(user), 4000);
    return () => clearInterval(timer);
  }, [user, fetchAllData]);

  // ==================== AUTH HANDLERS ====================
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
    try {
      const res = await fetch(`${API}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();
      if (!res.ok) return setAuthError(data.message || 'Gagal memproses autentikasi.');

      setUser(data.user);
      setProfileForm({ nama: data.user.nama, telepon: data.user.telepon || '', alamat: data.user.alamat || '', password: '' });
      setCheckoutForm({ alamat: data.user.alamat || 'Jakarta, Indonesia', metode: 'QRIS / Transfer Bank' });
      setPage(data.user.role === 'admin' ? 'admin-inv' : data.user.role === 'kasir' ? 'kasir-trx' : 'katalog');
    } catch (err) {
      setAuthError('Tidak dapat terhubung ke server backend (port 5000).');
    }
  };

  // ==================== BUYER ACTIONS ====================
  const openProductDetail = (item) => {
    setSelectedProduct(item);
    setActivePhotoIdx(0);
    setNegoOffer(Math.round(item.harga * 0.85));
    setNegoMsg('Halo kak, apakah item ini masih bisa nego di harga tersebut?');
    setPage('detail');
  };

  const handleAddToCart = async (product) => {
    const res = await fetch(`${API}/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, productId: product.id })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message);
    alert('Barang ditambahkan ke keranjang!');
    fetchAllData(user);
  };

  const handleStartNegotiation = async (e) => {
    e.preventDefault();
    if (!negoOffer || Number(negoOffer) <= 0) return alert('Masukkan nominal tawaran.');
    const res = await fetch(`${API}/negotiations/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: selectedProduct.id,
        buyerId: user.id,
        senderRole: 'pembeli',
        senderName: user.nama,
        pesan: negoMsg || `Menawar di harga ${formatRp(negoOffer)}`,
        offerAmount: Number(negoOffer)
      })
    });
    const data = await res.json();
    if (res.ok) {
      setActiveNegoId(data.negotiationId);
      setPage('nego');
      fetchAllData(user);
    }
  };

  const handleSendChatReply = async (e) => {
    e.preventDefault();
    if (!activeNegoId) return;
    if (!chatText.trim() && !chatOffer) return;
    await fetch(`${API}/negotiations/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        negotiationId: activeNegoId,
        senderRole: user.role,
        senderName: user.nama,
        pesan: chatText.trim() || `Mengajukan harga tawar baru: ${formatRp(chatOffer)}`,
        offerAmount: chatOffer ? Number(chatOffer) : null
      })
    });
    setChatText('');
    setChatOffer('');
    fetchAllData(user);
  };

  const handleDecideNego = async (negoId, action) => {
    const confirmText = action === 'deal'
      ? 'Setujui DEAL di harga tawaran terakhir? Barang akan terkunci dan masuk keranjang pembeli.'
      : 'Tolak / Batalkan negosiasi ini? Ruang chat akan ditutup dan barang tetap tersedia.';
    if (!window.confirm(confirmText)) return;

    const res = await fetch(`${API}/negotiations/${negoId}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, actorName: user.nama, actorRole: user.role })
    });
    const data = await res.json();
    alert(data.message);
    fetchAllData(user);
  };

  const handleSelectNegoRoom = async (nego) => {
    setActiveNegoId(nego.id);
    await fetch(`${API}/negotiations/${nego.id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: user.role })
    });
    fetchAllData(user);
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        namaPembeli: user.nama,
        alamatKirim: checkoutForm.alamat,
        metodeBayar: checkoutForm.metode
      })
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message);
    alert(`Checkout berhasil! Kode Transaksi: ${data.kode_transaksi}`);
    fetchAllData(user);
    setPage('katalog');
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileForm)
    });
    const data = await res.json();
    if (res.ok) {
      setUser(data.user);
      alert('Profil berhasil diperbarui di SQL Server!');
    }
  };

  // ==================== ADMIN ACTIONS ====================
  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(prodForm).forEach(([k, v]) => fd.append(k, v));
    for (let i = 0; i < uploadFiles.length; i++) {
      fd.append('images', uploadFiles[i]);
    }

    const url = editingId ? `${API}/products/${editingId}` : `${API}/products`;
    const method = editingId ? 'PUT' : 'POST';
    const res = await fetch(url, { method, body: fd });
    if (res.ok) {
      alert(editingId ? 'Produk berhasil diperbarui!' : 'Produk baru berhasil ditambahkan ke SQL Server!');
      setEditingId(null);
      setUploadFiles([]);
      setProdForm({
        kode: '', nama: '', kategori: 'Jaket & Outerwear', sub_kategori: 'Outerwear Workwear',
        ukuran: 'L', harga: '', bisa_nego: true, harga_min_nego: '', skor_kondisi: '9.0',
        deskripsi: '', image1_manual: '', image2_manual: '', image3_manual: '', status: 'Tersedia'
      });
      fetchAllData(user);
    }
  };

  const handleDuplicateProduct = async (id) => {
    const res = await fetch(`${API}/products/${id}/duplicate`, { method: 'POST' });
    const data = await res.json();
    alert(data.message);
    fetchAllData(user);
  };

  const handleDeleteProduct = async (productOrId) => {
  const targetId = typeof productOrId === 'object' ? productOrId.id : productOrId;
  if (!window.confirm('Yakin ingin menghapus item ini dari inventaris?')) return;

  try {
    const res = await fetch(`http://localhost:5000/api/products/${targetId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.message || 'Gagal menghapus produk');
      return;
    }
    alert(data.message || 'Produk berhasil dihapus');
    fetchProducts();
  } catch (err) {
    alert('Terjadi kesalahan koneksi ke server.');
  }
};

  // ==================== VIEW: LOGIN & REGISTER ====================
  if (!user) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="login-left">
            <div>
              <div className="brand-mark" style={{ color: '#FFFDF9' }}>bungkus.id</div>
              <h1 className="login-headline">Curated Thrift &amp; Street Archive.</h1>
              <p className="login-sub">
                Platform kurasi pakaian preloved pilihan dengan sistem tawar-menawar langsung bersama kasir dan reservasi aman.
              </p>
              <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                <img
                  src="/logo-bungkus.png"
                  alt="Ilustrasi Bungkus.id"
                  style={{ width: '210px', height: '210px', maxWidth: '210px', maxHeight: '210px', objectFit: 'contain' }}
                />
              </div>
            </div>
            <div style={{ fontSize: '12.5px', color: '#F7EBDD', marginTop: '20px', fontWeight: 600 }}>
              Curated 1-of-1 Thrift Store • Jakarta
            </div>
          </div>

          <div className="login-right">
            <div className="auth-tabs">
              <button
                type="button"
                className={`auth-tab ${authMode === 'login' ? 'active' : ''}`}
                onClick={() => { setAuthMode('login'); setAuthError(''); }}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                className={`auth-tab ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => { setAuthMode('register'); setAuthError(''); }}
              >
                Daftar Pembeli
              </button>
            </div>

            {authError && (
              <div style={{ background: '#FFF1EE', color: '#B42318', border: '1.5px solid #B42318', padding: '10px 14px', borderRadius: '12px', marginBottom: '14px', fontSize: '13px', fontWeight: 700 }}>
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit}>
              {authMode === 'register' && (
                <div className="form-group">
                  <label className="form-label">Nama Lengkap</label>
                  <input
                    className="input-field"
                    required
                    placeholder="Contoh: Raka Pratama"
                    value={authForm.nama}
                    onChange={(e) => setAuthForm({ ...authForm, nama: e.target.value })}
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Alamat Email</label>
                <input
                  type="email"
                  className="input-field"
                  required
                  placeholder="nama@email.com"
                  value={authForm.email}
                  onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Kata Sandi</label>
                <input
                  type="password"
                  className="input-field"
                  required
                  placeholder="••••••••"
                  value={authForm.password}
                  onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                />
              </div>

              {authMode === 'register' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Nomor WhatsApp / Telepon</label>
                    <input
                      className="input-field"
                      placeholder="0812xxxxxxxx"
                      value={authForm.telepon}
                      onChange={(e) => setAuthForm({ ...authForm, telepon: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Alamat Pengiriman</label>
                    <input
                      className="input-field"
                      placeholder="Kota & Alamat Lengkap"
                      value={authForm.alamat}
                      onChange={(e) => setAuthForm({ ...authForm, alamat: e.target.value })}
                    />
                  </div>
                </>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '8px', padding: '13px' }}>
                {authMode === 'login' ? 'Masuk ke Bungkus.id' : 'Buat Akun & Langsung Masuk'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Hitung badge notifikasi nego
  const unreadNegoCount = negotiations.reduce((sum, n) => {
    return sum + (user.role === 'kasir' ? n.unread_for_kasir : n.unread_for_buyer);
  }, 0);

  const activeNego = negotiations.find(n => n.id === activeNegoId) || negotiations[0] || null;

  // Filter produk katalog
  const filteredProducts = (Array.isArray(products) ? products : []).filter(p => {
    const namaProduk = (p.nama || p.name || '').toLowerCase();
    const kategoriProduk = (p.kategori || p.category || '').toLowerCase();
    const subKategori = (p.sub_kategori || '').toLowerCase();
    const keyword = searchQuery.toLowerCase();

    const matchCat = catFilter === 'Semua' || (p.kategori || p.category) === catFilter;
    const matchSub = subFilter === 'Semua' || subKategori.includes(subFilter.toLowerCase());
    const matchSearch = namaProduk.includes(keyword) || kategoriProduk.includes(keyword);
    return matchCat && matchSub && matchSearch;
  });

  return (
    <div>
      {/* LIGHTBOX ZOOM MODAL */}
      {zoomPhoto && (
        <div className="zoom-overlay" onClick={() => setZoomPhoto(null)}>
          <img src={zoomPhoto} alt="Zoom Resolusi Penuh" />
          <button className="btn btn-outline" style={{ marginTop: '16px' }} onClick={() => setZoomPhoto(null)}>
            Tutup Zoom ✕
          </button>
        </div>
      )}

      {/* NAVBAR */}
      <header className="top-nav">
        <div className="nav-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span
              className="brand-mark"
              style={{ cursor: 'pointer', color: '#23170F' }}
              onClick={() => setPage(user.role === 'pembeli' ? 'katalog' : page)}
            >
              bungkus.id
            </span>
            <span className="badge-pill badge-fixed" style={{ textTransform: 'uppercase' }}>{user.role}</span>
          </div>

          <nav className="nav-links">
            {user.role === 'pembeli' && (
              <>
                <button className={`nav-pill ${page === 'katalog' || page === 'detail' ? 'active' : ''}`} onClick={() => setPage('katalog')}>
                  Katalog
                </button>
                <button className={`nav-pill ${page === 'nego' ? 'active' : ''}`} onClick={() => setPage('nego')}>
                  Chat Nego {unreadNegoCount > 0 && <span className="notif-badge">{unreadNegoCount}</span>}
                </button>
                <button className={`nav-pill ${page === 'keranjang' ? 'active' : ''}`} onClick={() => setPage('keranjang')}>
                  Keranjang ({cart.length})
                </button>
                <button className={`nav-pill ${page === 'profil' ? 'active' : ''}`} onClick={() => setPage('profil')}>
                  Profil Akun
                </button>
              </>
            )}

            {user.role === 'kasir' && (
              <>
                <button className={`nav-pill ${page === 'kasir-trx' ? 'active' : ''}`} onClick={() => setPage('kasir-trx')}>
                  Transaksi Masuk ({transactions.length})
                </button>
                <button className={`nav-pill ${page === 'nego' ? 'active' : ''}`} onClick={() => setPage('nego')}>
                  Inbox Tawar-Menawar {unreadNegoCount > 0 && <span className="notif-badge">{unreadNegoCount}</span>}
                </button>
              </>
            )}

            {user.role === 'admin' && (
              <>
                <button className={`nav-pill ${page === 'admin-inv' ? 'active' : ''}`} onClick={() => setPage('admin-inv')}>
                  Inventaris &amp; Restock
                </button>
                <button className={`nav-pill ${page === 'admin-sales' ? 'active' : ''}`} onClick={() => setPage('admin-sales')}>
                  Laporan &amp; Akun
                </button>
              </>
            )}

            <button className="btn btn-outline btn-sm" onClick={() => setUser(null)}>
              Keluar ({user.nama.split(' ')[0]})
            </button>
          </nav>
        </div>
      </header>

      <main className="main-wrap">
        {/* ==================== PEMBELI: KATALOG ==================== */}
        {user.role === 'pembeli' && page === 'katalog' && (
          <>
            <section className="hero-banner">
              <div>
                <span className="hero-tag">DROP TERBARU • 1 ITEM PER PIECE</span>
                <h1 style={{ fontSize: '30px', fontWeight: 800, letterSpacing: '-0.02em' }}>
                  Temukan Gaya Vintage &amp; Streetwear Pilihanmu.
                </h1>
                <p style={{ color: '#E3DFD7', marginTop: '8px', maxWidth: '580px', fontSize: '14.5px' }}>
                  Semua barang telah dikurasi ketat dengan skor kondisi transparan. Klik item berlabel <b>Bisa Nego</b> untuk menawar langsung ke kasir!
                </p>
              </div>
              <div style={{ minWidth: '260px' }}>
                <input
                  className="input-field"
                  placeholder="Cari jaket, topi, tas, sabuk..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </section>

            <div className="filter-bar">
              <div className="cat-pills">
                {['Semua', 'Tas', 'Baju', 'Jaket & Outerwear', 'Aksesoris'].map((cat) => (
                  <button
                    key={cat}
                    className={`cat-pill ${catFilter === cat ? 'active' : ''}`}
                    onClick={() => { setCatFilter(cat); setSubFilter('Semua'); }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {catFilter === 'Jaket & Outerwear' && (
                <div className="cat-pills">
                  {['Semua', 'Jaket', 'Outerwear'].map((sub) => (
                    <button
                      key={sub}
                      className={`cat-pill ${subFilter === sub ? 'active' : ''}`}
                      onClick={() => setSubFilter(sub)}
                    >
                      Filter: {sub}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="product-grid">
              {filteredProducts.map((item) => (
                <div key={item.id} className="product-card">
                  <div className="product-thumb-wrap" onClick={() => openProductDetail(item)}>
                    <img src={item.image1} alt={item.nama} className="product-thumb" />
                    <div className="badge-row">
                      {item.status === 'Terjual' ? (
                        <span className="badge-pill badge-sold">TERJUAL</span>
                      ) : item.status === 'Direservasi' ? (
                        <span className="badge-pill badge-reserved">DIKUNCI DEAL</span>
                      ) : item.bisa_nego ? (
                        <span className="badge-pill badge-nego">Bisa Nego</span>
                      ) : (
                        <span className="badge-pill badge-fixed">Harga Pas</span>
                      )}
                      <span className="badge-pill badge-fixed">{item.ukuran}</span>
                    </div>
                  </div>

                  <div className="product-body">
                    <div className="product-meta">
                      <span>{item.kategori}</span>
                      <span className="product-score">Kondisi {item.skor_kondisi}/10</span>
                    </div>
                    <div className="product-title" onClick={() => openProductDetail(item)}>{item.nama}</div>
                    <div className="product-price">{formatRp(item.harga)}</div>
                    <button className="btn btn-primary btn-sm" onClick={() => openProductDetail(item)}>
                      Lihat Detail &amp; 3 Foto
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* ==================== PEMBELI: DETAIL PRODUK (3 FOTO + ZOOM + NEGO) ==================== */}
        {user.role === 'pembeli' && page === 'detail' && selectedProduct && (() => {
          const photos = [selectedProduct.image1, selectedProduct.image2, selectedProduct.image3].filter(Boolean);
          const currentPhoto = photos[activePhotoIdx] || photos[0];
          const isLockedByMe = selectedProduct.status === 'Direservasi' && selectedProduct.locked_by_user_id === user.id;

          return (
            <div>
              <button className="btn btn-outline btn-sm" style={{ marginBottom: '16px' }} onClick={() => setPage('katalog')}>
                ← Kembali ke Katalog
              </button>

              <div className="detail-box">
                <div>
                  <div className="main-photo-frame" onClick={() => setZoomPhoto(currentPhoto)}>
                    <img src={currentPhoto} alt={selectedProduct.nama} />
                    <span className="zoom-hint">🔍 Klik untuk Zoom Resolusi Penuh</span>
                  </div>
                  <div className="thumb-strip">
                    {photos.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`thumb-btn ${activePhotoIdx === idx ? 'active' : ''}`}
                        onClick={() => setActivePhotoIdx(idx)}
                      >
                        <img src={src} alt={`Sudut ${idx + 1}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                    <span className="badge-pill badge-fixed">{selectedProduct.kategori}</span>
                    {selectedProduct.sub_kategori && <span className="badge-pill badge-fixed">{selectedProduct.sub_kategori}</span>}
                    <span className="badge-pill badge-nego">Skor Kondisi {selectedProduct.skor_kondisi}/10</span>
                  </div>

                  <h1 style={{ fontSize: '28px', fontWeight: 800, marginBottom: '8px' }}>{selectedProduct.nama}</h1>
                  <div style={{ fontSize: '26px', fontWeight: 800, color: '#BE5103', marginBottom: '16px' }}>
                    {isLockedByMe ? `${formatRp(selectedProduct.locked_price)} (Harga Deal Kamu)` : formatRp(selectedProduct.harga)}
                  </div>

                  <p style={{ lineHeight: 1.65, color: 'var(--ink-charcoal)', marginBottom: '18px' }}>
                    {selectedProduct.deskripsi}
                  </p>

                  <div style={{ background: '#EDEAE4', padding: '14px', borderRadius: '14px', border: '1.5px solid #171717', marginBottom: '20px', fontSize: '13.5px' }}>
                    <div><b>Kode Item:</b> {selectedProduct.kode}</div>
                    <div><b>Ukuran:</b> {selectedProduct.ukuran}</div>
                    <div><b>Status Stok:</b> {selectedProduct.status} (1-of-1 Thrift Piece)</div>
                  </div>

                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '22px' }}>
                    <button
                      className="btn btn-primary"
                      disabled={selectedProduct.status === 'Terjual' || (selectedProduct.status === 'Direservasi' && !isLockedByMe)}
                      onClick={() => handleAddToCart(selectedProduct)}
                    >
                      + Masukkan Keranjang
                    </button>
                  </div>

                  {selectedProduct.bisa_nego && selectedProduct.status === 'Tersedia' && (
                    <form onSubmit={handleStartNegotiation} style={{ background: '#FAF8F5', padding: '18px', borderRadius: '16px', border: '1.5px solid #171717' }}>
                      <div style={{ fontWeight: 800, marginBottom: '10px' }}>💬 Ajukan Tawar-Menawar ke Kasir</div>
                      <div className="form-group">
                        <label className="form-label">Nominal Tawaranmu (Rp)</label>
                        <input
                          type="number"
                          className="input-field"
                          required
                          value={negoOffer}
                          onChange={(e) => setNegoOffer(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Pesan Pembuka untuk Kasir</label>
                        <input
                          className="input-field"
                          value={negoMsg}
                          onChange={(e) => setNegoMsg(e.target.value)}
                        />
                      </div>
                      <button type="submit" className="btn btn-accent">
                        Kirim Tawaran &amp; Buka Ruang Chat
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ==================== PEMBELI & KASIR: LIVE CHAT TAWAR-MENAWAR ==================== */}
        {(user.role === 'pembeli' || user.role === 'kasir') && page === 'nego' && (
          <div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, marginBottom: '16px' }}>
              💬 Ruang Chat Tawar-Menawar ({user.role === 'kasir' ? 'Inbox Kasir' : 'Negosiasi Saya'})
            </h2>

            {negotiations.length === 0 ? (
              <div className="surface-card">Belum ada percakapan tawar-menawar aktif.</div>
            ) : (
              <div className="nego-layout">
                <div className="nego-sidebar">
                  <div style={{ padding: '14px 16px', fontWeight: 800, borderBottom: '1.5px solid #171717', background: '#EDEAE4' }}>
                    Daftar Room ({negotiations.length})
                  </div>
                  {negotiations.map((n) => {
                    const unread = user.role === 'kasir' ? n.unread_for_kasir : n.unread_for_buyer;
                    return (
                      <div
                        key={n.id}
                        className={`nego-room-item ${activeNego && activeNego.id === n.id ? 'active' : ''}`}
                        onClick={() => handleSelectNegoRoom(n)}
                      >
                        <img src={n.image1} alt={n.product_name} style={{ width: '52px', height: '52px', borderRadius: '10px', objectFit: 'cover', border: '1.5px solid #171717' }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 800, fontSize: '13.5px' }}>{n.product_name}</div>
                          <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                            Pembeli: {n.buyer_name} • Tawaran: <b>{formatRp(n.latest_offer)}</b>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activeNego && (
                  <div className="nego-chat-panel">
                    <div style={{ padding: '16px 20px', borderBottom: '1.5px solid #D3C1AD', background: '#F3E9DC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '16px' }}>{activeNego.product_name}</div>
                        <div style={{ fontSize: '12.5px' }}>
                          Harga Normal: {formatRp(activeNego.original_price)} • Tawaran Terakhir: <b style={{ color: '#A5531B' }}>{formatRp(activeNego.latest_offer)}</b>
                        </div>
                      </div>

                      {activeNego.status === 'Aktif' && (
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          {((user.role === 'pembeli' && activeNego.last_offer_by === 'kasir') ||
                            (user.role === 'kasir' && activeNego.last_offer_by === 'pembeli')) ? (
                            <button className="btn btn-primary btn-sm" onClick={() => handleDecideNego(activeNego.id, 'deal')}>
                              ✓ DEAL ({formatRp(activeNego.latest_offer)})
                            </button>
                          ) : (
                            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)' }}>
                              Menunggu respon {user.role === 'pembeli' ? 'Kasir' : 'Pembeli'}...
                            </span>
                          )}
                          <button className="btn btn-danger btn-sm" onClick={() => handleDecideNego(activeNego.id, 'cancel')}>
                            ✕ Cancel / Tolak
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="chat-messages">
                      {activeNego.messages.map((m) => {
                        const isMine = m.sender_role === user.role;
                        return (
                          <div key={m.id} className={`chat-bubble ${isMine ? 'mine' : 'theirs'}`}>
                            <div style={{ fontSize: '11px', fontWeight: 800, opacity: 0.8, marginBottom: '4px' }}>
                              {m.sender_name} ({m.sender_role.toUpperCase()})
                            </div>
                            <div>{m.pesan}</div>
                            {m.offer_amount && (
                              <div className="offer-chip">Usulan Harga: {formatRp(m.offer_amount)}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {activeNego.status === 'Aktif' ? (
                      <form onSubmit={handleSendChatReply} style={{ padding: '14px', borderTop: '1.5px solid #171717', display: 'grid', gridTemplateColumns: '160px 1fr auto', gap: '10px', background: '#FFFFFF' }}>
                        <input
                          type="number"
                          className="input-field"
                          placeholder="Counter Rp (opsional)"
                          value={chatOffer}
                          onChange={(e) => setChatOffer(e.target.value)}
                        />
                        <input
                          className="input-field"
                          placeholder="Tulis balasan tawar-menawar..."
                          value={chatText}
                          onChange={(e) => setChatText(e.target.value)}
                        />
                        <button type="submit" className="btn btn-accent">Kirim</button>
                      </form>
                    ) : (
                      <div style={{ padding: '14px', textAlign: 'center', fontWeight: 700, background: '#EDEAE4' }}>
                        Sesi negosiasi ini telah ditutup dengan status: {activeNego.status}.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== PEMBELI: KERANJANG & CHECKOUT ==================== */}
        {user.role === 'pembeli' && page === 'keranjang' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '24px' }}>
            <div className="surface-card">
              <h2 style={{ fontSize: '22px', fontWeight: 800, marginBottom: '16px' }}>🛒 Keranjang Belanja</h2>
              {cart.length === 0 ? (
                <p>Keranjang masih kosong.</p>
              ) : (
                cart.map((c) => (
                  <div key={c.cart_id} style={{ display: 'flex', gap: '14px', alignItems: 'center', padding: '12px 0', borderBottom: '1.5px solid #E5E1D8' }}>
                    <img src={c.image1} alt={c.nama} style={{ width: '68px', height: '68px', borderRadius: '12px', objectFit: 'cover', border: '1.5px solid #171717' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 800 }}>{c.nama}</div>
                      <div style={{ fontSize: '13px', color: '#BE5103', fontWeight: 800 }}>
                        {formatRp(c.harga_deal)} {c.is_from_nego ? '(Harga Hasil Deal Nego)' : ''}
                      </div>
                    </div>
                    <button className="btn btn-danger btn-sm" onClick={async () => { await fetch(`${API}/cart/${c.cart_id}`, { method: 'DELETE' }); fetchAllData(user); }}>
                      Hapus
                    </button>
                  </div>
                ))
              )}
            </div>

            <form className="surface-card" onSubmit={handleCheckout}>
              <h3 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '14px' }}>Ringkasan Pembayaran</h3>
              <div className="form-group">
                <label className="form-label">Alamat Pengiriman</label>
                <textarea className="textarea-field" rows="3" required value={checkoutForm.alamat} onChange={(e) => setCheckoutForm({ ...checkoutForm, alamat: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Metode Pembayaran</label>
                <select className="select-field" value={checkoutForm.metode} onChange={(e) => setCheckoutForm({ ...checkoutForm, metode: e.target.value })}>
                  <option>QRIS / Transfer Bank</option>
                  <option>Virtual Account BCA / Mandiri</option>
                  <option>Bayar di Toko (Pickup)</option>
                </select>
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, margin: '16px 0' }}>
                Total: {formatRp(cart.reduce((s, i) => s + i.harga_deal, 0))}
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={cart.length === 0}>
                Checkout Sekarang
              </button>
            </form>
          </div>
        )}

        {/* ==================== PEMBELI: PROFIL AKUN ==================== */}
        {user.role === 'pembeli' && page === 'profil' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '24px' }}>
            <form className="surface-card" onSubmit={handleUpdateProfile}>
              <h2 style={{ fontSize: '22px', fontWeight: 800, marginBottom: '16px' }}>👤 Profil Akun Pembeli</h2>
              <div className="form-group">
                <label className="form-label">Nama Lengkap</label>
                <input className="input-field" required value={profileForm.nama} onChange={(e) => setProfileForm({ ...profileForm, nama: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Email (Tersimpan di SQL)</label>
                <input className="input-field" disabled value={user.email} />
              </div>
              <div className="form-group">
                <label className="form-label">Nomor Telepon</label>
                <input className="input-field" value={profileForm.telepon} onChange={(e) => setProfileForm({ ...profileForm, telepon: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Alamat Utama</label>
                <input className="input-field" value={profileForm.alamat} onChange={(e) => setProfileForm({ ...profileForm, alamat: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Kata Sandi Baru (Kosongkan jika tidak diubah)</label>
                <input type="password" className="input-field" value={profileForm.password} onChange={(e) => setProfileForm({ ...profileForm, password: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-primary">Simpan Perubahan Profil</button>
            </form>

            <div className="surface-card">
              <h3 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '14px' }}>Riwayat &amp; Status Tawar-Menawar</h3>
              {negotiations.length === 0 ? <p>Belum ada riwayat penawaran.</p> : negotiations.map((n) => (
                <div key={n.id} style={{ padding: '12px', border: '1.5px solid #171717', borderRadius: '12px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 800 }}>{n.product_name}</div>
                    <div style={{ fontSize: '12.5px' }}>Tawaran terakhir: {formatRp(n.latest_offer)}</div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={() => { setActiveNegoId(n.id); setPage('nego'); }}>
                    Buka Chat ({n.status})
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== KASIR: VERIFIKASI TRANSAKSI ==================== */}
        {user.role === 'kasir' && page === 'kasir-trx' && (
          <div className="surface-card">
            <h2 style={{ fontSize: '22px', fontWeight: 800, marginBottom: '16px' }}>🧾 Verifikasi Pembayaran &amp; Pesanan</h2>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Pembeli</th>
                  <th>Item</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Aksi Kasir</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td><b>{t.kode_transaksi}</b></td>
                    <td>{t.nama_pembeli}<br /><small>{t.metode_bayar}</small></td>
                    <td>{t.items.map(i => i.nama_produk).join(', ')}</td>
                    <td><b>{formatRp(t.total_bayar)}</b></td>
                    <td><span className="badge-pill badge-reserved">{t.status_bayar}</span></td>
                    <td>
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={t.status_bayar === 'Lunas / Selesai'}
                        onClick={async () => {
                          await fetch(`${API}/transactions/${t.id}/verify`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ status_bayar: 'Lunas / Selesai', kasirName: user.nama })
                          });
                          fetchAllData(user);
                        }}
                      >
                        Verifikasi Lunas
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ==================== ADMIN: INVENTARIS, UPLOAD & RESTOCK ==================== */}
        {user.role === 'admin' && page === 'admin-inv' && (
          <>
            <form className="surface-card" onSubmit={handleSaveProduct}>
              <h2 style={{ fontSize: '22px', fontWeight: 800, marginBottom: '14px' }}>
                {editingId ? `✏️ Edit Produk #${editingId}` : '➕ Tambah / Restock Produk Baru (Upload Gambar)'}
              </h2>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Nama Produk</label>
                  <input className="input-field" required value={prodForm.nama} onChange={(e) => setProdForm({ ...prodForm, nama: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Kategori</label>
                  <select className="select-field" value={prodForm.kategori} onChange={(e) => setProdForm({ ...prodForm, kategori: e.target.value })}>
                    <option>Tas</option>
                    <option>Baju</option>
                    <option>Jaket &amp; Outerwear</option>
                    <option>Aksesoris</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Sub-Kategori / Jenis</label>
                  <input className="input-field" placeholder="Misal: Jaket / Outerwear / Topi" value={prodForm.sub_kategori} onChange={(e) => setProdForm({ ...prodForm, sub_kategori: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Ukuran</label>
                  <input className="input-field" required value={prodForm.ukuran} onChange={(e) => setProdForm({ ...prodForm, ukuran: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Harga (Rp)</label>
                  <input type="number" className="input-field" required value={prodForm.harga} onChange={(e) => setProdForm({ ...prodForm, harga: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Skor Kondisi (1-10)</label>
                  <input className="input-field" value={prodForm.skor_kondisi} onChange={(e) => setProdForm({ ...prodForm, skor_kondisi: e.target.value })} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Deskripsi Kondisi &amp; Detail Bahan</label>
                <textarea className="textarea-field" rows="2" required value={prodForm.deskripsi} onChange={(e) => setProdForm({ ...prodForm, deskripsi: e.target.value })} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                <div className="form-group">
                  <label className="form-label">Upload File Gambar Langsung (Maks. 3 Foto)</label>
                  <input type="file" multiple accept="image/*" className="input-field" onChange={(e) => setUploadFiles(e.target.files)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Atau Path Manual Foto Utama (Opsional)</label>
                  <input className="input-field" placeholder="/aset-new/jaket/..." value={prodForm.image1_manual} onChange={(e) => setProdForm({ ...prodForm, image1_manual: e.target.value })} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <label style={{ fontWeight: 700, fontSize: '13.5px' }}>
                  <input type="checkbox" checked={prodForm.bisa_nego} onChange={(e) => setProdForm({ ...prodForm, bisa_nego: e.target.checked })} /> Izinkan Tawar-Menawar (Nego)
                </label>
                <button type="submit" className="btn btn-primary">{editingId ? 'Simpan Perubahan' : 'Terbitkan ke Katalog'}</button>
                {editingId && (
                  <button type="button" className="btn btn-outline" onClick={() => setEditingId(null)}>Batal Edit</button>
                )}
              </div>
            </form>

            <div className="surface-card">
              <h3 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '14px' }}>Daftar Inventaris ({products.length} Item)</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Foto</th>
                    <th>Produk</th>
                    <th>Kategori</th>
                    <th>Harga</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td><img src={p.image1} alt={p.nama} style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover', border: '1px solid #171717' }} /></td>
                      <td><b>{p.nama}</b><br /><small>{p.kode} • {p.ukuran}</small></td>
                      <td>{p.kategori}<br /><small>{p.sub_kategori}</small></td>
                      <td><b>{formatRp(p.harga)}</b></td>
                      <td><span className={`badge-pill ${p.status === 'Terjual' ? 'badge-sold' : 'badge-nego'}`}>{p.status}</span></td>
                      <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => { setEditingId(p.id); setProdForm({ ...p, image1_manual: p.image1, image2_manual: p.image2, image3_manual: p.image3 }); }}>
                          Edit
                        </button>
                        <button className="btn btn-primary btn-sm" onClick={() => handleDuplicateProduct(p.id)}>
                          ↻ Restock / Duplikat
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteProduct(p.id)}>
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ==================== ADMIN: LAPORAN PENJUALAN & AKUN SQL ==================== */}
        {user.role === 'admin' && page === 'admin-sales' && (
          <>
            <div className="stat-grid">
              <div className="stat-box">
                <div style={{ fontSize: '12.5px', fontWeight: 700 }}>Total Omzet</div>
                <div style={{ fontSize: '24px', fontWeight: 800 }}>{formatRp(transactions.reduce((s, t) => s + t.total_bayar, 0))}</div>
              </div>
              <div className="stat-box">
                <div style={{ fontSize: '12.5px', fontWeight: 700 }}>Total Transaksi</div>
                <div style={{ fontSize: '24px', fontWeight: 800 }}>{transactions.length} Pesanan</div>
              </div>
              <div className="stat-box">
                <div style={{ fontSize: '12.5px', fontWeight: 700 }}>Akun Terdaftar</div>
                <div style={{ fontSize: '24px', fontWeight: 800 }}>{adminOverview.users.length} Pengguna</div>
              </div>
            </div>

            <div className="surface-card">
              <h3 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '12px' }}>Daftar Akun Pengguna</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nama</th>
                    <th>Email</th>
                    <th>Telepon</th>
                    <th>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {adminOverview.users.map((u) => (
                    <tr key={u.id}>
                      <td>#{u.id}</td>
                      <td><b>{u.nama}</b></td>
                      <td>{u.email}</td>
                      <td>{u.telepon}</td>
                      <td><span className="badge-pill badge-fixed">{u.role}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default App;