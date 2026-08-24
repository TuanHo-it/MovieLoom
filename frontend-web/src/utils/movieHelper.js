export function getPosterUrl(movieOrPath, size = 'w342') {
  if (!movieOrPath) return 'https://via.placeholder.com/342x513?text=No+Poster';

  // Nếu truyền vào cả object movie thay vì string path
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