import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { menuSchema } from "@/lib/validation";
import { saveMenu, getMenusForHrOrCaterer } from "@/lib/catering";
import { normalizeDate, todayInOrgTz } from "@/lib/dates";
import { writeAudit } from "@/lib/audit";

/** GET /api/catering/menu?mealTypeId=&from=&to= — menus (draft and published) for HR and the caterer. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "CATERING");
  const { searchParams } = new URL(req.url);
  const mealTypeId = searchParams.get("mealTypeId");
  if (!mealTypeId) throw new ApiError("mealTypeId is required", "VALIDATION_ERROR", 422);
  const from = searchParams.get("from") ? normalizeDate(searchParams.get("from")!) : todayInOrgTz();
  const to = searchParams.get("to") ? normalizeDate(searchParams.get("to")!) : new Date(from.getTime() + 1000 * 60 * 60 * 24 * 14);
  return ok(await getMenusForHrOrCaterer(mealTypeId, from, to));
});

/**
 * PUT — save a day's menu.
 *  - Caterer: proposes / edits a DRAFT (cannot touch a menu HR has published).
 *  - HR: edits any menu and decides whether employees see it (publish: true / false).
 */
export const PUT = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN", "CATERING");
  const body = menuSchema.parse(await req.json());
  const role = user.role === "CATERING" ? "CATERER" : "HR";
  const { menu, before } = await saveMenu({ mealTypeId: body.mealTypeId, date: body.date, items: body.items, role, userId: user.id, publish: role === "HR" ? body.publish : undefined });

  const published = menu.status === "PUBLISHED";
  const wasPublished = !!before && before.status === "PUBLISHED";
  await writeAudit({
    userId: user.id,
    action: published && !wasPublished ? "MENU_PUBLISH" : !published && wasPublished ? "MENU_UNPUBLISH" : "MENU_SAVE",
    entity: "DailyMenu",
    entityId: menu.id,
    previousValue: before,
    newValue: menu
  });
  return ok(menu, published ? "Menu saved — employees can see it" : "Menu saved as a draft (employees cannot see it yet)");
});
