const { randomBytes } = require('crypto');
const Payment = require('../models/Payment');
const { createServiceError, withTransaction } = require('../utils/dbTransaction');
const { getCart } = require('./cartService');

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

// Menerima angka atau string angka; nilai kosong/objek dianggap tidak valid.
// Number('') dan Number([]) bernilai 0, jadi tidak boleh dipakai langsung.
function parseNominal(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value.trim());
  return Number.NaN;
}

function parseMethod(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return normalized === '' ? null : normalized;
}

function generateReferenceNumber() {
  return `PAY-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

// reference_number pada tabel payments bertipe VARCHAR(100).
function normalizeReferenceNumber(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '') return null;
  if (text.length > 100) {
    throw createServiceError('reference_number maksimal 100 karakter', 400);
  }
  return text;
}

// Kembalian = uang diterima - total tagihan.
// Fungsi murni agar mudah diuji tanpa database.
function calculateChange(total, cashReceived) {
  const totalAmount = roundMoney(toNumber(total));
  const received = roundMoney(toNumber(cashReceived));

  if (!Number.isFinite(received) || received < 0) {
    throw createServiceError('cash_received harus berupa angka minimal 0', 400);
  }

  // Titik tunggal validasi kekurangan bayar.
  // SCRUM-52 (Yoan) cukup menambahkan error code INSUFFICIENT_PAYMENT di sini
  // agar seluruh jalur pembayaran ikut berubah.
  if (received < totalAmount) {
    throw createServiceError(
      `Uang tunai kurang dari total tagihan (total Rp${totalAmount}, diterima Rp${received})`,
      400
    );
  }

  return roundMoney(received - totalAmount);
}
// Mengunci baris transaksi dan memastikan transaksi masih dapat dibayar.
async function lockPayableTransaction(client, transactionId) {
  const { rows } = await client.query(
    `SELECT id, transaction_number, payment_status, subtotal, discount_amount, total
     FROM transactions
     WHERE id = $1
     FOR UPDATE`,
    [transactionId]
  );

  if (!rows.length) {
    throw createServiceError('Transaksi tidak ditemukan', 404);
  }

  const transaction = rows[0];

  if (transaction.payment_status === 'cancelled') {
    throw createServiceError('Transaksi telah dibatalkan', 409);
  }

  if (transaction.payment_status === 'paid') {
    throw createServiceError('Transaksi sudah lunas', 409);
  }

  const { rows: itemCountRows } = await client.query(
    'SELECT COUNT(*)::int AS item_count FROM transaction_items WHERE transaction_id = $1',
    [transactionId]
  );

  if (itemCountRows[0].item_count === 0) {
    throw createServiceError('Keranjang masih kosong', 400);
  }

  return transaction;
}

// Mencatat pembayaran (tunai maupun non-tunai) lalu menandai transaksi lunas.
async function recordPayment(client, transactionId, { method, amountReceived, changeAmount, referenceNumber }) {
  const { rows } = await client.query(
    `INSERT INTO payments
       (transaction_id, method, amount_received, change_amount, reference_number)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, transaction_id, method, amount_received, change_amount, confirmed_at, reference_number`,
    [transactionId, method, roundMoney(amountReceived), roundMoney(changeAmount), referenceNumber]
  );

  await client.query(
    `UPDATE transactions
     SET payment_status = 'paid', paid_at = NOW()
     WHERE id = $1`,
    [transactionId]
  );

  const cart = await getCart(client, transactionId);
  return { cart, payment: new Payment(rows[0]) };
}

function buildPaymentResult({ cart, payment }) {
  return {
    transaction: {
      id: cart.id,
      transaction_number: cart.transaction_number,
      cashier_name: cart.cashier_name,
      order_type: cart.order_type,
      table_number: cart.table_number,
      payment_timing: cart.payment_timing,
      payment_status: cart.payment_status,
      payment_method: cart.payment_method,
      subtotal: cart.subtotal,
      discount_amount: cart.discount_amount,
      total: cart.total,
      created_at: cart.created_at,
      paid_at: cart.paid_at
    },
    payment: payment.toJSON(),
    items: cart.items
  };
}
// Mencatat pembayaran tunai, menyimpan kembalian, dan menandai transaksi lunas.
// Task 19: payCash(transactionId, nominal) - signature posisional sesuai kontrak service.
async function payCash(transactionId, nominal) {
  const parsedTransactionId = Number(transactionId);
  const parsedNominal = parseNominal(nominal);

  if (!Number.isSafeInteger(parsedTransactionId) || parsedTransactionId < 1) {
    throw createServiceError('transactionId harus berupa ID positif', 400);
  }

  if (!Number.isFinite(parsedNominal) || parsedNominal < 0) {
    throw createServiceError('nominal harus berupa angka minimal 0', 400);
  }

  return withTransaction(async (client) => {
    const transaction = await lockPayableTransaction(client, parsedTransactionId);
    const total = toNumber(transaction.total);
    const changeAmount = calculateChange(total, parsedNominal);

    const recorded = await recordPayment(client, parsedTransactionId, {
      method: 'cash',
      amountReceived: parsedNominal,
      changeAmount,
      referenceNumber: generateReferenceNumber()
    });

    return buildPaymentResult(recorded);
  });
}

// Task 29 (SCRUM-89): konfirmasi pembayaran non-tunai (qris/debit/transfer)
// lalu mengubah status transaksi menjadi lunas.
async function payNonCash(transactionId, metode, options = {}) {
  const parsedTransactionId = Number(transactionId);

  if (!Number.isSafeInteger(parsedTransactionId) || parsedTransactionId < 1) {
    throw createServiceError('transactionId harus berupa ID positif', 400);
  }

  const method = parseMethod(metode);

  if (!method) {
    throw createServiceError('metode pembayaran non-tunai wajib diisi', 400);
  }

  if (method === 'cash') {
    throw createServiceError('metode cash tidak dapat diproses melalui pembayaran non-tunai', 400);
  }

  if (!Payment.isNonCashMethod(method)) {
    throw createServiceError(
      `metode pembayaran tidak dikenal (gunakan: ${Payment.NON_CASH_METHODS.join(', ')})`,
      400
    );
  }

  const { confirmed = true, reference_number: referenceNumberInput = null } = options || {};

  // AC-02: pembayaran yang belum terkonfirmasi tidak boleh mengubah data apa pun.
  if (confirmed !== true && confirmed !== 'true') {
    throw createServiceError('Pembayaran non-tunai belum terkonfirmasi', 409);
  }

  const referenceNumber = normalizeReferenceNumber(referenceNumberInput) || generateReferenceNumber();

  return withTransaction(async (client) => {
    const transaction = await lockPayableTransaction(client, parsedTransactionId);
    const total = roundMoney(toNumber(transaction.total));

    const recorded = await recordPayment(client, parsedTransactionId, {
      method,
      amountReceived: total,
      changeAmount: 0,
      referenceNumber
    });

    return buildPaymentResult(recorded);
  });
}

// Alias kompatibilitas untuk pemanggil lama yang masih memakai bentuk objek.
// @deprecated gunakan payCash(transactionId, nominal)
async function processCashPayment({ transaction_id: transactionId, cash_received: nominal } = {}) {
  return payCash(transactionId, nominal);
}

module.exports = { calculateChange, payCash, payNonCash, processCashPayment };