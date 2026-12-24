import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, X, Star, Clock, Film, User, Tag,
  ArrowRight, History, Sparkles, Loader2
} from 'lucide-react';
import { apiUrl } from '../config/api';
import { getPosterUrl, parseGenres } from '../utils/movieHelper';

const RECENT_SEARCHES_KEY = 'movieloom_recent_searches_v1';
const MAX_RECENT_SEARCHES = 6;
const SUGGESTION_CACHE = new Map();
const MAX_CACHE_ENTRIES = 40;

const GENRE_VI_LABELS = {
  Action: 'Hành Động',
  Adventure: 'Phiêu Lưu',
  Animation: 'Hoạt Hình',
  Comedy: 'Hài Hước',
  Crime: 'Tội Phạm',
  Documentary: 'Tài Liệu',
  Drama: 'Tâm Lý',
  Family: 'Gia Đình',
  Fantasy: 'Giả Tưởng',
  History: 'Lịch Sử',
  Horror: 'Kinh Dị',
  Music: 'Âm Nhạc',
  Mystery: 'Bí Ẩn',
  Romance: 'Lãng Mạn',
  'Science Fiction': 'Khoa Học Viễn Tưởng',
  Thriller: 'Giật Gân',
  War: 'Chiến Tranh',
  Western: 'Miền Tây'
};

const QUICK_SUGGESTIONS = [
  { label: 'Hành động', type: 'genre', value: 'Action' },
  { label: 'Khoa học viễn tưởng', type: 'genre', value: 'Science Fiction' },
  { label: 'Hoạt hình', type: 'genre', value: 'Animation' },
  { label: 'Kinh dị', type: 'genre', value: 'Horror' }
];

function stripAccents(str = '') {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function HighlightMatch({ text = '', query = '' }) {
  const cleanQuery = query.trim();
  if (!text || !cleanQuery) return <>{text}</>;

  const normText = stripAccents(text);
  const normQuery = stripAccents(cleanQuery);
  if (!normQuery || normText.length !== text.length) {
    return <>{text}</>;
  }

  const idx = normText.indexOf(normQuery);
  if (idx === -1) return <>{text}</>;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + normQuery.length);
  const after = text.slice(idx + normQuery.length);

  return (
    <>
      {before}
      <mark className="bg-[#ffb800]/25 text-brand-text font-bold rounded px-0.5">{match}</mark>
      {after}
    </>
  );
}

function loadRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string' && s.trim()).slice(0, MAX_RECENT_SEARCHES) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term) {
  const clean = (term || '').trim();
  if (!clean) return loadRecentSearches();
  try {
    const current = loadRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase());
    const updated = [clean, ...current].slice(0, MAX_RECENT_SEARCHES);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export default function LiveSearchBox({
  value,
  onChange,
  onSubmitSearch,
  onClearSearch,
  placeholder = 'Tìm phim, đạo diễn, diễn viên...',
  variant = 'navbar',
  autoFocus = false,
  onAfterNavigate
}) {
  const navigate = useNavigate();
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(value || '');
  const query = isControlled ? value : internalValue;

  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState({
    movies: [],
    people: [],
    genres: [],
    totalMatches: 0
  });
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches());
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const setQueryValue = (nextVal) => {
    if (!isControlled) {
      setInternalValue(nextVal);
    }
    if (onChange) {
      onChange(nextVal);
    }
  };

  // Dong bo xoa lich su tim kiem khi nguoi dung dang xuat
  useEffect(() => {
    const syncRecent = () => setRecentSearches(loadRecentSearches());
    window.addEventListener('auth-change', syncRecent);
    return () => window.removeEventListener('auth-change', syncRecent);
  }, []);

  // Dong dropdown khi click ra ngoai
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Goi API goi y truc tiep co debounce 180ms + cache + AbortController
  useEffect(() => {
    const trimmed = (query || '').trim();
    if (!trimmed) {
      setSuggestions({ movies: [], people: [], genres: [], totalMatches: 0 });
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    if (SUGGESTION_CACHE.has(cacheKey)) {
      setSuggestions(SUGGESTION_CACHE.get(cacheKey));
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        let result = null;
        const res = await fetch(
          apiUrl(`/api/v1/movies/suggestions?q=${encodeURIComponent(trimmed)}&limit=6`),
          { signal: controller.signal }
        );

        if (res.ok) {
          const data = await res.json();
          result = {
            movies: Array.isArray(data.movies) ? data.movies : [],
            people: Array.isArray(data.people) ? data.people : [],
            genres: Array.isArray(data.genres) ? data.genres : [],
            totalMatches: Number(data.totalMatches || (data.movies ? data.movies.length : 0))
          };
        } else {
          // Fallback tuong thich nguoc neu backend chua cap nhat endpoint /suggestions
          const fbRes = await fetch(
            apiUrl(`/api/v1/movies?keyword=${encodeURIComponent(trimmed)}&size=6`),
            { signal: controller.signal }
          );
          if (fbRes.ok) {
            const fbData = await fbRes.json();
            result = {
              movies: Array.isArray(fbData.content) ? fbData.content : [],
              people: [],
              genres: [],
              totalMatches: Number(fbData.totalElements || 0)
            };
          }
        }

        if (result && !controller.signal.aborted) {
          if (SUGGESTION_CACHE.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = SUGGESTION_CACHE.keys().next().value;
            SUGGESTION_CACHE.delete(oldestKey);
          }
          SUGGESTION_CACHE.set(cacheKey, result);
          setSuggestions(result);
          setActiveIndex(-1);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.warn('Live search suggestion error:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Danh sach cac muc co the di chuyen bang phim mui ten Up / Down
  const navigableItems = useMemo(() => {
    const trimmed = (query || '').trim();
    if (!trimmed) {
      return recentSearches.map((term) => ({ kind: 'recent', term }));
    }
    const items = [];
    suggestions.genres.forEach((g) => items.push({ kind: 'genre', genre: g }));
    suggestions.people.forEach((p) => items.push({ kind: 'person', person: p }));
    suggestions.movies.forEach((m) => items.push({ kind: 'movie', movie: m }));
    return items;
  }, [query, recentSearches, suggestions]);

  const finishInteraction = () => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (onAfterNavigate) {
      onAfterNavigate();
    }
  };

  const executeFullSearch = (rawTerm) => {
    const clean = (rawTerm || '').trim();
    if (!clean) return;
    setRecentSearches(saveRecentSearch(clean));
    finishInteraction();
    if (onSubmitSearch) {
      onSubmitSearch(clean);
    } else {
      navigate(`/movies?q=${encodeURIComponent(clean)}`);
    }
  };

  const handleSelectMovie = (movie) => {
    const id = movie?.id || movie?.movie_id;
    if (!id) return;
    if ((query || '').trim()) {
      setRecentSearches(saveRecentSearch(movie.title || query.trim()));
    }
    finishInteraction();
    navigate(`/movie/${id}`);
  };

  const handleSelectPerson = (person) => {
    if (!person?.name) return;
    setRecentSearches(saveRecentSearch(person.name));
    finishInteraction();
    if (person.role === 'ACTOR') {
      navigate(`/actor/${encodeURIComponent(person.name)}`);
    } else {
      if (onSubmitSearch) {
        setQueryValue(person.name);
        onSubmitSearch(person.name);
      } else {
        navigate(`/movies?q=${encodeURIComponent(person.name)}`);
      }
    }
  };

  const handleSelectGenre = (genreKey) => {
    if (!genreKey) return;
    finishInteraction();
    navigate(`/movies?genre=${encodeURIComponent(genreKey)}`);
  };

  const handleRemoveRecent = (e, term) => {
    e.stopPropagation();
    try {
      const next = recentSearches.filter((item) => item !== term);
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      setRecentSearches(next);
    } catch {
      // ignore
    }
  };

  const handleClearAllRecent = (e) => {
    e.stopPropagation();
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
      setRecentSearches([]);
    } catch {
      // ignore
    }
  };

  const handleInputClear = () => {
    setQueryValue('');
    setSuggestions({ movies: [], people: [], genres: [], totalMatches: 0 });
    setActiveIndex(-1);
    if (onClearSearch) {
      onClearSearch();
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (e.key === 'ArrowDown') {
      if (navigableItems.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % navigableItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (navigableItems.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? navigableItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && activeIndex < navigableItems.length) {
        e.preventDefault();
        const item = navigableItems[activeIndex];
        if (item.kind === 'movie') handleSelectMovie(item.movie);
        else if (item.kind === 'person') handleSelectPerson(item.person);
        else if (item.kind === 'genre') handleSelectGenre(item.genre.key);
        else if (item.kind === 'recent') {
          setQueryValue(item.term);
          executeFullSearch(item.term);
        }
      }
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    executeFullSearch(query);
  };

  const trimmedQuery = (query || '').trim();
  const hasAnyResults =
    suggestions.movies.length > 0 ||
    suggestions.people.length > 0 ||
    suggestions.genres.length > 0;

  const isCatalogVariant = variant === 'catalog';
  const isMobileVariant = variant === 'mobile';

  const inputClassName = isCatalogVariant
    ? 'w-full text-sm text-ink-primary placeholder-ink-muted rounded-xl pl-10 pr-10 py-2.5 bg-surface-elevated/85 border border-line-subtle shadow-sm backdrop-blur-md focus:outline-none focus:border-brand-border focus:ring-2 focus:ring-[#ffb800]/15 transition'
    : isMobileVariant
      ? 'w-full bg-surface-subtle text-base text-ink-primary placeholder-ink-muted rounded-lg pl-9 pr-9 py-2.5 border border-line-subtle focus:outline-none focus:border-brand-border transition'
      : 'w-full bg-surface-subtle text-sm text-ink-primary placeholder-ink-muted rounded-lg pl-9 pr-8 py-2 border border-line-subtle focus:outline-none focus:border-brand-border focus:bg-surface-elevated transition';

  const dropdownPositionClass = isMobileVariant
    ? 'mt-2 w-full'
    : isCatalogVariant
      ? 'absolute left-0 right-0 top-full mt-2 z-50'
      : 'absolute right-0 top-full mt-2 w-[340px] sm:w-[400px] z-50';

  let cursorCounter = -1;

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleFormSubmit} className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-label="Tìm kiếm phim"
          autoFocus={autoFocus}
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQueryValue(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={inputClassName}
        />
        <Search
          className={`absolute ${isCatalogVariant ? 'left-3.5 top-3' : isMobileVariant ? 'left-3 top-3.5' : 'left-3 top-2.5'} w-4 h-4 text-ink-muted pointer-events-none`}
        />
        {loading ? (
          <Loader2
            className={`absolute ${isCatalogVariant ? 'right-3.5 top-3' : 'right-2.5 top-2.5'} w-4 h-4 text-brand-text animate-spin`}
          />
        ) : query ? (
          <button
            type="button"
            onClick={handleInputClear}
            aria-label="Xóa từ khóa tìm kiếm"
            className={`absolute ${isCatalogVariant ? 'right-3.5 top-3' : isMobileVariant ? 'right-3 top-3.5' : 'right-2.5 top-2.5'} text-ink-muted hover:text-ink-primary cursor-pointer transition-colors`}
          >
            <X size={14} />
          </button>
        ) : null}
      </form>

      {isOpen && (
        <div
          className={`${dropdownPositionClass} rounded-2xl bg-surface-elevated border border-line-strong shadow-2xl overflow-hidden backdrop-blur-xl`}
        >
          {!trimmedQuery ? (
            /* Khi chua nhap tu khoa: Hien thi lich su tim kiem & goi y nhanh */
            <div className="p-3 space-y-3">
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-1.5 mb-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                      <History size={12} className="text-brand-text" /> Tìm kiếm gần đây
                    </span>
                    <button
                      type="button"
                      onClick={handleClearAllRecent}
                      className="text-[11px] text-ink-muted hover:text-rose-500 transition cursor-pointer"
                    >
                      Xóa tất cả
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {recentSearches.map((term, idx) => {
                      const isSelected = activeIndex === idx;
                      return (
                        <div
                          key={term}
                          onClick={() => {
                            setQueryValue(term);
                            executeFullSearch(term);
                          }}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition ${
                            isSelected
                              ? 'bg-brand-soft text-brand-text font-semibold'
                              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                          }`}
                        >
                          <span className="truncate pr-2">{term}</span>
                          <button
                            type="button"
                            onClick={(e) => handleRemoveRecent(e, term)}
                            aria-label={`Xóa ${term}`}
                            className="p-0.5 text-ink-muted hover:text-rose-500 rounded transition cursor-pointer shrink-0"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <span className="block px-1.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                  <Sparkles size={12} className="text-brand-text" /> Khám phá nhanh
                </span>
                <div className="flex flex-wrap gap-1.5 px-1">
                  {QUICK_SUGGESTIONS.map((chip) => (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() => handleSelectGenre(chip.value)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-subtle hover:bg-brand-soft text-ink-secondary hover:text-brand-text border border-line-subtle hover:border-brand-border transition cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : loading && !hasAnyResults ? (
            /* Dang tai lan dau */
            <div className="p-6 flex items-center justify-center gap-2.5 text-xs text-ink-muted">
              <Loader2 size={15} className="animate-spin text-brand-text" />
              <span>Đang tìm gợi ý cho &ldquo;{trimmedQuery}&rdquo;...</span>
            </div>
          ) : !hasAnyResults ? (
            /* Khong co ket qua khop */
            <div className="p-5 text-center space-y-1.5">
              <p className="text-xs font-semibold text-ink-primary">
                Không tìm thấy gợi ý khớp với &ldquo;{trimmedQuery}&rdquo;
              </p>
              <p className="text-[11px] text-ink-muted">
                Thử kiểm tra lại chính tả, tên tiếng Anh của phim hoặc tên diễn viên.
              </p>
            </div>
          ) : (
            /* Danh sach goi y truc tiep: The loai + Dao dien / Dien vien + Phim */
            <div className="max-h-[430px] overflow-y-auto divide-y divide-line-subtle">
              {suggestions.genres.length > 0 && (
                <div className="p-2.5 px-3">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5 flex items-center gap-1">
                    <Tag size={11} className="text-brand-text" /> Thể loại
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.genres.map((g) => {
                      cursorCounter += 1;
                      const itemIdx = cursorCounter;
                      const isSelected = activeIndex === itemIdx;
                      return (
                        <button
                          key={g.key}
                          type="button"
                          onClick={() => handleSelectGenre(g.key)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            isSelected
                              ? 'bg-[#ffb800] text-[#09090A] border-[#ffb800]'
                              : 'bg-brand-soft text-brand-text border-brand-border hover:bg-[#ffb800] hover:text-[#09090A]'
                          }`}
                        >
                          {g.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.people.length > 0 && (
                <div className="p-2">
                  <p className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1">
                    <User size={11} className="text-brand-text" /> Nghệ sĩ &amp; Đạo diễn
                  </p>
                  <div className="space-y-0.5">
                    {suggestions.people.map((person) => {
                      cursorCounter += 1;
                      const itemIdx = cursorCounter;
                      const isSelected = activeIndex === itemIdx;
                      const isActor = person.role === 'ACTOR';
                      return (
                        <button
                          key={`${person.role}-${person.name}`}
                          type="button"
                          onClick={() => handleSelectPerson(person)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer ${
                            isSelected ? 'bg-brand-soft' : 'hover:bg-surface-subtle'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-surface-subtle border border-line-subtle flex items-center justify-center text-brand-text font-bold text-xs shrink-0">
                              {person.name[0]?.toUpperCase() || 'A'}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-ink-primary truncate">
                                <HighlightMatch text={person.name} query={trimmedQuery} />
                              </p>
                              <p className="text-[10px] text-ink-muted">
                                {isActor ? 'Diễn viên' : 'Đạo diễn'}
                                {person.movieCount ? ` • ${person.movieCount} phim` : ''}
                              </p>
                            </div>
                          </div>
                          <ArrowRight size={13} className="text-ink-muted shrink-0 ml-2" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.movies.length > 0 && (
                <div className="p-2">
                  <p className="px-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1">
                    <Film size={11} className="text-brand-text" /> Phim gợi ý
                  </p>
                  <div className="space-y-1">
                    {suggestions.movies.map((movie) => {
                      cursorCounter += 1;
                      const itemIdx = cursorCounter;
                      const isSelected = activeIndex === itemIdx;
                      const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w185');
                      const rawDate = movie.releaseDate || movie.release_date;
                      const year = rawDate ? String(rawDate).substring(0, 4) : '';
                      const isUpcoming =
                        (movie.status || '').toLowerCase() === 'upcoming' ||
                        Boolean(rawDate && new Date(rawDate) > new Date());
                      const voteAvg = movie.voteAverage ?? movie.vote_average;
                      const rating = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                      const genres = parseGenres(movie.genresText || movie.genres)
                        .slice(0, 2)
                        .map((g) => GENRE_VI_LABELS[g] || g)
                        .join(' • ');
                      const showOrigTitle =
                        movie.originalTitle &&
                        movie.originalTitle.trim().toLowerCase() !== (movie.title || '').trim().toLowerCase();

                      return (
                        <button
                          key={movie.id}
                          type="button"
                          onClick={() => handleSelectMovie(movie)}
                          onMouseEnter={() => setActiveIndex(itemIdx)}
                          className={`w-full flex items-center gap-3 p-2 rounded-xl text-left transition cursor-pointer ${
                            isSelected ? 'bg-brand-soft ring-1 ring-brand-border' : 'hover:bg-surface-subtle'
                          }`}
                        >
                          <img
                            src={poster}
                            alt={movie.title}
                            loading="lazy"
                            onError={(e) => {
                              e.target.src =
                                'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=185&auto=format&fit=crop';
                            }}
                            className="w-10 h-14 rounded-lg object-cover bg-black/50 shrink-0 border border-line-subtle"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-ink-primary truncate">
                              <HighlightMatch text={movie.title} query={trimmedQuery} />
                            </p>
                            {showOrigTitle && (
                              <p className="text-[11px] text-ink-muted truncate">
                                <HighlightMatch text={movie.originalTitle} query={trimmedQuery} />
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-ink-muted">
                              {isUpcoming ? (
                                <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-500 font-bold inline-flex items-center gap-0.5">
                                  <Clock size={9} /> Sắp chiếu
                                </span>
                              ) : rating ? (
                                <span className="text-ink-primary font-mono font-bold inline-flex items-center gap-0.5">
                                  <Star size={10} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                                </span>
                              ) : null}
                              {year && <span>{year}</span>}
                              {genres && (
                                <>
                                  <span>•</span>
                                  <span className="truncate max-w-[150px]">{genres}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {trimmedQuery && (
            <button
              type="button"
              onClick={() => executeFullSearch(trimmedQuery)}
              className="w-full px-3.5 py-2.5 bg-surface-subtle hover:bg-brand-soft border-t border-line-subtle flex items-center justify-between text-xs font-semibold text-brand-text transition cursor-pointer"
            >
              <span className="truncate pr-2">
                Xem tất cả{suggestions.totalMatches > 0 ? ` (${suggestions.totalMatches})` : ''} kết quả cho &ldquo;{trimmedQuery}&rdquo;
              </span>
              <ArrowRight size={14} className="shrink-0" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
