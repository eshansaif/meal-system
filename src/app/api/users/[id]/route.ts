import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { userUpdateSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";

/**
 * PATCH — rename an account, or activate / deactivate it (Super Admin only).
 * Employee logins follow their Employee record (use the Employees page); you
 * cannot deactivate yourself or the last active Super Admin.
 */
export const PATCH = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const actor = await requireRole("SUPER_ADMIN");
  const body = userUpdateSchema.parse(await req.json());

  const before = await prisma.user.findUnique({ where: { id: params.id }, include: { employee: { select: { id: true } } } });
  if (!before) throw new ApiError("Account not found", "NOT_FOUND", 404);

  if (body.isActive !== undefined && body.isActive !== before.isActive) {
    if (before.employee) throw new ApiError("Employee logins are activated / deactivated from the Employees page", "USE_EMPLOYEES_PAGE", 409);
    if (before.id === actor.id) throw new ApiError("You cannot deactivate your own account", "CANNOT_DEACTIVATE_SELF", 409);
    if (body.isActive === false && before.role === "SUPER_ADMIN") {
      const others = await prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true, NOT: { id: before.id } } });
      if (others === 0) throw new ApiError("This is the last active Super Admin — it cannot be deactivated", "LAST_SUPER_ADMIN", 409);
    }
  }

  const data: any = {};
  if (body.isActive !== undefined) data.isActive = body.isActive;
  if (body.name !== undefined) data.name = body.name;
  if (Object.keys(data).length === 0) return ok({ id: before.id }, "Nothing to change");

  const updated = await prisma.user.update({ where: { id: params.id }, data, select: { id: true, email: true, name: true, role: true, isActive: true } });
  await writeAudit({
    userId: actor.id,
    action: body.isActive === false ? "USER_DEACTIVATE" : body.isActive === true ? "USER_ACTIVATE" : "USER_UPDATE",
    entity: "User",
    entityId: params.id,
    previousValue: { email: before.email, name: before.name, role: before.role, isActive: before.isActive },
    newValue: updated
  });
  return ok(updated, "Account updated");
});
