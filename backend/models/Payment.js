// Daftar metode pembayaran harus selaras dengan CHECK constraint payments.method.
const PAYMENT_METHODS = ['cash', 'qris', 'debit', 'transfer'];
const NON_CASH_METHODS = ['qris', 'debit', 'transfer'];

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toIsoString(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

// Task 28 (SCRUM-88): objek domain pembayaran yang mendukung tipe tunai dan non-tunai.
class Payment {
  constructor({
    id,
    transaction_id,
    method,
    amount_received,
    change_amount,
    confirmed_at,
    reference_number
  }) {
    this.id = id ?? null;
    this.transaction_id = transaction_id ?? null;
    this.method = method;
    this.amount_received = toNumber(amount_received);
    this.change_amount = toNumber(change_amount);
    this.confirmed_at = toIsoString(confirmed_at);
    this.reference_number = reference_number ?? null;
  }

  get isNonCash() {
    return Payment.isNonCashMethod(this.method);
  }

  static isValidMethod(method) {
    return PAYMENT_METHODS.includes(method);
  }

  static isNonCashMethod(method) {
    return NON_CASH_METHODS.includes(method);
  }

  toJSON() {
    return {
      id: this.id,
      transaction_id: this.transaction_id,
      method: this.method,
      is_non_cash: this.isNonCash,
      amount_received: this.amount_received,
      change_amount: this.change_amount,
      confirmed_at: this.confirmed_at,
      reference_number: this.reference_number
    };
  }
}

Payment.METHODS = PAYMENT_METHODS;
Payment.NON_CASH_METHODS = NON_CASH_METHODS;

module.exports = Payment;
