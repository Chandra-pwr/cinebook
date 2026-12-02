import React from 'react';
import inceptionPoster from '../assets/posters/inception.jpg';
import vikramadityaPoster from '../assets/posters/vikramaditya.jpg';
import monsoonPoster from '../assets/posters/mumbai-monsoon.jpg';
import ramayanaPoster from '../assets/posters/ramayana.jpg';

const THEMES = [
  {
    poster: inceptionPoster,
    bg: 'linear-gradient(160deg, #1e293b 0%, #7c2d12 52%, #09090b 100%)',
    metric: '★ 8.8/10',
    votes: '14.2K+ Votes',
    promo: 'Buy 1 get 1 free ticket*',
    format: 'IMAX 2D',
  },
  {
    poster: vikramadityaPoster,
    bg: 'linear-gradient(160deg, #450a0a 0%, #991b1b 45%, #09090b 100%)',
    metric: '👍 255K+ Likes',
    votes: '',
    promo: '',
    format: '2D • 4DX',
  },
  {
    poster: monsoonPoster,
    bg: 'linear-gradient(160deg, #451a03 0%, #b45309 48%, #1c1917 100%)',
    metric: '👍 81.9K+ Likes',
    votes: '',
    promo: '',
    format: 'DOLBY ATMOS',
  },
  {
    poster: ramayanaPoster,
    bg: 'linear-gradient(160deg, #431407 0%, #d97706 45%, #09090b 100%)',
    metric: '★ 9.2/10',
    votes: '559K+ Votes',
    promo: '',
    format: 'IMAX 3D',
  },
  {
    poster: null,
    bg: 'linear-gradient(165deg, #090d24 0%, #312e81 42%, #be185d 85%, #09090b 100%)',
    metric: '★ 8.6/10',
    votes: '9.2K+ Votes',
    promo: 'Buy 1 get 1 free ticket*',
    format: 'SCREEN X',
  },
];

function getThemeForMovie(movie, index) {
  const title = (movie?.title || '').toLowerCase();
  if (title.includes('inception')) return THEMES[0];
  if (title.includes('vikramaditya')) return THEMES[1];
  if (title.includes('monsoon')) return THEMES[2];
  if (title.includes('ramayana')) return THEMES[3];
  if (title.includes('neon')) return THEMES[4];
  return THEMES[index % THEMES.length];
}

function CyberpunkSvgBackdrop() {
  return (
    <svg
      viewBox="0 0 240 360"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    >
      <defs>
        <linearGradient id="neonSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="48%" stopColor="#4c1d95" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
        <radialGradient id="neonSun" cx="50%" cy="38%" r="36%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#ec4899" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="360" fill="url(#neonSky)" />
      <circle cx="120" cy="135" r="95" fill="url(#neonSun)" />
      <circle cx="120" cy="132" r="46" fill="#f43f5e" opacity="0.82" />
      <rect x="65" y="130" width="110" height="3" fill="#0f172a" opacity="0.6" />
      <rect x="70" y="142" width="100" height="4" fill="#0f172a" opacity="0.65" />
      <rect x="80" y="155" width="80" height="5" fill="#0f172a" opacity="0.7" />
      {/* Megacity skyline */}
      <path
        d="M0 360 L0 195 L22 195 L22 160 L44 160 L44 215 L68 215 L68 145 L92 145 L92 205 L112 205 L112 170 L132 170 L132 210 L156 210 L156 140 L184 140 L184 198 L210 198 L210 168 L240 168 L240 360 Z"
        fill="#09090b"
      />
      <rect x="74" y="158" width="4" height="35" fill="#22d3ee" opacity="0.85" />
      <rect x="164" y="152" width="5" height="42" fill="#f472b6" opacity="0.85" />
      <rect x="30" y="172" width="3" height="22" fill="#38bdf8" opacity="0.8" />
      {/* Lone traveler silhouette */}
      <circle cx="120" cy="242" r="7" fill="#1e293b" />
      <path d="M108 286 L114 252 L126 252 L132 286 Z" fill="#0f172a" />
      <line x1="0" y1="292" x2="240" y2="292" stroke="#22d3ee" strokeWidth="1" opacity="0.45" />
    </svg>
  );
}

