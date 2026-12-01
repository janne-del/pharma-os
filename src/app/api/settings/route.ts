import { api } from "@/server/http";
import { getSettings } from "@/server/settings";
import { channelStatus } from "@/server/services/channels";

export const GET = api({ perm: "settings.view" }, async () => ({ settings: await getSettings(), channels: channelStatus() }));
