import { getSessionOrRedirect } from "@/lib/serverSession";
import ExpensesClient from "./ExpensesClient";

// HR / Admin and Super Admin only — employees never see the cost-management module.
export default async function Page() {
  const session = await getSessionOrRedirect(["SUPER_ADMIN", "HR_ADMIN"]);
  return <ExpensesClient session={session} />;
}
