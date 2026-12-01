import { prisma } from "@/lib/db";
import { AppError } from "../errors";
import { verifyPassword, loadAuthUser, type AuthUser } from "../auth";
import { hasPerm } from "@/lib/permissions";

export type ApproverCreds = { username: string; password: string } | null | undefined;

/**
 * Supervisor override: verifies a *different* user's credentials and permission.
 * Used for discounts above limit, returns needing approval, cash withdrawals, etc.
 */
export async function verifyApprover(
  creds: ApproverCreds,
  permission: string,
  requester: AuthUser,
  extra?: (approver: AuthUser) => boolean,
): Promise<AuthUser> {
  if (!creds?.username || !creds?.password) throw new AppError("approval_required", 403, { perm: permission });
  const u = await prisma.user.findUnique({ where: { username: creds.username.trim().toLowerCase() } });
  if (!u || u.status !== "ACTIVE" || !(await verifyPassword(creds.password, u.passwordHash))) {
    throw new AppError("approval_invalid", 403);
  }
  if (u.id === requester.id) throw new AppError("approval_self", 403);
  const approver = await loadAuthUser(u.id);
  if (!approver || !hasPerm(approver.permissions, permission) || (extra && !extra(approver))) {
    throw new AppError("approval_insufficient", 403, { perm: permission });
  }
  return approver;
}

/** Four-eyes rule for workflow approvals: approver must differ from creator unless owner. */
export function assertNotSelfApproval(user: AuthUser, creatorId: string) {
  if (user.id === creatorId && user.roleKey !== "owner") throw new AppError("approval_self", 403);
}
