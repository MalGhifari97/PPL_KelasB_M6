const PAYMENT_STATUSES = ['unpaid', 'paid', 'cancelled'];

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toIsoString(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

// Task 28 (SCRUM-88): objek domain transaksi, termasuk metode bayar yang dipakai
// (cash/qris/debit/transfer) agar dapat ditampilkan pada detail transaksi.
class Transaction {
  constructor({
    id,
    transaction_number,
    cashier_name,
    order_type,
    table_number,
    payment_timing,
    payment_status,
    subtotal,
    discount_amount,
    total,
    created_at,
    paid_at,
    payment_method
  }) {
    this.id = id ?? null;
    this.transaction_number = transaction_number ?? null;
    this.cashier_name = cashier_name ?? null;
    this.order_type = order_type ?? 'retail';
    this.table_number = table_number ?? null;
    this.payment_timing = payment_timing ?? 'upfront';
    this.payment_status = payment_status ?? 'unpaid';
    this.subtotal = toNumber(subtotal);
    this.discount_amount = toNumber(discount_amount);
    this.total = toNumber(total);
    this.created_at = toIsoString(created_at);
    this.paid_at = toIsoString(paid_at);
    this.payment_method = payment_method ?? null;
  }

  get isPaid() {
    return this.payment_status === 'paid';
  }

  get isUnpaid() {
    return this.payment_status === 'unpaid';
  }

  get isCancelled() {
    return this.payment_status === 'cancelled';
  }

  toJSON() {
    return {
      id: this.id,
      transaction_number: this.transaction_number,
      cashier_name: this.cashier_name,
      order_type: this.order_type,
      table_number: this.table_number,
      payment_timing: this.payment_timing,
      payment_status: this.payment_status,
      payment_method: this.payment_method,
      subtotal: this.subtotal,
      discount_amount: this.discount_amount,
      total: this.total,
      created_at: this.created_at,
      paid_at: this.paid_at
    };
  }
}

Transaction.PAYMENT_STATUSES = PAYMENT_STATUSES;

module.exports = Transaction;
