import crypto from 'node:crypto';

const PROMO_RULES = {
  IMAX20: { code: 'IMAX20', type: 'percent_tickets', value: 0.2 },
  BMS100: { code: 'BMS100', type: 'flat', value: 100 },
  WELCOME10: { code: 'WELCOME10', type: 'percent_total', value: 0.1 },
};

const SNACK_PRICES = {
  'combo-popcorn': 390,
  'combo-nachos': 340,
  'combo-couple': 620,
  'combo-coffee': 260,
};

const CONVENIENCE_FEE_PER_SEAT = 30;
const DEFAULT_TIER_PRICES = {
  front: 220,
  standard: 320,
  prime: 460,
  vip: 680,
};

function getSandboxSecret() {
  return (
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.STRIPE_SECRET_KEY ||
    process.env.FIREBASE_API_KEY ||
    'cinemyshow-sandbox-hmac-key'
  );
}

export function getPublicPaymentConfig() {
  const rzpKey = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const rzpSecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const stripeSecret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  return {
    razorpay: {
      enabled: Boolean(rzpKey && rzpSecret),
      keyId: rzpKey || null,
    },
    stripe: {
      enabled: Boolean(stripeSecret),
    },
    sandboxEnabled: true,
    currency: 'INR',
  };
}

export function computeAuthoritativeOrder({
  seats = [],
  snackCounts = {},
  promoCode = null,
  tierPrices = null,
}) {
  const seatList = Array.isArray(seats) ? seats : [];
  const seatSubtotal = seatList.reduce((sum, s) => {
    const tierKey = s.tier || 'standard';
    const baseTierPrice =
      Number(tierPrices?.[tierKey]) || DEFAULT_TIER_PRICES[tierKey] || DEFAULT_TIER_PRICES.standard;
    const unitPrice = s.isCouplePod ? baseTierPrice + 60 : baseTierPrice;
    return sum + Math.max(0, unitPrice);
  }, 0);

  let snackSubtotal = 0;
  Object.entries(snackCounts || {}).forEach(([id, qty]) => {
    const count = Math.max(0, Math.min(20, Number(qty || 0)));
    if (count > 0 && SNACK_PRICES[id]) {
      snackSubtotal += count * SNACK_PRICES[id];
    }
  });

  const serviceFee = seatList.length * CONVENIENCE_FEE_PER_SEAT;
  const grossTotal = seatSubtotal + snackSubtotal + serviceFee;

  let discount = 0;
  const promo = promoCode ? PROMO_RULES[String(promoCode).trim().toUpperCase()] : null;
  if (promo) {
    if (promo.type === 'percent_tickets') discount = Math.round(seatSubtotal * promo.value);
    else if (promo.type === 'percent_total') discount = Math.round(grossTotal * promo.value);
    else if (promo.type === 'flat') discount = Math.min(grossTotal, promo.value);
  }

  const finalTotal = Math.max(0, grossTotal - discount);
  return {
    seatSubtotal,
    snackSubtotal,
    serviceFee,
    discount,
    promoCode: promo?.code || null,
    finalTotal,
    amountPaise: Math.round(finalTotal * 100),
  };
}

function signSandboxOrder(orderId, amountPaise) {
  return crypto
    .createHmac('sha256', getSandboxSecret())
    .update(`${orderId}:${amountPaise}`)
    .digest('hex');
}

export async function createPaymentOrder({
  amountPaise,
  currency = 'INR',
  receipt,
  preferredGateway = 'auto',
}) {
  const cleanAmount = Math.max(100, Number(amountPaise || 0));
  const rzpKey = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const rzpSecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const stripeSecret = String(process.env.STRIPE_SECRET_KEY || '').trim();

  if (preferredGateway !== 'sandbox' && rzpKey && rzpSecret) {
    const auth = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: cleanAmount,
        currency,
        receipt: String(receipt || `cms_${Date.now()}`).slice(0, 40),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.id) {
      throw new Error(data?.error?.description || `Razorpay order failed (${res.status})`);
    }
    return {
      ok: true,
      provider: 'razorpay',
      keyId: rzpKey,
      orderId: data.id,
      amountPaise: data.amount,
      currency: data.currency || currency,
    };
  }

  if (preferredGateway === 'stripe' && stripeSecret) {
    const body = new URLSearchParams({
      amount: String(cleanAmount),
      currency: currency.toLowerCase(),
      'automatic_payment_methods[enabled]': 'true',
    });
    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const data = await res.json();
    if (!res.ok || !data?.id) {
      throw new Error(data?.error?.message || `Stripe PaymentIntent failed (${res.status})`);
    }
    return {
      ok: true,
      provider: 'stripe',
      orderId: data.id,
      clientSecret: data.client_secret,
      amountPaise: cleanAmount,
      currency,
    };
  }

  const orderId = `ord_sbx_${crypto.randomBytes(6).toString('hex')}`;
  return {
    ok: true,
    provider: 'sandbox',
    keyId: null,
    orderId,
    amountPaise: cleanAmount,
    currency,
    sandboxSignature: signSandboxOrder(orderId, cleanAmount),
  };
}

export async function verifyPaymentProof({
  provider = 'sandbox',
  orderId,
  paymentId,
  signature,
  amountPaise,
}) {
  if (!orderId) {
    return { ok: false, error: 'Missing payment orderId.' };
  }

  if (provider === 'razorpay') {
    const rzpSecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!rzpSecret || !paymentId || !signature) {
      return { ok: false, error: 'Incomplete Razorpay payment verification parameters.' };
    }
    const expected = crypto
      .createHmac('sha256', rzpSecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, error: 'Razorpay payment signature verification failed.' };
    }
    return { ok: true, verified: true, paymentRef: paymentId };
  }

  if (provider === 'stripe') {
    const stripeSecret = String(process.env.STRIPE_SECRET_KEY || '').trim();
    if (!stripeSecret) return { ok: false, error: 'Stripe is not configured.' };
    const res = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${stripeSecret}` },
    });
    const pi = await res.json();
    if (!res.ok || pi?.status !== 'succeeded') {
      return { ok: false, error: 'Stripe payment has not succeeded.' };
    }
    return { ok: true, verified: true, paymentRef: pi.id };
  }

  if (provider === 'counter') {
    return { ok: true, verified: true, paymentRef: `COUNTER-${orderId}` };
  }

  // Sandbox verification checks HMAC token generated during /api/payments/create-order
  const expected = signSandboxOrder(orderId, Number(amountPaise || 0));
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature || ''), 'utf8');
  if (!signature || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid sandbox payment verification token.' };
  }
  return { ok: true, verified: true, paymentRef: paymentId || `SBX-${orderId.slice(-6).toUpperCase()}` };
}
