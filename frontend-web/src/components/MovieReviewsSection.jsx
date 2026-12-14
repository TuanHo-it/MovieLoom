import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, Ticket } from 'lucide-react';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

const REVIEW_LIMIT = 1000;
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' });
const secondaryButton = 'rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-gray-200 transition hover:bg-white/10 disabled:opacity-40';
const reviewActions = {
    create: {
        title: 'Gửi nhận xét?',
        description: 'Nhận xét sẽ hiển thị trên trang phim sau khi được duyệt.',
        label: 'Gửi nhận xét',
    },
    update: {
        title: 'Cập nhật nhận xét?',
        description: 'Nhận xét sẽ quay lại hàng chờ và hiển thị sau khi nội dung mới được duyệt.',
        label: 'Cập nhật nhận xét',
    },
    delete: {
        title: 'Xóa nhận xét?',
        description: 'Nhận xét sẽ bị xóa khỏi trang phim. Điểm bạn đã chấm vẫn được lưu.',
        label: 'Xóa nhận xét',
    },
};
const moderationLabels = {
    PENDING: { label: 'Chờ duyệt', style: 'text-amber-200' },
    APPROVED: { label: 'Đã duyệt', style: 'text-teal-200' },
    REJECTED: { label: 'Bị từ chối', style: 'text-red-300' },
};

function ReviewCard({ review, score }) {
    const updated = review.updatedAt !== review.createdAt;
    const initial = Array.from(review.authorName.trim())[0]?.toLocaleUpperCase('vi-VN') || '?';

    return (
        <li className="rounded-xl border border-white/10 bg-[#121215] p-4 sm:p-5">
            <div className="flex items-start gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400/10 font-semibold text-amber-300">
                    {initial}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="break-words font-semibold text-white">{review.authorName}</h3>
                        {review.verifiedBuyer && (
                            <span title="Thành viên đã đặt vé xem phim này trên MovieLoom" className="inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-400/10 px-2 py-0.5 text-xs font-medium text-teal-200">
                                <Ticket size={13} aria-hidden="true" /> Đã mua vé
                            </span>
                        )}
                    </div>
                    <time dateTime={review.updatedAt} className="text-xs text-gray-400">
                        {updated ? 'Đã sửa ' : ''}{dateFormat.format(new Date(review.updatedAt))}
                    </time>
                </div>
                {score != null && score > 0 && (
                    <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-amber-300">
                        <Star size={15} fill="currentColor" aria-hidden="true" /> {score}/10
                    </span>
                )}
            </div>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-gray-200 [overflow-wrap:anywhere]">
                {review.comment}
            </p>
        </li>
    );
}