export function HeroRewardsArt() {
  return (
    <svg width="160" height="140" viewBox="0 0 180 150" aria-hidden="true">
      <defs>
        <linearGradient id="boxGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
        <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <circle cx="90" cy="76" r="64" fill="rgba(255,255,255,0.12)" />
      {/* Floating tickets */}
      <g transform="rotate(-14 68 50)">
        <rect x="34" y="26" width="68" height="38" rx="6" fill="#fff1f2" />
        <rect x="40" y="34" width="36" height="6" rx="3" fill="#f43f5e" />
        <rect x="40" y="45" width="24" height="5" rx="2.5" fill="#fda4af" />
      </g>
      <g transform="rotate(10 112 48)">
        <rect x="78" y="22" width="66" height="36" rx="6" fill="url(#goldGrad)" />
        <rect x="86" y="32" width="38" height="6" rx="3" fill="#78350f" opacity="0.55" />
      </g>
      {/* Gift box */}
      <rect x="42" y="64" width="96" height="62" rx="10" fill="url(#boxGrad)" stroke="rgba(255,255,255,0.35)" />
      <rect x="36" y="54" width="108" height="18" rx="6" fill="#f43f5e" stroke="rgba(255,255,255,0.4)" />
      <rect x="83" y="54" width="14" height="72" fill="#fde047" />
      {/* Coins */}
      <circle cx="28" cy="108" r="11" fill="url(#goldGrad)" />
      <circle cx="152" cy="96" r="13" fill="url(#goldGrad)" />
      <circle cx="144" cy="40" r="7" fill="#fef08a" opacity="0.9" />
    </svg>
  );
}

export function MoviePosterCard({ movie, index, onBook }) {
  const theme = getThemeForMovie(movie, index);
  const isStar = theme.metric.startsWith('★');

  return (
    <button
      className="cb-movie-card"
      style={{ animationDelay: `${index * 55}ms` }}
      onClick={() => onBook(movie)}
    >
      <div className="cb-poster" style={{ background: theme.bg }}>
        {theme.poster ? (
          <img
            src={theme.poster}
            alt={movie.title}
            className="cb-poster-img"
          />
        ) : (
          <CyberpunkSvgBackdrop />
        )}
        <div className="cb-poster-sheen" />

        {/* Cinematic bottom gradient scrim for poster title legibility */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.22) 48%, rgba(0,0,0,0.25) 100%)',
          }}
        />

        <div className="cb-poster-top">
          <span className="cb-format-tag">{theme.format}</span>
          <span className="cb-format-tag">{movie.rating || 'UA'}</span>
        </div>

        <div className="cb-poster-hover">
          <span className="cb-btn" style={{ padding: '9px 18px', fontSize: 13 }}>
            Book Tickets
          </span>
        </div>

        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{ padding: '0 12px 10px', color: '#ffffff' }}>
            <div
              style={{
                fontSize: 17,
                fontWeight: 800,
                lineHeight: 1.15,
                letterSpacing: 0.2,
                textShadow: '0 2px 10px rgba(0,0,0,0.9)',
              }}
            >
              {movie.title}
            </div>
          </div>

          <div className="cb-poster-footer">
            {theme.promo && <div className="cb-promo-ribbon">{theme.promo}</div>}
            <div className="cb-rating-bar">
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ color: isStar ? '#f84464' : '#22c55e', fontSize: 14 }}>
                  {isStar ? '★' : '👍'}
                </span>
                <span>{theme.metric.replace(/^★ |^👍 /, '')}</span>
              </span>
              {theme.votes && <span style={{ color: '#cbd5e1', fontWeight: 500 }}>{theme.votes}</span>}
            </div>
          </div>
        </div>
      </div>

      <h3 className="cb-movie-title">{movie.title}</h3>
      <p className="cb-movie-genre">
        {movie.genre} • {movie.language}
      </p>
    </button>
  );
}

export function TicketQrSvg({ code }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-label={`Ticket ${code}`}>
      <rect width="64" height="64" rx="6" fill="#ffffff" stroke="#e2e8f0" />
      <rect x="8" y="8" width="16" height="16" fill="#1f2533" />
      <rect x="12" y="12" width="8" height="8" fill="#ffffff" />
      <rect x="40" y="8" width="16" height="16" fill="#1f2533" />
      <rect x="44" y="12" width="8" height="8" fill="#ffffff" />
      <rect x="8" y="40" width="16" height="16" fill="#1f2533" />
      <rect x="12" y="44" width="8" height="8" fill="#ffffff" />
      <rect x="28" y="10" width="6" height="6" fill="#f84464" />
      <rect x="28" y="24" width="10" height="10" fill="#1f2533" />
      <rect x="42" y="30" width="12" height="6" fill="#1f2533" />
      <rect x="30" y="42" width="8" height="12" fill="#1f2533" />
      <rect x="44" y="42" width="12" height="12" fill="#f84464" />
    </svg>
  );
}

export const SIDE_POSTER_IMAGES = {
  left: inceptionPoster,
  right: ramayanaPoster,
};
