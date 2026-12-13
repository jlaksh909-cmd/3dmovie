export const ALL_3D_FORMATS = ['IMAX 3D', 'RealD 3D', '4DX'];

function hashString(input) {
  let h = 2166136261;
  const str = String(input || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic 3D Experience metadata (`depthScore` 7.8..9.6 + supported 3D formats)
 * safe for both Node services and browser fallback models.
 */
export function enrichWith3DMetadata(movie) {
  const key = `${movie.id || movie.tmdbId || movie.title}`;
  const hash = hashString(key);
  const genreLower = String(movie.genre || '').toLowerCase();
  const isHighDepthGenre =
    genreLower.includes('sci-fi') ||
    genreLower.includes('science fiction') ||
    genreLower.includes('action') ||
    genreLower.includes('adventure') ||
    genreLower.includes('fantasy') ||
    genreLower.includes('animation');

  const minSteps = isHighDepthGenre ? 7 : 0;
  const stepCount = minSteps + (hash % (19 - minSteps));
  const depthScore = Number(
    Math.min(9.6, Math.max(7.8, 7.8 + stepCount * 0.1)).toFixed(1)
  );

  const formats = [];
  if (hash % 5 !== 0 || isHighDepthGenre) formats.push('IMAX 3D');
  if ((hash >> 2) % 3 !== 0) formats.push('RealD 3D');
  if ((hash >> 4) % 2 === 0 || isHighDepthGenre) formats.push('4DX');
  if (formats.length === 0) formats.push('RealD 3D');

  const orderedFormats = ALL_3D_FORMATS.filter((f) => formats.includes(f));
  const auditoriumId = orderedFormats.includes('IMAX 3D')
    ? 'imax'
    : orderedFormats.includes('RealD 3D')
      ? 'dolby'
      : 'standard';

  return {
    ...movie,
    depthScore: movie.depthScore ?? depthScore,
    supported3DFormats: movie.supported3DFormats || orderedFormats,
    auditoriumId: movie.auditoriumId || auditoriumId,
    format: movie.format || orderedFormats[0],
  };
}
