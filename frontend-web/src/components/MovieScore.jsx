import { Clock, Star } from 'lucide-react';
import { movieStatus, catalogScore } from '../utils/movieStatus';

export default function MovieScore({ movie, size = 11, className = '' }) {
  const upcoming = movieStatus(movie) === 'upcoming';
  const score = catalogScore(movie);
  if (!upcoming && score == null) return null;
  const hint = upcoming ? 'Sắp chiếu' : `Điểm TMDB ${score}/10`;
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${className}`} title={hint} aria-label={hint}>
      {upcoming ? (
        <><Clock size={size} className="text-[#ffb800]" /> Sắp chiếu</>
      ) : (
        <><Star size={size} className="fill-[#ffb800] text-[#ffb800]" /> <span className="font-mono">{score}</span></>
      )}
    </span>
  );
}
