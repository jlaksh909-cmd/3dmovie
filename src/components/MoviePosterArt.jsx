import React from 'react';

export default function MoviePosterArt({ movie }) {
  const [imgFailed, setImgFailed] = React.useState(false);

  if (movie?.posterUrl && !imgFailed) {
    return (
      <img
        src={movie.posterUrl}
        alt={`${movie.title} poster`}
        className="poster-svg-art poster-tmdb-img"
        loading="lazy"
        onError={() => setImgFailed(true)}
      />
    );
  }

  const id = movie?.id || 'aether-drift';

  if (id === 'pushpa-2') {
    return (
      <svg viewBox="0 0 240 340" className="poster-svg-art" aria-hidden="true">
        <defs>
          <linearGradient id="p2-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9a3412" />
            <stop offset="55%" stopColor="#450a0a" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <radialGradient id="p2-sun" cx="50%" cy="38%" r="42%">
            <stop offset="0%" stopColor="#fde047" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#ea580c" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#450a0a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="240" height="340" fill="url(#p2-bg)" />
        <circle cx="120" cy="130" r="95" fill="url(#p2-sun)" />
        {/* Stylized sandalwood forest silhouettes */}
        <path d="M0 245 Q40 205 75 235 T160 220 T240 240 L240 340 L0 340 Z" fill="#180507" />
        {/* Hero silhouette */}
        <path
          d="M120 112 C132 112 138 122 136 135 L146 156 L166 150 L170 162 L145 174 L148 232 L92 232 L98 164 L84 152 L98 138 C102 122 108 112 120 112 Z"
          fill="#0c0406"
        />
        {/* Sparks */}
        <circle cx="52" cy="96" r="2" fill="#fde047" opacity="0.85" />
        <circle cx="188" cy="118" r="2.5" fill="#fb923c" opacity="0.9" />
        <circle cx="164" cy="76" r="1.5" fill="#fef08a" opacity="0.7" />
        <circle cx="72" cy="176" r="2" fill="#f97316" opacity="0.8" />
        <text
          x="120"
          y="272"
          textAnchor="middle"
          fill="#fef3c7"
          fontSize="24"
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
          letterSpacing="1"
        >
          PUSHPA 2
        </text>
        <text
          x="120"
          y="292"
          textAnchor="middle"
          fill="#fbbf24"
          fontSize="10"
          fontWeight="700"
          letterSpacing="3"
        >
          THE RULE
        </text>
      </svg>
    );
  }

  if (id === 'aether-drift') {
    return (
      <svg viewBox="0 0 240 340" className="poster-svg-art" aria-hidden="true">
        <defs>
          <linearGradient id="ad-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#020617" />
            <stop offset="55%" stopColor="#0c4a6e" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </linearGradient>
          <radialGradient id="ad-planet" cx="35%" cy="35%" r="60%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="45%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#082f49" />
          </radialGradient>
        </defs>
        <rect width="240" height="340" fill="url(#ad-bg)" />
        <circle cx="42" cy="52" r="1.4" fill="#e0f2fe" opacity="0.8" />
        <circle cx="194" cy="64" r="1.8" fill="#bae6fd" opacity="0.9" />
        <circle cx="78" cy="88" r="1.1" fill="#fff" opacity="0.7" />
        <circle cx="165" cy="40" r="1.2" fill="#fff" opacity="0.6" />
        <circle cx="34" cy="190" r="1.5" fill="#7dd3fc" opacity="0.8" />
        <circle cx="204" cy="212" r="1.3" fill="#fff" opacity="0.75" />
        {/* Orbit ring */}
        <ellipse
          cx="120"
          cy="142"
          rx="96"
          ry="24"
          transform="rotate(-18 120 142)"
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="3.5"
          strokeOpacity="0.65"
        />
        <circle cx="120" cy="142" r="54" fill="url(#ad-planet)" />
        {/* Horizon flare */}
        <rect x="0" y="138" width="240" height="3" fill="#bae6fd" opacity="0.4" />
        {/* Spaceship */}
        <polygon points="168,104 138,98 145,106 138,114" fill="#f8fafc" />
        <text
          x="120"
          y="272"
          textAnchor="middle"
          fill="#f0f9ff"
          fontSize="22"
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
          letterSpacing="2"
        >
          AETHER DRIFT
        </text>
        <text
          x="120"
          y="292"
          textAnchor="middle"
          fill="#7dd3fc"
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="3"
        >
          EXPERIENCE IN IMAX
        </text>
      </svg>
    );
  }

  if (id === 'stree-encore') {
    return (
      <svg viewBox="0 0 240 340" className="poster-svg-art" aria-hidden="true">
        <defs>
          <linearGradient id="se-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="55%" stopColor="#881337" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <radialGradient id="se-moon" cx="50%" cy="35%" r="40%">
            <stop offset="0%" stopColor="#fecdd3" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#881337" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="240" height="340" fill="url(#se-bg)" />
        <circle cx="120" cy="116" r="78" fill="url(#se-moon)" />
        <circle cx="120" cy="112" r="36" fill="#ffe4e6" opacity="0.9" />
        {/* Fort archway */}
        <path
          d="M0 240 L52 240 L52 175 L82 148 L112 175 L112 240 L128 240 L128 168 L160 142 L192 168 L192 240 L240 240 L240 340 L0 340 Z"
          fill="#100611"
        />
        {/* Glowing lantern */}
        <circle cx="120" cy="186" r="14" fill="#fbbf24" opacity="0.35" />
        <rect x="115" y="176" width="10" height="16" rx="3" fill="#fde047" />
        <text
          x="120"
          y="272"
          textAnchor="middle"
          fill="#fff1f2"
          fontSize="24"
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
          letterSpacing="2"
        >
          STREE
        </text>
        <text
          x="120"
          y="292"
          textAnchor="middle"
          fill="#fda4af"
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="2.5"
        >
          MIDNIGHT ENCORE
        </text>
      </svg>
    );
  }

  if (id === 'velvet-horizon') {
    return (
      <svg viewBox="0 0 240 340" className="poster-svg-art" aria-hidden="true">
        <defs>
          <linearGradient id="vh-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#090d1f" />
            <stop offset="58%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
        </defs>
        <rect width="240" height="340" fill="url(#vh-bg)" />
        {/* Neon skyline */}
        <rect x="18" y="110" width="28" height="145" fill="#090910" />
        <rect x="52" y="84" width="34" height="171" fill="#0d0b18" />
        <rect x="92" y="64" width="42" height="191" fill="#06070d" />
        <rect x="140" y="96" width="32" height="159" fill="#0c0a16" />
        <rect x="178" y="76" width="38" height="179" fill="#070812" />
        <rect x="110" y="76" width="4" height="110" fill="#f43f5e" opacity="0.85" />
        <rect x="66" y="96" width="3" height="80" fill="#38bdf8" opacity="0.8" />
        <rect x="194" y="90" width="3" height="90" fill="#f43f5e" opacity="0.7" />
        <rect x="0" y="242" width="240" height="98" fill="#09070e" opacity="0.92" />
        <text
          x="120"
          y="272"
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="19"
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
          letterSpacing="1.5"
        >
          VELVET HORIZON
        </text>
        <text
          x="120"
          y="292"
          textAnchor="middle"
          fill="#fb7185"
          fontSize="9.5"
          fontWeight="700"
          letterSpacing="3"
        >
          DOLBY ATMOS NOIR
        </text>
      </svg>
    );
  }

  // Dynamic Spatial Poster Card for live movies without an external poster URL
  const words = String(movie?.title || 'Now Showing').toUpperCase().split(/\s+/);
  const line1 = words.slice(0, Math.ceil(words.length / 2)).join(' ');
  const line2 = words.slice(Math.ceil(words.length / 2)).join(' ');
  const accent = movie?.accent || '#3ee6f2';

  return (
    <svg viewBox="0 0 240 340" className="poster-svg-art" aria-hidden="true">
      <defs>
        <linearGradient id="dyn-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#141823" />
          <stop offset="55%" stopColor="#1b263b" />
          <stop offset="100%" stopColor="#0b0d12" />
        </linearGradient>
        <radialGradient id="dyn-glow" cx="50%" cy="32%" r="48%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="340" fill="url(#dyn-bg)" />
      <circle cx="120" cy="116" r="105" fill="url(#dyn-glow)" />
      <path
        d="M36 92 Q120 72 204 92 L192 162 Q120 148 48 162 Z"
        fill="#0b0d12"
        stroke={accent}
        strokeWidth="1.4"
        strokeOpacity="0.65"
      />
      <text
        x="120"
        y="126"
        textAnchor="middle"
        fill={accent}
        fontSize="11"
        fontWeight="700"
        fontFamily="Space Grotesk, sans-serif"
        letterSpacing="2.2"
      >
        {String(movie?.format || 'IMAX 3D').toUpperCase()}
      </text>
      <rect x="0" y="218" width="240" height="122" fill="#0b0d12" opacity="0.92" />
      <text
        x="120"
        y="258"
        textAnchor="middle"
        fill="#f8fafc"
        fontSize={line1.length > 14 ? '14' : '17'}
        fontWeight="800"
        fontFamily="Space Grotesk, sans-serif"
        letterSpacing="0.8"
      >
        {line1}
      </text>
      {line2 && (
        <text
          x="120"
          y="282"
          textAnchor="middle"
          fill={accent}
          fontSize={line2.length > 14 ? '13' : '16'}
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
          letterSpacing="1.2"
        >
          {line2}
        </text>
      )}
      <text
        x="120"
        y="310"
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="10"
        fontWeight="600"
        fontFamily="Space Grotesk, sans-serif"
        letterSpacing="1.5"
      >
        {String(movie?.genre || 'IN THEATERS').toUpperCase()}
      </text>
    </svg>
  );
}
