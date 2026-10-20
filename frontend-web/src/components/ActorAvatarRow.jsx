import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';


const avatarCache = {};

const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;


async function fetchActorAvatar(actorName) {
  if (avatarCache[actorName] !== undefined) return avatarCache[actorName];
  if (!TMDB_KEY || TMDB_KEY === 'your_tmdb_api_key_here') {
    avatarCache[actorName] = null;
    return null;
  }
  try {
    const url =
      `https://api.themoviedb.org/3/search/person?api_key=${TMDB_KEY}` +
      `&query=${encodeURIComponent(actorName)}&language=vi-VN`;
    const res = await fetch(url);
    if (!res.ok) { avatarCache[actorName] = null; return null; }
    const data = await res.json();
    const profilePath = data.results?.[0]?.profile_path;
    const imgUrl = profilePath
      ? `https://image.tmdb.org/t/p/w185${profilePath}`
      : null;
    avatarCache[actorName] = imgUrl;
    return imgUrl;
  } catch {
    avatarCache[actorName] = null;
    return null;
  }
}


function getInitialsColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 40%, 32%)`;
}

function getInitials(name) {
  return name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase();
}


export default function ActorAvatarRow({ topCast }) {
  const navigate = useNavigate();


  const actors = React.useMemo(() => {
    if (!topCast) return [];
    const raw = topCast.trim();


    if (/[,;]/.test(raw)) {
      return raw.split(/[,;]/).map(s => s.trim()).filter(s => s.length > 1).slice(0, 8);
    }


    const namePattern = /\b([A-ZÀ-Ö][a-zA-ZÀ-Öà-öù-ÿ''\-]+\s+[A-ZÀ-Ö][a-zA-ZÀ-Öà-öù-ÿ''\-]+)\b/g;
    const matches = [...raw.matchAll(namePattern)].map(m => m[1]);


    const seen = new Set();
    return matches.filter(n => { if (seen.has(n)) return false; seen.add(n); return true; }).slice(0, 8);
  }, [topCast]);


  if (actors.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-4 sm:gap-5">
      {actors.map((name) => (
        <ActorAvatarCard
          key={name}
          name={name}
          onClick={() => navigate(`/actor/${encodeURIComponent(name)}`)}
        />
      ))}
    </div>
  );
}

// ── Single avatar card ─────────────────────────────────────────────────────
function ActorAvatarCard({ name, onClick }) {
  const [imgUrl, setImgUrl] = useState(undefined); // undefined = fetching

  useEffect(() => {
    let alive = true;
    fetchActorAvatar(name).then((url) => { if (alive) setImgUrl(url); });
    return () => { alive = false; };
  }, [name]);

  return (
    <button
      type="button"
      onClick={onClick}
      title={name}
      className="flex flex-col items-center gap-2 group cursor-pointer w-16 sm:w-[72px]"
    >
      {/* Circle */}
      <div className="w-12 h-12 sm:w-[60px] sm:h-[60px] rounded-full overflow-hidden shrink-0 border border-white/10 group-hover:border-[#ffb800]/60 group-hover:shadow-lg group-hover:shadow-[#ffb800]/10 transition-all duration-200">
        {imgUrl === undefined ? (
          /* skeleton */
          <div className="w-full h-full bg-white/[0.06] animate-pulse" />
        ) : imgUrl ? (
          <img
            src={imgUrl}
            alt={name}
            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          /* initials fallback */
          <div
            className="w-full h-full flex items-center justify-center text-white text-sm font-bold"
            style={{ background: getInitialsColor(name) }}
          >
            {getInitials(name)}
          </div>
        )}
      </div>

      {/* Name */}
      <span className="text-[10px] sm:text-xs text-slate-400 group-hover:text-[#ffd34d] transition-colors text-center line-clamp-2 leading-tight font-medium w-full">
        {name}
      </span>
    </button>
  );
}
