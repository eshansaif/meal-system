import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { expenseCategoryUpdateSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { cleanText } from "@/lib/expenses";

/** PATCH — rename, re-describe, or (de)activate a category. Categories are never deleted, so old expenses keep their head. */
export const PATCH = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = expenseCategoryUpdateSchema.parse(await req.json());

  const before = await prisma.expenseCategory.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Category not found", "NOT_FOUND", 404);

  if (body.name && body.name.toLowerCase() !== before.name.toLowerCase()) {
    const duplicate = await prisma.expenseCategory.findFirst({
      where: { name: { equals: body.name, mode: "insensitive" as const }, NOT: { id: params.id } }
    });
    if (duplicate) throw new ApiError("A category with this name already exists", "DUPLICATE_CATEGORY", 409);
  }

  const data: any = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.description !== undefined) data.description = cleanText(body.description);
  if (body.isActive !== undefined) data.isActive = body.isActive;

  const updated = await prisma.expenseCategory.update({ where: { id: params.id }, data });
  await writeAudit({
    userId: user.id,
    action: body.isActive === false ? "EXPENSE_CATEGORY_DEACTIVATE" : body.isActive === true ? "EXPENSE_CATEGORY_ACTIVATE" : "EXPENSE_CATEGORY_UPDATE",
    entity: "ExpenseCategory",
    entityId: params.id,
    previousValue: before,
    newValue: updated
  });
  return ok(updated, "Category updated");
});
