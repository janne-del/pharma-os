import { api } from "@/server/http";
import { runAlerts } from "@/server/services/notifications";

export const POST = api({ perm: "notifications.manage" }, async () => runAlerts(true));
