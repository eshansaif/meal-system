import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { passwordResetSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

/** POST — Super Admin sets a new password for any account (the "I forgot my password" fix). The person can change it afterwards. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const actor = await requireRole("SUPER_ADMIN");
  const body = passwordResetSchema.parse(await req.json());

  const target = await prisma.user.findUnique({ where: { id: params.id }, select: { id: true, email: true } });
  if (!target) throw new ApiError("Account not found", "NOT_FOUND", 404);

  await prisma.user.update({ where: { id: params.id }, data: { passwordHash: await hashPassword(body.newPassword) } });
  // The password itself is never written to the audit log.
  await writeAudit({ userId: actor.id, action: "USER_PASSWORD_RESET", entity: "User", entityId: params.id, newValue: { email: target.email } });
  return ok(null, `Password reset for ${target.email}`);
});
