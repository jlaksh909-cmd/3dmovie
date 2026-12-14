import React, { Suspense, lazy, useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  Film,
  Heart,
  ArrowLeft,
  User,
  LogOut,
  Ticket,
  QrCode,
} from 'lucide-react';
import {
  CINEMA_INFO,
  CITIES,
  THEATERS,
  MOVIES,
  AUDITORIUMS,
  SHOW_DATES,
  buildAuditoriumSeats,
} from './data/theaterData';
import { calculateSeatViewMetrics } from './utils/viewMetrics';
import {
  fetchCatalog,
  fetchCityTheaters,
  fetchNowPlayingMovies,
  fetchSeatLayout,
  fetchRecommendedSeats,
  subscribeSeatStream,
  hasLiveDatabaseSync,
  isStaticHostingWithoutBackend,
  getHolderSessionId,
  apiSyncSeatHolds,
  apiReleaseSeatHolds,
  apiFetchBookings,
  apiCreateBooking,
  apiVerifyPaymentAndBook,
  apiImportBooking,
  apiDeleteBooking,
  apiCreateGroupRoom,
  apiGetGroupRoom,
  apiJoinGroupRoom,
  apiToggleGroupSeat,
  apiSwapGroupSeat,
  apiUpdateGroupAddons,
  apiLockGroupRoom,
  apiPayGroupShare,
  subscribeGroupRoomStream,
} from './utils/api';
import { parseBookMyShowInput } from '../server/services/bmsImporter';
import {
  getSavedSession,
  saveSession,
  clearSession,
  loadBookedSeatsMap,
  saveBookedSeatsMap,
  loadTicketsForUser,
  saveTicketForUser,
  removeTicketForUser,
} from './utils/storage';
import {
  detectUserCityAuto,
  requestBrowserGpsCity,
  buildSyntheticCityTheaters,
} from './utils/location';
import { subscribeFirebaseAuth, signOutFirebase } from './utils/firebaseWeb';
import LoginPage from './components/LoginPage';
import MoviesPage from './components/MoviesPage';
import MoviePosterArt from './components/MoviePosterArt';
const Theater3D = lazy(() => import('./components/Theater3D'));
import BookingPanel from './components/BookingPanel';
import PaymentModal from './components/PaymentModal';
import MyTicketsModal from './components/MyTicketsModal';
import TicketModal from './components/TicketModal';
import TicketVerifyModal from './components/TicketVerifyModal';
import AdminPage from './components/AdminPage';
import SeatCountModal from './components/SeatCountModal';
import GroupRoomPanel, { NEON_BADGES } from './components/GroupRoomPanel';

const HOLD_DURATION_SEC = 300; // 5-minute seat hold timer

/**
 * Checks whether a candidate selection set creates a single isolated empty seat
 * between two taken/selected seats in the same aisle segment of a row.
 */
function findSingleOrphanSeat(allSeats, candidateSelectedIds) {
  const byRow = new Map();
  allSeats.forEach((s) => {
    if (!byRow.has(s.rowIndex)) byRow.set(s.rowIndex, []);
    byRow.get(s.rowIndex).push(s);
  });

  for (const rowSeats of byRow.values()) {
    const sorted = [...rowSeats].sort((a, b) => a.col - b.col);
    const segments = [];
    let currentSeg = [];
    sorted.forEach((s) => {
      if (s.hasAisleLeft && currentSeg.length > 0) {
        segments.push(currentSeg);
        currentSeg = [];
      }
      currentSeg.push(s);
    });
    if (currentSeg.length > 0) segments.push(currentSeg);

    for (const seg of segments) {
      const hasNewPickInSeg = seg.some((s) => candidateSelectedIds.has(s.id));
      if (!hasNewPickInSeg) continue;
      const taken = (s) =>
        Boolean(s.isOccupied || s.isHeld || candidateSelectedIds.has(s.id));
      for (let i = 0; i < seg.length; i++) {
        const seat = seg[i];
        if (taken(seat)) continue;
        const leftTaken = i > 0 ? taken(seg[i - 1]) : false;
        const rightTaken = i < seg.length - 1 ? taken(seg[i + 1]) : false;
        if (leftTaken && rightTaken) {
          return seat;
        }
      }
    }
  }
  return null;
}

function toSetMap(obj) {
  const result = {};
  Object.entries(obj || {}).forEach(([k, arr]) => {
    result[k] = new Set(arr || []);
  });
  return result;
}

