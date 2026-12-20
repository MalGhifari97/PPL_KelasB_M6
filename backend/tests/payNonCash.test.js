const test = require('node:test');
const assert = require('node:assert/strict');

const { payNonCash } = require('../services/paymentService');
const transactionController = require('../controllers/transactionController');

function createResponseMock() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

// Task 29 (SCRUM-89): payNonCash(transaksiId, metode) - konfirmasi pembayaran non-tunai.
// Semua test di bawah berhenti di tahap validasi sehingga tidak membutuhkan database.

test('Task 29: payNonCash diekspor dengan signature (transactionId, metode)', () => {
  assert.equal(typeof payNonCash, 'function');
  assert.equal(payNonCash.length, 2);
});

test('Task 29: payNonCash menolak transactionId tidak valid', async () => {
  for (const transactionId of ['abc', 0, -1, 1.5, null, undefined]) {
    await assert.rejects(
      () => payNonCash(transactionId, 'qris'),
      (error) => error.statusCode === 400 && error.message === 'transactionId harus berupa ID positif',
      `transactionId ${String(transactionId)} seharusnya ditolak`
    );
  }
});

test('Task 29: payNonCash menolak metode kosong atau bukan teks', async () => {
  for (const metode of ['', '   ', null, undefined, 123, {}]) {
    await assert.rejects(
      () => payNonCash(1, metode),
      (error) => error.statusCode === 400 && error.message === 'metode pembayaran non-tunai wajib diisi',
      `metode ${JSON.stringify(metode)} seharusnya ditolak`
    );
  }
});

test('Task 29: payNonCash menolak metode cash karena ditangani payCash', async () => {
  await assert.rejects(
    () => payNonCash(1, 'cash'),
    (error) =>
      error.statusCode === 400 &&
      error.message === 'metode cash tidak dapat diproses melalui pembayaran non-tunai'
  );
});

test('Task 29: payNonCash menolak metode yang tidak dikenal', async () => {
  await assert.rejects(
    () => payNonCash(1, 'bitcoin'),
    (error) => error.statusCode === 400 && /metode pembayaran tidak dikenal/.test(error.message)
  );
});

test('Task 29: AC-02 pembayaran belum terkonfirmasi ditolak 409 tanpa menyentuh database', async () => {
  for (const confirmed of [false, 'false', 0, null]) {
    await assert.rejects(
      () => payNonCash(1, 'qris', { confirmed }),
      (error) =>
        error.statusCode === 409 && error.message === 'Pembayaran non-tunai belum terkonfirmasi',
      `confirmed ${String(confirmed)} seharusnya ditolak`
    );
  }
});

test('Task 29: reference_number lebih dari 100 karakter ditolak 400', async () => {
  await assert.rejects(
    () => payNonCash(1, 'transfer', { reference_number: 'X'.repeat(101) }),
    (error) => error.statusCode === 400 && /reference_number maksimal 100 karakter/.test(error.message)
  );
});

test('controller menolak transaction_id non-tunai yang tidak valid', async () => {
  const req = { body: { transaction_id: 'abc', method: 'qris' }, params: {} };
  const res = createResponseMock();

  await transactionController.processNonCashPayment(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'transaction_id harus berupa ID positif');
});

test('controller menolak method non-tunai yang kosong', async () => {
  const req = { body: { transaction_id: 1, method: '   ' }, params: {} };
  const res = createResponseMock();

  await transactionController.processNonCashPayment(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'method harus berupa teks dan tidak boleh kosong');
});
