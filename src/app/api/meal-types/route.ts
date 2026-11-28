import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole } from "@/lib/api";
import { getApplicablePrice } from "@/lib/pricing";
import { todayInOrgTz } from "@/lib/dates";
import { ensureMealTypes } from "@/lib/mealPrograms";

/**
 * GET /api/meal-types[?onlyEnabled=true]
 *  - HR / Super Admin: every meal type (or only enabled ones), with the current employee price AND company cost.
 *  - Employee: only enabled meals that take individual responses; no company cost.
 *  - Catering: only enabled meals the caterer supplies; no prices.
 */
export const GET = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN", "EMPLOYEE", "CATERING");
  const { searchParams } = new URL(req.url);
  const isStaff = user.role === "SUPER_ADMIN" || user.role === "HR_ADMIN";
  const onlyEnabled = searchParams.get("onlyEnabled") === "true" || !isStaff;

  // Older databases pre-date some meal types (e.g. Nasta) — create any that are missing (idempotent).
  if (isStaff) await ensureMealTypes();

  const mealTypes = await prisma.mealType.findMany({
    where: {
      ...(onlyEnabled ? { isEnabled: true } : {}),
      ...(user.role === "EMPLOYEE" ? { trackingMode: "PER_EMPLOYEE" } : {}),
      ...(user.role === "CATERING" ? { supplyMode: "CATERER" } : {})
    },
    orderBy: { name: "asc" }
  });

  const withPrice = await Promise.all(
    mealTypes.map(async (mt) => {
      let price: any = null;
      try {
        price = await getApplicablePrice(mt.id, todayInOrgTz());
      } catch {
        // No price configured yet (normal for free meals) — leave null.
      }
      return {
        ...mt,
        currentUnitPrice: user.role === "CATERING" || !price ? null : price.unitPrice,
        currentUnitCost: isStaff && price ? price.unitCost ?? null : null
      };
    })
  );

  return ok(withPrice);
});
