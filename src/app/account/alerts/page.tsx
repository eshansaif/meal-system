import { getSessionOrRedirect } from "@/lib/serverSession";
import AlertsClient from "./AlertsClient";

// Employees only: their own meal alarm settings.
export default async function Page() {
  const session = await getSessionOrRedirect(["EMPLOYEE"]);
  return <AlertsClient session={session} />;
}