export default function App() {
  const [user, setUser] = useState(() => getSavedSession());
  const [showLogin, setShowLogin] = useState(false);
  const [loginPromptReason, setLoginPromptReason] = useState('');
  const [pendingCheckoutAfterLogin, setPendingCheckoutAfterLogin] = useState(false);
  const pendingCheckoutRef = useRef(false);
  const [page, setPage] = useState(() => {
    if (typeof window !== 'undefined') {
      if (
        window.location.pathname === '/admin' ||
        new URLSearchParams(window.location.search).get('admin') === '1'
      ) {
        return 'admin';
      }
      if (/^\/room\/[A-Za-z0-9]{4,12}\/?$/i.test(window.location.pathname)) {
        return 'theater';
      }
    }
    return 'listings';
  }); // 'listings' | 'theater' | 'admin'
  const [activeRoomCode, setActiveRoomCode] = useState(() => {
    if (typeof window !== 'undefined') {
      const m = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,12})\/?$/i);
      if (m) return m[1].toUpperCase();
    }
    return null;
  });
  const [groupRoom, setGroupRoom] = useState(null);
  const [groupParticipants, setGroupParticipants] = useState([]);
  const [groupParticipantId, setGroupParticipantId] = useState(() => {
    if (typeof window !== 'undefined') {
      const m = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{4,12})\/?$/i);
      if (m) {
        return window.sessionStorage.getItem(`cinemyshow_room_pid_${m[1].toUpperCase()}`) || null;
      }
    }
    return null;
  });
  const [groupConflictData, setGroupConflictData] = useState(null);
  const [groupBusyAction, setGroupBusyAction] = useState('');
  const [groupLiveSync, setGroupLiveSync] = useState(false);
  const [miniMapSignal, setMiniMapSignal] = useState(0);

  const [dbConnected, setDbConnected] = useState(false);
  const [liveSyncActive, setLiveSyncActive] = useState(false);
  const [cities, setCities] = useState(CITIES);
  const [theaters, setTheaters] = useState(THEATERS);
  const [movies, setMovies] = useState(MOVIES);
  const [moviesLoading, setMoviesLoading] = useState(true);
  const [moviesError, setMoviesError] = useState('');
  const [moviesSource, setMoviesSource] = useState('fallback');
  const [selectedCity, setSelectedCity] = useState(() => {
    try {
      const qCity =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('city')
          : null;
      if (qCity) return qCity.trim();
      const manual = window.localStorage.getItem('cinemyshow_manual_city');
      if (manual) return manual;
    } catch {
      // ignore
    }
    return CITIES[0];
  });
  const [locationStatus, setLocationStatus] = useState({
    detecting: false,
    method: null,
    error: '',
  });

  const [selectedMovieId, setSelectedMovieId] = useState(MOVIES[0].id);
  const [selectedTheaterId, setSelectedTheaterId] = useState(THEATERS[0].id);
  const [selectedAuditoriumId, setSelectedAuditoriumId] = useState(
    MOVIES[0].auditoriumId
  );
  const [selectedDateId, setSelectedDateId] = useState(SHOW_DATES[0].id);
  const [selectedDateLabel, setSelectedDateLabel] = useState(SHOW_DATES[0].label);

  const [bookedSeatIdsByShow, setBookedSeatIdsByShow] = useState(() =>
    loadBookedSeatsMap()
  );
  const [heldSeatsByShow, setHeldSeatsByShow] = useState({});
  const [tierPrices, setTierPrices] = useState(null);
  const holderSessionId = useMemo(() => getHolderSessionId(), []);
  const openAdminPage = useCallback(() => {
    setPage('admin');
    try {
      window.history.pushState({ page: 'admin' }, '', '/admin');
    } catch {
      // ignore history errors
    }
  }, []);

  const closeAdminPage = useCallback(() => {
    setPage('listings');
    try {
      if (window.location.pathname === '/admin') {
        window.history.pushState({ page: 'listings' }, '', '/');
      }
    } catch {
      // ignore history errors
    }
  }, []);
  const [userTickets, setUserTickets] = useState(() =>
    user ? loadTicketsForUser(user.email) : []
  );

  const applyCityWithFallback = useCallback((nextCity, { persistManual = false } = {}) => {
    const clean = String(nextCity || '').trim();
    if (!clean) return;
    setSelectedCity(clean);
    setCities((prev) =>
      prev.some((c) => c.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setTheaters((prev) => {
      const exists = prev.some(
        (t) => String(t.city || '').toLowerCase() === clean.toLowerCase()
      );
      if (exists) return prev;
      return [...prev, ...buildSyntheticCityTheaters(clean)];
    });
    if (persistManual) {
      try {
        window.localStorage.setItem('cinemyshow_manual_city', clean);
      } catch {
        // ignore
      }
    }
  }, []);

  // Sync live catalog, TMDB now-playing metadata & Firestore seat reservations
  const handleSelectCity = useCallback(
    (nextCity) => {
      applyCityWithFallback(nextCity, { persistManual: true });
    },
    [applyCityWithFallback]
  );

  const handleDetectLocation = useCallback(async () => {
    setLocationStatus({ detecting: true, method: null, error: '' });
    try {
      const detected = await requestBrowserGpsCity();
      if (detected?.city) {
        try {
          window.localStorage.removeItem('cinemyshow_manual_city');
        } catch {
          // ignore
        }
        applyCityWithFallback(detected.city, { persistManual: false });
        setLocationStatus({ detecting: false, method: 'gps', error: '' });
        return { ok: true, city: detected.city };
      }
      setLocationStatus({
        detecting: false,
        method: null,
        error: 'Could not determine your city.',
      });
      return { ok: false };
    } catch (err) {
      const msg =
        err?.code === 1
          ? 'Location permission denied — pick a city below.'
          : 'Unable to access GPS location right now.';
      setLocationStatus({ detecting: false, method: null, error: msg });
      return { ok: false, error: msg };
    }
  }, [applyCityWithFallback]);

  // Auto-open directly to the user's current city on first visit (unless manually pinned or URL ?city=)
  useEffect(() => {
    let manual = null;
    let qCity = null;
    try {
      qCity = new URLSearchParams(window.location.search).get('city');
      manual = window.localStorage.getItem('cinemyshow_manual_city');
    } catch {
      // ignore
    }
    if (qCity || manual) return undefined;

    let cancelled = false;
    setLocationStatus({ detecting: true, method: null, error: '' });
    detectUserCityAuto()
      .then((detected) => {
        if (cancelled) return;
        if (detected?.city) {
          applyCityWithFallback(detected.city, { persistManual: false });
          setLocationStatus({
            detecting: false,
            method: detected.method || 'ip',
            error: '',
          });
        } else {
          setLocationStatus({ detecting: false, method: null, error: '' });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLocationStatus({ detecting: false, method: null, error: '' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyCityWithFallback]);

  useEffect(() => {
    if (isStaticHostingWithoutBackend()) return;
    let cancelled = false;
    fetchCityTheaters(selectedCity)
      .then((res) => {
        if (!cancelled && res?.ok && Array.isArray(res.theaters) && res.theaters.length > 0) {
          setTheaters((prev) => {
            const otherCities = prev.filter(
              (t) => String(t.city || '').toLowerCase() !== selectedCity.toLowerCase()
            );
            return [...otherCities, ...res.theaters];
          });
        }
      })
      .catch(() => {
        // Keep base catalog theaters cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  const loadNowPlaying = useCallback(async () => {
    if (isStaticHostingWithoutBackend()) {
      setMoviesSource('fallback');
      setMoviesError('');
      setMoviesLoading(false);
      return;
    }

    setMoviesLoading(true);
    setMoviesError('');
    try {
      const res = await fetchNowPlayingMovies('IN', selectedCity);
      if (res?.ok && Array.isArray(res.movies) && res.movies.length > 0) {
        setMovies(res.movies);
        setMoviesSource(res.source || 'fallback');
      }
    } catch (err) {
      if (err?.isStaticHostFallback) {
        setMoviesSource('fallback');
        setMoviesError('');
      } else {
        setMoviesError('Unable to reach live movie feed — showing cached catalog.');
      }
    } finally {
      setMoviesLoading(false);
    }
  }, [selectedCity]);

  const syncFromDatabase = useCallback(async () => {
    if (!hasLiveDatabaseSync()) {
      setDbConnected(false);
      return;
    }
    try {
      const data = await fetchCatalog();
      if (data?.cities) {
        setCities((prev) => {
          const merged = [...data.cities];
          prev.forEach((c) => {
            if (!merged.some((m) => m.toLowerCase() === c.toLowerCase())) merged.push(c);
          });
          return merged;
        });
      }
      if (data?.theaters) {
        setTheaters((prev) => {
          const ids = new Set(data.theaters.map((t) => t.id));
          const dynamicExtra = prev.filter((t) => !ids.has(t.id));
          return [...data.theaters, ...dynamicExtra];
        });
      }
      if (data?.bookedSeatsByShow) {
        const nextMap = toSetMap(data.bookedSeatsByShow);
        setBookedSeatIdsByShow(nextMap);
        saveBookedSeatsMap(nextMap);
      }
      if (data?.heldSeatsByShow) {
        setHeldSeatsByShow(data.heldSeatsByShow);
      }
      if (data?.tierPrices) {
        setTierPrices(data.tierPrices);
      }
      setDbConnected(true);
    } catch {
      setDbConnected(false);
    }
  }, []);

  useEffect(() => {
    loadNowPlaying();
    syncFromDatabase();

    if (!hasLiveDatabaseSync()) {
      return undefined;
    }

    let cancelled = false;
    let cleanupStream = () => {};

    subscribeSeatStream(
      (parsed) => {
        if (cancelled) return;
        if (parsed?.bookedSeatsByShow) {
          const nextMap = toSetMap(parsed.bookedSeatsByShow);
          setBookedSeatIdsByShow(nextMap);
          saveBookedSeatsMap(nextMap);
          setDbConnected(true);
          setLiveSyncActive(true);
        }
        if (parsed?.heldSeatsByShow) {
          setHeldSeatsByShow(parsed.heldSeatsByShow);
        }
        if (parsed?.tierPrices) {
          setTierPrices(parsed.tierPrices);
        }
      },
      (live) => {
        if (!cancelled) {
          setLiveSyncActive(live);
          if (live) setDbConnected(true);
        }
      }
    ).then((unsub) => {
      if (cancelled) unsub?.();
      else if (typeof unsub === 'function') cleanupStream = unsub;
    });

    const poll = setInterval(syncFromDatabase, 25000);
    return () => {
      cancelled = true;
      clearInterval(poll);
      cleanupStream();
    };
  }, [loadNowPlaying, syncFromDatabase]);

  // Sync Firebase Google / Email Auth state seamlessly
  useEffect(() => {
    return subscribeFirebaseAuth((fbUser) => {
      if (fbUser) {
        saveSession(fbUser);
        setUser(fbUser);
        setShowLogin(false);
        if (pendingCheckoutRef.current && !fbUser.isGuest) {
          pendingCheckoutRef.current = false;
          setPendingCheckoutAfterLogin(false);
          setLoginPromptReason('');
          setPaymentOpen(true);
        }
      }
    });
  }, []);

  const activeEmail = user?.email || 'guest@cinesight.com';

  useEffect(() => {
    if (!hasLiveDatabaseSync()) {
      setUserTickets(loadTicketsForUser(activeEmail));
      return;
    }
    apiFetchBookings(activeEmail)
      .then((res) => {
        if (res?.ok && Array.isArray(res.tickets)) {
          setUserTickets(res.tickets);
          setDbConnected(true);
        }
      })
      .catch(() => {
        setUserTickets(loadTicketsForUser(activeEmail));
      });
  }, [activeEmail]);

  const movie = useMemo(
    () => movies.find((m) => m.id === selectedMovieId) || movies[0],
    [movies, selectedMovieId]
  );
  const theater = useMemo(
    () => theaters.find((t) => t.id === selectedTheaterId) || theaters[0],
    [theaters, selectedTheaterId]
  );

  const activeScreening = useMemo(() => {
    return (
      movie.screenings?.find(
        (s) =>
          s.theaterId === theater.id && s.auditoriumId === selectedAuditoriumId
      ) ||
      movie.screenings?.find((s) => s.theaterId === theater.id) || {
        theaterId: theater.id,
        auditoriumId: selectedAuditoriumId,
        times: movie.showtimes,
      }
    );
  }, [movie, theater.id, selectedAuditoriumId]);

  const [showtime, setShowtime] = useState(MOVIES[0].showtimes[1]);
  const auditorium =
    AUDITORIUMS[selectedAuditoriumId] || AUDITORIUMS[movie.auditoriumId];

  const showKey = `${theater.id}-${selectedDateId}-${movie.id}-${showtime}`;
  const [apiSeatPayload, setApiSeatPayload] = useState(null);
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [seatsError, setSeatsError] = useState('');

  useEffect(() => {
    if (page !== 'theater') return;
    if (isStaticHostingWithoutBackend()) {
      setApiSeatPayload(null);
      setSeatsError('');
      setSeatsLoading(false);
      return;
    }

    let cancelled = false;
    setSeatsLoading(true);
    setSeatsError('');

    fetchSeatLayout({
      showtimeId: showKey,
      auditoriumId: auditorium.id,
      movieId: movie.id,
      showtime,
      theaterId: theater.id,
      dateId: selectedDateId,
    })
      .then((res) => {
        if (!cancelled && res?.ok && Array.isArray(res.seats)) {
          setApiSeatPayload(res);
        }
      })
      .catch((err) => {
        if (!cancelled && !err?.isStaticHostFallback) {
          setSeatsError('Live seat sync failed — using local auditorium map.');
        }
      })
      .finally(() => {
        if (!cancelled) setSeatsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, showKey, auditorium.id, movie.id, showtime, theater.id, selectedDateId]);

  const seats = useMemo(() => {
    const base =
      apiSeatPayload?.showKey === showKey && Array.isArray(apiSeatPayload.seats)
        ? apiSeatPayload.seats
        : buildAuditoriumSeats(
          auditorium.id,
          movie.id,
          showtime,
          theater.id,
          selectedDateId
        );
    const extraBooked = bookedSeatIdsByShow[showKey] || new Set();
    const now = Date.now();
    const activeHolds = (heldSeatsByShow[showKey] || []).filter(
      (h) =>
        h.sessionId !== holderSessionId &&
        (!activeRoomCode || h.sessionId !== `room:${activeRoomCode}`) &&
        Number(h.lockedUntil || 0) > now
    );
    const heldSet = new Set(activeHolds.map((h) => h.seatId));

    return base.map((s) => {
      const booked = s.isOccupied || extraBooked.has(s.id);
      const held =
        !booked &&
        (heldSet.has(s.id) ||
          (s.status === 'held' &&
            s.holdSessionId &&
            s.holdSessionId !== holderSessionId &&
            (!activeRoomCode || s.holdSessionId !== `room:${activeRoomCode}`) &&
            Number(s.lockedUntil || 0) > now));
      const override = tierPrices?.[s.tier];
      const price = override ? (s.isCouplePod ? override + 60 : override) : s.price;
      return {
        ...s,
        price,
        isOccupied: booked,
        isHeld: held,
        status: booked ? 'booked' : held ? 'held' : 'available',
      };
    });
  }, [
    apiSeatPayload,
    auditorium.id,
    movie.id,
    showtime,
    theater.id,
    selectedDateId,
    bookedSeatIdsByShow,
    heldSeatsByShow,
    holderSessionId,
    activeRoomCode,
    tierPrices,
    showKey,
  ]);

  const [selectedSeats, setSelectedSeats] = useState([]);
  const [targetSeatCount, setTargetSeatCount] = useState(2);
  const [seatCountModalOpen, setSeatCountModalOpen] = useState(false);
  const [focusedSeatId, setFocusedSeatId] = useState(null);
  const [hoveredSeat, setHoveredSeat] = useState(null);
  const [viewMode, setViewMode] = useState('hall');
  const [clickBehavior, setClickBehavior] = useState('sit');
  const [snackCounts, setSnackCounts] = useState({});
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);
  const [holdExpiredNotice, setHoldExpiredNotice] = useState(false);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [seatRuleToast, setSeatRuleToast] = useState('');
  const triggerSeatRuleToast = useCallback((message) => {
    setSeatRuleToast(message);
    window.clearTimeout(window.__cmsSeatToastTimer);
    window.__cmsSeatToastTimer = window.setTimeout(() => {
      setSeatRuleToast('');
    }, 3400);
  }, []);
  const [myTicketsOpen, setMyTicketsOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [deepLinkSeatId, setDeepLinkSeatId] = useState(null);
  const [deepLinkApplied, setDeepLinkApplied] = useState(false);

  // Support Share Seat View deep link (?movie=...&theater=...&auditorium=...&showtime=...&seat=E7&view=seat)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qMovie = params.get('movie');
    const qTheater = params.get('theater');
    const qAud = params.get('auditorium');
    const qTime = params.get('showtime');
    const qSeat = params.get('seat');
    const qView = params.get('view');
    if (qMovie || qSeat) {
      if (qMovie) setSelectedMovieId(qMovie);
      if (qTheater) setSelectedTheaterId(qTheater);
      if (qAud) setSelectedAuditoriumId(qAud);
      if (qTime) setShowtime(qTime);
      if (qSeat) setDeepLinkSeatId(qSeat);
      setPage('theater');
      if (qView === 'seat') {
        setTimeout(() => setViewMode('seat'), 80);
      }
    }
  }, []);

  useEffect(() => {
    if (deepLinkSeatId && !deepLinkApplied && seats.length > 0) {
      const target = seats.find((s) => s.id === deepLinkSeatId);
      if (target) {
        setFocusedSeatId(target.id);
        if (!target.isOccupied) {
          setSelectedSeats([target]);
          setHoldSecondsLeft(HOLD_DURATION_SEC);
          setHoldExpiredNotice(false);
        }
        setDeepLinkApplied(true);
      }
    }
  }, [deepLinkSeatId, deepLinkApplied, seats]);

  useEffect(() => {
    setSelectedSeats([]);
    setFocusedSeatId(null);
    setHoveredSeat(null);
    setViewMode('hall');
    setHoldSecondsLeft(0);
    setHoldExpiredNotice(false);
  }, [showKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep selectedSeats free of any seats that just synced as booked/held from DB
  useEffect(() => {
    const blockedIds = new Set(
      seats.filter((s) => s.isOccupied || s.isHeld).map((s) => s.id)
    );
    if (blockedIds.size === 0) return;
    setSelectedSeats((prev) => prev.filter((s) => !blockedIds.has(s.id)));
  }, [seats]);

  const selectedHoldIdsKey = selectedSeats.map((s) => s.id).join(',');

  // Sync Group Room state when visiting or launching /room/[roomCode]
  const applyLoadedGroupRoom = useCallback((r, parts) => {
    if (!r) return;
    setGroupRoom(r);
    setGroupParticipants(Array.isArray(parts) ? parts : []);
    if (r.movie?.id) {
      setMovies((prev) =>
        prev.some((m) => m.id === r.movie.id) ? prev : [r.movie, ...prev]
      );
      setSelectedMovieId(r.movie.id);
    }
    if (r.theater?.id) {
      setTheaters((prev) =>
        prev.some((t) => t.id === r.theater.id) ? prev : [r.theater, ...prev]
      );
      setSelectedTheaterId(r.theater.id);
    }
    if (r.auditorium?.id && AUDITORIUMS[r.auditorium.id]) {
      setSelectedAuditoriumId(r.auditorium.id);
    }
    if (r.date_id) setSelectedDateId(r.date_id);
    if (r.date_label) setSelectedDateLabel(r.date_label);
    if (r.showtime) setShowtime(r.showtime);
  }, []);

  useEffect(() => {
    if (!activeRoomCode) {
      setGroupRoom(null);
      setGroupParticipants([]);
      setGroupConflictData(null);
      return undefined;
    }

    let cancelled = false;
    apiGetGroupRoom(activeRoomCode).then((res) => {
      if (cancelled) return;
      if (res?.ok && res.room) {
        applyLoadedGroupRoom(res.room, res.participants);
        setPage('theater');
        setClickBehavior('multi');
      } else {
        triggerSeatRuleToast(res?.error || `Room ${activeRoomCode} not found.`);
      }
    });

    const unsub = subscribeGroupRoomStream(
      activeRoomCode,
      (payload) => {
        if (cancelled || !payload?.room) return;
        applyLoadedGroupRoom(payload.room, payload.participants);
        if (payload.room.status === 'completed' || payload.room.status === 'expired') {
          syncFromDatabase();
        }
      },
      (live) => {
        if (!cancelled) setGroupLiveSync(live);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeRoomCode, applyLoadedGroupRoom, syncFromDatabase, triggerSeatRuleToast]);

  const currentGroupParticipant = useMemo(
    () => groupParticipants.find((p) => p.id === groupParticipantId) || null,
    [groupParticipants, groupParticipantId]
  );

  const groupSeatClaims = useMemo(() => {
    if (!activeRoomCode || groupParticipants.length === 0) return null;
    const map = {};
    groupParticipants.forEach((p) => {
      const badge = NEON_BADGES[p.avatar_color] || NEON_BADGES.cyan;
      (p.selected_seats || []).forEach((s) => {
        map[s.id] = {
          participantId: p.id,
          participantName: p.participant_name,
          colorId: p.avatar_color,
          colorHex: badge.hex,
          isMine: p.id === groupParticipantId,
        };
      });
    });
    return map;
  }, [activeRoomCode, groupParticipants, groupParticipantId]);

  const handleStartGroupRoom = async () => {
    if (groupBusyAction) return;
    setGroupBusyAction('create');
    try {
      const hostName = user?.name && !user.isGuest ? user.name.split(' ')[0] : 'Host';
      const initialSeats = selectedSeats;
      await apiReleaseSeatHolds({ showKey, sessionId: holderSessionId }).catch(() => {});
      const res = await apiCreateGroupRoom({
        showtimeId: showKey,
        hostName,
        userEmail: user?.email || null,
        movie,
        theater,
        auditorium,
        showtime,
        dateId: selectedDateId,
        dateLabel: selectedDateLabel,
        initialSeats,
      });
      if (!res?.ok || !res.room) {
        triggerSeatRuleToast(res?.error || 'Unable to start group room right now.');
        return;
      }
      const code = res.room.room_code;
      try {
        window.sessionStorage.setItem(`cinemyshow_room_pid_${code}`, res.participant.id);
        window.history.pushState({ roomCode: code }, '', `/room/${code}`);
      } catch {
        // ignore history/storage errors
      }
      setGroupParticipantId(res.participant.id);
      applyLoadedGroupRoom(res.room, res.participants);
      setActiveRoomCode(code);
      setSelectedSeats([]);
      setClickBehavior('multi');
    } finally {
      setGroupBusyAction('');
    }
  };

  const handleJoinGroupRoom = async (nickname) => {
    if (!activeRoomCode) return;
    setGroupBusyAction('join');
    try {
      const res = await apiJoinGroupRoom(activeRoomCode, {
        participantName: nickname,
        userEmail: user?.email || null,
        participantId: groupParticipantId,
      });
      if (!res?.ok) {
        triggerSeatRuleToast(res?.error || 'Could not join room.');
        return;
      }
      if (res.participant?.id) {
        try {
          window.sessionStorage.setItem(`cinemyshow_room_pid_${activeRoomCode}`, res.participant.id);
        } catch {
          // ignore
        }
        setGroupParticipantId(res.participant.id);
      }
      applyLoadedGroupRoom(res.room, res.participants);
    } finally {
      setGroupBusyAction('');
    }
  };

  const handleLockGroupRoom = async () => {
    if (!activeRoomCode) return;
    setGroupBusyAction('lock');
    setGroupConflictData(null);
    try {
      const res = await apiLockGroupRoom(activeRoomCode, {
        participantId: groupParticipantId,
      });
      if (!res?.ok) {
        if (res?.conflict) {
          setGroupConflictData(res);
        }
        triggerSeatRuleToast(res?.error || 'Could not lock seats.');
        return;
      }
      applyLoadedGroupRoom(res.room, res.participants);
      syncFromDatabase();
    } finally {
      setGroupBusyAction('');
    }
  };

  const handleSwapConflictedSeat = async (oldSeatId, newSeat) => {
    if (!activeRoomCode || !newSeat) return;
    setGroupBusyAction('swap');
    try {
      const res = await apiSwapGroupSeat(activeRoomCode, {
        participantId: groupParticipantId,
        oldSeatId,
        newSeat,
      });
      if (!res?.ok) {
        triggerSeatRuleToast(res?.error || 'Could not swap seat.');
        return;
      }
      applyLoadedGroupRoom(res.room, res.participants);
      setGroupConflictData((prev) =>
        prev
          ? {
              ...prev,
              suggestions: (prev.suggestions || []).filter((s) => s.oldSeatId !== oldSeatId),
            }
          : null
      );
      triggerSeatRuleToast(`Swapped ${oldSeatId} → ${newSeat.id} in Best 3D Viewing Zone!`);
    } finally {
      setGroupBusyAction('');
    }
  };

  const handleUpdateGroupAddons = async (addons) => {
    if (!activeRoomCode || !groupParticipantId) return;
    const res = await apiUpdateGroupAddons(activeRoomCode, {
      participantId: groupParticipantId,
      addons,
    });
    if (res?.ok) {
      applyLoadedGroupRoom(res.room, res.participants);
    } else if (res?.error) {
      triggerSeatRuleToast(res.error);
    }
  };

  const handlePayGroupShare = async (participantId, simulateAll = false) => {
    if (!activeRoomCode) return;
    setGroupBusyAction('pay');
    try {
      const res = await apiPayGroupShare(activeRoomCode, {
        participantId,
        simulateAll,
        paymentMethod: 'UPI',
      });
      if (!res?.ok) {
        triggerSeatRuleToast(res?.error || 'Payment failed.');
        return;
      }
      applyLoadedGroupRoom(res.room, res.participants);
      if (res.completed) {
        syncFromDatabase();
        const mine = (res.participants || []).find((p) => p.id === groupParticipantId) || res.participants?.[0];
        if (mine?.booking_code) {
          handleViewGroupTicketPass(mine, res.room);
        }
      }
    } finally {
      setGroupBusyAction('');
    }
  };

  const handleViewGroupTicketPass = (participant, roomOverride = null) => {
    const r = roomOverride || groupRoom;
    if (!r || !participant?.booking_code) return;
    setConfirmedBooking({
      bookingId: participant.booking_code,
      confirmationCode: participant.booking_code,
      qrPayload: participant.qr_payload,
      movie: r.movie || movie,
      theater: r.theater || theater,
      auditorium: r.auditorium || auditorium,
      showtime: r.showtime || showtime,
      dateId: r.date_id || selectedDateId,
      dateLabel: r.date_label || selectedDateLabel,
      seats: participant.selected_seats || [],
      total: Number(participant.amount_due || 0),
      discount: 0,
      paymentMethod: `UPI • Group Split (${participant.participant_name})`,
      createdAt: Date.now(),
    });
  };

  const handleExitGroupRoom = () => {
    setActiveRoomCode(null);
    setGroupRoom(null);
    setGroupParticipants([]);
    setGroupConflictData(null);
    try {
      window.history.pushState({ page: 'theater' }, '', '/');
    } catch {
      // ignore
    }
  };

  // Sync active 5-minute Firestore holds whenever selectedSeats changes (solo mode only)
  useEffect(() => {
    if (page !== 'theater' || activeRoomCode || !hasLiveDatabaseSync()) return;
    const ids = selectedHoldIdsKey ? selectedHoldIdsKey.split(',') : [];
    const timer = window.setTimeout(() => {
      if (ids.length > 0) {
        apiSyncSeatHolds({
          showKey,
          seatIds: ids,
          sessionId: holderSessionId,
          userEmail: activeEmail,
        })
          .then((res) => {
            if (res?.heldSeatsByShow) setHeldSeatsByShow(res.heldSeatsByShow);
            if (res && res.ok === false && res.error) {
              triggerSeatRuleToast(res.error);
            }
          })
          .catch(() => {});
      } else {
        apiReleaseSeatHolds({ showKey, sessionId: holderSessionId }).catch(() => {});
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [page, showKey, selectedHoldIdsKey, holderSessionId, activeEmail, triggerSeatRuleToast]);

  // 5-minute seat hold timer
  useEffect(() => {
    if (page !== 'theater' || selectedSeats.length === 0) {
      setHoldSecondsLeft(0);
      return;
    }

    const timer = setInterval(() => {
      setHoldSecondsLeft((prev) => {
        if (prev <= 0) return 0;
        if (prev === 1) {
          clearInterval(timer);
          setSelectedSeats([]);
          setPaymentOpen(false);
          setHoldExpiredNotice(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [page, selectedSeats.length]);

  const refreshHoldTimer = () => {
    setHoldSecondsLeft(HOLD_DURATION_SEC);
    setHoldExpiredNotice(false);
  };

  const focusedSeat =
    seats.find((s) => s.id === focusedSeatId && !s.isOccupied) ||
    selectedSeats[selectedSeats.length - 1] ||
    (viewMode === 'seat' ? seats.find((s) => !s.isOccupied) || seats[0] : null);

  const activeSeat = hoveredSeat || focusedSeat;

  const viewMetrics = useMemo(
    () => calculateSeatViewMetrics(activeSeat, auditorium),
    [activeSeat, auditorium]
  );

  const hasSnacks = Object.values(snackCounts).some((count) => count > 0);

  const isSignedInMember = Boolean(
    user && !user.isGuest && user.email && user.email !== 'guest@cinesight.com'
  );

  const handleLogin = (loggedInUser) => {
    setUser(loggedInUser);
    setShowLogin(false);
    if (
      loggedInUser &&
      !loggedInUser.isGuest &&
      (pendingCheckoutRef.current || pendingCheckoutAfterLogin)
    ) {
      pendingCheckoutRef.current = false;
      setPendingCheckoutAfterLogin(false);
      setLoginPromptReason('');
      setBookingError('');
      setPaymentOpen(true);
    }
  };

  const handleLogout = () => {
    signOutFirebase();
    clearSession();
    setUser(null);
    setPaymentOpen(false);
    setMyTicketsOpen(false);
    setConfirmedBooking(null);
  };

  const handleSelectScreening = ({
    movie: chosenMovie,
    theater: chosenTheater,
    auditoriumId,
    showtime: chosenTime,
    dateId,
    dateLabel,
    seatCount = null,
  }) => {
    setSelectedMovieId(chosenMovie.id);
    setSelectedTheaterId(chosenTheater.id);
    setSelectedAuditoriumId(auditoriumId);
    setSelectedDateId(dateId);
    setSelectedDateLabel(dateLabel);
    setShowtime(chosenTime);
    setSnackCounts({});
    setSelectedSeats([]);
    setHoldSecondsLeft(0);
    setHoveredSeat(null);
    setViewMode('hall');
    setPage('theater');
    if (seatCount) {
      const n = Math.max(1, Math.min(8, Number(seatCount)));
      setTargetSeatCount(n);
      setClickBehavior(n > 1 ? 'multi' : 'sit');
      setSeatCountModalOpen(false);
    } else {
      setSeatCountModalOpen(true);
    }
    syncFromDatabase();
  };

  const pickContiguousFromSeat = useCallback(
    (startSeat, count) => {
      const desired = Math.max(1, Math.min(8, Number(count || 1)));
      if (desired === 1) return [startSeat];
      const sameRow = seats
        .filter((s) => s.rowIndex === startSeat.rowIndex && !s.isOccupied && !s.isHeld)
        .sort((a, b) => a.col - b.col);

      const startIdx = sameRow.findIndex((s) => s.id === startSeat.id);
      if (startIdx === -1) return [startSeat];

      const group = [sameRow[startIdx]];
      let right = startIdx + 1;
      let left = startIdx - 1;
      while (group.length < desired && (right < sameRow.length || left >= 0)) {
        const lastRight = group[group.length - 1];
        if (
          right < sameRow.length &&
          sameRow[right].col - lastRight.col === 1 &&
          !sameRow[right].hasAisleLeft
        ) {
          group.push(sameRow[right]);
          right++;
          continue;
        }
        const firstLeft = group[0];
        if (
          left >= 0 &&
          firstLeft.col - sameRow[left].col === 1 &&
          !firstLeft.hasAisleLeft
        ) {
          group.unshift(sameRow[left]);
          left--;
          continue;
        }
        break;
      }
      return group;
    },
    [seats]
  );

  const handleConfirmSeatCount = (count) => {
    const n = Math.max(1, Math.min(8, Number(count || 2)));
    setTargetSeatCount(n);
    setClickBehavior(n > 1 ? 'multi' : 'sit');
    setSelectedSeats([]);
    setHoldSecondsLeft(0);
    setSeatCountModalOpen(false);
  };

  const handleAutoPickFromCountModal = async (count) => {
    const n = Math.max(1, Math.min(8, Number(count || 2)));
    setTargetSeatCount(n);
    setClickBehavior(n > 1 ? 'multi' : 'sit');
    setSeatCountModalOpen(false);

    if (!isStaticHostingWithoutBackend()) {
      try {
        const res = await fetchRecommendedSeats({
          showtimeId: showKey,
          auditoriumId: auditorium.id,
          movieId: movie.id,
          showtime,
          theaterId: theater.id,
          dateId: selectedDateId,
          count: n,
        });
        if (res?.ok && Array.isArray(res.recommendedSeats) && res.recommendedSeats.length > 0) {
          const idSet = new Set(res.recommendedSeats.map((s) => s.id));
          const matched = seats.filter((s) => idSet.has(s.id) && !s.isOccupied && !s.isHeld);
          if (matched.length > 0) {
            setSelectedSeats(matched);
            setFocusedSeatId(matched[0].id);
            refreshHoldTimer();
            return;
          }
        }
      } catch {
        // Fallback smoothly to client quick-pick
      }
    }
    handleQuickPick('party', n);
  };

  const handleClickSeat3D = async (seat, opts = {}) => {
    if (activeRoomCode) {
      if (seat.isOccupied) return;
      if (!currentGroupParticipant) {
        triggerSeatRuleToast('Enter your nickname on the panel to join before picking seats.');
        return;
      }
      const res = await apiToggleGroupSeat(activeRoomCode, {
        participantId: currentGroupParticipant.id,
        seat,
      });
      if (res?.ok) {
        applyLoadedGroupRoom(res.room, res.participants);
        setFocusedSeatId(seat.id);
      } else if (res?.error) {
        triggerSeatRuleToast(res.error);
      }
      return;
    }

    if (seat.isOccupied || seat.isHeld) return;
    const desired = Math.max(1, Number(targetSeatCount || 1));

    if (clickBehavior === 'multi' || opts.forceMulti) {
      const exists = selectedSeats.some((s) => s.id === seat.id);
      if (exists) {
        const next = selectedSeats.filter((s) => s.id !== seat.id);
        if (next.length > 0) {
          const orphan = findSingleOrphanSeat(seats, new Set(next.map((s) => s.id)));
          if (orphan) {
            triggerSeatRuleToast(
              `Avoid leaving a single empty seat (${orphan.id}) — please keep seats adjacent.`
            );
            return;
          }
        }
        setSelectedSeats(next);
        if (focusedSeatId === seat.id) {
          setFocusedSeatId(next[next.length - 1]?.id || null);
        }
        if (next.length > 0) refreshHoldTimer();
        return;
      }

      if (selectedSeats.length === 0 || selectedSeats.length >= desired) {
        const block = pickContiguousFromSeat(seat, desired);
        setSelectedSeats(block);
        setFocusedSeatId(seat.id);
        refreshHoldTimer();
        if (block.length < desired) {
          triggerSeatRuleToast(
            `Picked ${block.length} contiguous ${block.length === 1 ? 'seat' : 'seats'} here — tap ${desired - block.length} more or try another row.`
          );
        }
        return;
      }

      const next = [...selectedSeats, seat];
      const orphan = findSingleOrphanSeat(seats, new Set(next.map((s) => s.id)));
      if (orphan) {
        triggerSeatRuleToast(
          `Avoid leaving a single empty seat (${orphan.id}) — please pick adjacent seats.`
        );
        return;
      }
      setSelectedSeats(next);
      setFocusedSeatId(seat.id);
      refreshHoldTimer();
      return;
    }

    // Sit in Chair mode: if seat count > 1 and nothing selected yet, pick contiguous seats or single POV
    if (desired > 1 && selectedSeats.length === 0) {
      const block = pickContiguousFromSeat(seat, desired);
      setSelectedSeats(block);
      setFocusedSeatId(seat.id);
      setHoveredSeat(null);
      refreshHoldTimer();
      setViewMode('seat');
      return;
    }

    const exists = selectedSeats.some((s) => s.id === seat.id);
    if (!exists) {
      if (selectedSeats.length >= desired) {
        const block = pickContiguousFromSeat(seat, desired);
        setSelectedSeats(block);
      } else {
        const next = [...selectedSeats, seat];
        const orphan = findSingleOrphanSeat(seats, new Set(next.map((s) => s.id)));
        if (orphan) {
          setSelectedSeats([seat]);
        } else {
          setSelectedSeats(next);
        }
      }
    }
    setFocusedSeatId(seat.id);
    setHoveredSeat(null);
    refreshHoldTimer();
    setViewMode('seat');
  };

  const handleRemoveSeat = (seat) => {
    const next = selectedSeats.filter((s) => s.id !== seat.id);
    if (next.length > 0) {
      const orphan = findSingleOrphanSeat(seats, new Set(next.map((s) => s.id)));
      if (orphan) {
        triggerSeatRuleToast(
          `Removing ${seat.id} would leave a single empty seat (${orphan.id}).`
        );
        return;
      }
    }
    setSelectedSeats(next);
    if (focusedSeatId === seat.id) {
      setFocusedSeatId(next[next.length - 1]?.id || null);
    }
  };

  const handleFocusSeat = (seat) => {
    setFocusedSeatId(seat.id);
    setViewMode('seat');
  };

  const handleStepSeat = (dir) => {
    if (!focusedSeat) return;
    let candidate = null;

    if (dir === 'left' || dir === 'right') {
      const delta = dir === 'left' ? -1 : 1;
      const sameRow = seats
        .filter((s) => s.rowIndex === focusedSeat.rowIndex && !s.isOccupied)
        .sort((a, b) => a.col - b.col);
      const idx = sameRow.findIndex((s) => s.id === focusedSeat.id);
      if (idx !== -1 && sameRow[idx + delta]) {
        candidate = sameRow[idx + delta];
      } else {
        candidate = sameRow.find((s) =>
          delta < 0 ? s.col < focusedSeat.col : s.col > focusedSeat.col
        );
      }
    } else {
      const rowDelta = dir === 'forward' ? -1 : 1;
      const targetRow = focusedSeat.rowIndex + rowDelta;
      const rowSeats = seats.filter(
        (s) => s.rowIndex === targetRow && !s.isOccupied
      );
      if (rowSeats.length > 0) {
        candidate = rowSeats.sort(
          (a, b) =>
            Math.abs(a.position.x - focusedSeat.position.x) -
            Math.abs(b.position.x - focusedSeat.position.x)
        )[0];
      }
    }

    if (candidate) {
      setFocusedSeatId(candidate.id);
      setSelectedSeats((prev) => {
        if (prev.length <= 1) return [candidate];
        if (prev.some((s) => s.id === candidate.id)) return prev;
        return [...prev, candidate];
      });
      refreshHoldTimer();
    }
  };

  const handleQuickPick = (mode, customPartySize = null) => {
    const available = seats.filter((s) => !s.isOccupied && !s.isHeld);
    if (available.length === 0) return;

    if (mode === 'sweetspot' || (mode === 'party' && Number(customPartySize) === 1)) {
      const zoneSeats = available.filter((s) => s.isBest3DZone);
      const pool = zoneSeats.length > 0 ? zoneSeats : available;
      const best = pool
        .map((s) => ({ seat: s, m: calculateSeatViewMetrics(s, auditorium) }))
        .sort((a, b) => (b.m?.score || 0) - (a.m?.score || 0))[0]?.seat;
      if (best) {
        setSelectedSeats([best]);
        setFocusedSeatId(best.id);
        refreshHoldTimer();
        setViewMode('seat');
      }
      return;
    }

    const partySize =
      mode === 'party' ? Math.max(1, Math.min(6, Number(customPartySize) || 2)) : null;

    const groupConfig = partySize
      ? { size: partySize, coupleOnly: false }
      : {
          pair: { size: 2, coupleOnly: false },
          couple: { size: 2, coupleOnly: true },
          group3: { size: 3, coupleOnly: false },
          group4: { size: 4, coupleOnly: false },
          group6: { size: 6, coupleOnly: false },
        }[mode];
    if (!groupConfig) return;

    const { size, coupleOnly } = groupConfig;
    let bestGroup = null;
    let bestScore = -1;

    for (let i = 0; i <= seats.length - size; i++) {
      const slice = seats.slice(i, i + size);
      const contiguousSameRow = slice.every((s, idx) => {
        if (s.isOccupied || s.isHeld) return false;
        if (coupleOnly && !s.isCouplePod) return false;
        if (idx === 0) return true;
        const prev = slice[idx - 1];
        return (
          s.rowIndex === prev.rowIndex &&
          s.col === prev.col + 1 &&
          !prev.hasAisleRight &&
          !s.hasAisleLeft
        );
      });

      if (!contiguousSameRow) continue;
      if (coupleOnly && slice[0].coupleSide !== 'left') continue;
      if (findSingleOrphanSeat(seats, new Set(slice.map((s) => s.id)))) continue;

      const avgScore =
        slice.reduce(
          (sum, s) =>
            sum +
            (calculateSeatViewMetrics(s, auditorium)?.score || 0) +
            (s.isBest3DZone ? 6 : 0),
          0
        ) / size;

      if (avgScore > bestScore) {
        bestScore = avgScore;
        bestGroup = slice;
      }
    }

    if (bestGroup) {
      setSelectedSeats(bestGroup);
      setFocusedSeatId(bestGroup[Math.floor(size / 2)].id);
      refreshHoldTimer();
      setViewMode('seat');
    } else {
      triggerSeatRuleToast(`No contiguous block of ${size} seats available in this showtime.`);
    }
  };

  const handleShareSeatView = async (seat) => {
    if (!seat) return '';
    const url = new URL(window.location.href);
    url.searchParams.set('movie', movie.id);
    url.searchParams.set('theater', theater.id);
    url.searchParams.set('auditorium', auditorium.id);
    url.searchParams.set('showtime', showtime);
    url.searchParams.set('seat', seat.id);
    url.searchParams.set('view', 'seat');
    const shareUrl = url.toString();

    try {
      if (navigator.share) {
        await navigator.share({
          title: `Seat ${seat.id} 3D View — ${movie.title}`,
          text: `Check out the 3D screen view from Seat ${seat.id} for ${movie.title} at ${theater.name}`,
          url: shareUrl,
        });
        return 'Shared!';
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        return 'Link Copied!';
      }
    } catch {
      return '';
    }
    return '';
  };

  const handleUpdateSnack = (id, delta) => {
    setSnackCounts((prev) => ({
      ...prev,
      [id]: Math.max(0, (prev[id] || 0) + delta),
    }));
  };

  const handleImportBooking = async (importPayload) => {
    const email = user?.email || 'guest@cinesight.com';
    const localParsed = parseBookMyShowInput(importPayload);
    if (!localParsed.ok) {
      return localParsed;
    }

    if (hasLiveDatabaseSync()) {
      try {
        const res = await apiImportBooking({
          ...importPayload,
          booking: { ...localParsed.booking, userEmail: email },
          userEmail: email,
        });
        if (res?.ok) {
          if (Array.isArray(res.tickets)) {
            setUserTickets(res.tickets);
          }
          setDbConnected(true);
          return { ok: true, booking: res.importedBooking || localParsed.booking };
        }
        return { ok: false, error: res?.error || 'Could not import ticket.' };
      } catch {
        // Fall through to localStorage persistence if backend is temporarily offline
      }
    }

    const fallbackTicket = {
      ...localParsed.booking,
      userEmail: email,
      cinema: CINEMA_INFO,
    };
    const updatedTickets = saveTicketForUser(email, fallbackTicket);
    setUserTickets(updatedTickets);
    return { ok: true, booking: fallbackTicket };
  };

  const handlePreviewTicketIn3D = (ticket) => {
    const seatId = ticket?.seats?.[0]?.id || 'E7';
    if (ticket?.movie?.id && movies.some((m) => m.id === ticket.movie.id)) {
      setSelectedMovieId(ticket.movie.id);
    }
    if (ticket?.theater?.id && theaters.some((t) => t.id === ticket.theater.id)) {
      setSelectedTheaterId(ticket.theater.id);
    }
    if (ticket?.auditorium?.id && AUDITORIUMS[ticket.auditorium.id]) {
      setSelectedAuditoriumId(ticket.auditorium.id);
    }
    if (ticket?.showtime) setShowtime(ticket.showtime);
    setFocusedSeatId(seatId);
    setMyTicketsOpen(false);
    setConfirmedBooking(null);
    setPage('theater');
    setTimeout(() => setViewMode('seat'), 80);
  };

  const handleOpenCheckout = () => {
    if (selectedSeats.length === 0) return;
    if (!isSignedInMember) {
      pendingCheckoutRef.current = true;
      setPendingCheckoutAfterLogin(true);
      setLoginPromptReason(
        `Please sign in before booking ${selectedSeats.map((s) => s.id).join(', ')} for ${movie.title}.`
      );
      setShowLogin(true);
      return;
    }
    setBookingError('');
    setPaymentOpen(true);
  };

  const handleCompletePayment = async ({
    total,
    discount,
    promoCode,
    paymentMethod,
    paymentProof,
  }) => {
    if (selectedSeats.length === 0) return;
    if (!isSignedInMember) {
      pendingCheckoutRef.current = true;
      setPendingCheckoutAfterLogin(true);
      setPaymentOpen(false);
      setLoginPromptReason('Please sign in to complete your ticket booking.');
      setShowLogin(true);
      return;
    }
    setBookingError('');

    const confirmationCode = `CMS-${Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase()}`;

    const qrPayload = JSON.stringify({
      v: 1,
      bookingId: confirmationCode,
      movie: movie.title,
      theater: theater.name,
      showtime,
      date: selectedDateLabel,
      seats: selectedSeats.map((s) => s.id),
    });

    const bookingRecord = {
      userEmail: user?.email || 'guest@cinesight.com',
      cinema: CINEMA_INFO,
      theater,
      movie,
      auditorium,
      showtime,
      dateId: selectedDateId,
      dateLabel: selectedDateLabel,
      showKey,
      seats: selectedSeats.map((s) => ({
        id: s.id,
        tier: s.tier,
        isCouplePod: s.isCouplePod,
        price: s.price,
      })),
      snackCounts,
      total,
      discount,
      promoCode,
      paymentMethod,
      hasSnacks,
      bookingId: confirmationCode,
      confirmationCode,
      sessionId: holderSessionId,
      qrPayload,
      createdAt: Date.now(),
    };

    try {
      const res =
        paymentProof?.orderId && !isStaticHostingWithoutBackend()
          ? await apiVerifyPaymentAndBook({
              provider: paymentProof.provider,
              orderId: paymentProof.orderId,
              paymentId: paymentProof.paymentId,
              signature: paymentProof.signature,
              userEmail: user?.email,
              booking: bookingRecord,
            })
          : await apiCreateBooking(bookingRecord);
      if (!res.ok) {
        setBookingError(res.error || 'Could not complete reservation.');
        syncFromDatabase();
        return;
      }
      if (res.bookingId) bookingRecord.bookingId = res.bookingId;
      if (res.qrPayload) bookingRecord.qrPayload = res.qrPayload;
      if (res.total !== undefined) bookingRecord.total = res.total;
      if (res.emailDelivery) bookingRecord.emailDelivery = res.emailDelivery;
      if (res.bookedSeatsByShow) {
        const nextMap = toSetMap(res.bookedSeatsByShow);
        const setForShow = new Set(nextMap[showKey] || []);
        selectedSeats.forEach((s) => setForShow.add(s.id));
        nextMap[showKey] = setForShow;
        setBookedSeatIdsByShow(nextMap);
        saveBookedSeatsMap(nextMap);
      } else {
        const nextBookedMap = { ...bookedSeatIdsByShow };
        const nextSet = new Set(nextBookedMap[showKey] || []);
        selectedSeats.forEach((s) => nextSet.add(s.id));
        nextBookedMap[showKey] = nextSet;
        setBookedSeatIdsByShow(nextBookedMap);
        saveBookedSeatsMap(nextBookedMap);
      }
      if (Array.isArray(res.tickets)) {
        setUserTickets(res.tickets);
      }
      setDbConnected(true);
    } catch {
      // Offline local fallback
      const nextBookedMap = { ...bookedSeatIdsByShow };
      const nextSet = new Set(nextBookedMap[showKey] || []);
      selectedSeats.forEach((s) => nextSet.add(s.id));
      nextBookedMap[showKey] = nextSet;
      setBookedSeatIdsByShow(nextBookedMap);
      saveBookedSeatsMap(nextBookedMap);

      const updatedTickets = saveTicketForUser(user?.email, bookingRecord);
      setUserTickets(updatedTickets);
    }

    setPaymentOpen(false);
    setConfirmedBooking(bookingRecord);
    setSelectedSeats([]);
    setFocusedSeatId(null);
    setSnackCounts({});
    setHoldSecondsLeft(0);
    setViewMode('hall');
  };

  const handleCancelTicket = async (ticket) => {
    try {
      const res = await apiDeleteBooking(ticket.confirmationCode, user?.email);
      if (res?.ok) {
        if (Array.isArray(res.tickets)) setUserTickets(res.tickets);
        if (res.bookedSeatsByShow) {
          const nextMap = toSetMap(res.bookedSeatsByShow);
          setBookedSeatIdsByShow(nextMap);
          saveBookedSeatsMap(nextMap);
        }
        return;
      }
    } catch {
      // fallback to local
    }

    const nextTickets = removeTicketForUser(user?.email, ticket.confirmationCode);
    setUserTickets(nextTickets);

    const key =
      ticket.showKey ||
      `${ticket.theater?.id || 'pvr-palladium-mum'}-${ticket.dateId || 'today'}-${ticket.movie.id
      }-${ticket.showtime}`;

    if (bookedSeatIdsByShow[key]) {
      const nextBookedMap = { ...bookedSeatIdsByShow };
      const nextSet = new Set(nextBookedMap[key]);
      ticket.seats.forEach((s) => nextSet.delete(s.id));
      nextBookedMap[key] = nextSet;
      setBookedSeatIdsByShow(nextBookedMap);
      saveBookedSeatsMap(nextBookedMap);
    }
  };

  // Optional Login / Sign Up View (triggered from "Sign in" button in header)
  if (showLogin) {
    return (
      <LoginPage
        onLogin={handleLogin}
        onCancel={() => {
          pendingCheckoutRef.current = false;
          setPendingCheckoutAfterLogin(false);
          setLoginPromptReason('');
          setShowLogin(false);
        }}
        dbConnected={dbConnected}
        promptReason={loginPromptReason}
        requireAccountForBooking={pendingCheckoutAfterLogin || Boolean(loginPromptReason)}
      />
    );
  }

  if (page === 'admin') {
    return (
      <AdminPage
        onBack={closeAdminPage}
        currentShowKey={showKey}
        tierPrices={tierPrices}
        movies={movies}
        theaters={theaters}
        localTickets={userTickets}
        bookedSeatIdsByShow={bookedSeatIdsByShow}
        heldSeatsByShow={heldSeatsByShow}
        onApplyLocalPrices={(p) => setTierPrices(p)}
        onResetLocalState={(bMap, hMap) => {
          setBookedSeatIdsByShow(toSetMap(bMap));
          setHeldSeatsByShow(hMap || {});
        }}
        onCancelLocalBooking={handleCancelTicket}
      />
    );
  }

  // 1. BookMyShow-style Home Page (Movies, Cinemas & Showtimes)
  if (page === 'listings') {
    return (
      <>
        <MoviesPage
          user={user}
          onOpenLogin={() => setShowLogin(true)}
          onLogout={handleLogout}
          cities={cities}
          selectedCity={selectedCity}
          onSelectCity={handleSelectCity}
          locationStatus={locationStatus}
          onDetectLocation={handleDetectLocation}
          movies={movies}
          moviesLoading={moviesLoading}
          moviesError={moviesError}
          moviesSource={moviesSource}
          onRetryMovies={loadNowPlaying}
          theaters={theaters}
          dbConnected={dbConnected}
          bookedSeatIdsByShow={bookedSeatIdsByShow}
          onSelectScreening={handleSelectScreening}
          ticketCount={userTickets.length}
          onOpenMyTickets={() => setMyTicketsOpen(true)}
          onOpenVerify={() => setVerifyOpen(true)}
          onOpenAdmin={openAdminPage}
        />
        <MyTicketsModal
          isOpen={myTicketsOpen}
          onClose={() => setMyTicketsOpen(false)}
          tickets={userTickets}
          onViewPass={(t) => {
            setMyTicketsOpen(false);
            setConfirmedBooking(t);
          }}
          onCancelTicket={handleCancelTicket}
          onImportBooking={handleImportBooking}
          onPreview3DSeat={handlePreviewTicketIn3D}
        />
        <TicketVerifyModal
          isOpen={verifyOpen}
          onClose={() => setVerifyOpen(false)}
          localTickets={userTickets}
        />
        <TicketModal
          booking={confirmedBooking}
          onClose={() => setConfirmedBooking(null)}
        />
      </>
    );
  }

  // 3. 3D Theater Seat Selection & First-Person View (Stitch CineMyShow Workspace)
  const shortDate = (selectedDateLabel || 'Today').split(',')[0];
  const userInitial = (user?.name || 'G').trim().charAt(0).toUpperCase();

  return (
    <div className="seat-app-shell">
      <header className="seat-topbar">
        {/* Left: All Movies Pill + Cinema & Audi Badge */}
        <div className="seat-topbar-left">
          <button
            type="button"
            className="seat-back-pill"
            onClick={() => {
              if (activeRoomCode) handleExitGroupRoom();
              setPage('listings');
            }}
            title="Back to Movies & Showtimes"
          >
            <ArrowLeft size={15} />
            <span className="seat-back-text">All Movies</span>
          </button>

          <div className="seat-venue-badge">
            <Film size={15} className="venue-icon" />
            <span>
              {theater.name} • {auditorium.name}
            </span>
          </div>
        </div>

        {/* Center: Active Movie Pill (Poster + Title + Stats) */}
        <div className="seat-movie-pill">
          <div className="seat-movie-poster-mini">
            <MoviePosterArt movie={movie} />
          </div>
          <div className="seat-movie-pill-text">
            <strong>{movie.title}</strong>
            <small>
              <Heart size={10} className="pill-heart" fill="currentColor" />{' '}
              {movie.likesPercent || 93}% • {auditorium.shortFormat} •{' '}
              {movie.duration} • {shortDate}
            </small>
          </div>
        </div>

        {/* Right: Dates, Formats, Showtimes, DB Live, Tickets, User Avatar, Auth */}
        <div className="seat-topbar-right">
          <div className="topbar-switch-group" aria-label="Date and Format switcher">
            <select
              className="topbar-select"
              value={selectedDateId}
              onChange={(e) => setSelectedDateId(e.target.value)}
              aria-label="Select Show Date"
            >
              {SHOW_DATES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label.split(',')[0]} ({d.sub})
                </option>
              ))}
            </select>

            <div className="topbar-format-pills">
              {[
                { id: 'imax', label: 'IMAX' },
                { id: 'dolby', label: '3D' },
                { id: 'standard', label: '2D/4DX' },
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className={`topbar-fmt-pill ${
                    selectedAuditoriumId === fmt.id ? 'active' : ''
                  }`}
                  onClick={() => setSelectedAuditoriumId(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="showtime-bar">
            {(() => {
              const baseTimes = activeScreening.times || movie.showtimes || [];
              const merged = showtime && !baseTimes.includes(showtime) ? [showtime, ...baseTimes] : baseTimes;
              return merged.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`time-pill ${showtime === t ? 'active' : ''}`}
                  onClick={() => setShowtime(t)}
                >
                  {t}
                </button>
              ));
            })()}
          </div>

          <div className={`db-live-chip ${dbConnected ? 'online' : ''}`} title="Live Firestore seat updates active">
            <span className="db-live-dot" />
            <span>{liveSyncActive ? 'Live Sync' : dbConnected ? 'DB Live' : 'Local'}</span>
          </div>

          <button
            type="button"
            className="topbar-tickets-btn topbar-verify-btn"
            onClick={() => setVerifyOpen(true)}
            title="Verify QR Pass"
          >
            <QrCode size={14} />
          </button>

          <button
            type="button"
            className="topbar-tickets-btn"
            onClick={() => setMyTicketsOpen(true)}
            title="View your booked M-Tickets"
          >
            <Ticket size={15} className="tickets-btn-icon" />
            <span className="topbar-tickets-desktop">My Passes ({userTickets.length})</span>
            <span className="topbar-tickets-mobile">{userTickets.length}</span>
          </button>

          {user ? (
            <div className="topbar-user-group">
              <div className="topbar-avatar-chip" title={user.email}>
                <span className="topbar-avatar-dot">{userInitial}</span>
                <span className="topbar-avatar-name">
                  {user.name.split(' ')[0]}
                </span>
              </div>
              <button
                type="button"
                className="topbar-logout-btn"
                onClick={handleLogout}
                title={`Sign out (${user.name})`}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="topbar-signin-btn"
              onClick={() => setShowLogin(true)}
            >
              <User size={14} />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </header>

      {holdExpiredNotice && (
        <div className="hold-expired-banner">
          <span>
            Your 5-minute seat hold expired. Tap any open 3D chair to select again.
          </span>
          <button type="button" onClick={() => setHoldExpiredNotice(false)}>
            Dismiss
          </button>
        </div>
      )}

      {seatsError && (
        <div className="hold-expired-banner">
          <span>{seatsError}</span>
          <button type="button" onClick={() => setSeatsError('')}>
            Dismiss
          </button>
        </div>
      )}

      {seatRuleToast && (
        <div className="seat-rule-toast" role="status" aria-live="polite">
          <span>{seatRuleToast}</span>
          <button type="button" onClick={() => setSeatRuleToast('')}>
            OK
          </button>
        </div>
      )}

      <main className="seat-workspace">
        <div className="seat-stage-col">
          {seatsLoading && (
            <div className="seats-loading-pill">
              <span className="db-live-dot" />
              <span>Loading Rows A–K &amp; Best 3D Zone…</span>
            </div>
          )}
          <Suspense
            fallback={
              <div className="stage-skeleton shimmer">
                <span>Loading Interactive 3D Auditorium…</span>
              </div>
            }
          >
            <Theater3D
              auditorium={auditorium}
              seats={seats}
              activeSeat={activeSeat}
              selectedSeats={selectedSeats}
              hoveredSeat={hoveredSeat}
              viewMode={viewMode}
              clickBehavior={clickBehavior}
              hasSnacks={hasSnacks}
              miniMapSignal={miniMapSignal}
              onChangeClickBehavior={setClickBehavior}
              onChangeViewMode={setViewMode}
              onClickSeat3D={handleClickSeat3D}
              onHoverSeat3D={setHoveredSeat}
              onStepSeat={handleStepSeat}
              movie={movie}
              viewMetrics={viewMetrics}
              groupSeatClaims={groupSeatClaims}
            />
          </Suspense>
        </div>

        {activeRoomCode ? (
          <GroupRoomPanel
            room={groupRoom}
            participants={groupParticipants}
            currentParticipant={currentGroupParticipant}
            seatError={seatRuleToast}
            conflictData={groupConflictData}
            busyAction={groupBusyAction}
            liveSyncActive={groupLiveSync}
            onJoinRoom={handleJoinGroupRoom}
            onLockRoom={handleLockGroupRoom}
            onSwapConflictedSeat={handleSwapConflictedSeat}
            onUpdateAddons={handleUpdateGroupAddons}
            onPayShare={(pid) => handlePayGroupShare(pid, false)}
            onSimulateAllPaid={() => handlePayGroupShare(groupParticipantId, true)}
            onViewTicketPass={(p) => handleViewGroupTicketPass(p)}
            onExitRoom={handleExitGroupRoom}
            onStartNewRoom={handleStartGroupRoom}
          />
        ) : (
          <BookingPanel
            movie={movie}
            showtime={showtime}
            activeSeat={activeSeat}
            viewMode={viewMode}
            viewMetrics={viewMetrics}
            selectedSeats={selectedSeats}
            onFocusSeat={handleFocusSeat}
            onRemoveSeat={handleRemoveSeat}
            onQuickPick={handleQuickPick}
            onShareSeat={handleShareSeatView}
            onOpenSeatMap={() => setMiniMapSignal((n) => n + 1)}
            onEnterHall={() => setViewMode('hall')}
            snackCounts={snackCounts}
            onUpdateSnack={handleUpdateSnack}
            onConfirmBooking={handleOpenCheckout}
            isSignedIn={isSignedInMember}
            holdSecondsLeft={holdSecondsLeft}
            targetSeatCount={targetSeatCount}
            onChangeTargetSeatCount={() => setSeatCountModalOpen(true)}
            onStartGroupRoom={handleStartGroupRoom}
            groupRoomBusy={groupBusyAction === 'create'}
          />
        )}
      </main>

      <TicketVerifyModal
        isOpen={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        localTickets={userTickets}
      />

      <PaymentModal
        isOpen={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        userEmail={user?.email}
        movie={movie}
        theater={theater}
        auditorium={auditorium}
        showtime={showtime}
        dateLabel={selectedDateLabel}
        selectedSeats={selectedSeats}
        snackCounts={snackCounts}
        holdSecondsLeft={holdSecondsLeft}
        bookingError={bookingError}
        onCompletePayment={handleCompletePayment}
      />

      <MyTicketsModal
        isOpen={myTicketsOpen}
        onClose={() => setMyTicketsOpen(false)}
        tickets={userTickets}
        onViewPass={(t) => {
          setMyTicketsOpen(false);
          setConfirmedBooking(t);
        }}
        onCancelTicket={handleCancelTicket}
        onImportBooking={handleImportBooking}
        onPreview3DSeat={handlePreviewTicketIn3D}
      />

      <TicketModal
        booking={confirmedBooking}
        onClose={() => setConfirmedBooking(null)}
      />

      <SeatCountModal
        isOpen={seatCountModalOpen}
        initialCount={targetSeatCount}
        movie={movie}
        theater={theater}
        auditorium={auditorium}
        showtime={showtime}
        availableCount={seats.filter((s) => !s.isOccupied && !s.isHeld).length}
        tierPrices={tierPrices}
        onConfirmCount={handleConfirmSeatCount}
        onAutoPickBest={handleAutoPickFromCountModal}
        onClose={() => setSeatCountModalOpen(false)}
      />
    </div>
  );
}
