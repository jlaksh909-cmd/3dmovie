import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Eye,
  Compass,
  Lightbulb,
  RotateCcw,
  Maximize2,
  Minimize2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  MousePointerClick,
  Check,
  Layers,
  Volume2,
  VolumeX,
  EyeOff,
  Play,
  Pause,
  Video,
  Grid3X3,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import { TIER_META, formatINR } from '../data/theaterData';
import { calculateSeatViewMetrics } from '../utils/viewMetrics';

function createCarpetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#141118';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.055)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x + 8, y);
      ctx.lineTo(x + 16, y + 8);
      ctx.lineTo(x + 8, y + 16);
      ctx.lineTo(x, y + 8);
      ctx.closePath();
      ctx.stroke();
    }
  }

  for (let i = 0; i < 1800; i++) {
    const gx = (i * 73) % 256;
    const gy = (i * 139) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAcousticWallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#110f16';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = '#1b1722';
    ctx.fillRect(x, 0, 10, 256);
    ctx.fillStyle = '#09070d';
    ctx.fillRect(x + 10, 0, 6, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFabricBumpTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 128;
    const v = 108 + ((i * 29) % 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createRowLabelTexture(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 108, 108);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 70px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSeatTagTexture(seatId, accentHex = null) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#18141c';
  ctx.fillRect(0, 0, 96, 48);
  ctx.strokeStyle = accentHex || 'rgba(251, 191, 36, 0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 90, 42);
  ctx.fillStyle = accentHex ? '#bae6fd' : '#fde68a';
  ctx.font = 'bold 24px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(seatId, 48, 25);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAccessibleDecalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Simple crisp wheelchair silhouette in sky-blue/white
  ctx.strokeStyle = '#e0f2fe';
  ctx.fillStyle = '#e0f2fe';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(66, 36, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(64, 48);
  ctx.lineTo(64, 72);
  ctx.lineTo(84, 72);
  ctx.lineTo(90, 90);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(58, 78, 18, Math.PI * 0.2, Math.PI * 1.65);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScreenGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 64, 12, 128, 64, 124);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPopcornTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#fef3c7';
    ctx.fillRect(i * 16, 0, 16, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedBoxGeometry(width, height, depth, radius = 0.05) {
  const shape = new THREE.Shape();
  const w = width / 2 - radius;
  const h = height / 2 - radius;
  shape.moveTo(-w, -h - radius);
  shape.lineTo(w, -h - radius);
  shape.quadraticCurveTo(w + radius, -h - radius, w + radius, -h);
  shape.lineTo(w + radius, h);
  shape.quadraticCurveTo(w + radius, h + radius, w, h + radius);
  shape.lineTo(-w, h + radius);
  shape.quadraticCurveTo(-w - radius, h + radius, -w - radius, h);
  shape.lineTo(-w - radius, -h);
  shape.quadraticCurveTo(-w - radius, -h - radius, -w, -h - radius);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - radius * 2),
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: radius,
    bevelThickness: radius,
  });
  geo.center();
  return geo;
}

function drawMovieScreen(ctx, width, height, theme, time, movieMeta = null) {
  ctx.save();
  let bounceColor = '#38bdf8';
  let bounceStrength = 1.0;

  if (theme === 'cosmos') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#020617');
    grad.addColorStop(0.5, '#0c1631');
    grad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const nebX = width * (0.48 + Math.sin(time * 0.25) * 0.12);
    const nebY = height * (0.45 + Math.cos(time * 0.19) * 0.06);
    const rad = ctx.createRadialGradient(nebX, nebY, 14, nebX, nebY, width * 0.52);
    rad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
    rad.addColorStop(0.45, 'rgba(139, 92, 246, 0.38)');
    rad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 130; i++) {
      const speed = 10 + (i % 6) * 5;
      const sx = (i * 197 + time * speed) % width;
      const sy = (i * 113) % height;
      const r = (i % 3) * 0.7 + 0.5;
      const alpha = 0.35 + 0.55 * Math.sin(time * 2.1 + i);
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = width * (0.56 - Math.sin(time * 0.12) * 0.04);
    const py = height * 0.49;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.24 + Math.sin(time * 0.16) * 0.03);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.24, height * 0.08, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const pGrad = ctx.createRadialGradient(px - 24, py - 24, 10, px, py, height * 0.24);
    pGrad.addColorStop(0, '#e0f2fe');
    pGrad.addColorStop(0.4, '#0284c7');
    pGrad.addColorStop(1, '#082f49');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, height * 0.2, 0, Math.PI * 2);
    ctx.fill();

    const shipX = ((time * 55) % (width + 260)) - 130;
    const shipY = height * (0.38 + Math.sin(time * 0.9) * 0.03);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(shipX + 36, shipY);
    ctx.lineTo(shipX - 24, shipY - 11);
    ctx.lineTo(shipX - 16, shipY);
    ctx.lineTo(shipX - 24, shipY + 11);
    ctx.closePath();
    ctx.fill();

    const eng = ctx.createRadialGradient(shipX - 22, shipY, 1, shipX - 22, shipY, 24);
    eng.addColorStop(0, 'rgba(186, 230, 253, 0.95)');
    eng.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = eng;
    ctx.beginPath();
    ctx.arc(shipX - 22, shipY, 24, 0, Math.PI * 2);
    ctx.fill();

    const flareAlpha = 0.22 + 0.14 * Math.sin(time * 1.4);
    const flare = ctx.createLinearGradient(0, py - 30, width, py - 30);
    flare.addColorStop(0, 'rgba(56, 189, 248, 0)');
    flare.addColorStop(0.5, `rgba(186, 230, 253, ${flareAlpha.toFixed(2)})`);
    flare.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = flare;
    ctx.fillRect(0, py - 32, width, 4);

    bounceColor = '#60a5fa';
    bounceStrength = 1.0 + 0.25 * Math.sin(time * 1.4);
  } else if (theme === 'neon') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#070212');
    grad.addColorStop(0.55, '#2b0736');
    grad.addColorStop(1, '#08080c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const pulse = 0.55 + 0.2 * Math.sin(time * 2.4);
    const hGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.58,
      10,
      width * 0.5,
      height * 0.58,
      width * 0.48
    );
    hGlow.addColorStop(0, `rgba(244, 63, 94, ${pulse.toFixed(2)})`);
    hGlow.addColorStop(0.5, 'rgba(168, 85, 247, 0.28)');
    hGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, 0, width, height);

    const buildings = 18;
    for (let i = 0; i < buildings; i++) {
      const bw = width / buildings;
      const bh = height * (0.22 + ((i * 37) % 32) / 100);
      const bx = i * bw;
      const by = height * 0.68 - bh;
      ctx.fillStyle = '#090512';
      ctx.fillRect(bx + 2, by, bw - 4, bh);

      if (i % 3 === 0) {
        const flicker = Math.sin(time * (6 + i)) > -0.7 ? 0.85 : 0.25;
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(244, 63, 94, ${flicker})`
            : `rgba(56, 189, 248, ${flicker})`;
        ctx.fillRect(bx + bw * 0.45, by + 12, 4, bh * 0.55);
      }
    }

    const carX = ((time * 220) % (width + 200)) - 100;
    const carGlow = ctx.createRadialGradient(carX, height * 0.72, 2, carX, height * 0.72, 110);
    carGlow.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    carGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = carGlow;
    ctx.fillRect(carX - 110, height * 0.62, 220, 130);

    for (let r = 0; r < 14; r++) {
      const ry = height * 0.7 + r * 12;
      const shift = Math.sin(time * 2.2 + r) * 18;
      ctx.fillStyle =
        r % 2 === 0 ? 'rgba(244, 63, 94, 0.28)' : 'rgba(56, 189, 248, 0.24)';
      ctx.fillRect(width * 0.15 + shift, ry, width * 0.7, 3);
    }

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.lineWidth = 1.2;
    for (let d = 0; d < 55; d++) {
      const rx = (d * 89 + time * 140) % width;
      const ry = (d * 67 + time * 420) % height;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 18);
      ctx.stroke();
    }

    bounceColor = Math.sin(time * 2.4) > 0 ? '#f43f5e' : '#a855f7';
    bounceStrength = 0.9 + 0.35 * Math.sin(time * 2.4);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#1c0f07');
    grad.addColorStop(0.45, '#7c2d12');
    grad.addColorStop(0.75, '#d97706');
    grad.addColorStop(1, '#18181b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const sunX = width * (0.5 + Math.sin(time * 0.15) * 0.04);
    const sunY = height * (0.54 + Math.cos(time * 0.2) * 0.02);
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, height * 0.42);
    sunGrad.addColorStop(0, 'rgba(254, 243, 199, 0.96)');
    sunGrad.addColorStop(0.35, 'rgba(251, 191, 36, 0.7)');
    sunGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);

    for (let s = -1; s <= 1; s++) {
      ctx.save();
      ctx.translate(width * 0.5 + s * 180, 0);
      ctx.rotate(Math.sin(time * 0.5 + s) * 0.18);
      const rayGrad = ctx.createLinearGradient(0, 0, 0, height);
      rayGrad.addColorStop(0, 'rgba(254, 243, 199, 0.25)');
      rayGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.lineTo(130, height);
      ctx.lineTo(-130, height);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(254, 240, 138, 0.52)';
    ctx.lineWidth = 2.5;
    for (let w = 0; w < 3; w++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const y =
          height * (0.64 + w * 0.04) +
          Math.sin(x * 0.012 + time * (1.2 + w * 0.3) + w) * (12 + w * 4);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    bounceColor = '#fbbf24';
    bounceStrength = 1.1 + 0.18 * Math.sin(time * 0.8);
  }

  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    width * 0.25,
    width / 2,
    height / 2,
    width * 0.65
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Cinematic letterbox bars (2.39:1 aspect crop)
  const barH = height * 0.065;
  ctx.fillStyle = '#020204';
  ctx.fillRect(0, 0, width, barH);
  ctx.fillRect(0, height - barH, width, barH);

  // Subtle projector gate weave — a barely-visible horizontal wobble
  const wobbleY = Math.sin(time * 24) * 0.6;
  if (Math.abs(wobbleY) > 0.2) {
    const lineY = ((time * 180) % height);
    ctx.fillStyle = 'rgba(255,255,255,0.028)';
    ctx.fillRect(0, lineY, width, 2);
  }

  // Projector flicker — 24fps gate brightness variation
  const flicker = 0.96 + 0.04 * Math.sin(time * 72.0 + 1.3);
  if (flicker < 0.98) {
    ctx.fillStyle = `rgba(0,0,0,${(0.98 - flicker).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Multi-act trailer title cards & cinema captions
  const cycle = time % 18;
  if (movieMeta && cycle >= 12.5 && cycle <= 17.5) {
    const fade =
      cycle < 13.3
        ? (cycle - 12.5) / 0.8
        : cycle > 16.7
        ? (17.5 - cycle) / 0.8
        : 1;
    ctx.fillStyle = `rgba(4, 4, 8, ${(0.58 * fade).toFixed(2)})`;
    ctx.fillRect(0, barH, width, height - barH * 2);

    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(251, 191, 36, ${(0.95 * fade).toFixed(2)})`;
    ctx.font = 'bold 20px "Space Grotesk", sans-serif';
    ctx.fillText(`NOW SHOWING IN ${movieMeta.format?.toUpperCase() || 'IMAX LASER'}`, width / 2, height * 0.4);

    ctx.fillStyle = `rgba(248, 250, 252, ${(0.98 * fade).toFixed(2)})`;
    ctx.font = 'bold 58px "Space Grotesk", sans-serif';
    ctx.fillText(movieMeta.title.toUpperCase(), width / 2, height * 0.52);

    if (movieMeta.tagline) {
      ctx.fillStyle = `rgba(226, 232, 240, ${(0.82 * fade).toFixed(2)})`;
      ctx.font = '20px "Inter", sans-serif';
      ctx.fillText(movieMeta.tagline, width / 2, height * 0.62);
    }
  } else if (movieMeta && cycle < 2.8) {
    const alpha = Math.min(1, cycle / 0.8) * Math.min(1, (2.8 - cycle) / 0.8);
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(254, 243, 199, ${(0.85 * alpha).toFixed(2)})`;
    ctx.font = '600 18px "Space Grotesk", sans-serif';
    ctx.fillText('LUMIERE GRAND CINEMA • OFFICIAL TRAILER', width / 2, height * 0.84);
  }

  ctx.restore();

  return { bounceColor, bounceStrength };
}

export default function Theater3D({
  auditorium,
  seats,
  activeSeat,
  selectedSeats,
  hoveredSeat,
  viewMode,
  clickBehavior,
  hasSnacks,
  miniMapSignal = 0,
  onChangeClickBehavior,
  onChangeViewMode,
  onClickSeat3D,
  onHoverSeat3D,
  onStepSeat,
  movie,
  viewMetrics,
  groupSeatClaims = null,
}) {
  const containerRef = useRef(null);
  const [houseLights, setHouseLights] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [cleanCinema, setCleanCinema] = useState(false);
  const [atmosAudio, setAtmosAudio] = useState(false);
  const [trailerPlaying, setTrailerPlaying] = useState(true);
  const [customVideoUrl, setCustomVideoUrl] = useState(null);
  const [customVideoName, setCustomVideoName] = useState('');
  const [miniMapOpen, setMiniMapOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState('3d');
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [jumpActive, setJumpActive] = useState('center');
  const [gyroEnabled, setGyroEnabled] = useState(false);
  const [trailerPipOpen, setTrailerPipOpen] = useState(false);
  const [seatLook, setSeatLook] = useState({ yaw: 0, pitch: 0 });
  const gyroBaseRef = useRef(null);
  const [pointerSeat, setPointerSeat] = useState(null);
  // 0 = fully visible, 1 = fully black — used for the sit-down cinematic flash
  const [sitFade, setSitFade] = useState(0);

  useEffect(() => {
    if (miniMapSignal > 0) {
      if (viewMode !== 'hall') onChangeViewMode('hall');
      setMiniMapOpen(true);
    }
  }, [miniMapSignal]);

  const audioCtxRef = useRef(null);
  const videoElRef = useRef(null);
  const videoInputRef = useRef(null);
  const tooltipRef = useRef(null);
  const containerRectRef = useRef(null);
  const raycasterRef = useRef(null);
  const ndcRef = useRef(null);
  const hoveredIdRef = useRef(null);
  const hoverRafRef = useRef(0);
  const latestMoveRef = useRef(null);
  const hoverSyncTimerRef = useRef(0);
  const lastTooltipPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!atmosAudio) {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 1.2);
    master.connect(ctx.destination);

    const freqs =
      movie.screenTheme === 'cosmos'
        ? [55, 110, 164.81, 220]
        : movie.screenTheme === 'neon'
        ? [49, 98, 146.83, 185]
        : [65.41, 130.81, 196, 246.94];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      filter.type = 'lowpass';
      filter.frequency.value = idx === 0 ? 120 : 380;
      gain.gain.value = idx === 0 ? 0.55 : 0.18;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
    });

    return () => {
      ctx.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, [atmosAudio, movie.screenTheme]);

  const stateRef = useRef({
    auditorium,
    seats,
    activeSeat,
    selectedIds: new Set(),
    selectedKey: '',
    hoveredId: null,
    movie,
    viewMode,
    cameraMode,
    houseLights,
    hasSnacks,
    trailerPlaying,
    customVideoUrl,
    seatLook,
    groupSeatClaims: null,
    groupClaimsKey: '',
  });

  const groupClaimsKey = useMemo(() => {
    if (!groupSeatClaims) return '';
    return Object.entries(groupSeatClaims)
      .map(([sid, c]) => `${sid}:${c.colorId}`)
      .sort()
      .join(',');
  }, [groupSeatClaims]);

  useEffect(() => {
    const selectedIds = new Set(selectedSeats.map((s) => s.id));
    stateRef.current = {
      auditorium,
      seats,
      activeSeat,
      selectedIds,
      selectedKey: selectedSeats.map((s) => s.id).join(','),
      hoveredId: hoveredIdRef.current ?? hoveredSeat?.id ?? null,
      movie,
      viewMode,
      cameraMode,
      houseLights,
      hasSnacks,
      trailerPlaying,
      customVideoUrl,
      seatLook,
      groupSeatClaims,
      groupClaimsKey,
    };
  }, [
    auditorium,
    seats,
    activeSeat,
    selectedSeats,
    hoveredSeat,
    movie,
    viewMode,
    cameraMode,
    houseLights,
    hasSnacks,
    trailerPlaying,
    customVideoUrl,
    seatLook,
    groupSeatClaims,
    groupClaimsKey,
  ]);

  useEffect(() => {
    setHouseLights(viewMode === 'hall');
    setSeatLook({ yaw: 0, pitch: 0 });
    if (viewMode === 'hall') setCleanCinema(false);
    if (viewMode === 'seat') {
      setCameraMode('3d');
      // Brief cinematic "lights out" flash when you sit down
      setSitFade(1);
      const t1 = setTimeout(() => setSitFade(0), 320);
      return () => clearTimeout(t1);
    }
  }, [viewMode]);

  useEffect(() => {
    setSeatLook({ yaw: 0, pitch: 0 });
  }, [activeSeat?.id]);

  // ── Keyboard arrow-key head-pan while seated ──────────────────────
  useEffect(() => {
    const onKey = (e) => {
      if (stateRef.current.viewMode !== 'seat') return;
      const step = e.shiftKey ? 0.18 : 0.06;
      setSeatLook((prev) => {
        switch (e.key) {
          case 'ArrowLeft':  return { ...prev, yaw:   Math.max(-1.45, prev.yaw - step) };
          case 'ArrowRight': return { ...prev, yaw:   Math.min( 1.45, prev.yaw + step) };
          case 'ArrowUp':    return { ...prev, pitch: Math.min( 0.55, prev.pitch + step) };
          case 'ArrowDown':  return { ...prev, pitch: Math.max(-0.78, prev.pitch - step) };
          default: return prev;
        }
      });
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Phone Gyroscope Head-Look in Seat View ──────────────────────
  const handleToggleGyro = async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      gyroBaseRef.current = null;
      return;
    }
    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') return;
      }
      gyroBaseRef.current = null;
      setGyroEnabled(true);
    } catch {
      // Orientation permission denied or unsupported
    }
  };

  useEffect(() => {
    if (!gyroEnabled || viewMode !== 'seat') return;
    const onOrient = (e) => {
      if (e.gamma == null || e.beta == null) return;
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { gamma: e.gamma, beta: e.beta };
      }
      const dGamma = e.gamma - gyroBaseRef.current.gamma;
      const dBeta = e.beta - gyroBaseRef.current.beta;
      const yaw = Math.max(-1.25, Math.min(1.25, (dGamma * Math.PI) / 140));
      const pitch = Math.max(-0.65, Math.min(0.45, (dBeta * Math.PI) / 160));
      setSeatLook({ yaw, pitch });
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [gyroEnabled, viewMode]);

  const threeRef = useRef({
    camera: null,
    orthoCamera: null,
    activeCamera: null,
    controls: null,
    seatHitInstanced: null,
    seatListOrder: [],
    seatById: new Map(),
    resetOrbitFn: null,
    jumpToSectionFn: null,
    screenMaterial: null,
    screenTexture: null,
    videoTexture: null,
  });

  useEffect(() => {
    const videoEl = videoElRef.current;
    const { screenMaterial, screenTexture } = threeRef.current;
    if (!videoEl || !screenMaterial) return;

    if (customVideoUrl) {
      videoEl.src = customVideoUrl;
      videoEl.loop = true;
      videoEl.muted = false;
      const vTex = new THREE.VideoTexture(videoEl);
      vTex.colorSpace = THREE.SRGBColorSpace;
      threeRef.current.videoTexture?.dispose();
      threeRef.current.videoTexture = vTex;
      screenMaterial.map = vTex;
      screenMaterial.emissiveMap = vTex;
      screenMaterial.needsUpdate = true;
      if (trailerPlaying) {
        videoEl.play().catch(() => {});
      }
    } else {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
      if (threeRef.current.videoTexture) {
        threeRef.current.videoTexture.dispose();
        threeRef.current.videoTexture = null;
      }
      if (screenTexture) {
        screenMaterial.map = screenTexture;
        screenMaterial.emissiveMap = screenTexture;
        screenMaterial.needsUpdate = true;
      }
    }
  }, [customVideoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const videoEl = videoElRef.current;
    if (!videoEl || !customVideoUrl) return;
    if (trailerPlaying) {
      videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
    }
  }, [trailerPlaying, customVideoUrl]);

  const handleUploadVideoFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customVideoUrl) URL.revokeObjectURL(customVideoUrl);
    const url = URL.createObjectURL(file);
    setCustomVideoUrl(url);
    setCustomVideoName(file.name);
    setTrailerPlaying(true);
    e.target.value = '';
  };

  const handleClearCustomVideo = () => {
    if (customVideoUrl) URL.revokeObjectURL(customVideoUrl);
    setCustomVideoUrl(null);
    setCustomVideoName('');
  };

  const dragRef = useRef({
    active: false,
    moved: 0,
    startX: 0,
    startY: 0,
    baseYaw: 0,
    basePitch: 0,
  });

  const getContainerRect = () => {
    if (!containerRectRef.current && containerRef.current) {
      containerRectRef.current = containerRef.current.getBoundingClientRect();
    }
    return containerRectRef.current;
  };

  const raycastSeat = (clientX, clientY) => {
    const rect = getContainerRect();
    const { activeCamera, camera, seatHitInstanced, seatListOrder } = threeRef.current;
    const cam = activeCamera || camera;
    if (!rect || !cam || !seatHitInstanced) return null;

    if (!raycasterRef.current) raycasterRef.current = new THREE.Raycaster();
    if (!ndcRef.current) ndcRef.current = new THREE.Vector2();

    ndcRef.current.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    raycasterRef.current.setFromCamera(ndcRef.current, cam);
    const hits = raycasterRef.current.intersectObject(seatHitInstanced, false);
    if (hits.length === 0) return null;

    const idx = hits[0].instanceId;
    return idx != null ? seatListOrder[idx] || null : null;
  };

  const positionTooltip = (clientX, clientY) => {
    const rect = getContainerRect();
    if (!rect) return;
    const x = Math.min(clientX - rect.left + 16, rect.width - 220);
    const y = Math.max(clientY - rect.top - 78, 60);
    lastTooltipPosRef.current = { x, y };
    if (tooltipRef.current) {
      tooltipRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  const handlePointerDown = (e) => {
    if (containerRef.current) {
      containerRectRef.current = containerRef.current.getBoundingClientRect();
    }
    dragRef.current = {
      active: true,
      moved: 0,
      startX: e.clientX,
      startY: e.clientY,
      baseYaw: seatLook.yaw,
      basePitch: seatLook.pitch,
    };
  };

  const handlePointerMove = (e) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      dragRef.current.moved = Math.max(dragRef.current.moved, Math.hypot(dx, dy));

      if (stateRef.current.viewMode === 'seat') {
        const yaw = Math.max(-1.45, Math.min(1.45, dragRef.current.baseYaw - dx * 0.004));
        const pitch = Math.max(-0.78, Math.min(0.55, dragRef.current.basePitch - dy * 0.0034));
        setSeatLook({ yaw, pitch });
      }
      if (hoveredIdRef.current) {
        hoveredIdRef.current = null;
        stateRef.current.hoveredId = null;
        setPointerSeat(null);
      }
      return;
    }

    if (stateRef.current.viewMode !== 'hall') return;

    latestMoveRef.current = { x: e.clientX, y: e.clientY };
    if (hoveredIdRef.current) {
      positionTooltip(e.clientX, e.clientY);
    }

    if (hoverRafRef.current) return;
    hoverRafRef.current = requestAnimationFrame(() => {
      hoverRafRef.current = 0;
      const pos = latestMoveRef.current;
      if (!pos || dragRef.current.active || stateRef.current.viewMode !== 'hall') return;

      const hitSeat = raycastSeat(pos.x, pos.y);
      const nextId = hitSeat?.id || null;

      // Update 3D highlight immediately in ref without waiting on React
      stateRef.current.hoveredId = nextId;

      if (containerRef.current) {
        containerRectRef.current = containerRef.current.getBoundingClientRect();
        containerRef.current.style.cursor = hitSeat
          ? hitSeat.isOccupied || hitSeat.isHeld
            ? 'not-allowed'
            : 'pointer'
          : 'grab';
      }

      if (nextId !== hoveredIdRef.current) {
        if (hitSeat) positionTooltip(pos.x, pos.y);
        hoveredIdRef.current = nextId;
        setPointerSeat(hitSeat || null);
        if (hoverSyncTimerRef.current) clearTimeout(hoverSyncTimerRef.current);
        hoverSyncTimerRef.current = setTimeout(() => {
          onHoverSeat3D(hitSeat || null);
        }, 45);
      } else if (hitSeat) {
        positionTooltip(pos.x, pos.y);
      }
    });
  };

  const handlePointerUp = (e) => {
    const wasClick = dragRef.current.active && dragRef.current.moved < 12;
    dragRef.current.active = false;

    if (wasClick) {
      const clickedSeat = raycastSeat(e.clientX, e.clientY);
      if (clickedSeat && !clickedSeat.isOccupied && (!clickedSeat.isHeld || stateRef.current.groupSeatClaims?.[clickedSeat.id])) {
        onClickSeat3D(clickedSeat, {
          forceMulti: stateRef.current.cameraMode === '2d' || Boolean(stateRef.current.groupSeatClaims),
        });
      }
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040307');
    scene.fog = new THREE.FogExp2('#040307', 0.011);

    const width = container.clientWidth || 880;
    const height = container.clientHeight || 580;

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.08, 140);
    camera.position.set(7.5, 9.5, 11.5);
    threeRef.current.camera = camera;

    const orthoCamera = new THREE.OrthographicCamera(-14, 14, 12, -12, 0.5, 60);
    const updateOrthoFrustum = (w, h) => {
      const aspect = Math.max(0.5, w / Math.max(1, h));
      const baseSpan = aspect < 1 ? 15.5 / aspect : 12.2;
      const halfH = Math.max(11.5, baseSpan);
      const halfW = halfH * aspect;
      orthoCamera.left = -halfW;
      orthoCamera.right = halfW;
      orthoCamera.top = halfH;
      orthoCamera.bottom = -halfH;
      orthoCamera.updateProjectionMatrix();
    };
    updateOrthoFrustum(width, height);
    orthoCamera.up.set(0, 0, -1);
    orthoCamera.position.set(0, 28, -2.5);
    orthoCamera.lookAt(0, 0, -2.5);
    threeRef.current.orthoCamera = orthoCamera;
    threeRef.current.activeCamera = camera;

    // FOV animates wider when seated for a truly immersive "you are there" feel
    let currentFOV = 62;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.28;
    roomEnv.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.7;
    controls.minDistance = 2.6;
    controls.maxDistance = 28;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.minPolarAngle = 0.14;
    controls.target.set(0, 2.2, -1.8);
    controls.update();
    threeRef.current.controls = controls;

    const resetOrbit = () => {
      camera.position.set(7.5, 9.5, 11.5);
      controls.target.set(0, 2.2, -1.8);
      controls.update();
    };
    threeRef.current.resetOrbitFn = resetOrbit;

    const jumpToSection = (section) => {
      if (section === 'front') {
        camera.position.set(3.2, 4.4, -0.5);
        controls.target.set(0, 2.4, -7.2);
      } else if (section === 'center') {
        camera.position.set(5.4, 6.2, 4.6);
        controls.target.set(0, 2.2, -2.5);
      } else {
        camera.position.set(4.8, 8.6, 11.2);
        controls.target.set(0, 3.0, 2.2);
      }
      controls.update();
    };
    threeRef.current.jumpToSectionFn = jumpToSection;

    const ambientLight = new THREE.AmbientLight('#b8a9c9', 0.55);
    scene.add(ambientLight);

    const keyCeilingLight = new THREE.DirectionalLight('#ffedd5', 1.55);
    keyCeilingLight.position.set(4, 15, 6);
    keyCeilingLight.castShadow = true;
    keyCeilingLight.shadow.mapSize.width = 1024;
    keyCeilingLight.shadow.mapSize.height = 1024;
    keyCeilingLight.shadow.camera.near = 1;
    keyCeilingLight.shadow.camera.far = 38;
    keyCeilingLight.shadow.camera.left = -15;
    keyCeilingLight.shadow.camera.right = 15;
    keyCeilingLight.shadow.camera.top = 15;
    keyCeilingLight.shadow.camera.bottom = -15;
    keyCeilingLight.shadow.bias = -0.001;
    scene.add(keyCeilingLight);

    const ceilingFillL = new THREE.PointLight('#fed7aa', 1.7, 38, 1.4);
    ceilingFillL.position.set(-7, 11.5, -1);
    scene.add(ceilingFillL);

    const ceilingFillR = new THREE.PointLight('#fed7aa', 1.7, 38, 1.4);
    ceilingFillR.position.set(7, 11.5, -1);
    scene.add(ceilingFillR);

    const screenBounceLight = new THREE.PointLight('#38bdf8', 4.5, 40, 1.2);
    screenBounceLight.position.set(0, 6.2, -8.2);
    scene.add(screenBounceLight);

    const screenFillLight = new THREE.SpotLight('#bae6fd', 3.5, 36, Math.PI * 0.42, 0.7, 1.1);
    screenFillLight.position.set(0, 7.2, -10.5);
    screenFillLight.target.position.set(0, 2.0, 2.0);
    scene.add(screenFillLight);
    scene.add(screenFillLight.target);

    const carpetTexture = createCarpetTexture();
    const wallTexture = createAcousticWallTexture();
    const fabricBump = createFabricBumpTexture();
    const popcornTexture = createPopcornTexture();
    const accessibleDecalTexture = createAccessibleDecalTexture();
    const screenGlowTexture = createScreenGlowTexture();

    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 768;
    screenCanvas.height = 432;
    const screenCtx = screenCanvas.getContext('2d');
    const screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    let seatInstances = null;
    let hallBounds = null;
    let audienceGroup = new THREE.Group();
    let audienceActors = [];
    let snackPropsGroup = new THREE.Group();
    let hoverRingMesh = null;
    let activeRingMesh = null;
    let projectorBeamMesh = null;
    let screenGlowMat = null;
    let sconceMaterials = [];
    let downlightMaterials = [];
    const disposableTextures = [];

    // Shared geometries & materials for seated characters rendered strictly on booked seats
    const charHeadGeo = new THREE.SphereGeometry(0.136, 16, 14);
    const charHairGeo = new THREE.SphereGeometry(0.144, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const charTorsoGeo = createRoundedBoxGeometry(0.48, 0.42, 0.24, 0.07);
    const charArmGeo = createRoundedBoxGeometry(0.095, 0.09, 0.3, 0.03);
    const charCupGeo = new THREE.CylinderGeometry(0.04, 0.03, 0.15, 12);

    const skinPalette = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })
    );
    const jacketPalette = [
      '#1e293b',
      '#312e81',
      '#7f1d1d',
      '#14532d',
      '#3f3f46',
      '#78350f',
      '#4c1d95',
      '#0f766e',
      '#334155',
    ].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
    const hairPalette = ['#09090b', '#27170e', '#5c3a21', '#713f12', '#52525b'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 })
    );
    const charCupMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 });

    const rebuildAudience = (seatList, audSeatWidth) => {
      while (audienceGroup.children.length > 0) {
        audienceGroup.remove(audienceGroup.children[0]);
      }
      audienceActors = [];

      seatList.forEach((seat, idx) => {
        if (!seat.isOccupied) return;

        const seed = seat.rowIndex * 31 + seat.col * 17 + idx;
        const jacketMat = jacketPalette[seed % jacketPalette.length];
        const skinMat = skinPalette[(seed * 3) % skinPalette.length];
        const hairMat = hairPalette[(seed * 7) % hairPalette.length];

        const person = new THREE.Group();
        person.position.set(seat.position.x, seat.position.floorY + 0.11, seat.position.z);

        const torso = new THREE.Mesh(charTorsoGeo, jacketMat);
        torso.position.set(0, 0.74, 0.04);
        torso.rotation.x = 0.06;
        torso.castShadow = true;
        person.add(torso);

        [-1, 1].forEach((side) => {
          const arm = new THREE.Mesh(charArmGeo, jacketMat);
          arm.position.set(side * (audSeatWidth * 0.35), 0.62, -0.06);
          arm.rotation.y = side * -0.14;
          person.add(arm);
        });

        const headGroup = new THREE.Group();
        headGroup.position.set(0, 1.2, 0.07);

        const head = new THREE.Mesh(charHeadGeo, skinMat);
        head.castShadow = true;
        headGroup.add(head);

        const hair = new THREE.Mesh(charHairGeo, hairMat);
        hair.position.set(0, 0.012, 0.01);
        hair.rotation.x = -0.18;
        headGroup.add(hair);

        const leanYaw = -seat.position.x * 0.025 + ((seed % 5) - 2) * 0.03;
        headGroup.rotation.y = leanYaw;
        person.add(headGroup);

        if (seed % 4 === 0) {
          const cup = new THREE.Mesh(charCupGeo, charCupMat);
          cup.position.set(audSeatWidth * 0.44, 0.67, -0.22);
          person.add(cup);
        }

        audienceGroup.add(person);
        audienceActors.push({
          headGroup,
          baseYaw: leanYaw,
          phase: (seed % 19) * 0.45,
        });
      });
    };

    const buildAuditoriumScene = (aud, seatList) => {
      while (roomGroup.children.length > 0) {
        roomGroup.remove(roomGroup.children[0]);
      }
      seatInstances = null;
      sconceMaterials = [];
      downlightMaterials = [];
      threeRef.current.seatHitInstanced = null;
      threeRef.current.seatListOrder = [...seatList];
      threeRef.current.seatById = new Map();

      const hallWidth = Math.max(aud.screenWidth + 6.4, 24);
      const hallDepth = 33;
      const ceilingY = Math.max(aud.screenBottomY + aud.screenHeight + 2.8, 14.2);
      const backZ = aud.firstRowZ + aud.rows.length * aud.rowSpacing + 4.2;
      hallBounds = {
        halfW: hallWidth / 2 - 1.1,
        minZ: aud.screenZ + 1.5,
        maxZ: backZ - 0.85,
        ceilingY,
        firstRowZ: aud.firstRowZ,
        rowSpacing: aud.rowSpacing,
        stepHeight: aud.stepHeight,
      };

      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(hallWidth, hallDepth),
        new THREE.MeshStandardMaterial({
          map: carpetTexture,
          roughness: 0.92,
          metalness: 0.02,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, -0.02, -2);
      floor.receiveShadow = true;
      roomGroup.add(floor);

      const wallMat = new THREE.MeshStandardMaterial({
        map: wallTexture,
        roughness: 0.85,
        metalness: 0.08,
      });
      const wallGeo = new THREE.PlaneGeometry(hallDepth, ceilingY);

      const leftWall = new THREE.Mesh(wallGeo, wallMat);
      leftWall.rotation.y = Math.PI / 2;
      leftWall.position.set(-hallWidth / 2, ceilingY / 2, -2);
      roomGroup.add(leftWall);

      const rightWall = new THREE.Mesh(wallGeo, wallMat);
      rightWall.rotation.y = -Math.PI / 2;
      rightWall.position.set(hallWidth / 2, ceilingY / 2, -2);
      roomGroup.add(rightWall);

      const colGeo = new THREE.BoxGeometry(0.26, ceilingY * 0.82, 0.42);
      const colMat = new THREE.MeshStandardMaterial({ color: '#1b1622', roughness: 0.65 });
      const sconceGeo = new THREE.BoxGeometry(0.08, 1.25, 0.14);
      const sconceMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
      sconceMaterials.push(sconceMat);
      const speakerGeo = new THREE.BoxGeometry(0.28, 0.58, 0.36);
      const speakerMat = new THREE.MeshStandardMaterial({ color: '#090b10', roughness: 0.5 });

      for (let wz = -9.5; wz <= 6.5; wz += 3.2) {
        [-1, 1].forEach((side) => {
          const col = new THREE.Mesh(colGeo, colMat);
          col.position.set(side * (hallWidth / 2 - 0.12), ceilingY * 0.44, wz);
          roomGroup.add(col);

          const sconce = new THREE.Mesh(sconceGeo, sconceMat);
          sconce.position.set(side * (hallWidth / 2 - 0.25), 4.0, wz + 0.24);
          roomGroup.add(sconce);

          if (wz > -7) {
            const spk = new THREE.Mesh(speakerGeo, speakerMat);
            spk.position.set(side * (hallWidth / 2 - 0.22), 6.2, wz);
            spk.rotation.z = side * 0.18;
            roomGroup.add(spk);
          }
        });
      }

      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(hallWidth, hallDepth),
        new THREE.MeshStandardMaterial({ color: '#07060b', roughness: 0.95 })
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(0, ceilingY, -2);
      roomGroup.add(ceiling);

      const baffleGeo = new THREE.BoxGeometry(hallWidth * 0.72, 0.18, 1.4);
      const baffleMat = new THREE.MeshStandardMaterial({ color: '#14111a', roughness: 0.8 });
      const downlightGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16);
      const downlightMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
      downlightMaterials.push(downlightMat);

      for (let bz = -8; bz <= 6; bz += 3.5) {
        const baffle = new THREE.Mesh(baffleGeo, baffleMat);
        baffle.position.set(0, ceilingY - 0.25, bz);
        roomGroup.add(baffle);

        [-5.5, 0, 5.5].forEach((dx) => {
          const dl = new THREE.Mesh(downlightGeo, downlightMat);
          dl.position.set(dx, ceilingY - 0.35, bz);
          roomGroup.add(dl);
        });
      }

      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(hallWidth, ceilingY), wallMat);
      backWall.rotation.y = Math.PI;
      backWall.position.set(0, ceilingY / 2, backZ);
      roomGroup.add(backWall);

      const boothFrame = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.2, 0.2),
        new THREE.MeshStandardMaterial({ color: '#06080d', roughness: 0.4 })
      );
      boothFrame.position.set(0, ceilingY - 2.2, backZ - 0.1);
      roomGroup.add(boothFrame);

      const boothGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 0.75),
        new THREE.MeshBasicMaterial({ color: '#fef3c7', transparent: true, opacity: 0.72 })
      );
      boothGlass.rotation.y = Math.PI;
      boothGlass.position.set(0, ceilingY - 2.2, backZ - 0.22);
      roomGroup.add(boothGlass);

      const screenCenterY = aud.screenBottomY + aud.screenHeight / 2;
      const boothPos = new THREE.Vector3(0, ceilingY - 2.2, backZ - 0.3);
      const screenPos = new THREE.Vector3(0, screenCenterY, aud.screenZ + 0.5);
      const beamLen = boothPos.distanceTo(screenPos);
      const beamGeo = new THREE.ConeGeometry(aud.screenWidth * 0.28, beamLen, 28, 1, true);
      beamGeo.translate(0, -beamLen / 2, 0);
      beamGeo.rotateX(Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: '#fde68a',
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      projectorBeamMesh = new THREE.Mesh(beamGeo, beamMat);
      projectorBeamMesh.position.copy(boothPos);
      projectorBeamMesh.lookAt(screenPos);
      roomGroup.add(projectorBeamMesh);

      const frontWall = new THREE.Mesh(
        new THREE.PlaneGeometry(hallWidth, ceilingY),
        new THREE.MeshStandardMaterial({ color: '#040306', roughness: 0.95 })
      );
      frontWall.position.set(0, ceilingY / 2, aud.screenZ - 0.85);
      roomGroup.add(frontWall);

      const curtainMat = new THREE.MeshStandardMaterial({
        color: '#4c0d18',
        roughness: 0.92,
        bumpMap: fabricBump,
        bumpScale: 0.03,
      });
      const sideCurtainW = Math.max(1.8, (hallWidth - aud.screenWidth) / 2);
      [-1, 1].forEach((side) => {
        for (let f = 0; f < 5; f++) {
          const pleat = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.26, ceilingY * 0.9, 12),
            curtainMat
          );
          const px =
            side * (aud.screenWidth / 2 + 0.55 + (f / 4) * (sideCurtainW - 0.4));
          pleat.position.set(px, ceilingY * 0.45, aud.screenZ + 0.45);
          roomGroup.add(pleat);
        }
      });

      const exitMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
      const exitGeo = new THREE.BoxGeometry(0.65, 0.25, 0.08);
      [-1, 1].forEach((side) => {
        const exitSign = new THREE.Mesh(exitGeo, exitMat);
        exitSign.position.set(side * (hallWidth / 2 - 1.3), 2.9, aud.screenZ + 1.5);
        roomGroup.add(exitSign);
      });

      const segW = 48;
      const segH = 12;
      const screenGeo = new THREE.PlaneGeometry(aud.screenWidth, aud.screenHeight, segW, segH);
      const posAttr = screenGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const normX = vx / (aud.screenWidth / 2);
        posAttr.setZ(i, normX * normX * aud.screenCurveDepth);
      }
      screenGeo.computeVertexNormals();

      const screenMaterial = new THREE.MeshStandardMaterial({
        map: threeRef.current.videoTexture || screenTexture,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: threeRef.current.videoTexture || screenTexture,
        emissiveIntensity: 1.06,
        roughness: 0.34,
        metalness: 0.05,
      });
      threeRef.current.screenMaterial = screenMaterial;
      threeRef.current.screenTexture = screenTexture;

      const screenMesh = new THREE.Mesh(screenGeo, screenMaterial);
      screenMesh.position.set(0, screenCenterY, aud.screenZ);
      roomGroup.add(screenMesh);

      screenGlowMat = new THREE.MeshBasicMaterial({
        map: screenGlowTexture,
        color: '#38bdf8',
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const screenGlowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(aud.screenWidth + 6.5, aud.screenHeight + 5.2),
        screenGlowMat
      );
      screenGlowMesh.position.set(0, screenCenterY, aud.screenZ - 0.14);
      roomGroup.add(screenGlowMesh);

      const frameGeo = new THREE.PlaneGeometry(
        aud.screenWidth + 0.9,
        aud.screenHeight + 0.7,
        segW,
        2
      );
      const fPos = frameGeo.attributes.position;
      for (let i = 0; i < fPos.count; i++) {
        const vx = fPos.getX(i);
        const normX = Math.max(-1, Math.min(1, vx / (aud.screenWidth / 2)));
        fPos.setZ(i, normX * normX * aud.screenCurveDepth - 0.06);
      }
      const frameMesh = new THREE.Mesh(
        frameGeo,
        new THREE.MeshStandardMaterial({ color: '#030305', roughness: 0.95 })
      );
      frameMesh.position.set(0, screenCenterY, aud.screenZ);
      roomGroup.add(frameMesh);

      const stage = new THREE.Mesh(
        new THREE.BoxGeometry(aud.screenWidth + 2, 0.55, 2.3),
        new THREE.MeshStandardMaterial({ color: '#0d0b12', roughness: 0.75 })
      );
      stage.position.set(0, 0.27, aud.screenZ + 1.0);
      stage.receiveShadow = true;
      roomGroup.add(stage);

      const riserMat = new THREE.MeshStandardMaterial({
        map: carpetTexture,
        color: '#cec6d8',
        roughness: 0.9,
      });
      const stepLedMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

      aud.rows.forEach((row, idx) => {
        const z = aud.firstRowZ + idx * aud.rowSpacing;
        const floorY = idx * aud.stepHeight;
        const riserH = Math.max(0.22, floorY + 0.22);
        const riser = new THREE.Mesh(
          new THREE.BoxGeometry(hallWidth - 0.4, riserH, aud.rowSpacing),
          riserMat
        );
        riser.position.set(0, riserH / 2 - 0.11, z);
        riser.receiveShadow = true;
        roomGroup.add(riser);

        const rowSeats = seatList.filter((s) => s.row === row.label);
        const minX = Math.min(...rowSeats.map((s) => s.position.x));
        const maxX = Math.max(...rowSeats.map((s) => s.position.x));

        const tex = createRowLabelTexture(row.label);
        disposableTextures.push(tex);
        const plaqueGeo = new THREE.PlaneGeometry(0.42, 0.42);
        const plaqueMat = new THREE.MeshBasicMaterial({ map: tex });

        [minX - 0.78, maxX + 0.78].forEach((px) => {
          const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
          plaque.rotation.x = -Math.PI / 2;
          plaque.position.set(px, floorY + 0.12, z);
          roomGroup.add(plaque);
        });

        rowSeats
          .filter((s) => s.hasAisleLeft)
          .forEach((s) => {
            const aisleCenterX = s.position.x - 0.92;
            const led = new THREE.Mesh(
              new THREE.BoxGeometry(0.72, 0.035, 0.06),
              stepLedMat
            );
            led.position.set(aisleCenterX, floorY + 0.11, z - aud.rowSpacing / 2 + 0.06);
            roomGroup.add(led);
          });
      });

      const pedestalGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.28, 12);
      const cushionGeo = createRoundedBoxGeometry(aud.seatWidth * 0.84, 0.16, 0.48, 0.04);
      const backrestGeo = createRoundedBoxGeometry(aud.seatWidth * 0.82, 0.68, 0.15, 0.045);
      const headrestGeo = createRoundedBoxGeometry(aud.seatWidth * 0.6, 0.22, 0.16, 0.04);
      const footrestGeo = createRoundedBoxGeometry(aud.seatWidth * 0.72, 0.09, 0.28, 0.03);
      const armGeo = createRoundedBoxGeometry(0.09, 0.12, 0.48, 0.025);
      const armSupportGeo = new THREE.BoxGeometry(0.06, 0.28, 0.08);
      const cupOuterGeo = new THREE.CylinderGeometry(0.046, 0.042, 0.06, 14);
      const cupRimGeo = new THREE.TorusGeometry(0.042, 0.007, 8, 16);
      const tagGeo = new THREE.PlaneGeometry(0.19, 0.095);
      const hitGeo = new THREE.BoxGeometry(aud.seatWidth * 1.04, 1.18, 0.76);

      const metalMat = new THREE.MeshStandardMaterial({
        color: '#181c26',
        roughness: 0.35,
        metalness: 0.75,
      });
      const armTopMat = new THREE.MeshStandardMaterial({
        color: '#161219',
        roughness: 0.45,
        metalness: 0.18,
      });
      const chromeMat = new THREE.MeshStandardMaterial({
        color: '#d4af37', // warm brushed brass cupholder rings
        roughness: 0.24,
        metalness: 0.88,
      });
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });

      audienceGroup = new THREE.Group();
      roomGroup.add(audienceGroup);

      // Snack props mounted dynamically at the active seat when snacks are ordered
      snackPropsGroup = new THREE.Group();
      const sodaCup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.034, 0.16, 16),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 })
      );
      sodaCup.position.set(aud.seatWidth * 0.44, 0.69, -0.22);
      snackPropsGroup.add(sodaCup);

      const sodaLid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.015, 16),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
      );
      sodaLid.position.set(aud.seatWidth * 0.44, 0.77, -0.22);
      snackPropsGroup.add(sodaLid);

      const straw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.005, 0.005, 0.1, 8),
        new THREE.MeshStandardMaterial({ color: '#fbbf24' })
      );
      straw.position.set(aud.seatWidth * 0.44, 0.81, -0.22);
      straw.rotation.z = -0.18;
      snackPropsGroup.add(straw);

      const popcornBucket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.068, 0.19, 18),
        new THREE.MeshStandardMaterial({ map: popcornTexture, roughness: 0.6 })
      );
      popcornBucket.position.set(-aud.seatWidth * 0.44, 0.7, -0.18);
      snackPropsGroup.add(popcornBucket);

      const popcornMound = new THREE.Mesh(
        new THREE.SphereGeometry(0.088, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.9 })
      );
      popcornMound.scale.set(1, 0.55, 1);
      popcornMound.position.set(-aud.seatWidth * 0.44, 0.79, -0.18);
      snackPropsGroup.add(popcornMound);

      snackPropsGroup.visible = false;
      roomGroup.add(snackPropsGroup);

      const N = seatList.length;
      const podConsoleGeo = createRoundedBoxGeometry(0.16, 0.14, 0.46, 0.03);
      const instFabricMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.62,
        metalness: 0.06,
        bumpMap: fabricBump,
        bumpScale: 0.014,
      });

      const pedestalInst = new THREE.InstancedMesh(pedestalGeo, metalMat, N);
      const cushionInst = new THREE.InstancedMesh(cushionGeo, instFabricMat, N);
      const backrestInst = new THREE.InstancedMesh(backrestGeo, instFabricMat, N);
      const headrestInst = new THREE.InstancedMesh(headrestGeo, instFabricMat, N);
      const hitInst = new THREE.InstancedMesh(hitGeo, hitMat, N);
      cushionInst.castShadow = true;
      cushionInst.receiveShadow = true;
      backrestInst.castShadow = true;
      headrestInst.castShadow = true;

      const vipSeats = seatList.filter((s) => s.tier === 'vip');
      const footrestInst = vipSeats.length
        ? new THREE.InstancedMesh(footrestGeo, instFabricMat, vipSeats.length)
        : null;

      const podLeftSeats = seatList.filter((s) => s.isCouplePod && s.coupleSide === 'left');
      const podConsoleInst = podLeftSeats.length
        ? new THREE.InstancedMesh(podConsoleGeo, instFabricMat, podLeftSeats.length)
        : null;

      // Count outer/non-pod armrests and cupholders for InstancedMesh allocation
      let armCount = 0;
      seatList.forEach((s) => {
        [-1, 1].forEach((side) => {
          const isInner =
            s.isCouplePod &&
            ((s.coupleSide === 'left' && side === 1) ||
              (s.coupleSide === 'right' && side === -1));
          if (!isInner) armCount++;
        });
      });
      const armSupportInst = armCount
        ? new THREE.InstancedMesh(armSupportGeo, metalMat, armCount)
        : null;
      const armInst = armCount
        ? new THREE.InstancedMesh(armGeo, armTopMat, armCount)
        : null;
      const cupInst = N ? new THREE.InstancedMesh(cupOuterGeo, metalMat, N) : null;
      const rimInst = N ? new THREE.InstancedMesh(cupRimGeo, chromeMat, N) : null;
      if (armInst) armInst.castShadow = true;

      const dummy = new THREE.Object3D();
      const tmpColor = new THREE.Color();
      const entries = [];
      let vipIdx = 0;
      let podIdx = 0;
      let armIdx = 0;
      let cupIdx = 0;

      seatList.forEach((seat, idx) => {
        threeRef.current.seatById.set(seat.id, seat);
        const sx = seat.position.x;
        const sy = seat.position.floorY + 0.11;
        const sz = seat.position.z;

        const tierColor =
          seat.tier === 'vip'
            ? '#9b7bea'
            : seat.tier === 'prime'
            ? '#c98e2b'
            : seat.tier === 'standard'
            ? '#55617d'
            : '#55617d';
        const resolvedTierColor = seat.isAccessible ? '#0284c7' : tierColor;

        // Pedestal
        dummy.position.set(sx, sy + 0.15, sz + 0.02);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pedestalInst.setMatrixAt(idx, dummy.matrix);

        // Cushion
        const cushionPos = new THREE.Vector3(sx, sy + 0.35, sz - 0.02);
        dummy.position.copy(cushionPos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cushionInst.setMatrixAt(idx, dummy.matrix);

        // Backrest
        const backrestPos = new THREE.Vector3(sx, sy + 0.72, sz + 0.22);
        const backrestRot = new THREE.Euler(0.16, 0, 0);
        dummy.position.copy(backrestPos);
        dummy.rotation.copy(backrestRot);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        backrestInst.setMatrixAt(idx, dummy.matrix);

        // Headrest
        const headrestPos = new THREE.Vector3(sx, sy + 1.12, sz + 0.29);
        const headrestRot = new THREE.Euler(0.1, 0, 0);
        dummy.position.copy(headrestPos);
        dummy.rotation.copy(headrestRot);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        headrestInst.setMatrixAt(idx, dummy.matrix);

        // Hit Box
        dummy.position.set(sx, sy + 0.64, sz + 0.05);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        hitInst.setMatrixAt(idx, dummy.matrix);

        // Seat label plaque + accessible decal (lightweight per-seat details)
        const tagTex = createSeatTagTexture(
          seat.id,
          seat.isAccessible ? '#38bdf8' : null
        );
        disposableTextures.push(tagTex);
        const tagMesh = new THREE.Mesh(
          tagGeo,
          new THREE.MeshBasicMaterial({ map: tagTex })
        );
        tagMesh.position.set(sx, sy + 1.14, sz + 0.205);
        tagMesh.rotation.x = 0.1;
        roomGroup.add(tagMesh);

        if (seat.isAccessible) {
          const bayDecal = new THREE.Mesh(
            new THREE.PlaneGeometry(0.46, 0.46),
            new THREE.MeshBasicMaterial({
              map: accessibleDecalTexture,
              transparent: true,
              depthWrite: false,
            })
          );
          bayDecal.rotation.x = -Math.PI / 2;
          bayDecal.position.set(sx, sy + 0.015, sz - 0.46);
          roomGroup.add(bayDecal);

          const bayRing = new THREE.Mesh(
            new THREE.RingGeometry(0.4, 0.47, 28),
            new THREE.MeshBasicMaterial({
              color: '#38bdf8',
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.85,
            })
          );
          bayRing.rotation.x = -Math.PI / 2;
          bayRing.position.set(sx, sy + 0.014, sz);
          roomGroup.add(bayRing);
        }

        let footIdxForSeat = -1;
        if (seat.tier === 'vip' && footrestInst) {
          footIdxForSeat = vipIdx++;
          dummy.position.set(
            sx + (seat.isCouplePod ? (seat.coupleSide === 'left' ? 0.06 : -0.06) : 0),
            sy + 0.24,
            sz - 0.34
          );
          dummy.rotation.set(-0.35, 0, 0);
          dummy.scale.set(seat.isCouplePod ? 1.18 : 1, 1, 1);
          dummy.updateMatrix();
          footrestInst.setMatrixAt(footIdxForSeat, dummy.matrix);
        }

        let podIdxForSeat = -1;
        [-1, 1].forEach((side) => {
          const isInnerCoupleSide =
            seat.isCouplePod &&
            ((seat.coupleSide === 'left' && side === 1) ||
              (seat.coupleSide === 'right' && side === -1));
          const ax = sx + side * (aud.seatWidth * 0.44);

          if (isInnerCoupleSide) {
            if (seat.coupleSide === 'left' && podConsoleInst) {
              podIdxForSeat = podIdx++;
              dummy.position.set(sx + aud.seatWidth * 0.49, sy + 0.46, sz - 0.02);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              podConsoleInst.setMatrixAt(podIdxForSeat, dummy.matrix);
            }
            return;
          }

          if (armSupportInst && armInst) {
            dummy.position.set(ax, sy + 0.36, sz + 0.06);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            armSupportInst.setMatrixAt(armIdx, dummy.matrix);

            dummy.position.set(ax, sy + 0.56, sz - 0.04);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            armInst.setMatrixAt(armIdx, dummy.matrix);
            armIdx++;
          }

          if (side === 1 && cupInst && rimInst) {
            dummy.position.set(ax, sy + 0.61, sz - 0.22);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            cupInst.setMatrixAt(cupIdx, dummy.matrix);

            dummy.position.set(ax, sy + 0.64, sz - 0.22);
            dummy.rotation.set(Math.PI / 2, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            rimInst.setMatrixAt(cupIdx, dummy.matrix);
            cupIdx++;
          }
        });

        tmpColor.set(seat.isOccupied ? '#1e2433' : seat.isHeld ? '#d97706' : resolvedTierColor);
        cushionInst.setColorAt(idx, tmpColor);
        backrestInst.setColorAt(idx, tmpColor);
        headrestInst.setColorAt(idx, tmpColor);
        if (footIdxForSeat >= 0 && footrestInst) footrestInst.setColorAt(footIdxForSeat, tmpColor);
        if (podIdxForSeat >= 0 && podConsoleInst) podConsoleInst.setColorAt(podIdxForSeat, tmpColor);

        entries.push({
          idx,
          id: seat.id,
          tierColor: resolvedTierColor,
          isOccupied: Boolean(seat.isOccupied),
          isHeld: Boolean(seat.isHeld),
          cushionPos,
          backrestPos,
          backrestRot,
          headrestPos,
          headrestRot,
          footIdx: footIdxForSeat,
          podIdx: podIdxForSeat,
        });
      });

      [pedestalInst, cushionInst, backrestInst, headrestInst, hitInst].forEach((inst) => {
        inst.instanceMatrix.needsUpdate = true;
        roomGroup.add(inst);
      });
      if (cushionInst.instanceColor) cushionInst.instanceColor.needsUpdate = true;
      if (backrestInst.instanceColor) backrestInst.instanceColor.needsUpdate = true;
      if (headrestInst.instanceColor) headrestInst.instanceColor.needsUpdate = true;

      if (footrestInst) {
        footrestInst.instanceMatrix.needsUpdate = true;
        if (footrestInst.instanceColor) footrestInst.instanceColor.needsUpdate = true;
        roomGroup.add(footrestInst);
      }
      if (podConsoleInst) {
        podConsoleInst.instanceMatrix.needsUpdate = true;
        if (podConsoleInst.instanceColor) podConsoleInst.instanceColor.needsUpdate = true;
        roomGroup.add(podConsoleInst);
      }
      if (armSupportInst) {
        armSupportInst.instanceMatrix.needsUpdate = true;
        roomGroup.add(armSupportInst);
      }
      if (armInst) {
        armInst.instanceMatrix.needsUpdate = true;
        roomGroup.add(armInst);
      }
      if (cupInst) {
        cupInst.count = cupIdx;
        cupInst.instanceMatrix.needsUpdate = true;
        roomGroup.add(cupInst);
      }
      if (rimInst) {
        rimInst.count = cupIdx;
        rimInst.instanceMatrix.needsUpdate = true;
        roomGroup.add(rimInst);
      }

      threeRef.current.seatHitInstanced = hitInst;
      seatInstances = {
        cushionInst,
        backrestInst,
        headrestInst,
        footrestInst,
        podConsoleInst,
        entries,
      };

      rebuildAudience(seatList, aud.seatWidth);

      hoverRingMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.39, 0.5, 32),
        new THREE.MeshBasicMaterial({ color: '#f4c25b', side: THREE.DoubleSide })
      );
      hoverRingMesh.rotation.x = -Math.PI / 2;
      hoverRingMesh.visible = false;
      roomGroup.add(hoverRingMesh);

      activeRingMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.36, 0.46, 32),
        new THREE.MeshBasicMaterial({ color: '#3ee6f2', side: THREE.DoubleSide })
      );
      activeRingMesh.rotation.x = -Math.PI / 2;
      activeRingMesh.visible = false;
      roomGroup.add(activeRingMesh);
      renderer.shadowMap.needsUpdate = true;
    };

    const getOccupiedKey = (list) =>
      list
        .filter((s) => s.isOccupied)
        .map((s) => s.id)
        .join(',');
    const getHeldKey = (list) =>
      list
        .filter((s) => s.isHeld)
        .map((s) => s.id)
        .join(',');

    buildAuditoriumScene(stateRef.current.auditorium, stateRef.current.seats);
    let lastAuditoriumKey = `${stateRef.current.auditorium.id}-${stateRef.current.seats.length}`;
    let lastOccupiedKey = getOccupiedKey(stateRef.current.seats);
    let lastHeldKey = getHeldKey(stateRef.current.seats);
    let lastVisualKey = '';
    const instColorTmp = new THREE.Color();
    const instDummy = new THREE.Object3D();
    let prevViewMode = stateRef.current.viewMode;
    let prevSeatedId = stateRef.current.activeSeat?.id || null;
    let sitProgress = 1;
    let standProgress = 1;

    const currentCamPos = new THREE.Vector3(7.5, 9.5, 11.5);
    const currentLookAt = new THREE.Vector3(0, 2.2, -1.8);
    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const standDestPos = new THREE.Vector3(7.5, 9.5, 11.5);
    const standDestTarget = new THREE.Vector3(0, 2.2, -1.8);

    let animId = 0;
    let lastDrawTime = 0;
    let trailerTime = 0;
    let prevClock = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const dt = elapsed - prevClock;
      prevClock = elapsed;
      const st = stateRef.current;

      if (st.trailerPlaying) {
        trailerTime += dt;
      }

      const audKey = `${st.auditorium.id}-${st.seats.length}`;
      const occKey = getOccupiedKey(st.seats);
      const heldKey = getHeldKey(st.seats);
      if (audKey !== lastAuditoriumKey) {
        buildAuditoriumScene(st.auditorium, st.seats);
        lastAuditoriumKey = audKey;
        lastOccupiedKey = occKey;
        lastHeldKey = heldKey;
        lastVisualKey = '';
      } else {
        if (occKey !== lastOccupiedKey && seatInstances) {
          const occSet = new Set(occKey ? occKey.split(',') : []);
          seatInstances.entries.forEach((sv) => {
            sv.isOccupied = occSet.has(sv.id);
          });
          rebuildAudience(st.seats, st.auditorium.seatWidth);
          renderer.shadowMap.needsUpdate = true;
          lastOccupiedKey = occKey;
          lastVisualKey = '';
        }
        if (heldKey !== lastHeldKey && seatInstances) {
          const heldSet = new Set(heldKey ? heldKey.split(',') : []);
          seatInstances.entries.forEach((sv) => {
            sv.isHeld = heldSet.has(sv.id);
          });
          lastHeldKey = heldKey;
          lastVisualKey = '';
        }
      }

      if (!st.customVideoUrl && elapsed - lastDrawTime > 0.033) {
        const { bounceColor, bounceStrength } = drawMovieScreen(
          screenCtx,
          screenCanvas.width,
          screenCanvas.height,
          st.movie.screenTheme,
          trailerTime,
          st.movie
        );
        screenTexture.needsUpdate = true;
        screenBounceLight.color.set(bounceColor);
        screenBounceLight.intensity = (st.houseLights ? 2.4 : 5.4) * bounceStrength;
        screenFillLight.color.set(bounceColor);
        screenFillLight.intensity = (st.houseLights ? 1.5 : 4.2) * bounceStrength;
        if (screenGlowMat) {
          screenGlowMat.color.set(bounceColor);
          screenGlowMat.opacity = (st.houseLights ? 0.18 : 0.42) * bounceStrength;
        }
        if (threeRef.current.screenMaterial) {
          threeRef.current.screenMaterial.emissiveIntensity =
            (st.houseLights ? 0.92 : 1.18) * bounceStrength;
        }
        lastDrawTime = elapsed;
      } else if (st.customVideoUrl) {
        screenBounceLight.color.set(st.movie.accent || '#fde68a');
        screenBounceLight.intensity = st.houseLights ? 2.2 : 4.8;
        screenFillLight.color.set(st.movie.accent || '#fde68a');
        screenFillLight.intensity = st.houseLights ? 1.4 : 3.8;
        if (screenGlowMat) {
          screenGlowMat.color.set(st.movie.accent || '#fde68a');
          screenGlowMat.opacity = st.houseLights ? 0.2 : 0.44;
        }
      }

      const targetAmbient = st.houseLights ? 0.72 : 0.11;
      const targetDir = st.houseLights ? 1.55 : 0.14;
      const targetFill = st.houseLights ? 1.65 : 0.12;
      ambientLight.intensity += (targetAmbient - ambientLight.intensity) * 0.07;
      keyCeilingLight.intensity += (targetDir - keyCeilingLight.intensity) * 0.07;
      ceilingFillL.intensity += (targetFill - ceilingFillL.intensity) * 0.07;
      ceilingFillR.intensity += (targetFill - ceilingFillR.intensity) * 0.07;
      scene.environmentIntensity = st.houseLights ? 0.32 : 0.08;

      sconceMaterials.forEach((m) =>
        m.color.set(st.houseLights ? '#fbbf24' : '#3d2207')
      );
      downlightMaterials.forEach((m) =>
        m.color.set(st.houseLights ? '#fde68a' : '#1b160d')
      );

      if (projectorBeamMesh) {
        projectorBeamMesh.material.opacity = st.houseLights ? 0.015 : 0.075;
        projectorBeamMesh.material.color.set(st.movie.accent || '#fde68a');
      }

      audienceGroup.visible = true;
      for (let i = 0; i < audienceActors.length; i++) {
        const actor = audienceActors[i];
        actor.headGroup.rotation.y =
          actor.baseYaw + Math.sin(elapsed * 0.55 + actor.phase) * 0.045;
        actor.headGroup.rotation.x = Math.sin(elapsed * 0.9 + actor.phase) * 0.025;
      }

      if (snackPropsGroup) {
        if (st.hasSnacks && st.activeSeat) {
          snackPropsGroup.visible = true;
          snackPropsGroup.position.set(
            st.activeSeat.position.x,
            st.activeSeat.position.floorY + 0.11,
            st.activeSeat.position.z
          );
        } else {
          snackPropsGroup.visible = false;
        }
      }

      const visualKey = `${st.viewMode}|${st.hoveredId || ''}|${st.activeSeat?.id || ''}|${st.selectedKey}|${st.groupClaimsKey || ''}|${lastOccupiedKey}|${lastHeldKey}`;
      if (visualKey !== lastVisualKey && seatInstances) {
        lastVisualKey = visualKey;
        const { cushionInst, backrestInst, headrestInst, footrestInst, podConsoleInst, entries } =
          seatInstances;
        let matrixDirty = false;
        entries.forEach((sv) => {
          const isHovered = st.viewMode === 'hall' && st.hoveredId === sv.id;
          const isFocused = st.activeSeat?.id === sv.id;
          const isSelected = st.selectedIds.has(sv.id);
          const groupClaim = st.groupSeatClaims?.[sv.id];

          let hex = sv.tierColor;
          let sScale = 1.0;
          if (st.viewMode === 'seat' && isFocused) {
            hex = sv.tierColor;
          } else if (sv.isOccupied) {
            hex = '#991b1b';
          } else if (groupClaim) {
            hex = groupClaim.colorHex;
            sScale = groupClaim.isMine ? 1.05 : 1.02;
          } else if (isHovered && !sv.isHeld) {
            hex = '#f4c25b';
            sScale = 1.05;
          } else if (isSelected) {
            hex = '#3ee6f2';
          } else if (isFocused) {
            hex = '#3ee6f2';
            sScale = 1.02;
          } else if (sv.isHeld) {
            hex = '#f4c25b';
          }

          instColorTmp.set(hex);
          cushionInst.setColorAt(sv.idx, instColorTmp);
          backrestInst.setColorAt(sv.idx, instColorTmp);
          headrestInst.setColorAt(sv.idx, instColorTmp);
          if (sv.footIdx >= 0 && footrestInst) footrestInst.setColorAt(sv.footIdx, instColorTmp);
          if (sv.podIdx >= 0 && podConsoleInst) podConsoleInst.setColorAt(sv.podIdx, instColorTmp);

          if (sv.lastScale !== sScale) {
            sv.lastScale = sScale;
            matrixDirty = true;
            instDummy.scale.setScalar(sScale);
            instDummy.position.copy(sv.cushionPos);
            instDummy.rotation.set(0, 0, 0);
            instDummy.updateMatrix();
            cushionInst.setMatrixAt(sv.idx, instDummy.matrix);

            instDummy.position.copy(sv.backrestPos);
            instDummy.rotation.copy(sv.backrestRot);
            instDummy.updateMatrix();
            backrestInst.setMatrixAt(sv.idx, instDummy.matrix);

            instDummy.position.copy(sv.headrestPos);
            instDummy.rotation.copy(sv.headrestRot);
            instDummy.updateMatrix();
            headrestInst.setMatrixAt(sv.idx, instDummy.matrix);
          }
        });

        if (cushionInst.instanceColor) cushionInst.instanceColor.needsUpdate = true;
        if (backrestInst.instanceColor) backrestInst.instanceColor.needsUpdate = true;
        if (headrestInst.instanceColor) headrestInst.instanceColor.needsUpdate = true;
        if (footrestInst?.instanceColor) footrestInst.instanceColor.needsUpdate = true;
        if (podConsoleInst?.instanceColor) podConsoleInst.instanceColor.needsUpdate = true;
        if (matrixDirty) {
          cushionInst.instanceMatrix.needsUpdate = true;
          backrestInst.instanceMatrix.needsUpdate = true;
          headrestInst.instanceMatrix.needsUpdate = true;
        }
      }

      const screenCenterY = st.auditorium.screenBottomY + st.auditorium.screenHeight / 2;
      const hoveredTarget = st.hoveredId ? st.seats.find((s) => s.id === st.hoveredId) : null;

      if (hoverRingMesh && activeRingMesh) {
        if (st.viewMode === 'hall' && hoveredTarget) {
          hoverRingMesh.visible = true;
          hoverRingMesh.position.set(
            hoveredTarget.position.x,
            hoveredTarget.position.floorY + 0.16,
            hoveredTarget.position.z
          );
        } else {
          hoverRingMesh.visible = false;
        }

        if (st.viewMode === 'hall' && st.activeSeat) {
          activeRingMesh.visible = true;
          activeRingMesh.position.set(
            st.activeSeat.position.x,
            st.activeSeat.position.floorY + 0.15,
            st.activeSeat.position.z
          );
        } else {
          activeRingMesh.visible = false;
        }
      }

      if (st.viewMode === 'hall' && st.cameraMode === '2d') {
        controls.enabled = false;
        threeRef.current.activeCamera = orthoCamera;
      } else if (st.viewMode === 'hall') {
        threeRef.current.activeCamera = camera;
        if (prevViewMode !== 'hall') {
          standProgress = 0;
        }
        if (standProgress < 1) {
          standProgress = Math.min(1, standProgress + 0.055);
          controls.enabled = false;
          currentCamPos.lerp(standDestPos, 0.14);
          currentLookAt.lerp(standDestTarget, 0.14);
          camera.position.copy(currentCamPos);
          camera.lookAt(currentLookAt);
          if (standProgress >= 1) {
            controls.target.copy(standDestTarget);
            controls.update();
            controls.enabled = true;
          }
        } else {
          controls.enabled = true;
          controls.update();
          if (hallBounds) {
            camera.position.x = Math.max(-hallBounds.halfW, Math.min(hallBounds.halfW, camera.position.x));
            camera.position.z = Math.max(hallBounds.minZ, Math.min(hallBounds.maxZ, camera.position.z));
            const rowEst = Math.max(
              0,
              Math.floor((camera.position.z - hallBounds.firstRowZ) / hallBounds.rowSpacing)
            );
            const floorEst = rowEst * hallBounds.stepHeight;
            camera.position.y = Math.max(
              Math.max(1.2, floorEst + 0.75),
              Math.min(hallBounds.ceilingY - 0.85, camera.position.y)
            );
          }
          currentCamPos.copy(camera.position);
          currentLookAt.copy(controls.target);
        }
      } else if (st.activeSeat) {
        threeRef.current.activeCamera = camera;
        controls.enabled = false;

        if (prevViewMode !== 'seat' || prevSeatedId !== st.activeSeat.id) {
          sitProgress = 0;
        }
        sitProgress = Math.min(1, sitProgress + 0.032);
        const settleLift = (1 - sitProgress) * (1 - sitProgress) * 0.42;
        const breathY = sitProgress >= 1 ? Math.sin(elapsed * 1.35) * 0.005 : 0;

        targetCamPos.set(
          st.activeSeat.position.x,
          st.activeSeat.position.eyeY - 0.02 + settleLift + breathY,
          st.activeSeat.position.z - 0.03
        );

        const baseLookX = st.activeSeat.position.x * 0.1;
        const dist = st.activeSeat.position.z - st.auditorium.screenZ;
        const yawX = Math.tan(st.seatLook.yaw) * dist;
        const pitchY = Math.tan(st.seatLook.pitch) * dist;

        targetLookAt.set(baseLookX + yawX, screenCenterY + pitchY, st.auditorium.screenZ);

        currentCamPos.lerp(targetCamPos, 0.12);
        currentLookAt.lerp(targetLookAt, 0.14);
        camera.position.copy(currentCamPos);
        camera.lookAt(currentLookAt);
      }

      prevViewMode = st.viewMode;
      prevSeatedId = st.activeSeat?.id || null;

      // Animate FOV: 62° in hall → 82° when seated for a wide cinematic immersion
      const targetFOV = st.viewMode === 'seat' ? 82 : 62;
      currentFOV += (targetFOV - currentFOV) * 0.06;
      if (Math.abs(currentFOV - camera.fov) > 0.05) {
        camera.fov = currentFOV;
        camera.updateProjectionMatrix();
      }

      renderer.render(scene, threeRef.current.activeCamera || camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      containerRectRef.current = container.getBoundingClientRect();
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      updateOrthoFrustum(w, h);
      renderer.setSize(w, h);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
      if (hoverSyncTimerRef.current) clearTimeout(hoverSyncTimerRef.current);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      carpetTexture.dispose();
      wallTexture.dispose();
      fabricBump.dispose();
      popcornTexture.dispose();
      accessibleDecalTexture.dispose();
      screenGlowTexture.dispose();
      screenTexture.dispose();
      disposableTextures.forEach((t) => t.dispose());
      threeRef.current.videoTexture?.dispose();
      [charHeadGeo, charHairGeo, charTorsoGeo, charArmGeo, charCupGeo].forEach((g) => g.dispose());
      [...skinPalette, ...jacketPalette, ...hairPalette, charCupMat].forEach((m) => m.dispose());
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const hoveredMetrics = useMemo(
    () => (pointerSeat ? calculateSeatViewMetrics(pointerSeat, auditorium) : null),
    [pointerSeat, auditorium]
  );
  const hasLookMoved =
    viewMode === 'seat' &&
    (Math.abs(seatLook.yaw) > 0.02 || Math.abs(seatLook.pitch) > 0.02);

  const selectedSet = useMemo(() => new Set(selectedSeats.map((s) => s.id)), [selectedSeats]);
  const rowGroups = useMemo(
    () =>
      auditorium.rows.map((r) => ({
        label: r.label,
        tier: r.tier,
        seats: seats.filter((s) => s.row === r.label),
      })),
    [auditorium.rows, seats]
  );

  return (
    <div className={`viewer-shell theater-stage ${isExpanded ? 'viewer-expanded' : ''} ${viewMode === 'seat' ? 'viewer-seated' : ''}`}>
      {/* Hidden video element & file input for real MP4/WebM trailer playback */}
      <video ref={videoElRef} playsInline style={{ display: 'none' }} />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        style={{ display: 'none' }}
        onChange={handleUploadVideoFile}
      />

      {/* Cinematic sit-down flash overlay */}
      {sitFade > 0 && (
        <div
          className="sit-flash-overlay"
          style={{ opacity: sitFade }}
        />
      )}
      {/* Film grain + vignette — always visible in seat mode */}
      {viewMode === 'seat' && <div className="film-grain-overlay" />}
      {viewMode === 'seat' && <div className="seat-vignette-overlay" />}
      {!cleanCinema && (
        <div className="viewer-hud-top stitch-hud-top">
          {/* Left HUD Cluster: Segmented View Toggle + Seat Map */}
          <div className="hud-cluster-left">
            <div className="segmented-control">
              <button
                type="button"
                className={viewMode === 'hall' ? 'active' : ''}
                onClick={() => onChangeViewMode('hall')}
              >
                <Compass size={13} />
                <span className="preset-full">360° Hall</span>
                <span className="preset-short">360°</span>
              </button>
              <button
                type="button"
                className={viewMode === 'seat' ? 'active' : ''}
                onClick={() => onChangeViewMode('seat')}
              >
                <Eye size={13} />
                <span className="preset-full">Seat View</span>
                <span className="preset-short">POV</span>
              </button>
            </div>

            {viewMode === 'hall' && (
              <>
                <button
                  type="button"
                  className={`icon-pill seat-map-pill ${miniMapOpen ? 'active' : ''}`}
                  onClick={() => setMiniMapOpen((v) => !v)}
                  title="Toggle quick 2D seat mini-map"
                >
                  <Grid3X3 size={14} className="gold-icon" />
                  <span>Seat Map</span>
                </button>
                <button
                  type="button"
                  className={`icon-pill tone-emerald ${cameraMode === '2d' ? 'active' : ''}`}
                  onClick={() => setCameraMode((m) => (m === '2d' ? '3d' : '2d'))}
                  title="Switch between 2D overhead floorplan and 3D perspective"
                >
                  <Layers size={14} />
                  <span className="preset-full">{cameraMode === '2d' ? '3D View' : '2D View'}</span>
                  <span className="preset-short">{cameraMode === '2d' ? '3D' : '2D'}</span>
                </button>
              </>
            )}
          </div>

          {/* Right HUD Cluster: Control Pills */}
          <div className="viewer-controls hud-cluster-right">
            <button
              type="button"
              className="icon-pill hud-desktop-only"
              onClick={() => {
                setSeatLook({ yaw: 0, pitch: 0 });
                setCameraMode('3d');
                if (viewMode !== 'hall') onChangeViewMode('hall');
                threeRef.current.resetOrbitFn?.();
              }}
              title="Reset camera to 3D hall overview"
            >
              <RotateCcw size={13} />
              <span>Reset View</span>
            </button>

            {viewMode === 'hall' ? (
              <button
                type="button"
                className={`icon-pill tone-emerald ${
                  clickBehavior === 'multi' ? 'active-coral' : 'active'
                }`}
                onClick={() =>
                  onChangeClickBehavior(clickBehavior === 'sit' ? 'multi' : 'sit')
                }
                title="Toggle between Sit-on-Click and Multi-Pick mode"
              >
                <MousePointerClick size={14} />
                <span className="preset-full">
                  {clickBehavior === 'sit' ? 'Sit on Click' : 'Multi-Pick'}
                </span>
                <span className="preset-short">
                  {clickBehavior === 'sit' ? 'Sit' : 'Multi'}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`icon-pill tone-emerald ${atmosAudio ? 'active' : ''}`}
                  onClick={() => setAtmosAudio((v) => !v)}
                >
                  {atmosAudio ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  <span>{atmosAudio ? 'Atmos On' : 'Sound'}</span>
                </button>
                <button
                  type="button"
                  className={`icon-pill tone-emerald hud-desktop-only ${gyroEnabled ? 'active' : ''}`}
                  onClick={handleToggleGyro}
                  title="Tilt phone to look around the 3D auditorium"
                >
                  <Smartphone size={14} />
                  <span>{gyroEnabled ? 'Gyro On' : 'Gyro'}</span>
                </button>
                {movie?.trailerKey && (
                  <button
                    type="button"
                    className={`icon-pill tone-gold hud-desktop-only ${trailerPipOpen ? 'active' : ''}`}
                    onClick={() => setTrailerPipOpen((v) => !v)}
                  >
                    <Play size={14} />
                    <span>Trailer</span>
                  </button>
                )}
                <button
                  type="button"
                  className="icon-pill hud-desktop-only"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    setCleanCinema(true);
                  }}
                >
                  <EyeOff size={14} />
                  <span>Cinema Mode</span>
                </button>
                {hasLookMoved && (
                  <button
                    type="button"
                    className="icon-pill hud-desktop-only"
                    onClick={() => setSeatLook({ yaw: 0, pitch: 0 })}
                  >
                    <RotateCcw size={14} />
                    <span>Re-center</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className={`icon-pill mobile-tools-btn ${mobileToolsOpen ? 'active' : ''}`}
              onClick={() => setMobileToolsOpen((v) => !v)}
              aria-expanded={mobileToolsOpen}
            >
              <SlidersHorizontal size={14} />
              <span>Tools</span>
            </button>

            <div className={`hud-secondary-tools ${mobileToolsOpen ? 'open' : ''}`}>
              <button
                type="button"
                className={`icon-pill tone-gold ${houseLights ? 'active' : ''}`}
                onClick={() => setHouseLights((v) => !v)}
              >
                <Lightbulb size={14} />
                <span>{houseLights ? 'Lights On' : 'Dimmed'}</span>
              </button>

              <button
                type="button"
                className={`icon-pill tone-emerald ${trailerPlaying ? 'active' : ''}`}
                onClick={() => setTrailerPlaying((v) => !v)}
                title={trailerPlaying ? 'Pause screen playback' : 'Play screen playback'}
              >
                {trailerPlaying ? <Pause size={14} /> : <Play size={14} />}
                <span>{trailerPlaying ? 'Playing' : 'Paused'}</span>
              </button>

              {customVideoUrl ? (
                <button
                  type="button"
                  className="icon-pill active"
                  onClick={handleClearCustomVideo}
                  title={`Playing: ${customVideoName} (click to switch back to trailer)`}
                >
                  <Video size={14} />
                  <span>Reset Video</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-pill"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    videoInputRef.current?.click();
                  }}
                  title="Play an MP4/WebM trailer or video file on the 3D screen"
                >
                  <Video size={14} />
                  <span>Play Video</span>
                </button>
              )}

              {viewMode === 'hall' && (
                <button
                  type="button"
                  className="icon-pill"
                  onClick={() => {
                    threeRef.current.resetOrbitFn?.();
                    setMobileToolsOpen(false);
                  }}
                  title="Reset camera angle"
                >
                  <RotateCcw size={14} />
                  <span>Reset</span>
                </button>
              )}

              {viewMode === 'seat' && (
                <>
                  <button
                    type="button"
                    className={`icon-pill tone-emerald hud-mobile-only-tool ${gyroEnabled ? 'active' : ''}`}
                    onClick={() => {
                      handleToggleGyro();
                      setMobileToolsOpen(false);
                    }}
                  >
                    <Smartphone size={14} />
                    <span>{gyroEnabled ? 'Gyro On' : 'Gyro'}</span>
                  </button>
                  {movie?.trailerKey && (
                    <button
                      type="button"
                      className={`icon-pill tone-gold hud-mobile-only-tool ${trailerPipOpen ? 'active' : ''}`}
                      onClick={() => {
                        setTrailerPipOpen((v) => !v);
                        setMobileToolsOpen(false);
                      }}
                    >
                      <Play size={14} />
                      <span>Trailer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-pill hud-mobile-only-tool"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setCleanCinema(true);
                    }}
                  >
                    <EyeOff size={14} />
                    <span>Cinema Mode</span>
                  </button>
                  {hasLookMoved && (
                    <button
                      type="button"
                      className="icon-pill hud-mobile-only-tool"
                      onClick={() => {
                        setSeatLook({ yaw: 0, pitch: 0 });
                        setMobileToolsOpen(false);
                      }}
                    >
                      <RotateCcw size={14} />
                      <span>Re-center</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                className="icon-pill hud-mobile-only-tool"
                onClick={() => {
                  setSeatLook({ yaw: 0, pitch: 0 });
                  setCameraMode('3d');
                  if (viewMode !== 'hall') onChangeViewMode('hall');
                  threeRef.current.resetOrbitFn?.();
                  setMobileToolsOpen(false);
                }}
              >
                <RotateCcw size={14} />
                <span>Reset View</span>
              </button>

              <button
                type="button"
                className="icon-pill hud-mobile-only-tool"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setIsExpanded((v) => !v);
                }}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span>{isExpanded ? 'Exit Full' : 'Fullscreen'}</span>
              </button>
            </div>

            <button
              type="button"
              className="icon-pill icon-only hud-desktop-only"
              onClick={() => {
                setMobileToolsOpen(false);
                setIsExpanded((v) => !v);
              }}
              title={isExpanded ? 'Exit fullscreen' : 'Fullscreen theater'}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>
      )}

      {cleanCinema && (
        <button
          type="button"
          className="restore-hud-pill"
          onClick={() => setCleanCinema(false)}
        >
          <Eye size={14} />
          <span>Show Controls ({activeSeat?.id})</span>
        </button>
      )}

      {!cleanCinema && viewMode === 'seat' && activeSeat && (
        <div className="spatial-pov-corner">
          <span className="spatial-pov-kicker">First-person view</span>
          <strong>
            Row {activeSeat.row} · Seat {activeSeat.number}
          </strong>
          <small>Eye level {activeSeat.position.eyeY.toFixed(2)} m · FOV 82°</small>
        </div>
      )}

      {trailerPipOpen && movie?.trailerKey && (
        <div className="stage-trailer-pip">
          <div className="stage-trailer-head">
            <span>{movie.title} • Official Trailer</span>
            <button type="button" onClick={() => setTrailerPipOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <iframe
            src={`https://www.youtube.com/embed/${movie.trailerKey}?autoplay=1`}
            title={`${movie.title} Trailer`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      <div
        ref={containerRef}
        className="viewer-canvas-wrap theater-canvas-tall"
        style={{
          cursor: dragRef.current.active ? 'grabbing' : 'grab',
        }}
        onPointerEnter={() => {
          if (containerRef.current) {
            containerRectRef.current = containerRef.current.getBoundingClientRect();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.active = false;
          hoveredIdRef.current = null;
          stateRef.current.hoveredId = null;
          setPointerSeat(null);
          if (hoverSyncTimerRef.current) clearTimeout(hoverSyncTimerRef.current);
          onHoverSeat3D(null);
        }}
      />

      {pointerSeat && viewMode === 'hall' && (
        <div
          ref={tooltipRef}
          className={`seat-3d-tooltip ${pointerSeat.isOccupied ? 'occupied' : ''} ${
            pointerSeat.isHeld ? 'held' : ''
          } ${pointerSeat.isAccessible ? 'accessible' : ''}`}
          style={{
            transform: `translate3d(${lastTooltipPosRef.current.x}px, ${lastTooltipPosRef.current.y}px, 0)`,
          }}
        >
          <div className="tooltip-head">
            <span className="tooltip-dot" />
            <strong>
              Row {pointerSeat.row} • Seat {pointerSeat.number} ({pointerSeat.id})
            </strong>
          </div>
          <div className="tooltip-tier-line">
            <span>
              {pointerSeat.isAccessible
                ? 'Wheelchair Accessible'
                : pointerSeat.isCouplePod
                ? 'VIP Sofa Pod'
                : TIER_META[pointerSeat.tier]?.label || 'Standard'}
            </span>
            <b>{formatINR(pointerSeat.price)}</b>
          </div>
          {pointerSeat.isOccupied ? (
            <div className="tooltip-occupied">Already Booked • Patron Seated</div>
          ) : groupSeatClaims?.[pointerSeat.id] ? (
            <div
              className="tooltip-verdict"
              style={{ color: groupSeatClaims[pointerSeat.id].colorHex, fontWeight: 700 }}
            >
              ● Claimed by {groupSeatClaims[pointerSeat.id].participantName}
              {groupSeatClaims[pointerSeat.id].isMine ? ' (Tap to unclaim)' : ''}
            </div>
          ) : pointerSeat.isHeld ? (
            <div className="tooltip-occupied">Temporarily Held • Locked by Another Viewer</div>
          ) : (
            <>
              <div className="tooltip-verdict">
                {pointerSeat.isBest3DZone
                  ? `Best 3D Viewing Zone • ${hoveredMetrics?.distanceMeters}m`
                  : `${hoveredMetrics?.verdict} • ${hoveredMetrics?.distanceMeters}m away`}
              </div>
              <div className="tooltip-action">
                <MousePointerClick size={12} />
                <span>
                  {clickBehavior === 'multi' || cameraMode === '2d'
                    ? 'Click to add / remove seat'
                    : 'Click chair to sit & watch'}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {!cleanCinema && viewMode === 'seat' && activeSeat && (
        <div className="seat-nav-overlay stitch-dpad">
          <button
            type="button"
            className="nav-step-btn"
            onClick={() => onStepSeat('forward')}
            title="Move one row closer"
          >
            <ArrowUp size={15} />
          </button>
          <div className="nav-mid-row">
            <button
              type="button"
              className="nav-step-btn"
              onClick={() => onStepSeat('left')}
              title="Move left"
            >
              <ArrowLeft size={15} />
            </button>
            <span className="nav-current-seat">{activeSeat.id}</span>
            <button
              type="button"
              className="nav-step-btn"
              onClick={() => onStepSeat('right')}
              title="Move right"
            >
              <ArrowRight size={15} />
            </button>
          </div>
          <button
            type="button"
            className="nav-step-btn"
            onClick={() => onStepSeat('back')}
            title="Move one row back"
          >
            <ArrowDown size={15} />
          </button>
        </div>
      )}

      {!cleanCinema && viewMode === 'hall' && miniMapOpen && (
        <div className="minimap-popover">
          <div className="minimap-head">
            <span>Quick Seat Map</span>
            <small>Screen ▲</small>
          </div>
          <div className="minimap-screen-arc" />
          <div className="minimap-rows">
            {rowGroups.map((row) => (
              <div key={row.label} className="minimap-row">
                <span className="minimap-row-label">{row.label}</span>
                <div className="minimap-seats">
                  {row.seats.map((s) => {
                    const claim = groupSeatClaims?.[s.id];
                    const isPicked = selectedSet.has(s.id) || Boolean(claim?.isMine);
                    const isFocused = activeSeat?.id === s.id;
                    const claimedByOther = Boolean(claim && !claim.isMine);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={s.isOccupied || (s.isHeld && !claim) || claimedByOther}
                        className={`minimap-dot tier-${s.tier} ${
                          s.isOccupied ? 'occupied' : ''
                        } ${s.isHeld && !claim ? 'held' : ''} ${s.isAccessible ? 'accessible' : ''} ${
                          s.isBest3DZone ? 'best-3d-zone' : ''
                        } ${isPicked ? 'picked' : ''} ${isFocused ? 'focused' : ''} ${
                          s.isCouplePod ? 'pod' : ''
                        } ${s.hasAisleLeft ? 'aisle-gap' : ''}`}
                        style={
                          claim
                            ? {
                                backgroundColor: claim.colorHex,
                                borderColor: '#fff',
                                boxShadow: `0 0 8px ${claim.colorHex}`,
                              }
                            : undefined
                        }
                        title={`Row ${s.row} Seat ${s.number} (${s.id}) • ${
                          s.isAccessible ? 'Wheelchair Accessible' : TIER_META[s.tier]?.label || 'Standard'
                        } • ${formatINR(s.price)}${
                          claim
                            ? ` (Claimed by ${claim.participantName})`
                            : s.isOccupied
                              ? ' (Booked)'
                              : s.isHeld
                                ? ' (Held)'
                                : ''
                        }`}
                        onClick={() => {
                          onClickSeat3D(s);
                          setMiniMapOpen(false);
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!cleanCinema && (
        <div className="viewer-hud-bottom stitch-hud-bottom">
          {viewMetrics && activeSeat ? (
            <div className="stitch-metrics-pill">
              <strong className="seat-pill-id">
                {viewMode === 'seat' ? `Seated in ${activeSeat.id}` : `Seat ${activeSeat.id}`}
              </strong>
              <span className="metrics-sep">|</span>
              <span className="metric-item">
                Distance <b>{viewMetrics.distanceMeters}m</b>
              </span>
              <span className="metrics-sep">|</span>
              <span className="metric-item metric-comfort">
                Comfort <b>{viewMetrics.comfortLabel}</b>
              </span>
              <span className={`verdict-pill verdict-${viewMetrics.verdictTone}`}>
                <Check size={12} />
                <span>
                  {activeSeat.isBest3DZone ? 'Best 3D Viewing Zone' : viewMetrics.verdict}
                </span>
              </span>
            </div>
          ) : (
            <span className="drag-hint compact">Drag 360° • Click chair to sit</span>
          )}

          <div className="bottom-right-actions">
            {viewMode === 'seat' ? (
              <div className="spatial-pov-bottom-controls">
                <button
                  type="button"
                  className="spatial-step-pill"
                  onClick={() => onStepSeat('left')}
                  title="Previous seat in row"
                >
                  <ArrowLeft size={13} />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  className="pick-more-pill"
                  onClick={() => onChangeViewMode('hall')}
                >
                  <Compass size={14} />
                  <span className="hud-standup-desktop">Back to Seat Map</span>
                  <span className="hud-standup-mobile">Seat Map</span>
                </button>
                <button
                  type="button"
                  className="spatial-step-pill"
                  onClick={() => onStepSeat('right')}
                  title="Next seat in row"
                >
                  <span>Next</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ) : (
              <div className="row-jump-bar stitch-jump-bar">
                <span className="jump-label">Jump:</span>
                <button
                  type="button"
                  className={jumpActive === 'front' ? 'active-front' : ''}
                  onClick={() => {
                    setJumpActive('front');
                    threeRef.current.jumpToSectionFn?.('front');
                  }}
                >
                  <span className="preset-full">Front Row</span>
                  <span className="preset-short">Front</span>
                </button>
                <button
                  type="button"
                  className={jumpActive === 'center' ? 'active-center' : ''}
                  onClick={() => {
                    setJumpActive('center');
                    threeRef.current.jumpToSectionFn?.('center');
                  }}
                >
                  <span className="preset-full">Center Sweet Spot</span>
                  <span className="preset-short">Sweet Spot</span>
                </button>
                <button
                  type="button"
                  className={jumpActive === 'vip' ? 'active-vip' : ''}
                  onClick={() => {
                    setJumpActive('vip');
                    threeRef.current.jumpToSectionFn?.('vip');
                  }}
                >
                  <span className="preset-full">Back Balcony</span>
                  <span className="preset-short">Balcony</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
