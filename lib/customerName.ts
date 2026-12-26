// A customer name is shown, printed or saved only when someone actually typed one.
// Older bills were saved with a stand-in such as "Walk-in Customer" or "Guest"; those records are
// left as they are, and the stand-in is simply treated as "no name" wherever a bill is read.

const STAND_IN = /^(guest|customer|counter customer|walk-?\s?in|walk-?\s?in customer|walk-?\s?in counter sale|நேரடி வாடிக்கையாளர்)$/i;

/** The typed customer name, or "" when there is none (blank, or an old stand-in). */
export function realCustomerName(name: unknown): string {
  const n = String(name ?? '').trim();
  return STAND_IN.test(n) ? '' : n;
}
