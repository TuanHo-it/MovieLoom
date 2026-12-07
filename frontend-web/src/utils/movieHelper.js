export function getPosterUrl(movieOrPath, size = 'w342') {
  if (!movieOrPath) return 'https://via.placeholder.com/342x513?text=No+Poster';

  // Ho tro truyen vao object movie hoac chuoi duong dan
  let path = typeof movieOrPath === 'string' 
    ? movieOrPath 
    : (movieOrPath.posterPath || movieOrPath.poster_path || movieOrPath.poster);

  if (!path) return 'https://via.placeholder.com/342x513?text=No+Poster';
  if (path.startsWith('http')) return path;

  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${cleanPath}`;
}

export function getBackdropOrYoutubeThumbnail(movie) {
  if (!movie) return 'https://via.placeholder.com/1280x720?text=No+Backdrop';

  const backdrop = movie.backdropPath || movie.backdrop_path;
  if (backdrop) {
    return backdrop.startsWith('http')
      ? backdrop
      : `https://image.tmdb.org/t/p/original${backdrop.startsWith('/') ? backdrop : `/${backdrop}`}`;
  }

  const trailerKey = movie.trailerYoutubeKey || movie.trailer_youtube_key;
  if (trailerKey) {
    return `https://img.youtube.com/vi/${trailerKey}/hqdefault.jpg`;
  }

  const poster = movie.posterPath || movie.poster_path;
  if (poster) {
    return getPosterUrl(poster, 'w780');
  }

  return 'https://via.placeholder.com/1280x720?text=No+Backdrop';
}

const MULTI_WORD_GENRES = [
  { pattern: /science\s+fiction/gi, label: 'Science Fiction' },
  { pattern: /tv\s+movie/gi, label: 'TV Movie' },
];

export function parseGenres(genresInput) {
  if (!genresInput) return [];
  if (Array.isArray(genresInput)) {
    return genresInput
      .flatMap((item) => parseGenres(String(item || '')))
      .filter(Boolean);
  }

  let text = String(genresInput).trim();
  if (!text) return [];

  const foundMulti = [];
  MULTI_WORD_GENRES.forEach(({ pattern, label }, idx) => {
    if (pattern.test(text)) {
      const token = `__MW_GENRE_${idx}__`;
      text = text.replace(pattern, ` ${token} `);
      foundMulti[idx] = { token, label };
    }
  });

  const rawTokens = text
    .replace(/[,;|•]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set();
  const result = [];
  for (const raw of rawTokens) {
    const mw = foundMulti.find((entry) => entry && entry.token === raw);
    const label = mw ? mw.label : raw;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(label);
    }
  }
  return result;
}