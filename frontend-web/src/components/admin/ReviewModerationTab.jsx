import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiUrl } from '../../config/api';
import { getValidToken } from '../../utils/authHelper';

const PAGE_SIZE = 10;
const filters = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
];
const endpoint = '/api/v1/admin/reviews';

export default function ReviewModerationTab({ showToast }) {
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [queue, setQueue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const acting = useRef(false);

  useEffect(() => {
    const abort = new AbortController();

    async function loadQueue() {
      setLoading(true);
      setError('');
      try {
        const token = getValidToken();
        if (!token) throw new Error('Bạn cần đăng nhập bằng tài khoản quản trị.');
        const query = new URLSearchParams({ status, page, size: PAGE_SIZE });
        const response = await fetch(apiUrl(`${endpoint}?${query}`), {
          signal: abort.signal,
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('Không thể tải danh sách nhận xét.');
        const result = await response.json();
        if (!abort.signal.aborted) setQueue(result);
      } catch (e) {
        if (!abort.signal.aborted) setError(e.message);
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }

    loadQueue();
    return () => abort.abort();
  }, [status, page, reload]);

  async function decide(review, decision) {
    if (acting.current) return;
    acting.current = true;
    setSaving(true);
    try {
      const token = getValidToken();
      if (!token) throw new Error('Bạn cần đăng nhập bằng tài khoản quản trị.');
      const response = await fetch(apiUrl(`${endpoint}/${review.id}`), {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: review.revision, status: decision, reason }),
      });
      if (response.status === 409) {
        setRejecting(null);
        setReload((value) => value + 1);
        throw new Error('Nhận xét vừa thay đổi hoặc đã được xử lý. Danh sách đang được tải lại.');
      }
      if (!response.ok) throw new Error('Chưa lưu được quyết định kiểm duyệt.');
      showToast(decision === 'APPROVED' ? 'Đã duyệt nhận xét.' : 'Đã từ chối nhận xét.', 'success');
      setRejecting(null);
      setReason('');
      if (queue.reviews.length === 1 && page > 0) setPage((value) => value - 1);
      setLoading(true);
      setReload((value) => value + 1);
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      acting.current = false;
      setSaving(false);
    }
  }

  return (
    <section aria-label="Kiểm duyệt nhận xét">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-xl font-semibold">Kiểm duyệt nhận xét</h2>
        <div className="admin-form-group">
          <label htmlFor="review-status-filter">Trạng thái</label>
          <select id="review-status-filter" value={status} disabled={saving}
            onChange={(event) => {
              setStatus(event.target.value);
              setLoading(true);
              setPage(0);
              setRejecting(null);
              setReason('');
            }}>
            {filters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
        </div>
      </div>

      {loading && <p role="status">Đang tải danh sách nhận xét…</p>}
      {!loading && error && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert">{error}</p>
          <button className="admin-btn admin-btn-ghost" onClick={() => setReload((value) => value + 1)}>Thử lại</button>
        </div>
      )}
      {!loading && !error && queue && (
        <>
          {queue.reviews.length === 0 && <p>Không có nhận xét ở trạng thái này.</p>}
          {queue.reviews.length > 0 && <p className="mb-3 text-sm opacity-70">{queue.totalReviews} nhận xét</p>}
          <ul className="space-y-4">
            {queue.reviews.map((review) => (
              <li key={review.id} className="admin-card">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold [overflow-wrap:anywhere]">{review.authorName}</h3>
                  <Link to={`/movie/${review.movieId}`} className="text-sm underline underline-offset-2">Phim #{review.movieId}</Link>
                </div>
                <time dateTime={review.updatedAt} className="text-xs opacity-70">
                  {new Date(review.updatedAt).toLocaleString('vi-VN')}
                </time>
                <p className="my-3 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{review.comment}</p>
                {status === 'REJECTED' && review.reason && (
                  <p className="text-sm [overflow-wrap:anywhere]">Lý do từ chối: {review.reason}</p>
                )}
                {rejecting === review.id ? (
                  <form onSubmit={(event) => { event.preventDefault(); decide(review, 'REJECTED'); }}>
                    <div className="admin-form-group">
                      <label htmlFor="review-moderation-reason">Lý do từ chối (tùy chọn)</label>
                      <textarea id="review-moderation-reason" rows={2} value={reason} maxLength={500}
                        disabled={saving} onChange={(event) => setReason(event.target.value)} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="admin-btn admin-btn-ghost" disabled={saving}
                        onClick={() => setRejecting(null)}>Quay lại</button>
                      <button type="submit" className="admin-btn admin-btn-danger" disabled={saving}>Xác nhận từ chối</button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(status === 'PENDING' || status === 'REJECTED') && (
                      <button className="admin-btn admin-btn-primary" disabled={saving || rejecting != null}
                        onClick={() => decide(review, 'APPROVED')}>
                        {status === 'REJECTED' ? 'Duyệt lại' : 'Duyệt'}
                      </button>
                    )}
                    {status !== 'REJECTED' && (
                      <button className="admin-btn admin-btn-ghost" disabled={saving || rejecting != null}
                        onClick={() => { setReason(''); setRejecting(review.id); }}>
                        {status === 'APPROVED' ? 'Ẩn nhận xét' : 'Từ chối'}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {(page > 0 || queue.hasNext) && (
            <nav aria-label="Trang kiểm duyệt" className="mt-4 flex items-center justify-end gap-3">
              <button className="admin-btn admin-btn-ghost" disabled={saving || page === 0}
                onClick={() => { setRejecting(null); setPage((value) => value - 1); }}>Trang trước</button>
              <span>Trang {page + 1}</span>
              <button className="admin-btn admin-btn-ghost" disabled={saving || !queue.hasNext}
                onClick={() => { setRejecting(null); setPage((value) => value + 1); }}>Trang sau</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
