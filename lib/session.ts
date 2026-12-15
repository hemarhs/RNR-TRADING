import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

/**
 * Signed role cookie set at login. Server actions read it to know who is really asking,
 * instead of trusting the role the browser sends (staff could change that in the browser).
 */
const COOKIE = "rnr_role";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days, like the remembered login

export type Role = "admin" | "staff";

function secret(): string {
  // SESSION_SECRET is best; otherwise a server-only value built from the env passcodes.
  return (
    process.env.SESSION_SECRET ||
    `rnr:${process.env.ADMIN_PASSCODE || "admin123"}:${process.env.STAFF_PASSCODE || process.env.NEXT_PUBLIC_STAFF_PASSCODE || "staff123"}:${process.env.NEXT_PUBLIC_SUPABASE_URL || ""}`
  );
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("hex");

export async function setRoleCookie(role: Role): Promise<void> {
  const exp = Date.now() + MAX_AGE * 1000;
  const payload = `${role}.${exp}`;
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearRoleCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}

/** The role proven by the signed cookie, or null when there is none / it was tampered with / it expired. */
export async function currentRole(): Promise<Role | null> {
  const store = await cookies();
  const raw = store.get(COOKIE)?.value || "";
  const [role, exp, sig] = raw.split(".");
  if (!role || !exp || !sig) return null;
  const expected = sign(`${role}.${exp}`);
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (!(Number(exp) > Date.now())) return null;
  return role === "admin" || role === "staff" ? role : null;
}
