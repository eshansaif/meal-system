import { getSessionOrRedirect } from "@/lib/serverSession";
import UsersClient from "./UsersClient";

// Super Admin only: this is where HR, catering-vendor and other staff logins are created and reset.
export default async function Page() {
  const session = await getSessionOrRedirect(["SUPER_ADMIN"]);
  return <UsersClient session={session} />;
}
