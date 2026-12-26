// The Billing form never fills in a name, and a sale without one is saved with a blank name.
// Saved sales are then shown and printed as "Walk-in" (saleCustomerName), in English everywhere.
// Older bills were saved with a stand-in such as "Walk-in Customer" or "Guest"; those records are
// left as they are and count as "no name" too. Greetings, customer lists, quotations and anything
// written to the database use realCustomerName, so "Walk-in" never becomes a customer.

const STAND_IN = /^(guest|customer|counter customer|walk-?\s?in|walk-?\s?in customer|walk-?\s?in counter sale|நேரடி வாடிக்கையாளர்)$/i;

/** The typed customer name, or "" when there is none (blank, or an old stand-in). */
export function realCustomerName(name: unknown): string {
  const n = String(name ?? '').trim();
  return STAND_IN.test(n) ? '' : n;
}

/** The name to show on a saved sale (bill, credit or advance): the typed name, else "Walk-in". */
export function saleCustomerName(name: unknown): string {
  return realCustomerName(name) || 'Walk-in';
}
