import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Ticket, DollarSign, TrendingUp, Calendar, MapPin, Eye,
  Search, RefreshCw, CheckCircle2, XCircle, Clock, AlertCircle,
  Film, X, Copy, Check, ChevronLeft, ChevronRight
} from 'lucide-react';
import { apiUrl } from '../../config/api';
import { getPosterUrl } from '../../utils/movieHelper';

function formatVND(amount) {
  return (Number(amount) || 0).toLocaleString('vi-VN') + ' ₫';
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return dateStr;
  }
}

function getBrandFromCinema(name = '') {
  const lower = name.toLowerCase();
  if (lower.includes('cgv')) return { label: 'CGV', cls: 'cgv' };
  if (lower.includes('galaxy')) return { label: 'Galaxy', cls: 'galaxy' };
  if (lower.includes('lotte')) return { label: 'Lotte', cls: 'lotte' };
  if (lower.includes('beta')) return { label: 'Beta', cls: 'beta' };
  return { label: 'Cinema', cls: '' };
}

/* ════════════════════════════════════════════════════════════════════
   Modal: Chi tiết đơn vé
   ════════════════════════════════════════════════════════════════════ */
function BookingDetailModal({ booking, onClose, onCancelBooking }) {
  const [copied, setCopied] = useState(false);

  if (!booking) return null;

  const brand = getBrandFromCinema(booking.cinemaName);

  const handleCopyId = () => {
    navigator.clipboard?.writeText(booking.id || booking.externalBookingId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="admin-modal-overlay" onClick={onClose}>
      <div className="admin-modal admin-booking-modal" onClick={e => e.stopPropagation()}>
        <div className="admin-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3>Chi tiết Đơn vé #{booking.id || booking.externalBookingId}</h3>
            <span className={`admin-badge ${String(booking.status || '').toLowerCase()}`}>
              {booking.status}
            </span>
            <span className={`admin-badge ${String(booking.paymentStatus || '').toLowerCase()}`}>
              {booking.paymentStatus === 'PAID'
                ? '✓ Đã thanh toán'
                : booking.paymentStatus === 'FAILED'
                  ? '✕ Thất bại'
                  : 'Chưa thanh toán'}
            </span>
          </div>
          <button className="admin-modal-close" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="admin-modal-body">
          {/* Thông tin phim */}
          <div style={{ display: 'flex', gap: 16, marginBottom: 20, alignItems: 'flex-start' }}>
            <img
              src={getPosterUrl(booking.moviePoster, 'w154')}
              alt=""
              style={{ width: 80, height: 115, objectFit: 'cover', borderRadius: 8, border: '1px solid #e5e5ea', flexShrink: 0 }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span className={`admin-brand-pill ${brand.cls}`}>{brand.label}</span>
                <span style={{ fontSize: '0.78rem', color: '#6e6e73' }}>{booking.cinemaName}</span>
              </div>
              <h4 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1d1d1f', marginBottom: 6 }}>
                {booking.movieTitle}
              </h4>
              <p style={{ fontSize: '0.85rem', color: '#48484a', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Calendar className="w-4 h-4 text-orange-500" />
                <span>Suất chiếu: <strong>{booking.startTime || '—'}</strong> — Ngày {booking.date || '—'}</span>
              </p>
              <p style={{ fontSize: '0.82rem', color: '#6e6e73', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin className="w-4 h-4 text-gray-400" />
                <span>Phòng chiếu: {booking.hallName || 'Phòng chiếu chuẩn'} ({booking.hallType || '2D'})</span>
              </p>
            </div>
          </div>

          <div className="admin-booking-detail-grid">
            {/* Thông tin đơn & Khách hàng */}
            <div className="admin-booking-detail-card">
              <h4>Thông tin khách hàng & Đơn vé</h4>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Mã vé hệ thống:</span>
                <span className="admin-booking-detail-val" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  #{booking.id}
                  <button onClick={handleCopyId} title="Copy mã vé" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#86868b' }}>
                    {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Người đặt (User):</span>
                <span className="admin-booking-detail-val">{booking.userId || 'Khách vãng lai'}</span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Thời gian đặt vé:</span>
                <span className="admin-booking-detail-val">{formatDate(booking.bookedAt)}</span>
              </div>
              {booking.cancelledAt && (
                <div className="admin-booking-detail-row">
                  <span className="admin-booking-detail-label" style={{ color: '#dc2626' }}>Thời gian hủy vé:</span>
                  <span className="admin-booking-detail-val" style={{ color: '#dc2626' }}>{formatDate(booking.cancelledAt)}</span>
                </div>
              )}
            </div>

            {/* Thông tin thanh toán VNPay */}
            <div className="admin-booking-detail-card">
              <h4>Thanh toán (VNPay Sandbox)</h4>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Phương thức:</span>
                <span className="admin-booking-detail-val">{booking.paymentMethod || 'VNPAY'}</span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Trạng thái:</span>
                <span
                  className="admin-booking-detail-val"
                  style={{
                    color: booking.paymentStatus === 'PAID'
                      ? '#059669'
                      : booking.paymentStatus === 'FAILED'
                        ? '#dc2626'
                        : '#d97706'
                  }}
                >
                  {booking.paymentStatus === 'PAID'
                    ? 'Đã quyết toán (PAID)'
                    : booking.paymentStatus === 'FAILED'
                      ? 'Thất bại (FAILED)'
                      : 'Chưa nhận tiền (UNPAID)'}
                </span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Mã giao dịch VNPay:</span>
                <span className="admin-booking-detail-val" style={{ fontFamily: 'monospace' }}>
                  {booking.paymentTransactionNo || 'Chưa phát sinh'}
                </span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Ngân hàng liên kết:</span>
                <span className="admin-booking-detail-val">{booking.paymentBankCode || '—'}</span>
              </div>
              <div className="admin-booking-detail-row">
                <span className="admin-booking-detail-label">Thời gian thanh toán:</span>
                <span className="admin-booking-detail-val">{formatDate(booking.paymentTime)}</span>
              </div>
            </div>

            {/* Danh sách ghế & Tổng tiền */}
            <div className="admin-booking-detail-card full">
              <h4>Chi tiết ghế ngồi ({booking.seats?.length || 0} ghế)</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '8px 0 16px' }}>
                {booking.seats?.map((s, idx) => (
                  <div key={idx} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: '#f4f4f5',
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid #e4e4e7',
                    fontSize: '0.82rem'
                  }}>
                    <strong style={{ color: '#1d1d1f' }}>{s.code || s}</strong>
                    <span style={{ fontSize: '0.72rem', color: '#71717a' }}>({s.type || 'Standard'})</span>
                    {s.price && <span style={{ color: '#059669', fontWeight: 600 }}>{formatVND(s.price)}</span>}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid #e5e5ea' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1d1d1f' }}>Tổng cộng tiền vé:</span>
                <span style={{ fontSize: '1.3rem', fontWeight: 800, color: '#e67e00' }}>
                  {formatVND(booking.totalAmount)}
                </span>
              </div>
            </div>

            {/* QR Code vé điện tử */}
            <div className="admin-booking-detail-card full">
              <h4>Mã QR Code vé điện tử</h4>
              <div className="admin-qr-preview-box">
                <div className="admin-qr-icon">QR</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1d1d1f', fontFamily: 'monospace' }}>
                    {booking.qrCode || `MLOOM-${booking.id}`}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#6e6e73', marginTop: 2 }}>
                    Mã định danh bảo mật dùng để quét tại quầy soát vé rạp chiếu phim
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
            <button className="admin-btn admin-btn-ghost" onClick={onClose}>
              Đóng
            </button>
            {booking.status === 'PENDING_PAYMENT' && (
              <button
                className="admin-btn admin-btn-danger"
                onClick={() => {
                  onClose();
                  onCancelBooking(booking);
                }}
              >
                <XCircle className="w-4 h-4" /> Hủy vé này
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════
   Biểu đồ Doanh thu SVG tương tác
   ════════════════════════════════════════════════════════════════════ */
function RevenueAreaChart({ data = [] }) {
  const [hovered, setHovered] = useState(null);

  if (!data || data.length === 0) {
    return <div className="admin-empty" style={{ padding: '30px 0' }}><p>Chưa có dữ liệu giao dịch</p></div>;
  }

  const width = 640;
  const height = 180;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 30;

  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxRev = Math.max(...data.map(d => d.revenue || 0), 100000);

  const points = data.map((d, i) => {
    const x = padLeft + (i / Math.max(1, data.length - 1)) * innerW;
    const y = padTop + innerH - ((d.revenue || 0) / maxRev) * innerH;
    return { x, y, ...d };
  });

  const pathD = points.reduce((acc, p, i) => {
    return `${acc} ${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }, '');

  const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${padTop + innerH} L ${points[0].x.toFixed(1)} ${padTop + innerH} Z`;

  return (
    <div className="admin-chart-wrapper">
      <svg viewBox={`0 0 ${width} ${height}`} className="admin-chart-svg">
        <defs>
          <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Trục lưới ngang Y */}
        {[0, 0.5, 1].map((pct, idx) => {
          const y = padTop + innerH * (1 - pct);
          const val = maxRev * pct;
          return (
            <g key={idx}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#f0f0f2" strokeDasharray="3 3" />
              <text x={padLeft - 8} y={y + 4} fontSize="9" fill="#a1a1aa" textAnchor="end">
                {val >= 1000000 ? `${(val / 1000000).toFixed(1)}tr` : `${Math.round(val / 1000)}k`}
              </text>
            </g>
          );
        })}

        {/* Vùng đổ màu Gradient */}
        <path d={areaD} fill="url(#revenueGrad)" />

        {/* Đường biểu đồ chính */}
        <path d={pathD} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Các điểm dữ liệu & Trục X */}
        {points.map((p, i) => (
          <g key={i}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hovered?.fullDate === p.fullDate ? 6 : 3.5}
              fill="#ffffff"
              stroke="#059669"
              strokeWidth={hovered?.fullDate === p.fullDate ? 3 : 2}
              style={{ cursor: 'pointer', transition: 'all 0.15s ease' }}
              onMouseEnter={() => setHovered(p)}
              onMouseLeave={() => setHovered(null)}
            />
            {/* Nhãn ngày dưới trục X (hiển thị cách quãng để không bị đè chữ) */}
            {(data.length <= 8 || i % Math.ceil(data.length / 7) === 0 || i === data.length - 1) && (
              <text x={p.x} y={height - 8} fontSize="9" fill="#71717a" textAnchor="middle">
                {p.date}
              </text>
            )}
          </g>
        ))}
      </svg>

      {/* Tooltip khi rê chuột */}
      {hovered && (
        <div
          className="admin-chart-tooltip"
          style={{
            left: `${(hovered.x / width) * 100}%`,
            top: `${(hovered.y / height) * 100}%`,
          }}
        >
          <div className="admin-chart-tooltip-date">{hovered.fullDate ? formatDate(hovered.fullDate) : hovered.date}</div>
          <div className="admin-chart-tooltip-value">{formatVND(hovered.revenue)}</div>
          <div style={{ color: '#d4d4d8', fontSize: '0.7rem' }}>
            {hovered.bookings} đơn ({hovered.confirmed} vé thành công)
          </div>
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════
   MAIN TAB: BookingsTab
   ════════════════════════════════════════════════════════════════════ */
export default function BookingsTab({ showToast }) {
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);

  // Phân trang & Bộ lọc
  const [page, setPage] = useState(0); // 0-indexed cho UI, gọi API thì +1
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [chartTab, setChartTab] = useState('daily'); // 'daily' | 'cinema' | 'movies'

  // Modal states
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  // Helper auth headers
  const getAuthHeaders = () => {
    const token = localStorage.getItem('authToken');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  // 1. Tải thống kê doanh thu
  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await fetch(apiUrl('/api/v1/admin/bookings/stats'), { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Lỗi tải stats:', err);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  // 2. Tải danh sách đơn vé
  const fetchBookings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page + 1));
      params.set('limit', '10');
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (paymentFilter !== 'ALL') params.set('paymentStatus', paymentFilter);

      const res = await fetch(apiUrl(`/api/v1/admin/bookings?${params.toString()}`), { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setBookings(data.bookings || []);
        setTotalPages(data.totalPages || 1);
        setTotalElements(data.total || 0);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách vé:', err);
      showToast?.('Không thể kết nối đến Ticket Service', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, paymentFilter, showToast]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  // Hủy vé
  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const res = await fetch(apiUrl(`/api/v1/admin/bookings/${cancelTarget.id}/status`), {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ status: 'CANCELLED', paymentStatus: 'FAILED' })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Không thể hủy vé');
      }

      showToast?.(`Đã hủy thành công đơn vé #${cancelTarget.id}`, 'success');
      setCancelTarget(null);
      fetchBookings();
      fetchStats();
    } catch (err) {
      alert(err.message);
    } finally {
      setCancelling(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setPaymentFilter('ALL');
    setPage(0);
  };

  // Tính phần trăm đơn thành công
  const successRate = stats?.totalBookings
    ? Math.round(((stats.confirmedCount || 0) / stats.totalBookings) * 100)
    : 0;

  return (
    <>
      {/* ── Header ── */}
      <div className="admin-header">
        <div>
          <h2>Quản lý Đơn vé & Doanh thu</h2>
          <span className="admin-header-badge">Mock Cinema Vendor & VNPay Sandbox</span>
        </div>
        <button
          className="admin-btn admin-btn-ghost admin-btn-sm"
          onClick={() => { fetchStats(); fetchBookings(); }}
          title="Làm mới dữ liệu"
        >
          <RefreshCw className="w-4 h-4" /> Làm mới
        </button>
      </div>

      {/* ── 4 KPI Financial Cards ── */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="admin-stat-icon revenue"><DollarSign /></div>
          <div className="admin-stat-info">
            <h3>{statsLoading ? '...' : formatVND(stats?.totalRevenue)}</h3>
            <p>Doanh thu vé thực tế</p>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon bookings"><CheckCircle2 /></div>
          <div className="admin-stat-info">
            <h3>{statsLoading ? '...' : `${stats?.confirmedCount || 0} / ${stats?.totalBookings || 0}`}</h3>
            <p>Vé thành công ({successRate}%)</p>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon pending"><Clock /></div>
          <div className="admin-stat-info">
            <h3>{statsLoading ? '...' : (stats?.pendingCount ?? 0)}</h3>
            <p>Chờ thanh toán VNPay</p>
          </div>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon cancelled"><XCircle /></div>
          <div className="admin-stat-info">
            <h3>{statsLoading ? '...' : (stats?.cancelledCount ?? 0)}</h3>
            <p>Vé đã hủy / hoàn tiền</p>
          </div>
        </div>
      </div>

      {/* ── Analytics & Biểu đồ Section ── */}
      <div className="admin-analytics-grid">
        {/* Biểu đồ xu hướng */}
        <div className="admin-card">
          <div className="admin-card-header">
            <div className="admin-card-title">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Xu hướng Doanh thu theo ngày</span>
            </div>
            <div className="admin-chart-tabs">
              <button
                className={`admin-chart-tab ${chartTab === 'daily' ? 'active' : ''}`}
                onClick={() => setChartTab('daily')}
              >
                14 Ngày gần nhất
              </button>
              <button
                className={`admin-chart-tab ${chartTab === 'cinema' ? 'active' : ''}`}
                onClick={() => setChartTab('cinema')}
              >
                Theo Cụm rạp
              </button>
            </div>
          </div>

          {chartTab === 'daily' ? (
            <RevenueAreaChart data={stats?.revenueByDate || []} />
          ) : (
            <div className="admin-breakdown-list">
              {stats?.revenueByCinema?.map((c, idx) => {
                const brand = getBrandFromCinema(c.cinemaName);
                const pct = stats.totalRevenue ? Math.round((c.revenue / stats.totalRevenue) * 100) : 0;
                return (
                  <div key={idx} className="admin-breakdown-item">
                    <div className="admin-breakdown-header">
                      <div className="admin-breakdown-name">
                        <span className={`admin-brand-pill ${brand.cls}`}>{brand.label}</span>
                        <span>{c.cinemaName}</span>
                      </div>
                      <div className="admin-breakdown-value">
                        {formatVND(c.revenue)} <span style={{ color: '#86868b', fontSize: '0.72rem', fontWeight: 500 }}>({c.bookings} vé)</span>
                      </div>
                    </div>
                    <div className="admin-progress-track">
                      <div
                        className="admin-progress-fill"
                        style={{
                          width: `${pct}%`,
                          background: brand.cls === 'cgv' ? '#ef4444' : brand.cls === 'galaxy' ? '#3b82f6' : brand.cls === 'lotte' ? '#f43f5e' : '#06b6d4'
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top phim có doanh thu vé cao nhất */}
        <div className="admin-card">
          <div className="admin-card-header">
            <div className="admin-card-title">
              <Film className="w-4 h-4 text-orange-500" />
              <span>Top Phim Doanh Thu Cao</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {stats?.topMovies?.length > 0 ? (
              stats.topMovies.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: idx === 0 ? '#fff7ed' : '#fcfcfd',
                    border: '1px solid',
                    borderColor: idx === 0 ? '#ffedd5' : '#f0f0f2',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                    <span style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: idx === 0 ? '#ea580c' : '#e4e4e7',
                      color: idx === 0 ? '#ffffff' : '#3f3f46',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      flexShrink: 0
                    }}>
                      {idx + 1}
                    </span>
                    {m.moviePoster && (
                      <img
                        src={getPosterUrl(m.moviePoster, 'w92')}
                        alt=""
                        style={{
                          width: 26,
                          height: 38,
                          objectFit: 'cover',
                          borderRadius: 4,
                          border: '1px solid #e5e5ea',
                          flexShrink: 0
                        }}
                      />
                    )}
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1d1d1f' }}>
                        {m.movieTitle}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#71717a' }}>
                        {m.bookings} lượt đặt vé
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#059669', flexShrink: 0 }}>
                    {formatVND(m.revenue)}
                  </div>
                </div>
              ))
            ) : (
              <div className="admin-empty" style={{ padding: '20px 0' }}><p>Chưa có dữ liệu</p></div>
            )}
          </div>
        </div>
      </div>

      {/* ── Bảng Danh Sách Đơn Vé ── */}
      <div className="admin-table-wrapper">
        <div className="admin-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="admin-search-box" style={{ minWidth: 260, flex: 1 }}>
            <Search />
            <input
              placeholder="Tìm theo mã vé, tên phim, email user, mã VNPay..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(0); }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {/* Lọc trạng thái vé */}
            <select
              className="admin-select"
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(0); }}
              style={{ fontSize: '0.8rem', padding: '6px 12px', borderRadius: 8, border: '1px solid #d1d1d6' }}
            >
              <option value="ALL">Tất cả trạng thái vé</option>
              <option value="CONFIRMED">Đã xác nhận (CONFIRMED)</option>
              <option value="PENDING_PAYMENT">Chờ thanh toán (PENDING)</option>
              <option value="CANCELLED">Đã hủy (CANCELLED)</option>
            </select>

            {/* Lọc thanh toán */}
            <select
              className="admin-select"
              value={paymentFilter}
              onChange={e => { setPaymentFilter(e.target.value); setPage(0); }}
              style={{ fontSize: '0.8rem', padding: '6px 12px', borderRadius: 8, border: '1px solid #d1d1d6' }}
            >
              <option value="ALL">Tất cả thanh toán</option>
              <option value="PAID">Đã thanh toán (PAID)</option>
              <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
              <option value="FAILED">Thất bại (FAILED)</option>
            </select>

            {(search || statusFilter !== 'ALL' || paymentFilter !== 'ALL') && (
              <button className="admin-btn admin-btn-ghost admin-btn-sm" onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="admin-loading"><div className="admin-spinner" /> Đang tải dữ liệu đơn vé...</div>
        ) : bookings.length === 0 ? (
          <div className="admin-empty">
            <Ticket className="w-10 h-10 mx-auto text-gray-300" />
            <p>Không tìm thấy đơn vé nào phù hợp</p>
          </div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Phim</th>
                <th>Cụm rạp & Lịch chiếu</th>
                <th>Ghế</th>
                <th>Tổng tiền</th>
                <th>Trạng thái vé</th>
                <th>Thanh toán VNPay</th>
                <th>Ngày đặt</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map(b => {
                const brand = getBrandFromCinema(b.cinemaName);
                return (
                  <tr key={b.id}>
                    <td>
                      <span style={{ fontWeight: 700, fontFamily: 'monospace', color: '#1d1d1f', fontSize: '0.82rem' }}>
                        #{b.id}
                      </span>
                    </td>
                    <td>
                      <div className="admin-movie-cell">
                        <img
                          className="admin-movie-poster"
                          src={getPosterUrl(b.moviePoster, 'w92')}
                          alt=""
                        />
                        <div>
                          <div className="admin-movie-title">{b.movieTitle}</div>
                          <div className="admin-movie-original">User: {b.userId}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                          <span className={`admin-brand-pill ${brand.cls}`}>{brand.label}</span>
                          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#1d1d1f' }}>{b.cinemaName}</span>
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#6e6e73' }}>
                          {b.startTime} — {b.date} ({b.hallName || 'Phòng 1'})
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="admin-seat-chips">
                        {b.seats?.slice(0, 3).map((s, idx) => (
                          <span key={idx} className="admin-seat-chip">
                            {s.code || s}
                          </span>
                        ))}
                        {b.seats?.length > 3 && (
                          <span className="admin-seat-chip" style={{ background: '#e4e4e7' }}>
                            +{b.seats.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontWeight: 700, color: '#059669', fontSize: '0.85rem' }}>
                      {formatVND(b.totalAmount)}
                    </td>
                    <td>
                      <span className={`admin-badge ${String(b.status || '').toLowerCase()}`}>
                        {b.status}
                      </span>
                    </td>
                    <td>
                      <span className={`admin-badge ${String(b.paymentStatus || '').toLowerCase()}`}>
                        {b.paymentStatus === 'PAID' ? '✓ PAID' : b.paymentStatus === 'FAILED' ? '✕ FAILED' : 'UNPAID'}
                      </span>
                      {b.paymentBankCode && (
                        <div style={{ fontSize: '0.68rem', color: '#86868b', marginTop: 2 }}>
                          {b.paymentBankCode} {b.paymentTransactionNo ? `• ${b.paymentTransactionNo}` : ''}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.75rem', color: '#6e6e73' }}>
                      {formatDate(b.bookedAt)}
                    </td>
                    <td>
                      <div className="admin-actions-cell" style={{ justifyContent: 'flex-end' }}>
                        <button
                          className="admin-btn admin-btn-ghost admin-btn-sm"
                          onClick={() => setSelectedBooking(b)}
                          title="Xem chi tiết đơn vé"
                        >
                          <Eye className="w-3.5 h-3.5" /> Chi tiết
                        </button>
                        {b.status === 'PENDING_PAYMENT' && (
                          <button
                            className="admin-btn admin-btn-danger admin-btn-sm"
                            onClick={() => setCancelTarget(b)}
                            title="Hủy vé & giải phóng ghế"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Hủy
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {/* Phân trang */}
        {totalPages > 1 && (
          <div className="admin-pagination">
            <span className="admin-pagination-info">
              Trang {page + 1} / {totalPages} — {totalElements} kết quả
            </span>
            <div className="admin-pagination-buttons">
              <button
                className="admin-page-btn"
                disabled={page === 0}
                onClick={() => setPage(p => Math.max(0, p - 1))}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i)
                .filter(p => Math.abs(p - page) <= 2)
                .map(p => (
                  <button
                    key={p}
                    className={`admin-page-btn ${p === page ? 'active' : ''}`}
                    onClick={() => setPage(p)}
                  >
                    {p + 1}
                  </button>
                ))}
              <button
                className="admin-page-btn"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Modal Chi tiết Vé ── */}
      {selectedBooking && (
        <BookingDetailModal
          booking={selectedBooking}
          onClose={() => setSelectedBooking(null)}
          onCancelBooking={booking => setCancelTarget(booking)}
        />
      )}

      {/* ── Modal Xác nhận Hủy vé ── */}
      {cancelTarget && (
        <div className="admin-modal-overlay" onClick={() => setCancelTarget(null)}>
          <div className="admin-modal admin-confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="admin-modal-body">
              <p>
                Bạn có chắc chắn muốn hủy đơn vé <strong>#{cancelTarget.id}</strong> ({cancelTarget.movieTitle} — {cancelTarget.cinemaName})?
                <br />
                <span style={{ fontSize: '0.8rem', color: '#dc2626', marginTop: 6, display: 'inline-block' }}>
                  Hành động này sẽ cập nhật trạng thái đơn sang CANCELLED và giải phóng ghế trên hệ thống phòng chiếu.
                </span>
              </p>
              <div className="admin-confirm-actions">
                <button
                  className="admin-btn admin-btn-ghost"
                  onClick={() => setCancelTarget(null)}
                  disabled={cancelling}
                >
                  Không
                </button>
                <button
                  className="admin-btn admin-btn-danger"
                  onClick={handleConfirmCancel}
                  disabled={cancelling}
                >
                  {cancelling ? 'Đang hủy...' : 'Hủy vé ngay'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
