"use client";
import { DatabaseBackup } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi, useAction } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, DataTable, StatusBadge, Alert, Badge, useToast } from "@/components/ui";

type B = { config: { enabled: boolean; cron: string; retentionDays: number }; directory: string; rows: { id: string; fileName: string; sizeBytes: string | null; checksum: string | null; status: string; trigger: string; error: string | null; startedAt: string; finishedAt: string | null; fileExists: boolean }[] };

export function BackupsTab() {
  const { t, dateTime, num, can, errorText } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useApi<B>("/api/backups");
  const { busy, run } = useAction();
  const backup = () => run(async () => {
    try { const r = await api<{ status: string; error: string | null }>("/api/backups", { body: {} }); if (r.status === "SUCCESS") toast.success(t("backups.done")); else toast.error(`${t("backups.failed")}: ${r.error ?? ""}`); reload(); } catch (e) { toast.error(errorText(e)); }
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={t("settings.tab_backups")} subtitle={data ? t("backups.config", { cron: data.config.cron, days: data.config.retentionDays }) : ""} actions={can("backups.create") && <Button icon={<DatabaseBackup className="h-4 w-4" />} loading={busy} onClick={backup}>{t("backups.run_now")}</Button>} />
        <CardBody className="space-y-3">
          <Alert tone="blue">{t("backups.schedule_note")}</Alert>
          {data && <p className="text-xs text-ink-500">{t("backups.directory")}: <span className="font-mono" dir="ltr">{data.directory}</span></p>}
        </CardBody>
        <DataTable loading={loading} rows={data?.rows} empty={<p className="p-6 text-center text-sm text-ink-500">{t("backups.none")}</p>} columns={[
          { key: "d", header: t("col.date"), render: (r) => dateTime(r.startedAt) },
          { key: "f", header: t("backups.file"), render: (r) => <span className="font-mono text-xs" dir="ltr">{r.fileName}</span> },
          { key: "s", header: t("backups.size"), align: "end", render: (r) => (r.sizeBytes ? `${num(Number(r.sizeBytes) / 1024, 1)} KB` : "—") },
          { key: "tr", header: t("backups.trigger"), render: (r) => t(`backups.trigger_${r.trigger}`) },
          { key: "st", header: t("col.status"), render: (r) => <span className="flex gap-1"><StatusBadge status={r.status} />{r.status === "SUCCESS" && !r.fileExists && <Badge tone="red">{t("backups.file_missing")}</Badge>}</span> },
          { key: "c", header: "SHA-256", render: (r) => <span className="font-mono text-[10px] text-ink-400" dir="ltr">{r.checksum?.slice(0, 16) ?? r.error?.slice(0, 60) ?? ""}</span> },
        ]} />
      </Card>
      <Card>
        <CardHeader title={t("backups.recovery_title")} />
        <CardBody className="space-y-2 text-sm text-ink-700">
          <p>{t("backups.recovery_1")}</p>
          <pre className="overflow-x-auto rounded-lg bg-ink-900 p-3 text-xs text-ink-50" dir="ltr">{`# 1. stop the application\n# 2. restore into an EMPTY database\ncreatedb pharma_os_restore\npg_restore --no-owner --dbname=pharma_os_restore backups/<file>.dump\n# 3. verify, then point DATABASE_URL at the restored DB and start the app`}</pre>
          <p>{t("backups.recovery_2")}</p>
        </CardBody>
      </Card>
    </div>
  );
}
