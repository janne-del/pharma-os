import type { AuthUser } from "../auth";
import { AppError } from "../errors";

/** Prevents privilege escalation: non-owners can only hand out permissions they hold themselves. */
export function assertCanGrant(actor: AuthUser, perms: string[]) {
  if (actor.roleKey === "owner") return;
  const mine = new Set(actor.permissions);
  const extra = perms.filter((p) => !mine.has(p));
  if (extra.length) throw new AppError("cannot_grant_unheld", 403, { permissions: extra.slice(0, 10) });
}
