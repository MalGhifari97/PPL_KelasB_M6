const test = require('node:test');
const assert = require('node:assert/strict');

const Payment = require('../models/Payment');
const Transaction = require('../models/Transaction');

// Task 28 (SCRUM-88): objek domain Payment & Transaction mendukung tipe non-tunai.

test('Payment mengubah nilai numerik dan tanggal menjadi tipe yang aman untuk JSON', () => {
  const payment = new Payment({
    id: 7,
    transaction_id: 12,
    method: 'qris',
    amount_received: '85000.00',
    change_amount: '0.00',
    confirmed_at: new Date('2026-12-20T03:00:00.000Z'),
    reference_number: 'PAY-1-ABC'
  });

  assert.equal(payment.amount_received, 85000);
  assert.equal(typeof payment.amount_received, 'number');
  assert.equal(payment.change_amount, 0);
  assert.equal(payment.confirmed_at, '2026-12-20T03:00:00.000Z');
});

test('Payment.isNonCashMethod mengenali qris, debit, transfer dan menolak cash', () => {
  assert.equal(Payment.isNonCashMethod('qris'), true);
  assert.equal(Payment.isNonCashMethod('debit'), true);
  assert.equal(Payment.isNonCashMethod('transfer'), true);
  assert.equal(Payment.isNonCashMethod('cash'), false);
  assert.equal(Payment.isNonCashMethod('bitcoin'), false);
});

test('Payment.isValidMethod selaras dengan CHECK constraint payments.method', () => {
  assert.deepEqual(Payment.METHODS, ['cash', 'qris', 'debit', 'transfer']);
  for (const method of Payment.METHODS) {
    assert.equal(Payment.isValidMethod(method), true, method);
  }
  assert.equal(Payment.isValidMethod('ewallet'), false);
});

test('Payment.toJSON menyertakan metode bayar dan penanda is_non_cash', () => {
  const qris = new Payment({ id: 1, transaction_id: 2, method: 'qris', amount_received: 85000 });
  const tunai = new Payment({ id: 2, transaction_id: 3, method: 'cash', amount_received: 100000, change_amount: 15000 });

  assert.equal(qris.isNonCash, true);
  assert.equal(qris.toJSON().is_non_cash, true);
  assert.equal(qris.toJSON().method, 'qris');

  assert.equal(tunai.isNonCash, false);
  assert.equal(tunai.toJSON().is_non_cash, false);

  // is_non_cash adalah getter, jadi wajib muncul lewat toJSON saat diserialisasi.
  const serialized = JSON.parse(JSON.stringify(qris));
  assert.equal(serialized.is_non_cash, true);
  assert.equal(serialized.method, 'qris');
});

test('Transaction menyimpan payment_method untuk detail transaksi', () => {
  const transaction = new Transaction({
    id: 12,
    transaction_number: 'TRX-1',
    cashier_name: 'Kasir Uji',
    payment_status: 'paid',
    subtotal: '85000.00',
    total: '85000.00',
    payment_method: 'transfer'
  });

  assert.equal(transaction.total, 85000);
  assert.equal(transaction.payment_method, 'transfer');
  assert.equal(transaction.isPaid, true);
  assert.equal(transaction.isUnpaid, false);
  assert.equal(transaction.toJSON().payment_method, 'transfer');
});

test('Transaction tanpa pembayaran memiliki payment_method null', () => {
  const transaction = new Transaction({ id: 13, payment_status: 'unpaid', total: 0 });

  assert.equal(transaction.payment_method, null);
  assert.equal(transaction.isUnpaid, true);
  assert.equal(transaction.isCancelled, false);
});

test('Transaction mengenali status cancelled', () => {
  const transaction = new Transaction({ id: 14, payment_status: 'cancelled' });

  assert.equal(transaction.isCancelled, true);
  assert.equal(transaction.isPaid, false);
});
