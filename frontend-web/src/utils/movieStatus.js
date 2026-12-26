export const movieLabels = {
  upcoming: 'Sắp chiếu',
  released: 'Đã phát hành',
};

const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export function movieStatus(movie, now = new Date()) {
  const status = String(movie?.status || '').trim().toLowerCase();
  // Nếu có trạng thái, trả về trạng thái đó. Nếu không, suy ra từ ngày phát hành.
  if (status) return status === 'showing' ? 'released' : status;
  const date = String(movie?.releaseDate || movie?.release_date || '').slice(0, 10);
  const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
  return hasDate && date > vietnamDate.format(now) ? 'upcoming' : 'released';
}

// đánh giá phim để hiển thị trong danh mục (catalog), chỉ hiển thị nếu phim đã phát hành và có đánh giá hợp lệ
export function catalogScore(movie) {
  if (!movie || movieStatus(movie) === 'upcoming') return null;
  const value = Number(movie.voteAverage ?? movie.vote_average);
  const count = movie.voteCount ?? movie.vote_count;
  if (count != null && !(Number(count) > 0)) return null;
  return Number.isFinite(value) && value > 0 && value <= 10 ? value.toFixed(1) : null;
}
