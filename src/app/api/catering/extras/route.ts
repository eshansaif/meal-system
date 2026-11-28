import { ok, withRoute, requireRole } from "@/lib/api";
import { mealExtraSchema } from "@/lib/validation";
import { addMealExtra } from "@/lib/catering";
import { cleanText } from "@/lib/expenses";
import { writeAudit } from "@/lib/audit";

/** POST — HR adds extra meals (guests, interviews, meetings). They are not charged to any employee. */
export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = mealExtraSchema.parse(await req.json());
  const created = await addMealExtra({
    mealTypeId: body.mealTypeId,
    date: body.date,
    quantity: body.quantity,
    purpose: body.purpose,
    note: cleanText(body.note),
    userId: user.id
  });
  await writeAudit({ userId: user.id, action: "MEAL_EXTRA_ADD", entity: "MealExtra", entityId: created.id, newValue: created });
  return ok(created, `${created.quantity} extra meal(s) added`, 201);
});
