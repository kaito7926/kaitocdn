import { redirect } from "next/navigation";
import { owner } from "../../auth";
import Dashboard from "./dashboard";
export const dynamic = "force-dynamic";
export default async function Page() {
  const identity = await owner();
  if (!identity) redirect("/login");
  return (
    <Dashboard
      email={identity.user.email!}
      enabled={identity.e.UPLOADS_ENABLED === "true"}
      max={identity.e.MAX_FILE_BYTES}
    />
  );
}
