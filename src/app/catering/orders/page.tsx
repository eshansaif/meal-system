import { getSessionOrRedirect } from "@/lib/serverSession";
import VendorOrdersClient from "./VendorOrdersClient";

// The catering vendor's own portal. It only ever shows quantities, delivery status and menus.
export default async function Page() {
  const session = await getSessionOrRedirect(["CATERING"]);
  return <VendorOrdersClient session={session} />;
}
