import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { expenseUpdateSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { normalizeDate, settlementMonthOf } from "@/lib/dates";
import { assertNotFuture, cleanText } from "@/lib/expenses";

/**
 * PATCH — correct a typo in an expense. Only allowed while the expense is
 * ACTIVE and not yet adjusted with Accounts; once Accounts has cleared it,
 * the adjustment must be reverted (with a reason) before it can be changed.
 */
export const PATCH = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = expenseUpdateSchema.parse(await req.json());

  const before = await prisma.expense.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Expense not found", "NOT_FOUND", 404);
  if (before.status !== "ACTIVE") throw new ApiError("A voided expense cannot be edited", "EXPENSE_VOIDED", 409);
  if (before.adjustmentStatus === "ADJUSTED") {
    throw new ApiError(
      "This expense is already adjusted with Accounts. Revert the adjustment first if it has to be changed.",
      "EXPENSE_ADJUSTED",
      409
    );
  }

  const data: any = {};

  if (body.categoryId !== undefined && body.categoryId !== before.categoryId) {
    const category = await prisma.expenseCategory.findUnique({ where: { id: body.categoryId } });
    if (!category) throw new ApiError("Category not found", "NOT_FOUND", 404);
    if (!category.isActive) throw new ApiError("This category is inactive — choose an active one", "CATEGORY_INACTIVE", 409);
    data.categoryId = body.categoryId;
  }
  if (body.expenseDate !== undefined) {
    const expenseDate = normalizeDate(body.expenseDate);
    assertNotFuture(expenseDate, "Expense date");
    data.expenseDate = expenseDate;
    data.expenseMonth = settlementMonthOf(expenseDate);
  }
  if (body.amount !== undefined) data.amount = body.amount;
  if (body.paidTo !== undefined) data.paidTo = cleanText(body.paidTo);
  if (body.description !== undefined) data.description = cleanText(body.description);
  if (body.billNo !== undefined) data.billNo = cleanText(body.billNo);

  if (Object.keys(data).length === 0) return ok(before, "Nothing to change");

  const updated = await prisma.expense.update({
    where: { id: params.id },
    data,
    include: { category: { select: { id: true, name: true } } }
  });

  await writeAudit({
    userId: user.id,
    action: "EXPENSE_UPDATE",
    entity: "Expense",
    entityId: params.id,
    previousValue: before,
    newValue: updated
  });
  return ok(updated, "Expense updated");
});
