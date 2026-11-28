import { getSessionOrRedirect } from "@/lib/serverSession";
import MealCostsClient from "./MealCostsClient";

export default async function Page() {
  const session = await getSessionOrRedirect(["SUPER_ADMIN", "HR_ADMIN"]);
  return <MealCostsClient session={session} />;
}
