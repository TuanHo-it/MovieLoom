import { movieStatus, movieLabels, catalogScore } from '../utils/movieStatus';
import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Film, Users, ArrowLeft, Search,
  Plus, Pencil, Trash2, X, Star, Ticket, ChevronLeft,
  ChevronRight, Shield, Check, DollarSign, RefreshCw, MessageSquare, LogOut
} from 'lucide-react';
import BookingsTab from '../components/admin/BookingsTab';
import ReviewModerationTab from '../components/admin/ReviewModerationTab';
import { apiUrl } from '../config/api';
import { getValidToken, logoutUser } from '../utils/authHelper';
import { getPosterUrl } from '../utils/movieHelper';
import './admin.css';
import logoMark from '../assets/logo-mark.png';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'bookings', label: 'Quản lý Vé & Doanh thu', icon: Ticket },
  { id: 'movies', label: 'Quản lý Phim', icon: Film },
  { id: 'reviews', label: 'Duyệt nhận xét', icon: MessageSquare },
  { id: 'users', label: 'Quản lý User', icon: Users },
];

const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime',
  'Documentary', 'Drama', 'Family', 'Fantasy', 'History',
  'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction',
  'Thriller', 'War', 'Western'
];

const EMPTY_MOVIE = {
  id: '', title: '', originalTitle: '', overview: '', releaseDate: '',
  runtime: '', voteAverage: '', voteCount: '', popularity: '',
  posterPath: '', backdropPath: '', trailerYoutubeKey: '',
  director: '', topCast: '', genresText: '', status: 'released'
};

function authHeaders() {
  const token = getValidToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`admin-toast ${type}`}>
      {type === 'success' ? <Check className="w-4 h-4 text-green-400" /> : <X className="w-4 h-4 text-red-400" />}
      {message}
    </div>
  );
}

