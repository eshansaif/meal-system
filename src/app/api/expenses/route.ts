import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { expenseCreateSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { normalizeDate, settlementMonthOf } from "@/lib/dates";
import { assertNotFuture, cleanText, isValidMonth } from "@/lib/expenses";
import { Prisma } from "@prisma/client";

/**
 * GET /api/expenses?search=&categoryId=&month=&adjustment=&status=&page=&pageSize=
 *  - adjustment: PENDING | ADJUSTED (omit for both)
 *  - status: ACTIVE (default) | VOIDED | ALL
 * Also returns `filteredTotal`, the sum of every row matching the filters (not just this page).
 */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.trim();
  const categoryId = searchParams.get("categoryId") || undefined;
  const month = searchParams.get("month") || undefined;
  const adjustment = searchParams.get("adjustment") || undefined;
  const status = searchParams.get("status") || "ACTIVE";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(10, parseInt(searchParams.get("pageSize") || "25", 10)));

  if (month && !isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);

  const where: Prisma.ExpenseWhereInput = {
    ...(categoryId ? { categoryId } : {}),
    ...(month ? { expenseMonth: month } : {}),
    ...(adjustment === "PENDING" || adjustment === "ADJUSTED" ? { adjustmentStatus: adjustment } : {}),
    ...(status === "ACTIVE" || status === "VOIDED" ? { status } : {}),
    ...(search
      ? {
          OR: [
            { paidTo: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { billNo: { contains: search, mode: "insensitive" } },
            { adjustmentRef: { contains: search, mode: "insensitive" } },
            { category: { name: { contains: search, mode: "insensitive" } } }
          ]
        }
      : {})
  };

  const [total, expenses, agg] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      include: { category: { select: { id: true, name: true } } },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize
    }),
    prisma.expense.aggregate({ where, _sum: { amount: true } })
  ]);

  const filteredTotal = agg._sum.amount ? Math.round(agg._sum.amount.toNumber() * 100) / 100 : 0;
  return ok({ expenses, total, page, pageSize, totalPages: Math.ceil(total / pageSize), filteredTotal });
});

export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = expenseCreateSchema.parse(await req.json());

  const expenseDate = normalizeDate(body.expenseDate);
  assertNotFuture(expenseDate, "Expense date");

  const category = await prisma.expenseCategory.findUnique({ where: { id: body.categoryId } });
  if (!category) throw new ApiError("Category not found", "NOT_FOUND", 404);
  if (!category.isActive) throw new ApiError("This category is inactive — choose an active one", "CATEGORY_INACTIVE", 409);

  const created = await prisma.expense.create({
    data: {
      categoryId: body.categoryId,
      expenseDate,
      expenseMonth: settlementMonthOf(expenseDate),
      amount: body.amount,
      paidTo: cleanText(body.paidTo),
      description: cleanText(body.description),
      billNo: cleanText(body.billNo),
      recordedByUserId: user.id
    },
    include: { category: { select: { id: true, name: true } } }
  });

  await writeAudit({ userId: user.id, action: "EXPENSE_CREATE", entity: "Expense", entityId: created.id, newValue: created });
  return ok(created, "Expense recorded", 201);
});
