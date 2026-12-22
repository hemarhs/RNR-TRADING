/** Longest address the mail standard allows. */
export const EMAIL_MAX = 254;

/** Why this email can't be used, or null when it is fine. Blank is fine (the field is optional). */
export function emailProblem(value: string | null | undefined): string | null {
  const email = String(value || "").trim();
  if (!email) return null;
  if (email.length > EMAIL_MAX || !/^[^\s@,;<>]+@[^\s@,;<>.]+(\.[^\s@,;<>.]+)+$/.test(email)) {
    return "Enter a valid email, like name@example.com";
  }
  return null;
}