function ConfirmDialog({ message, onConfirm, onCancel }) {
  return (
    <div className="admin-modal-overlay" onClick={onCancel}>
      <div className="admin-modal admin-confirm-modal" onClick={e => e.stopPropagation()}>
        <div className="admin-modal-body">
          <p dangerouslySetInnerHTML={{ __html: message }} />
          <div className="admin-confirm-actions">
            <button className="admin-btn admin-btn-ghost" onClick={onCancel}>Hủy</button>
            <button className="admin-btn admin-btn-danger" onClick={onConfirm}>Xóa</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatCatalogScore(movie) {
  const score = catalogScore(movie);
  return score ? `⭐ ${score}` : '—';
}

function MovieFormModal({ movie, onClose, onSave }) {
  const [form, setForm] = useState(movie || EMPTY_MOVIE);
  const [saving, setSaving] = useState(false);
  const status = form.releaseDate && movieLabels[form.status || 'released']
    ? movieStatus({ releaseDate: form.releaseDate })
    : form.status || 'released';

  const handleChange = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title?.trim()) return;
    setSaving(true);

    const body = {
      ...form,
      status,
      id: form.id ? Number(form.id) : null,
      runtime: form.runtime ? Number(form.runtime) : null,
      voteAverage: form.voteAverage ? Number(form.voteAverage) : null,
      voteCount: form.voteCount ? Number(form.voteCount) : null,
      popularity: form.popularity ? Number(form.popularity) : null,
    };

    try {
      const isEdit = movie && movie.id;
      const url = isEdit ? apiUrl(`/api/v1/admin/movies/${movie.id}`) : apiUrl('/api/v1/admin/movies');
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(body) });
      if (!res.ok) throw new Error('Lỗi lưu phim');
      const saved = await res.json();
      onSave(saved, isEdit ? 'update' : 'create');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-modal-overlay" onClick={onClose}>
      <div className="admin-modal" onClick={e => e.stopPropagation()}>
        <div className="admin-modal-header">
          <h3>{movie?.id ? 'Sửa phim' : 'Thêm phim mới'}</h3>
          <button className="admin-modal-close" onClick={onClose}><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="admin-modal-body">
            <div className="admin-form-grid">
              <div className="admin-form-group">
                <label>TMDB ID <span style={{ fontWeight: 400, color: '#86868b', fontSize: '0.75rem' }}>(Tùy chọn, tự sinh nếu trống)</span></label>
                <input
                  type="number"
                  min="1"
                  value={form.id}
                  onChange={e => handleChange('id', e.target.value)}
                  placeholder="Để trống sẽ tự sinh ID"
                  disabled={!!movie?.id}
                />
              </div>
              <div className="admin-form-group">
                <label>Trạng thái</label>
                <select disabled={Boolean(form.releaseDate)} value={status} onChange={e => handleChange('status', e.target.value)}>
                  <option value="released">Đã phát hành</option>
                  <option value="upcoming">Sắp chiếu</option>
                </select>
              </div>
              <div className="admin-form-group full">
                <label>Tiêu đề *</label>
                <input value={form.title} onChange={e => handleChange('title', e.target.value)} placeholder="Tên phim" required />
              </div>
              <div className="admin-form-group full">
                <label>Tiêu đề gốc</label>
                <input value={form.originalTitle} onChange={e => handleChange('originalTitle', e.target.value)} placeholder="Original title" />
              </div>
              <div className="admin-form-group full">
                <label>Mô tả</label>
                <textarea value={form.overview} onChange={e => handleChange('overview', e.target.value)} placeholder="Nội dung phim..." rows={3} />
              </div>
              <div className="admin-form-group">
                <label>Ngày phát hành</label>
                <input type="date" value={form.releaseDate} onChange={e => handleChange('releaseDate', e.target.value)} />
              </div>
              <div className="admin-form-group">
                <label>Thời lượng (phút)</label>
                <input type="number" value={form.runtime} onChange={e => handleChange('runtime', e.target.value)} placeholder="120" />
              </div>
              <div className="admin-form-group">
                <label>Đánh giá TB</label>
                <input type="number" step="0.1" value={form.voteAverage} onChange={e => handleChange('voteAverage', e.target.value)} placeholder="7.5" />
              </div>
              <div className="admin-form-group">
                <label>Lượt vote</label>
                <input type="number" value={form.voteCount} onChange={e => handleChange('voteCount', e.target.value)} placeholder="1000" />
              </div>
              <div className="admin-form-group">
                <label>Popularity</label>
                <input type="number" step="0.01" value={form.popularity} onChange={e => handleChange('popularity', e.target.value)} placeholder="50.5" />
              </div>
              <div className="admin-form-group">
                <label>Trailer YouTube Key</label>
                <input value={form.trailerYoutubeKey} onChange={e => handleChange('trailerYoutubeKey', e.target.value)} placeholder="dQw4w9WgXcQ" />
              </div>
              <div className="admin-form-group full">
                <label>Poster Path</label>
                <input value={form.posterPath} onChange={e => handleChange('posterPath', e.target.value)} placeholder="/poster.jpg hoặc URL đầy đủ" />
              </div>
              <div className="admin-form-group full">
                <label>Backdrop Path</label>
                <input value={form.backdropPath} onChange={e => handleChange('backdropPath', e.target.value)} placeholder="/backdrop.jpg hoặc URL đầy đủ" />
              </div>
              <div className="admin-form-group full">
                <label>Đạo diễn</label>
                <input value={form.director} onChange={e => handleChange('director', e.target.value)} placeholder="Christopher Nolan" />
              </div>
              <div className="admin-form-group full">
                <label>Diễn viên chính</label>
                <input value={form.topCast} onChange={e => handleChange('topCast', e.target.value)} placeholder="Tom Hanks, Scarlett Johansson" />
              </div>
              <div className="admin-form-group full">
                <label>Thể loại</label>
                <input value={form.genresText} onChange={e => handleChange('genresText', e.target.value)} placeholder="Action, Sci-Fi, Adventure" />
              </div>
            </div>
          </div>
          <div className="admin-modal-footer">
            <button type="button" className="admin-btn admin-btn-ghost" onClick={onClose}>Hủy</button>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={saving}>
              {saving ? 'Đang lưu...' : (movie?.id ? 'Cập nhật' : 'Thêm phim')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Pagination({ page, totalPages, totalElements, onPageChange }) {
  if (totalPages <= 1) return null;
  const pages = [];
  const start = Math.max(0, page - 2);
  const end = Math.min(totalPages - 1, page + 2);
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="admin-pagination">
      <span className="admin-pagination-info">
        Trang {page + 1} / {totalPages} — {totalElements} kết quả
      </span>
      <div className="admin-pagination-buttons">
        <button className="admin-page-btn" disabled={page === 0} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        {pages.map(p => (
          <button key={p} className={`admin-page-btn ${p === page ? 'active' : ''}`} onClick={() => onPageChange(p)}>
            {p + 1}
          </button>
        ))}
        <button className="admin-page-btn" disabled={page >= totalPages - 1} onClick={() => onPageChange(page + 1)}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// Tab tong quan he thong
function DashboardTab() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(apiUrl('/api/v1/admin/stats'), { headers: authHeaders() })
      .then(r => r.json())
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="admin-loading"><div className="admin-spinner" /> Đang tải...</div>;
  if (!stats) return <div className="admin-empty"><p>Không thể tải thống kê</p></div>;

  const cards = [
    { label: 'Tổng phim', value: stats.totalMovies, cls: 'movies', icon: Film },
    { label: 'Tổng user', value: stats.totalUsers, cls: 'users', icon: Users },
    { label: 'Tổng đánh giá', value: stats.totalRatings, cls: 'ratings', icon: Star },
    { label: 'Tổng đơn vé', value: stats.totalBookings, cls: 'bookings', icon: Ticket },
    { label: 'Tổng doanh thu', value: stats.totalRevenue != null ? `${Number(stats.totalRevenue).toLocaleString('vi-VN')} ₫` : '—', cls: 'revenue', icon: DollarSign, isRaw: true },
  ];

  return (
    <>
      <div className="admin-header">
        <h2>Dashboard</h2>
        <span className="admin-header-badge">Tổng quan hệ thống</span>
      </div>

      <div className="admin-stats-grid">
        {cards.map(c => (
          <div key={c.cls} className="admin-stat-card">
            <div className={`admin-stat-icon ${c.cls}`}><c.icon /></div>
            <div className="admin-stat-info">
              <h3>{c.isRaw ? c.value : (c.value?.toLocaleString('vi-VN') ?? '—')}</h3>
              <p>{c.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Bang phim moi them gan day */}
      {stats.recentMovies?.length > 0 && (
        <div className="admin-table-wrapper">
          <div className="admin-toolbar">
            <span style={{ fontWeight: 700, color: '#1d1d1f', fontSize: '0.9rem' }}>Phim mới thêm gần đây</span>
          </div>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Phim</th>
                <th>Thể loại</th>
                <th>Trạng thái</th>
                <th>Đánh giá</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentMovies.map(m => (
                <tr key={m.id}>
                  <td>
                    <div className="admin-movie-cell">
                      <img className="admin-movie-poster" src={getPosterUrl(m.posterPath, 'w92')} alt="" />
                      <div>
                        <div className="admin-movie-title">{m.title}</div>
                        {m.releaseDate && <div className="admin-movie-original">{m.releaseDate}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={{ fontSize: '0.78rem', color: '#6e6e73' }}>{m.genresText || '—'}</td>
                  <td><span className={`admin-badge ${m.status || 'released'}`}>{movieLabels[movieStatus(m)] ?? m.status}</span></td>
                  <td style={{ color: '#e67e00', fontWeight: 600 }}>{formatCatalogScore(m)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// Tab quan ly phim
function MoviesTab({ showToast }) {
  const [movies, setMovies] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [genre, setGenre] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncingAi, setSyncingAi] = useState(false);
  const [modalMovie, setModalMovie] = useState(null);   // null: dong, {}: them moi, co id: chinh sua
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchMovies = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page, size: 20 });
    if (keyword) params.set('keyword', keyword);
    if (genre) params.set('genre', genre);

    fetch(apiUrl(`/api/v1/admin/movies?${params}`), { headers: authHeaders() })
      .then(r => r.json())
      .then(data => {
        setMovies(data.content || []);
        setTotalPages(data.totalPages || 0);
        setTotalElements(data.totalElements || 0);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, keyword, genre]);

  useEffect(() => { fetchMovies(); }, [fetchMovies]);

  const handleSave = (saved, action) => {
    setModalMovie(null);
    fetchMovies();
    showToast(action === 'create' ? `Đã thêm phim "${saved.title}"` : `Đã cập nhật phim "${saved.title}"`, 'success');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/movies/${deleteTarget.id}`), {
        method: 'DELETE', headers: authHeaders()
      });
      if (!res.ok) throw new Error();
      showToast(`Đã xóa phim "${deleteTarget.title}"`, 'success');
      setDeleteTarget(null);
      fetchMovies();
    } catch {
      showToast('Lỗi khi xóa phim', 'error');
    }
  };

  const handleSyncAi = async () => {
    if (syncingAi) return;
    setSyncingAi(true);
    try {
      const res = await fetch(apiUrl('/api/v1/recommendation/sync-ai'), {
        method: 'POST',
        headers: authHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || 'Lỗi đồng bộ dữ liệu sang AI Service');
      }
      const { synced_movies: sent, ai_response: result } = data;
      const summary = [
        sent != null && `Đã gửi ${sent} phim`,
        result?.added_count != null && `thêm ${result.added_count} phim mới`,
        result?.total_movies != null && `chỉ mục hiện có ${result.total_movies} phim`,
      ].filter(Boolean).join(', ');
      showToast(summary || 'Đồng bộ AI thành công', 'success');
    } catch (err) {
      showToast(err.message || 'Không thể kết nối AI Service để đồng bộ', 'error');
    } finally {
      setSyncingAi(false);
    }
  };

  // Cho dung go truoc khi tim kiem
  const [searchInput, setSearchInput] = useState('');
  useEffect(() => {
    const t = setTimeout(() => { setKeyword(searchInput); setPage(0); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  return (
    <>
      <div className="admin-header">
        <h2>Quản lý Phim</h2>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className="admin-btn admin-btn-ghost"
            onClick={handleSyncAi}
            disabled={syncingAi}
            title="Đồng bộ danh mục phim MySQL sang AI Vector Index"
          >
            <RefreshCw className={`w-4 h-4 ${syncingAi ? 'animate-spin' : ''}`} />
            {syncingAi ? 'Đang đồng bộ AI...' : 'Đồng bộ AI'}
          </button>
          <button className="admin-btn admin-btn-primary" onClick={() => setModalMovie({...EMPTY_MOVIE})}>
            <Plus className="w-4 h-4" /> Thêm phim
          </button>
        </div>
      </div>

      <div className="admin-table-wrapper">
        <div className="admin-toolbar">
          <div className="admin-search-wrapper">
            <Search />
            <input
              className="admin-search-input"
              placeholder="Tìm theo tên, đạo diễn, diễn viên..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
            />
          </div>
          <select className="admin-genre-select" value={genre} onChange={e => { setGenre(e.target.value); setPage(0); }}>
            <option value="">Tất cả thể loại</option>
            {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="admin-loading"><div className="admin-spinner" /> Đang tải...</div>
        ) : movies.length === 0 ? (
          <div className="admin-empty"><Film /><p>Không tìm thấy phim nào</p></div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Phim</th>
                <th>Thể loại</th>
                <th>Ngày phát hành</th>
                <th>Trạng thái</th>
                <th>Đánh giá</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {movies.map(m => (
                <tr key={m.id}>
                  <td>
                    <div className="admin-movie-cell">
                      <img className="admin-movie-poster" src={getPosterUrl(m.posterPath, 'w92')} alt="" />
                      <div>
                        <div className="admin-movie-title">{m.title}</div>
                        {m.originalTitle && m.originalTitle !== m.title && (
                          <div className="admin-movie-original">{m.originalTitle}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={{ fontSize: '0.78rem', color: '#6e6e73', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.genresText || '—'}
                  </td>
                  <td style={{ fontSize: '0.82rem', color: '#6e6e73' }}>{m.releaseDate || '—'}</td>
                  <td><span className={`admin-badge ${m.status || 'released'}`}>{movieLabels[movieStatus(m)] ?? m.status}</span></td>
                  <td style={{ color: '#e67e00', fontWeight: 600, fontSize: '0.85rem' }}>{formatCatalogScore(m)}</td>
                  <td>
                    <div className="admin-actions-cell" style={{ justifyContent: 'flex-end' }}>
                      <button className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => setModalMovie(m)}>
                        <Pencil className="w-3.5 h-3.5" /> Sửa
                      </button>
                      <button className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => setDeleteTarget(m)}>
                        <Trash2 className="w-3.5 h-3.5" /> Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <Pagination page={page} totalPages={totalPages} totalElements={totalElements} onPageChange={setPage} />
      </div>

      {modalMovie && (
        <MovieFormModal movie={modalMovie.id ? modalMovie : null} onClose={() => setModalMovie(null)} onSave={handleSave} />
      )}
      {deleteTarget && (
        <ConfirmDialog
          message={`Bạn có chắc muốn xóa phim <strong>"${deleteTarget.title}"</strong>? Hành động này không thể hoàn tác.`}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}

// Tab quan ly nguoi dung
function UsersTab({ showToast }) {
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const fetchUsers = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page, size: 20 });
    if (keyword) params.set('keyword', keyword);

    fetch(apiUrl(`/api/v1/admin/users?${params}`), { headers: authHeaders() })
      .then(r => r.json())
      .then(data => {
        setUsers(data.content || []);
        setTotalPages(data.totalPages || 0);
        setTotalElements(data.totalElements || 0);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, keyword]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  useEffect(() => {
    const t = setTimeout(() => { setKeyword(searchInput); setPage(0); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleToggleRole = async (user) => {
    const newRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/users/${user.id}/role`), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ role: newRole })
      });
      if (!res.ok) throw new Error();
      showToast(`Đã đổi role ${user.fullName} → ${newRole}`, 'success');
      fetchUsers();
    } catch {
      showToast('Lỗi khi đổi role', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/users/${deleteTarget.id}`), {
        method: 'DELETE', headers: authHeaders()
      });
      if (!res.ok) throw new Error();
      showToast(`Đã xóa user "${deleteTarget.fullName}"`, 'success');
      setDeleteTarget(null);
      fetchUsers();
    } catch {
      showToast('Lỗi khi xóa user', 'error');
    }
  };

  return (
    <>
      <div className="admin-header">
        <h2>Quản lý User</h2>
        <span className="admin-header-badge">{totalElements} người dùng</span>
      </div>

      <div className="admin-table-wrapper">
        <div className="admin-toolbar">
          <div className="admin-search-wrapper">
            <Search />
            <input
              className="admin-search-input"
              placeholder="Tìm theo tên hoặc email..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="admin-loading"><div className="admin-spinner" /> Đang tải...</div>
        ) : users.length === 0 ? (
          <div className="admin-empty"><Users /><p>Không tìm thấy user nào</p></div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Họ tên</th>
                <th>Email</th>
                <th>Role</th>
                <th>Ngày tạo</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td style={{ color: '#aeaeb2', fontSize: '0.8rem', fontFamily: 'monospace' }}>#{u.id}</td>
                  <td style={{ fontWeight: 600, color: '#1d1d1f' }}>{u.fullName}</td>
                  <td style={{ color: '#6e6e73', fontSize: '0.82rem' }}>{u.email}</td>
                  <td>
                    <span className={`admin-badge ${u.role?.toLowerCase()}`}>
                      {u.role === 'ADMIN' && <Shield className="w-3 h-3 inline mr-1" style={{ verticalAlign: '-1px' }} />}
                      {u.role}
                    </span>
                  </td>
                  <td style={{ color: '#86868b', fontSize: '0.8rem' }}>
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString('vi-VN') : '—'}
                  </td>
                  <td>
                    <div className="admin-actions-cell" style={{ justifyContent: 'flex-end' }}>
                      <button
                        className="admin-btn admin-btn-ghost admin-btn-sm"
                        onClick={() => handleToggleRole(u)}
                        title={`Đổi thành ${u.role === 'ADMIN' ? 'USER' : 'ADMIN'}`}
                      >
                        <Shield className="w-3.5 h-3.5" /> {u.role === 'ADMIN' ? '→ User' : '→ Admin'}
                      </button>
                      <button className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => setDeleteTarget(u)}>
                        <Trash2 className="w-3.5 h-3.5" /> Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <Pagination page={page} totalPages={totalPages} totalElements={totalElements} onPageChange={setPage} />
      </div>

      {deleteTarget && (
        <ConfirmDialog
          message={`Bạn có chắc muốn xóa user <strong>"${deleteTarget.fullName}"</strong> (${deleteTarget.email})? Hành động này không thể hoàn tác.`}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}

export default function AdminPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [toast, setToast] = useState(null);

  // Kiem tra quyen quan tri va dong bo khi dang xuat
  useEffect(() => {
    const verifyAdmin = () => {
      const token = getValidToken();
      const authUser = JSON.parse(localStorage.getItem('authUser') || '{}');
      if (!token) { navigate('/login', { replace: true }); return; }
      if (authUser.role !== 'ADMIN') { navigate('/profile', { replace: true }); }
    };
    verifyAdmin();
    window.addEventListener('auth-change', verifyAdmin);
    return () => window.removeEventListener('auth-change', verifyAdmin);
  }, [navigate]);

  const authUser = JSON.parse(localStorage.getItem('authUser') || '{}');
  if (!getValidToken() || authUser.role !== 'ADMIN') return null;

  const handleAdminLogout = () => {
    logoutUser();
    navigate('/login', { replace: true });
  };

  const showToast = (message, type = 'success') => setToast({ message, type });

  return (
    <div className="admin-layout">
      {/* Thanh dieu huong ben trai */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-logo">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img
              src={logoMark}
              alt="MovieLoom"
              style={{ width: 28, height: 28, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }}
            />
            <h1>MovieLoom</h1>
          </div>
          <span>ADMIN</span>
        </div>

        <nav className="admin-nav">
          {TABS.map(tab => (
            <button
              key={tab.id}
              className={`admin-nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon />
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <Link to="/" className="admin-back-link">
            <ArrowLeft className="w-4 h-4" />
            <span>Về trang chủ</span>
          </Link>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="admin-back-link"
            style={{
              width: '100%',
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#f87171',
              cursor: 'pointer'
            }}
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Noi dung tab dang chon */}
      <main className="admin-main">
        {activeTab === 'dashboard' && <DashboardTab />}
        {activeTab === 'bookings' && <BookingsTab showToast={showToast} />}
        {activeTab === 'movies' && <MoviesTab showToast={showToast} />}
        {activeTab === 'reviews' && <ReviewModerationTab showToast={showToast} />}
        {activeTab === 'users' && <UsersTab showToast={showToast} />}
      </main>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
