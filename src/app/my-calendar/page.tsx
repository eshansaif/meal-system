import { getSessionOrRedirect } from "@/lib/serverSession";
import MyCalendarClient from "./MyCalendarClient";

// Employees only: their own meal calendar.
export default async function Page() {
  const session = await getSessionOrRedirect(["EMPLOYEE"]);
  return <MyCalendarClient session={session} />;
}
