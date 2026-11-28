import { getSessionOrRedirect } from "@/lib/serverSession";
import CateringClient from "./CateringClient";

// HR / Admin and Super Admin only.
export default async function Page() {
  const session = await getSessionOrRedirect(["SUPER_ADMIN", "HR_ADMIN"]);
  return <CateringClient session={session} />;
}
