import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  CreditCard,
  Smartphone,
  Building2,
  Tag,
  Lock,
  CheckCircle2,
  Sparkles,
  Clock,
  ShieldCheck,
  Landmark,
  Wallet,
  QrCode,
} from 'lucide-react';
import {
  PROMO_CODES,
  SNACK_COMBOS,
  CONVENIENCE_FEE_PER_SEAT,
  formatINR,
} from '../data/theaterData';
import {
  apiFetchPaymentConfig,
  apiCreatePaymentOrder,
  isStaticHostingWithoutBackend,
} from '../utils/api';

function loadRazorpaySdk() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function buildUpiQrModules(uri) {
  const str = String(uri || 'upi://pay');
  let seed = 2166136261;
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const mods = [];
  for (let y = 0; y < 17; y++) {
    for (let x = 0; x < 17; x++) {
      const inTL = x < 5 && y < 5;
      const inTR = x >= 12 && y < 5;
      const inBL = x < 5 && y >= 12;
      if (inTL || inTR || inBL) continue;
      seed = (Math.imul(seed ^ (x + y * 19), 1664525) + 1013904223) >>> 0;
      if ((seed & 1) === 1) mods.push({ x, y });
    }
  }
  return mods;
}

export default function PaymentModal({
  isOpen,
  onClose,
  userEmail,
  movie,
  theater,
  auditorium,
  showtime,
  dateLabel,
  selectedSeats,
  snackCounts,
  holdSecondsLeft,
  bookingError,
  onCompletePayment,
}) {
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi' | 'card' | 'netbanking' | 'wallet' | 'counter'
  const [cardHolder, setCardHolder] = useState('Alex Morgan');
  const [cardNumber, setCardNumber] = useState('4532 •••• •••• 8914');
  const [cardExpiry, setCardExpiry] = useState('09/28');
  const [cardCvv, setCardCvv] = useState('842');
  const [upiId, setUpiId] = useState('alex@okicici');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [selectedWallet, setSelectedWallet] = useState('Amazon Pay');
  const [showUpiQr, setShowUpiQr] = useState(true);
  const [otpInput, setOtpInput] = useState('482910');
  const [processing, setProcessing] = useState(false);
  const [gatewayError, setGatewayError] = useState('');
  const [payConfig, setPayConfig] = useState({ razorpay: { enabled: false }, stripe: { enabled: false } });
  const [upiApp, setUpiApp] = useState('GPay');
  const [awaitingSandboxAuth, setAwaitingSandboxAuth] = useState(false);
  const [pendingSandboxOrder, setPendingSandboxOrder] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setAwaitingSandboxAuth(false);
      setPendingSandboxOrder(null);
      return;
    }
    if (isStaticHostingWithoutBackend()) return;
    apiFetchPaymentConfig()
      .then((res) => {
        if (res?.ok) setPayConfig(res);
      })
      .catch(() => {});
  }, [isOpen]);

  const seatSubtotal = useMemo(
    () => selectedSeats.reduce((sum, s) => sum + s.price, 0),
    [selectedSeats]
  );

  const snackSubtotal = useMemo(
    () =>
      SNACK_COMBOS.reduce(
        (sum, item) => sum + (snackCounts[item.id] || 0) * item.price,
        0
      ),
    [snackCounts]
  );

  const serviceFee =
    selectedSeats.length > 0 ? selectedSeats.length * CONVENIENCE_FEE_PER_SEAT : 0;
  const grossTotal = seatSubtotal + snackSubtotal + serviceFee;

  const discount = useMemo(() => {
    if (!appliedPromo) return 0;
    if (appliedPromo.type === 'percent_tickets') {
      return Math.round(seatSubtotal * appliedPromo.value);
    }
    if (appliedPromo.type === 'percent_total') {
      return Math.round(grossTotal * appliedPromo.value);
    }
    if (appliedPromo.type === 'flat') {
      return Math.min(grossTotal, appliedPromo.value);
    }
    return 0;
  }, [appliedPromo, seatSubtotal, grossTotal]);

  const finalTotal = Math.max(0, grossTotal - discount);

  const tierSummaryLines = useMemo(() => {
    const groups = new Map();
    selectedSeats.forEach((s) => {
      const key = s.isAccessible
        ? 'Wheelchair Accessible'
        : s.isCouplePod
        ? 'VIP Sofa Pod'
        : s.tier === 'vip'
        ? 'Recliner VIP'
        : s.tier === 'prime'
        ? 'Executive'
        : s.tier === 'standard'
        ? 'Classic'
        : 'Silver Front';
      const cur = groups.get(key) || { label: key, seats: [], subtotal: 0 };
      cur.seats.push(s.id);
      cur.subtotal += s.price;
      groups.set(key, cur);
    });
    return Array.from(groups.values());
  }, [selectedSeats]);

  const upiUri = useMemo(
    () =>
      `upi://pay?pa=${encodeURIComponent(upiId || 'cinemyshow@okicici')}&pn=CineMyShow3D&am=${finalTotal}&cu=INR&tn=${encodeURIComponent(movie?.title || 'Movie Tickets')}`,
    [upiId, finalTotal, movie?.title]
  );

  const upiQrModules = useMemo(() => buildUpiQrModules(upiUri), [upiUri]);

  if (!isOpen) return null;

  const handleApplyPromo = (codeOverride) => {
    const clean = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!clean) {
      setPromoError('Enter a promo code');
      return;
    }
    const found = PROMO_CODES[clean];
    if (!found) {
      setPromoError('Code not found. Try IMAX20, BMS100, or WELCOME10.');
      setAppliedPromo(null);
      return;
    }
    setPromoInput(found.code);
    setAppliedPromo(found);
    setPromoError('');
  };

  const handlePay = async (e) => {
    e.preventDefault();
    setGatewayError('');
    setProcessing(true);

    const methodLabel =
      paymentMethod === 'upi'
        ? `UPI • ${upiApp} (${upiId || 'GPay / PhonePe'})`
        : paymentMethod === 'card'
        ? `Card •••• ${cardNumber.replace(/\D/g, '').slice(-4) || '8914'}`
        : paymentMethod === 'netbanking'
        ? `NetBanking • ${selectedBank}`
        : paymentMethod === 'wallet'
        ? `Wallet • ${selectedWallet}`
        : 'Pay at Cinema Counter';

    try {
      if (paymentMethod === 'counter') {
        await onCompletePayment({
          total: finalTotal,
          discount,
          promoCode: appliedPromo?.code || null,
          paymentMethod: methodLabel,
          paymentProof: { provider: 'counter' },
        });
        return;
      }

      if (isStaticHostingWithoutBackend()) {
        setPendingSandboxOrder({
          provider: 'sandbox',
          orderId: `ord_web_${Date.now().toString(36).toUpperCase()}`,
          methodLabel,
          total: finalTotal,
          discount,
          promoCode: appliedPromo?.code || null,
        });
        setAwaitingSandboxAuth(true);
        return;
      }

      const orderRes = await apiCreatePaymentOrder({
        seats: selectedSeats.map((s) => ({
          id: s.id,
          tier: s.tier,
          isCouplePod: s.isCouplePod,
          price: s.price,
        })),
        snackCounts,
        promoCode: appliedPromo?.code || null,
        userEmail,
      });

      if (!orderRes?.ok) {
        setGatewayError(orderRes?.error || 'Could not initialize payment order.');
        return;
      }

      if (orderRes.provider === 'razorpay' && orderRes.keyId) {
        const sdkOk = await loadRazorpaySdk();
        if (!sdkOk || !window.Razorpay) {
          setGatewayError('Could not load Razorpay Checkout SDK.');
          return;
        }
        await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: orderRes.keyId,
            amount: orderRes.amountPaise,
            currency: orderRes.currency || 'INR',
            name: 'CineMyShow 3D',
            description: `${movie.title} • ${selectedSeats.map((s) => s.id).join(', ')}`,
            order_id: orderRes.orderId,
            prefill: { email: userEmail || '' },
            theme: { color: '#3ee6f2' },
            handler: async (response) => {
              try {
                await onCompletePayment({
                  total: orderRes.orderSummary?.finalTotal ?? finalTotal,
                  discount: orderRes.orderSummary?.discount ?? discount,
                  promoCode: appliedPromo?.code || null,
                  paymentMethod: `Razorpay Verified`,
                  paymentProof: {
                    provider: 'razorpay',
                    orderId: response.razorpay_order_id,
                    paymentId: response.razorpay_payment_id,
                    signature: response.razorpay_signature,
                  },
                });
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: {
              ondismiss: () => resolve(),
            },
          });
          rzp.open();
        });
        return;
      }

      setPendingSandboxOrder({
        provider: orderRes.provider || 'sandbox',
        orderId: orderRes.orderId,
        signature: orderRes.sandboxSignature,
        methodLabel: `${methodLabel} (Verified)`,
        total: orderRes.orderSummary?.finalTotal ?? finalTotal,
        discount: orderRes.orderSummary?.discount ?? discount,
        promoCode: appliedPromo?.code || null,
      });
      setAwaitingSandboxAuth(true);
    } catch (err) {
      setGatewayError(err?.message || 'Payment gateway error.');
    } finally {
      setProcessing(false);
    }
  };

  const handleAuthorizeSandboxPayment = async () => {
    if (!pendingSandboxOrder) return;
    setProcessing(true);
    setGatewayError('');
    try {
      await onCompletePayment({
        total: pendingSandboxOrder.total,
        discount: pendingSandboxOrder.discount,
        promoCode: pendingSandboxOrder.promoCode,
        paymentMethod: pendingSandboxOrder.methodLabel,
        paymentProof: pendingSandboxOrder.signature
          ? {
              provider: pendingSandboxOrder.provider,
              orderId: pendingSandboxOrder.orderId,
              signature: pendingSandboxOrder.signature,
            }
          : null,
      });
      setAwaitingSandboxAuth(false);
      setPendingSandboxOrder(null);
    } catch (err) {
      setGatewayError(err?.message || 'Could not confirm payment.');
    } finally {
      setProcessing(false);
    }
  };

  const mins = String(Math.floor((holdSecondsLeft || 0) / 60)).padStart(2, '0');
  const secs = String((holdSecondsLeft || 0) % 60).padStart(2, '0');

  return (
    <div
      className="modal-backdrop checkout-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout and Payment"
    >
      <div className="payment-modal checkout-drawer">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close payment modal"
        >
          <X size={18} />
        </button>

        <div className="payment-head">
          <div>
            <span className="payment-kicker">
              <Lock size={12} />
              Spatial Sightline Checkout
            </span>
            <h2>Complete Your M-Ticket</h2>
          </div>
          {holdSecondsLeft > 0 && (
            <div className={`hold-timer-badge ${holdSecondsLeft < 60 ? 'urgent' : ''}`}>
              <Clock size={13} />
              <span>Held {mins}:{secs}</span>
            </div>
          )}
        </div>

        {holdSecondsLeft > 0 && (
          <div className="spatial-lock-progress-wrap">
            <div className="spatial-lock-progress-labels">
              <span>Seats held for {mins}:{secs}</span>
              <small>5-minute lock</small>
            </div>
            <div className="spatial-lock-bar-track">
              <div
                className="spatial-lock-bar-fill"
                style={{
                  width: `${Math.max(2, Math.min(100, (holdSecondsLeft / 300) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Order Summary */}
        <div className="payment-summary-box">
          <div className="payment-movie-row">
            <div
              className="movie-poster-thumb"
              style={{ background: movie.posterGradient }}
            >
              <span>{movie.title[0]}</span>
            </div>
            <div>
              <strong>{movie.title}</strong>
              <small>
                {theater.name} • {auditorium.name}
              </small>
              <small>
                {dateLabel} at {showtime} • Seats:{' '}
                <b>{selectedSeats.map((s) => s.id).join(', ')}</b>
              </small>
            </div>
          </div>

          <div className="payment-breakdown">
            {tierSummaryLines.map((line) => (
              <div key={line.label}>
                <span>
                  {line.seats.length} × {line.label} ({line.seats.join(', ')})
                </span>
                <span>{formatINR(line.subtotal)}</span>
              </div>
            ))}
            {snackSubtotal > 0 && (
              <div>
                <span>Food &amp; Beverages</span>
                <span>{formatINR(snackSubtotal)}</span>
              </div>
            )}
            <div>
              <span>Convenience Fee</span>
              <span>{formatINR(serviceFee)}</span>
            </div>
            {discount > 0 && (
              <div className="discount-line">
                <span>Promo ({appliedPromo.code})</span>
                <span>-{formatINR(discount)}</span>
              </div>
            )}
            <div className="payment-total-row">
              <span>Amount Payable</span>
              <strong>{formatINR(finalTotal)}</strong>
            </div>
          </div>
        </div>

        {/* Promo Code */}
        <div className="promo-section">
          <div className="promo-input-row">
            <div className="input-wrap compact">
              <Tag size={14} />
              <input
                type="text"
                placeholder="Offer code (e.g. BMS100)"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="apply-promo-btn"
              onClick={() => handleApplyPromo()}
            >
              Apply
            </button>
          </div>
          <div className="promo-chips">
            {Object.values(PROMO_CODES).map((p) => (
              <button
                key={p.code}
                type="button"
                className={`promo-chip ${appliedPromo?.code === p.code ? 'active' : ''}`}
                onClick={() => handleApplyPromo(p.code)}
              >
                <Sparkles size={10} />
                <span>{p.code}</span>
                <small>{p.label}</small>
              </button>
            ))}
          </div>
          {promoError && <div className="promo-msg error">{promoError}</div>}
          {appliedPromo && (
            <div className="promo-msg success">
              <CheckCircle2 size={13} />
              <span>
                Applied <b>{appliedPromo.code}</b> — saved {formatINR(discount)}!
              </span>
            </div>
          )}
        </div>

        {/* Payment Method */}
        <form onSubmit={handlePay} className="payment-form">
          <div className="payment-section-title">
            <span>Select Payment Method</span>
            <small>UPI • Card • NetBanking • Wallets</small>
          </div>

          <div className="payment-method-tabs five-tabs">
            <button
              type="button"
              className={paymentMethod === 'upi' ? 'active' : ''}
              onClick={() => setPaymentMethod('upi')}
            >
              <Smartphone size={14} />
              <span>UPI</span>
            </button>
            <button
              type="button"
              className={paymentMethod === 'card' ? 'active' : ''}
              onClick={() => setPaymentMethod('card')}
            >
              <CreditCard size={14} />
              <span>Card</span>
            </button>
            <button
              type="button"
              className={paymentMethod === 'netbanking' ? 'active' : ''}
              onClick={() => setPaymentMethod('netbanking')}
            >
              <Landmark size={14} />
              <span>NetBank</span>
            </button>
            <button
              type="button"
              className={paymentMethod === 'wallet' ? 'active' : ''}
              onClick={() => setPaymentMethod('wallet')}
            >
              <Wallet size={14} />
              <span>Wallets</span>
            </button>
            <button
              type="button"
              className={paymentMethod === 'counter' ? 'active' : ''}
              onClick={() => setPaymentMethod('counter')}
            >
              <Building2 size={14} />
              <span>Box Office</span>
            </button>
          </div>

          {paymentMethod === 'upi' && (
            <div className="upi-pay-box">
              <div className="upi-apps-row">
                {['GPay', 'PhonePe', 'Paytm', 'BHIM UPI'].map((app) => (
                  <button
                    key={app}
                    type="button"
                    className={`upi-app-chip ${upiApp === app ? 'active' : ''}`}
                    onClick={() => setUpiApp(app)}
                  >
                    {app}
                  </button>
                ))}
              </div>
              <div className="upi-id-qr-row">
                <label className="form-field" style={{ flex: 1 }}>
                  <span>{upiApp} ID</span>
                  <div className="input-wrap compact">
                    <Smartphone size={14} />
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="name@okicici"
                      required
                    />
                  </div>
                </label>
                <button
                  type="button"
                  className={`upi-qr-toggle-btn ${showUpiQr ? 'active' : ''}`}
                  onClick={() => setShowUpiQr((v) => !v)}
                  title="Toggle UPI Scan QR"
                >
                  <QrCode size={15} />
                  <span>{showUpiQr ? 'Hide QR' : 'Scan QR'}</span>
                </button>
              </div>
              {showUpiQr && (
                <div className="upi-qr-mini-card">
                  <svg viewBox="0 0 17 17" className="upi-qr-svg" aria-label="UPI Payment QR Code">
                    <rect x="0" y="0" width="17" height="17" fill="#ffffff" />
                    <rect x="0.4" y="0.4" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="1.5" y="1.5" width="1.6" height="1.6" fill="#0b0d12" />
                    <rect x="12.8" y="0.4" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="13.9" y="1.5" width="1.6" height="1.6" fill="#0b0d12" />
                    <rect x="0.4" y="12.8" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="1.5" y="13.9" width="1.6" height="1.6" fill="#0b0d12" />
                    {upiQrModules.map((m, idx) => (
                      <rect key={idx} x={m.x} y={m.y} width="0.88" height="0.88" fill="#0b0d12" />
                    ))}
                  </svg>
                  <div className="upi-qr-copy">
                    <strong>Scan with {upiApp} or any UPI app</strong>
                    <small>Pay {formatINR(finalTotal)} to <code>cinemyshow@okicici</code></small>
                  </div>
                </div>
              )}
            </div>
          )}

          {paymentMethod === 'card' && (
            <div className="payment-fields-grid">
              <label className="form-field full">
                <span>Cardholder Name</span>
                <div className="input-wrap compact">
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Name on Visa / Mastercard / RuPay"
                    required
                  />
                </div>
              </label>
              <label className="form-field full">
                <span>Card Number (Visa / Mastercard / RuPay)</span>
                <div className="input-wrap compact">
                  <CreditCard size={14} />
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    required
                  />
                </div>
              </label>
              <label className="form-field">
                <span>Expiry</span>
                <div className="input-wrap compact">
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    required
                  />
                </div>
              </label>
              <label className="form-field">
                <span>CVV</span>
                <div className="input-wrap compact">
                  <input
                    type="password"
                    maxLength={4}
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    required
                  />
                </div>
              </label>
            </div>
          )}

          {paymentMethod === 'netbanking' && (
            <div className="upi-pay-box">
              <div className="bank-select-grid">
                {['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra', 'Yes Bank'].map((bank) => (
                  <button
                    key={bank}
                    type="button"
                    className={`upi-app-chip ${selectedBank === bank ? 'active' : ''}`}
                    onClick={() => setSelectedBank(bank)}
                  >
                    {bank}
                  </button>
                ))}
              </div>
              <div className="counter-pay-note">
                You will authorize <b>{formatINR(finalTotal)}</b> via {selectedBank} NetBanking gateway.
              </div>
            </div>
          )}

          {paymentMethod === 'wallet' && (
            <div className="upi-pay-box">
              <div className="upi-apps-row">
                {['Amazon Pay', 'PhonePe Wallet', 'Paytm Wallet', 'Mobikwik'].map((wallet) => (
                  <button
                    key={wallet}
                    type="button"
                    className={`upi-app-chip ${selectedWallet === wallet ? 'active' : ''}`}
                    onClick={() => setSelectedWallet(wallet)}
                  >
                    {wallet}
                  </button>
                ))}
              </div>
              <div className="counter-pay-note">
                Instant 1-click checkout using linked <b>{selectedWallet}</b> balance.
              </div>
            </div>
          )}

          {paymentMethod === 'counter' && (
            <div className="counter-pay-note">
              Your M-Ticket QR pass will be reserved now. Pay at the cinema counter 15
              minutes before showtime.
            </div>
          )}

          {(bookingError || gatewayError) && (
            <div className="form-error">{bookingError || gatewayError}</div>
          )}

          <div className="gateway-status-line">
            <ShieldCheck size={13} />
            <span>
              {payConfig?.razorpay?.enabled
                ? 'Razorpay Live Gateway Ready'
                : payConfig?.stripe?.enabled
                  ? 'Stripe Payment Gateway Ready'
                  : '256-Bit Encrypted Checkout • Test Gateway Ready'}
            </span>
          </div>

          <button type="submit" className="book-cta-btn" disabled={processing}>
            <CheckCircle2 size={17} />
            <span>
              {processing
                ? 'Connecting Gateway...'
                : paymentMethod === 'counter'
                ? `Reserve M-Ticket • ${formatINR(finalTotal)}`
                : `Proceed to Pay ${formatINR(finalTotal)}`}
            </span>
          </button>
        </form>

        {awaitingSandboxAuth && pendingSandboxOrder && (
          <div className="gateway-confirm-overlay" role="dialog" aria-label="Authorize Payment Gateway">
            <div className="sandbox-gateway-sheet">
              <div className="sandbox-gw-head">
                <strong>CineMyShow Secure Pay</strong>
                <span>#{pendingSandboxOrder.orderId}</span>
              </div>
              <div className="sandbox-gw-meta">
                <span>{pendingSandboxOrder.methodLabel}</span>
                <strong>{formatINR(pendingSandboxOrder.total)}</strong>
              </div>
              {paymentMethod === 'upi' ? (
                <div className="upi-qr-mini-card overlay-qr">
                  <svg viewBox="0 0 17 17" className="upi-qr-svg" aria-label="Confirm UPI QR">
                    <rect x="0" y="0" width="17" height="17" fill="#ffffff" />
                    <rect x="0.4" y="0.4" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="1.5" y="1.5" width="1.6" height="1.6" fill="#0b0d12" />
                    <rect x="12.8" y="0.4" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="13.9" y="1.5" width="1.6" height="1.6" fill="#0b0d12" />
                    <rect x="0.4" y="12.8" width="3.8" height="3.8" fill="none" stroke="#0b0d12" strokeWidth="0.7" />
                    <rect x="1.5" y="13.9" width="1.6" height="1.6" fill="#0b0d12" />
                    {upiQrModules.map((m, idx) => (
                      <rect key={idx} x={m.x} y={m.y} width="0.88" height="0.88" fill="#0b0d12" />
                    ))}
                  </svg>
                  <div className="upi-qr-copy">
                    <strong>Approve request in {upiApp}</strong>
                    <small>Collect sent to {upiId}. Test mode (no real money charged).</small>
                  </div>
                </div>
              ) : (
                <div className="gateway-otp-box">
                  <label className="form-field" style={{ marginBottom: 0 }}>
                    <span>3D Secure / Bank OTP (Test Mode)</span>
                    <div className="input-wrap compact">
                      <Lock size={14} />
                      <input
                        type="text"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                      />
                    </div>
                  </label>
                </div>
              )}
              <p className="sandbox-gw-note">
                Confirm payment to lock seats in Cloud Firestore and issue your holographic QR M-Ticket immediately.
              </p>
              {(bookingError || gatewayError) && (
                <div className="form-error">{bookingError || gatewayError}</div>
              )}
              <div className="sandbox-gw-actions">
                <button
                  type="button"
                  className="cancel-ticket-btn"
                  onClick={() => {
                    setAwaitingSandboxAuth(false);
                    setPendingSandboxOrder(null);
                  }}
                  disabled={processing}
                >
                  Change Method
                </button>
                <button
                  type="button"
                  className="seat-count-confirm-btn"
                  onClick={handleAuthorizeSandboxPayment}
                  disabled={processing}
                >
                  <CheckCircle2 size={15} />
                  <span>{processing ? 'Verifying...' : `Confirm & Pay ${formatINR(pendingSandboxOrder.total)}`}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
