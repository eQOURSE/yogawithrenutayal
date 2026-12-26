import { formatIst } from "@/core/clock";
import type { AuditEventItem } from "./api";
import { Button, Card, Drawer, StatusBadge } from "@/shared/ui/Primitives";
import uiStyles from "@/shared/ui/ui.module.css";

export function AuditDetailDrawer({
  event,
  onClose,
}: {
  readonly event: AuditEventItem | null;
  readonly onClose: () => void;
}) {
  return (
    <Drawer
      open={Boolean(event)}
      title="Audit Event Detail"
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {event && (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <StatusBadge tone="mint">{event.id}</StatusBadge>
            <StatusBadge tone="neutral">
              Read-only · Seq #{event.seq}
            </StatusBadge>
          </div>

          <Card variant="surface">
            <dl
              style={{
                margin: 0,
                display: "grid",
                gridTemplateColumns: "130px 1fr",
                rowGap: 10,
                columnGap: 12,
                fontSize: 13,
              }}
            >
              <dt style={{ color: "var(--text-muted)" }}>Timestamp (IST)</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>
                {formatIst(event.at)}
              </dd>

              <dt style={{ color: "var(--text-muted)" }}>Actor</dt>
              <dd style={{ margin: 0 }}>
                {event.actor.type}
                {event.actor.staffId ? ` · ${event.actor.staffId}` : ""}
              </dd>

              <dt style={{ color: "var(--text-muted)" }}>Action</dt>
              <dd style={{ margin: 0 }}>
                <code>{event.action}</code>
              </dd>

              <dt style={{ color: "var(--text-muted)" }}>Target</dt>
              <dd style={{ margin: 0 }}>
                {event.target.type} · <code>{event.target.id}</code>
              </dd>
            </dl>
          </Card>

          {event.reason && (
            <div className={`${uiStyles.alertBanner} ${uiStyles.alertMint}`}>
              <div>
                <strong style={{ display: "block", marginBottom: 2 }}>
                  Recorded Reason
                </strong>
                <span>{event.reason}</span>
              </div>
            </div>
          )}

          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
              Event Metadata (Escaped Text)
            </div>
            <pre
              style={{
                margin: 0,
                padding: 14,
                borderRadius: 12,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                overflowX: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {JSON.stringify(event.metadata, null, 2)}
            </pre>
          </div>

          <Card variant="surface">
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
              Integrity Chain
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-secondary)",
                wordBreak: "break-all",
              }}
            >
              <div>
                <strong>Hash:</strong> <code>{event.hash}</code>
              </div>
              <div style={{ marginTop: 6 }}>
                <strong>Prev Hash:</strong> <code>{event.prevHash}</code>
              </div>
            </div>
          </Card>
        </>
      )}
    </Drawer>
  );
}