export default function MovieReviewsSection({ movieId, userRating }) {
    const [token, setToken] = useState(getValidToken);
    const [page, setPage] = useState(0);
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState(null);
    const [draft, setDraft] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [editError, setEditError] = useState('');
    const [notice, setNotice] = useState('');
    const [pendingAction, setPendingAction] = useState(null);
    const dialogRef = useRef(null);
    const submissionInFlight = useRef(false);
    const url = apiUrl(`/api/v1/ratings/movie/${movieId}/reviews`);

    useEffect(() => {
        const updateSession = () => {
            setToken(getValidToken());
            setDraft(null);
            setResult(null);
            setPage(0);
            setRevision((value) => value + 1);
            setEditError('');
            setNotice('');
            setPendingAction(null);
        };
        window.addEventListener('auth-change', updateSession);
        return () => window.removeEventListener('auth-change', updateSession);
    }, []);

    useEffect(() => {
        const controller = new AbortController();

        async function loadReviews() {
            setLoading(true);
            setLoadError('');
            try {
                const response = await fetch(`${url}?page=${page}&size=10`, {
                    signal: controller.signal,
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                });
                if (token && handleAuthError(response)) return;
                if (!response.ok) throw new Error('Chưa tải được nhận xét.');
                const data = await response.json();
                if (controller.signal.aborted) return;
                setResult(data);
                setDraft((current) => current ?? data.myReview?.comment ?? '');
            } catch {
                if (!controller.signal.aborted) setLoadError('Chưa tải được nhận xét.');
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }

        loadReviews();
        return () => controller.abort();
    }, [url, token, page, revision]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (pendingAction && !dialog.open) dialog.showModal();
        if (!pendingAction && dialog.open) dialog.close();
    }, [pendingAction]);

    async function changeReview(method) {
        const currentToken = getValidToken();
        if (!currentToken || currentToken !== token || submissionInFlight.current) return;
        submissionInFlight.current = true;
        setSaving(true);
        setEditError('');
        setNotice('');
        try {
            const headers = { Authorization: `Bearer ${currentToken}` };
            const options = { method, headers };
            if (method === 'PUT') {
                headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify({ comment: draft.trim() });
            }
            const response = await fetch(url, options);
            if (handleAuthError(response)) return;
            if (!response.ok) {
                const data = await response.json().catch(() => null);
                throw new Error(data?.message || 'Chưa lưu được thay đổi. Vui lòng thử lại.');
            }
            setDraft(null);
            setLoading(true);
            setPage(0);
            setRevision((value) => value + 1);
            setNotice(method === 'DELETE' ? 'Đã xóa nhận xét.' : 'Đã gửi nhận xét để duyệt.');
        } catch (error) {
            setEditError(error.message);
        } finally {
            submissionInFlight.current = false;
            setSaving(false);
        }
    }

    const myReview = result?.myReview;
    const moderation = moderationLabels[myReview?.moderationStatus];
    const comment = draft ?? '';
    const characterCount = Array.from(comment).length;
    const canSave = comment.trim() && comment.trim() !== (myReview?.comment ?? '');
    const confirmation = pendingAction ? reviewActions[pendingAction] : null;

    return (
        <section aria-labelledby="movie-reviews-title" className="mx-auto max-w-7xl px-4 pb-10 sm:px-8 lg:px-12">
            <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id="movie-reviews-title" className="text-2xl font-bold text-white">Nhận xét về phim</h2>
                {result && <span className="text-sm text-gray-400">{result.totalReviews.toLocaleString('vi-VN')} nhận xét</span>}
            </div>

            {!token && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#121215] p-4">
                    <p className="text-sm text-gray-200">Đăng nhập để chia sẻ cảm nhận của bạn về bộ phim.</p>
                    <Link className={secondaryButton} to="/login">Đăng nhập</Link>
                </div>
            )}

            {token && result && (
                <form className="mb-5 space-y-3 rounded-xl border border-white/10 bg-[#121215] p-4 sm:p-5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (canSave && !saving && !loading) setPendingAction(myReview ? 'update' : 'create');
                    }}>
                    <div className="flex flex-wrap justify-between gap-2">
                        <label htmlFor="movie-review-comment" className="font-semibold text-white">Nhận xét của bạn</label>
                        {userRating > 0 && (
                            <span className="flex items-center gap-1 text-sm text-amber-300">
                                <Star size={15} fill="currentColor" aria-hidden="true" /> Điểm bạn đã chấm {userRating}/10
                            </span>
                        )}
                    </div>
                    {moderation && (
                        <p className={`text-sm ${moderation.style} [overflow-wrap:anywhere]`}>
                            {moderation.label}
                            {myReview.moderationStatus === 'REJECTED' && myReview.moderationReason && (
                                <span className="block text-gray-300">Lý do: {myReview.moderationReason}</span>
                            )}
                        </p>
                    )}
                    <textarea id="movie-review-comment" rows={4} value={comment}
                        placeholder="Bạn ấn tượng điều gì ở bộ phim này?"
                        aria-describedby="movie-review-length"
                        disabled={saving}
                        onChange={(event) => setDraft(Array.from(event.target.value).slice(0, REVIEW_LIMIT).join(''))}
                        className="w-full resize-y rounded-lg border border-white/15 bg-[#09090a] px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-amber-400 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-3">
                        <button type="submit" disabled={!canSave || saving || loading}
                            className="rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-black transition enabled:hover:bg-amber-300 disabled:opacity-40">
                            {myReview ? 'Cập nhật nhận xét' : 'Gửi nhận xét'}
                        </button>
                        {myReview && (
                            <button type="button" disabled={saving || loading} onClick={() => setPendingAction('delete')} className={secondaryButton}>
                                Xóa nhận xét
                            </button>
                        )}
                        <span id="movie-review-length" className="ml-auto text-xs tabular-nums text-gray-400">
                            {characterCount}/{REVIEW_LIMIT}
                        </span>
                    </div>
                </form>
            )}

            {saving && <p role="status" className="mb-4 text-sm text-gray-400">Đang lưu thay đổi…</p>}
            {notice && <p role="status" className="mb-4 text-sm text-teal-200">{notice}</p>}
            {editError && <p role="alert" className="mb-4 text-sm text-red-300">{editError}</p>}

            <dialog ref={dialogRef} aria-labelledby="review-confirm-title" aria-describedby="review-confirm-description"
                onCancel={(event) => {
                    event.preventDefault();
                    setPendingAction(null);
                }}
                className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-white/15 bg-[#121215] p-5 text-white backdrop:bg-black/75 sm:p-6">
                {confirmation && (
                    <>
                        <h3 id="review-confirm-title" className="text-lg font-bold">{confirmation.title}</h3>
                        <p id="review-confirm-description" className="mt-2 text-sm leading-relaxed text-gray-300">
                            {confirmation.description}
                        </p>
                        <div className="mt-5 flex flex-wrap justify-end gap-3">
                            <button type="button" className={secondaryButton} onClick={() => setPendingAction(null)}>
                                Quay lại
                            </button>
                            <button type="button" disabled={saving}
                                className={`rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-40 ${pendingAction === 'delete'
                                    ? 'bg-red-500 text-white hover:bg-red-400'
                                    : 'bg-amber-400 text-black hover:bg-amber-300'}`}
                                onClick={() => {
                                    setPendingAction(null);
                                    changeReview(pendingAction === 'delete' ? 'DELETE' : 'PUT');
                                }}>
                                {confirmation.label}
                            </button>
                        </div>
                    </>
                )}
            </dialog>

            {loading && <p role="status" className="text-sm text-gray-400">Đang tải nhận xét…</p>}
            {loadError && (
                <div className="flex flex-wrap items-center gap-3">
                    <p role="alert" className="text-sm text-red-300">{loadError}</p>
                    <button type="button" className={secondaryButton} onClick={() => setRevision((value) => value + 1)}>
                        Thử lại
                    </button>
                </div>
            )}
            {!loading && !loadError && result && (
                <>
                    {result.reviews.length ? (
                        <ul className="space-y-3">
                            {result.reviews.map((review) => (
                                <ReviewCard key={review.id} review={review}
                                    score={review.id === myReview?.id ? userRating : review.score} />
                            ))}
                        </ul>
                    ) : (
                        <p className="rounded-xl border border-white/10 bg-[#121215] p-4 text-sm text-gray-400">Chưa có nhận xét về phim này.</p>
                    )}
                    {(page > 0 || result.hasNext) && (
                        <nav aria-label="Trang nhận xét" className="mt-4 flex items-center justify-end gap-3">
                            <button type="button" className={secondaryButton} disabled={page === 0}
                                onClick={() => setPage((value) => value - 1)}>Trang trước</button>
                            <span className="text-sm text-gray-400">Trang {page + 1}</span>
                            <button type="button" className={secondaryButton} disabled={!result.hasNext}
                                onClick={() => setPage((value) => value + 1)}>Trang sau</button>
                        </nav>
                    )}
                </>
            )}
        </section>
    );
}
