/**
 * Computes human-friendly comfort & optical viewing insights from a seat's
 * 3D eye coordinates to the curved cinema screen.
 */
export function calculateSeatViewMetrics(seat, auditorium) {
  if (!seat || !auditorium) return null;

  const { x, eyeY, z } = seat.position;
  const screenCenterY = auditorium.screenBottomY + auditorium.screenHeight / 2;
  const screenZ = auditorium.screenZ;

  const dz = z - screenZ;
  const dy = screenCenterY - eyeY;
  const dx = -x;
  const distanceMeters = Math.sqrt(dx * dx + dy * dy + dz * dz);

  const horizontalOffsetDeg = Math.abs((Math.atan2(x, dz) * 180) / Math.PI);
  const verticalTiltDeg = (Math.atan2(dy, dz) * 180) / Math.PI;

  const leftEdgeX = -auditorium.screenWidth / 2;
  const rightEdgeX = auditorium.screenWidth / 2;
  const angleLeft = Math.atan2(leftEdgeX - x, dz);
  const angleRight = Math.atan2(rightEdgeX - x, dz);
  const horizontalFovDeg = Math.abs(((angleRight - angleLeft) * 180) / Math.PI);

  let score = 100;
  if (horizontalFovDeg > 55) score -= (horizontalFovDeg - 55) * 1.4;
  if (horizontalFovDeg < 30) score -= (30 - horizontalFovDeg) * 1.2;
  if (Math.abs(verticalTiltDeg) > 15) score -= (Math.abs(verticalTiltDeg) - 15) * 1.8;
  if (horizontalOffsetDeg > 12) score -= (horizontalOffsetDeg - 12) * 1.1;

  score = Math.max(45, Math.min(99, Math.round(score)));

  let verdict = 'Great Everyday Seat';
  let verdictTone = 'good';
  let comfortLabel = 'Natural Eye-Level';
  let note = 'Clear view across the full screen with comfortable seating posture.';

  if (score >= 90 && horizontalOffsetDeg <= 10) {
    verdict = 'Best-in-House Sweet Spot';
    verdictTone = 'optimal';
    comfortLabel = 'Zero Neck Strain';
    note = 'Centered directly in front of the screen with balanced surround sound.';
  } else if (verticalTiltDeg > 18) {
    verdict = 'Close-Up & Immersive';
    verdictTone = 'warn';
    comfortLabel = 'Looking Slightly Up';
    note = 'Huge screen feel—you look slightly upward to take in the top edge.';
  } else if (horizontalOffsetDeg > 20) {
    verdict = 'Cozy Side Angle';
    verdictTone = 'warn';
    comfortLabel = 'Angled Toward Center';
    note = 'Slightly angled view from the side aisle; great if you like easy aisle access.';
  } else if (seat.tier === 'vip') {
    verdict = 'Relaxed Luxury View';
    verdictTone = 'optimal';
    comfortLabel = 'Elevated Recliner';
    note = 'High back-row vantage point that frames the whole screen effortlessly.';
  }

  return {
    distanceMeters: distanceMeters.toFixed(1),
    distanceFeet: Math.round(distanceMeters * 3.28084),
    horizontalOffsetDeg: Math.round(horizontalOffsetDeg),
    offsetDirection: Math.abs(x) < 0.6 ? 'Dead Center' : x < 0 ? 'Left Side' : 'Right Side',
    verticalTiltDeg: Math.round(verticalTiltDeg),
    horizontalFovDeg: Math.round(horizontalFovDeg),
    score,
    verdict,
    verdictTone,
    comfortLabel,
    note,
  };
}
