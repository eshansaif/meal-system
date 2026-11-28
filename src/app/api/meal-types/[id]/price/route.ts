import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { mealPriceSchema } from "@/lib/validation";
import { setMealPrice } from "@/lib/pricing";
import { writeAudit } from "@/lib/audit";

export const GET = withRoute(async (_req: Request, { params }: { params: { id: string } }) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const history = await prisma.mealPriceHistory.findMany({
    where: { mealTypeId: params.id },
    orderBy: { effectiveFrom: "desc" }
  });
  return ok(history);
});

export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN");
  const raw = await req.json();
  const body = mealPriceSchema.parse({ ...raw, mealTypeId: params.id });

  const mealType = await prisma.mealType.findUnique({ where: { id: params.id } });
  if (!mealType) throw new ApiError("Meal type not found", "NOT_FOUND", 404);

  // A FREE (fully subsidised) meal charges employees nothing; only the company cost per meal matters.
  let unitPrice: number = body.unitPrice;
  if (mealType.employeeBilling === "FREE") unitPrice = 0;
  else if (unitPrice <= 0) {
    throw new ApiError(
      "The employee price must be greater than zero. For a meal that is free for employees, set Employee billing to Free instead.",
      "INVALID_PRICE",
      422
    );
  }

  const created = await setMealPrice({
    mealTypeId: params.id,
    unitPrice,
    unitCost: body.unitCost ?? null,
    effectiveFrom: body.effectiveFrom,
    userId: user.id
  });

  await writeAudit({
    userId: user.id,
    action: "PRICE_CHANGE",
    entity: "MealPriceHistory",
    entityId: created.id,
    newValue: created
  });

  return ok(created, "Price period created", 201);
});
