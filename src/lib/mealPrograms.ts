import { prisma } from "./db";

/**
 * Meal programme defaults. A meal type is configured with three independent
 * choices (Settings → Meal types):
 *
 *   supplyMode      CATERER          ordered from the catering vendor
 *                   HR_PURCHASE      bought by HR in bulk (cost is recorded as expenses)
 *   employeeBilling CHARGED          the employee pays the unit price (e.g. half-subsidised lunch)
 *                   FREE             fully subsidised — nobody is charged
 *   trackingMode    PER_EMPLOYEE     employees respond, HR marks who was served
 *                   HEADCOUNT        quantity only, no individual responses
 *
 * Typical set-ups:
 *   Half-subsidised lunch from a caterer  CATERER      + CHARGED + PER_EMPLOYEE
 *   Fully free lunch from a caterer       CATERER      + FREE    + PER_EMPLOYEE
 *   Free nasta bought in bulk by HR       HR_PURCHASE  + FREE    + HEADCOUNT
 *   Free nasta, but tracked per person    HR_PURCHASE  + FREE    + PER_EMPLOYEE
 */

interface MealTypeDefault {
  code: "LUNCH" | "BREAKFAST" | "DINNER" | "SNACKS";
  name: string;
  isEnabled: boolean;
  cutoffTime: string;
  supplyMode: "CATERER" | "HR_PURCHASE";
  employeeBilling: "CHARGED" | "FREE";
  trackingMode: "PER_EMPLOYEE" | "HEADCOUNT";
}

const DEFAULTS: MealTypeDefault[] = [
  { code: "LUNCH", name: "Lunch", isEnabled: true, cutoffTime: "10:30", supplyMode: "CATERER", employeeBilling: "CHARGED", trackingMode: "PER_EMPLOYEE" },
  { code: "BREAKFAST", name: "Breakfast", isEnabled: false, cutoffTime: "08:00", supplyMode: "CATERER", employeeBilling: "CHARGED", trackingMode: "PER_EMPLOYEE" },
  { code: "SNACKS", name: "Nasta", isEnabled: false, cutoffTime: "10:00", supplyMode: "HR_PURCHASE", employeeBilling: "FREE", trackingMode: "HEADCOUNT" },
  { code: "DINNER", name: "Dinner", isEnabled: false, cutoffTime: "17:00", supplyMode: "CATERER", employeeBilling: "CHARGED", trackingMode: "PER_EMPLOYEE" }
];

/**
 * Makes sure every known meal type exists (older databases were created before
 * Nasta was added). Existing rows are never touched, so this is safe to call
 * any number of times; new rows start disabled except Lunch.
 */
export async function ensureMealTypes(): Promise<void> {
  await prisma.mealType.createMany({ data: DEFAULTS, skipDuplicates: true });
}
