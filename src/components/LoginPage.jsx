import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import { MOVIES } from '../data/theaterData';
import { apiLogin, apiRegister } from '../utils/api';
import {
  isFirebaseWebConfigured,
  ensureFirebaseSession,
  signInWithGoogle,
  signInWithFirebaseEmail,
  signUpWithFirebaseEmail,
} from '../utils/firebaseWeb';
import { authenticateAccount, registerAccount, saveSession } from '../utils/storage';
import MoviePosterArt from './MoviePosterArt';

export default function LoginPage({
  onLogin,
  onCancel,
  promptReason = '',
  requireAccountForBooking = false,
}) {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      if (fbUser) {
        saveSession(fbUser);
        onLogin(fbUser);
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in popup was closed before completing.');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Google sign-in provider needs OAuth consent enabled in Firebase Console.');
      } else if (code === 'auth/unauthorized-domain') {
        setError(`Authorize domain "${window.location.hostname}" in Firebase Auth settings.`);
      } else {
        setError(err?.message || 'Google sign-in failed.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanName = name.trim();

    if (mode === 'signup' && cleanName.length < 2) {
      setError('Please enter your name to create an account.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    const minLen = isFirebaseWebConfigured ? 6 : 4;
    if (password.length < minLen) {
      setError(`Password must be at least ${minLen} characters.`);
      return;
    }

    setLoading(true);
    setError('');

    // Prefer Firebase Auth when configured cleanly
    if (isFirebaseWebConfigured) {
      try {
        const fbUser =
          mode === 'signup'
            ? await signUpWithFirebaseEmail({ name: cleanName, email: cleanEmail, password })
            : await signInWithFirebaseEmail({ email: cleanEmail, password });
        if (fbUser) {
          saveSession(fbUser);
          setLoading(false);
          onLogin(fbUser);
          return;
        }
      } catch (fbErr) {
        const code = fbErr?.code || '';
        if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
          // Allow seamless fallback check against seeded local SQLite demo user if applicable
          try {
            const res = await apiLogin({ email: cleanEmail, password });
            if (res?.ok) {
              saveSession(res.user);
              setLoading(false);
              onLogin(res.user);
              return;
            }
          } catch {
            // fall through to error
          }
          setError('Incorrect email or password.');
          setLoading(false);
          return;
        }
        if (code === 'auth/email-already-in-use') {
          setError('An account with this email already exists. Please sign in.');
          setLoading(false);
          return;
        }
        if (code === 'auth/weak-password') {
          setError('Password must be at least 6 characters for Firebase Auth.');
          setLoading(false);
          return;
        }
        if (code === 'auth/user-not-found' && mode === 'signin') {
          // Try backend SQLite or auto-create seamlessly
        } else if (code && code !== 'auth/user-not-found') {
          setError(fbErr.message || 'Firebase authentication failed.');
          setLoading(false);
          return;
        }
      }
    }

    try {
      const res =
        mode === 'signup'
          ? await apiRegister({ name: cleanName, email: cleanEmail, password })
          : await apiLogin({ email: cleanEmail, password });

      if (!res.ok) {
        setError(res.error || 'Authentication failed.');
        setLoading(false);
        return;
      }
      saveSession(res.user);
      setLoading(false);
      onLogin(res.user);
    } catch {
      const res =
        mode === 'signup'
          ? registerAccount({ name: cleanName, email: cleanEmail, password })
          : authenticateAccount({ email: cleanEmail, password });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onLogin(res.user);
    }
  };

  const handleDemoLogin = async () => {
    await ensureFirebaseSession().catch(() => {});
    const demoUser = {
      name: 'Alex Morgan',
      email: 'alex@cinesight.com',
      isGuest: false,
    };
    saveSession(demoUser);
    onLogin(demoUser);
  };

  const handleGuestLogin = () => {
    const guestUser = {
      name: 'Guest Viewer',
      email: 'guest@cinesight.com',
      isGuest: true,
    };
    saveSession(guestUser);
    onLogin(guestUser);
  };

  const showcaseMovies = MOVIES.slice(0, 3);

  return (
    <div className="login-page spatial-login-page">
      <div className="login-backdrop-glow" />

      <div className="login-layout">
        {/* Left: Spatial Curved Screen + Seat Silhouettes Hero (matches 0a Sign in.png) */}
        <section className="login-showcase">
          {onCancel && (
            <button type="button" className="login-back-home" onClick={onCancel}>
              <ArrowLeft size={14} />
              <span>Back to Movies</span>
            </button>
          )}
          <div className="spatial-brand-row">
            <span className="spatial-brand-mark" aria-hidden="true" />
            <span className="spatial-brand-name">CineMyShow Sightline</span>
          </div>

          <div className="spatial-hero-screen-art" aria-hidden="true">
            <svg viewBox="0 0 390 190" fill="none">
              <defs>
                <linearGradient id="spScreenGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#0E2A4A" />
                  <stop offset="55%" stopColor="#2A3F8F" />
                  <stop offset="100%" stopColor="#C9733A" />
                </linearGradient>
              </defs>
              <path
                d="M28 18 Q195 44 362 18 L362 118 Q195 96 28 118 Z"
                fill="url(#spScreenGrad)"
              />
              <circle cx="268" cy="70" r="24" fill="#101522" opacity="0.65" />
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <rect
                  key={`r1-${i}`}
                  x={12 + i * 64}
                  y="134"
                  width="52"
                  height="48"
                  rx="16"
                  fill="#141823"
                  stroke="#2A3142"
                  strokeWidth="1.5"
                />
              ))}
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <rect
                  key={`r2-${i}`}
                  x={-16 + i * 68}
                  y="152"
                  width="56"
                  height="52"
                  rx="18"
                  fill="#0E121B"
                  stroke="#2A3142"
                  strokeWidth="1.5"
                />
              ))}
            </svg>
          </div>

          <h1 className="login-hero-title">
            Sit in the seat <span>before</span> you buy the ticket.
          </h1>
          <p className="login-hero-sub">
            Sign in to preview live 3D sightlines, hold adjacent seats in real time, and unlock your Spatial E-Ticket.
          </p>

          <div className="login-poster-fan" aria-hidden="true">
            {showcaseMovies.map((m, idx) => (
              <div key={m.id} className={`fan-card fan-${idx}`}>
                <MoviePosterArt movie={m} />
              </div>
            ))}
          </div>
        </section>

        {/* Right: Clean Minimal Auth Card */}
        <section className="login-card">
          <div className="login-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={mode === 'signin' ? 'active' : ''}
              onClick={() => {
                setMode('signin');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => {
                setMode('signup');
                setError('');
              }}
            >
              Create Account
            </button>
          </div>

          <div className="login-card-head">
            <h2>{mode === 'signin' ? 'Welcome back' : 'Create your pass'}</h2>
            <p>
              {mode === 'signin'
                ? 'Sign in to book seats you have already sat in.'
                : 'Save your Spatial E-Tickets across devices.'}
            </p>
          </div>

          {promptReason && (
            <div className="login-required-banner" role="status">
              <strong>Login required before booking</strong>
              <span>{promptReason}</span>
            </div>
          )}

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <label className="form-field">
                <span>Full Name</span>
                <div className="input-wrap">
                  <User size={16} />
                  <input
                    type="text"
                    placeholder="Alex Morgan"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
              </label>
            )}

            <label className="form-field">
              <span>Email Address</span>
              <div className="input-wrap">
                <Mail size={16} />
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
            </label>

            <label className="form-field">
              <span>Password</span>
              <div className="input-wrap">
                <Lock size={16} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            {error && <div className="form-error">{error}</div>}

            <button type="submit" className="login-submit-btn" disabled={loading}>
              <span>
                {loading
                  ? 'Signing in...'
                  : mode === 'signin'
                  ? 'Continue'
                  : 'Create Account'}
              </span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="login-divider">
            <span>instant access</span>
          </div>

          <div className="login-quick-actions">
            {isFirebaseWebConfigured && (
              <button
                type="button"
                className="quick-auth-btn google-auth-btn"
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>{googleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
              </button>
            )}
            <button type="button" className="quick-auth-btn primary" onClick={handleDemoLogin}>
              <Sparkles size={15} />
              <span>Demo Member (Alex Morgan)</span>
            </button>
            {!requireAccountForBooking ? (
              <button type="button" className="quick-auth-btn" onClick={handleGuestLogin}>
                <span>Continue as Guest</span>
              </button>
            ) : (
              <p className="login-guest-blocked-note">
                Sign in with Google, Email, or Demo Member to confirm seats and receive your M-Ticket.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
