import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { expenseCategorySchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { cleanText } from "@/lib/expenses";

/** GET /api/expense-categories?includeInactive=true — the expense "heads" HR can book costs against. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const includeInactive = searchParams.get("includeInactive") === "true";
  const categories = await prisma.expenseCategory.findMany({
    where: includeInactive ? {} : { isActive: true },
    include: { _count: { select: { expenses: true } } },
    orderBy: { name: "asc" }
  });
  return ok(categories);
});

export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = expenseCategorySchema.parse(await req.json());

  const duplicate = await prisma.expenseCategory.findFirst({
    where: { name: { equals: body.name, mode: "insensitive" as const } }
  });
  if (duplicate) throw new ApiError("A category with this name already exists", "DUPLICATE_CATEGORY", 409);

  const created = await prisma.expenseCategory.create({
    data: { name: body.name, description: cleanText(body.description) }
  });
  await writeAudit({
    userId: user.id,
    action: "EXPENSE_CATEGORY_CREATE",
    entity: "ExpenseCategory",
    entityId: created.id,
    newValue: created
  });
  return ok(created, "Category created", 201);
});
