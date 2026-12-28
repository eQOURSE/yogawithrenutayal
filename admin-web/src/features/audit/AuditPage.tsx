import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { formatIst, istDayRangeToUtc } from "@/core/clock";
import {
  auditKeys,
  listAuditEvents,
  type AuditEventItem,
  type AuditQueryFilters,
} from "./api";
import { AuditDetailDrawer } from "./AuditDetailDrawer";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  TextField,
} from "@/shared/ui/Primitives";
import { ActivityIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

export function AuditPage({ api }: { readonly api: ApiClient }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedEvent, setSelectedEvent] = useState<AuditEventItem | null>(
    null,
  );

  const action = searchParams.get("action") ?? "";
  const actorStaffId = searchParams.get("actorStaffId") ?? "";
  const targetType = searchParams.get("targetType") ?? "";
  const targetId = searchParams.get("targetId") ?? "";
  const fromDay = searchParams.get("fromDay") ?? "";
  const toDay = searchParams.get("toDay") ?? "";

  const [draftAction, setDraftAction] = useState(action);
  const [draftActor, setDraftActor] = useState(actorStaffId);
  const [draftTargetType, setDraftTargetType] = useState(targetType);
  const [draftTargetId, setDraftTargetId] = useState(targetId);
  const [draftFromDay, setDraftFromDay] = useState(fromDay);
  const [draftToDay, setDraftToDay] = useState(toDay);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const isInvalidRange = Boolean(fromDay && toDay && fromDay > toDay);

  let utcFrom: string | undefined;
  let utcTo: string | undefined;
  if (!isInvalidRange) {
    if (fromDay && toDay) {
      const range = istDayRangeToUtc(fromDay, toDay);
      utcFrom = range.from;
      utcTo = range.to;
    } else if (fromDay) {
      utcFrom = istDayRangeToUtc(fromDay, fromDay).from;
    } else if (toDay) {
      utcTo = istDayRangeToUtc(toDay, toDay).to;
    }
  }

  const queryFilters: AuditQueryFilters = {
    ...(action ? { action } : {}),
    ...(actorStaffId ? { actorStaffId } : {}),
    ...(targetType ? { targetType } : {}),
    ...(targetId ? { targetId } : {}),
    ...(utcFrom ? { from: utcFrom } : {}),
    ...(utcTo ? { to: utcTo } : {}),
  };

  const auditQuery = useInfiniteQuery({
    queryKey: auditKeys.list(queryFilters),
    enabled: !isInvalidRange,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listAuditEvents(api, {
        ...queryFilters,
        cursor: pageParam,
        limit: 50,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.nextCursor && lastPage.nextCursor.length > 0
        ? lastPage.nextCursor
        : undefined,
  });

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    setRangeError(null);
    if (draftFromDay && draftToDay && draftFromDay > draftToDay) {
      setRangeError("Start IST date cannot be after end IST date.");
      return;
    }
    const next = new URLSearchParams();
    if (draftAction.trim()) next.set("action", draftAction.trim());
    if (draftActor.trim()) next.set("actorStaffId", draftActor.trim());
    if (draftTargetType.trim()) next.set("targetType", draftTargetType.trim());
    if (draftTargetId.trim()) next.set("targetId", draftTargetId.trim());
    if (draftFromDay) next.set("fromDay", draftFromDay);
    if (draftToDay) next.set("toDay", draftToDay);
    setSearchParams(next);
  }

  function resetFilters() {
    setDraftAction("");
    setDraftActor("");
    setDraftTargetType("");
    setDraftTargetId("");
    setDraftFromDay("");
    setDraftToDay("");
    setRangeError(null);
    setSearchParams(new URLSearchParams());
  }

  const items = auditQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const err = auditQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Audit Log"
        subtitle="Immutable record of sensitive administrative actions. All date filters and timestamps use IST (+05:30)."
      />

      <Card variant="surface" className="">
        <form onSubmit={applyFilters}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
              gap: 12,
              alignItems: "end",
            }}
          >
            <TextField
              label="From Date (IST)"
              type="date"
              value={draftFromDay}
              onChange={(e) => setDraftFromDay(e.target.value)}
            />
            <TextField
              label="To Date (IST)"
              type="date"
              value={draftToDay}
              onChange={(e) => setDraftToDay(e.target.value)}
            />
            <TextField
              label="Action"
              value={draftAction}
              onChange={(e) => setDraftAction(e.target.value)}
              placeholder="e.g. role.updated"
            />
            <TextField
              label="Actor Staff ID"
              value={draftActor}
              onChange={(e) => setDraftActor(e.target.value)}
              placeholder="24-char hex ID"
            />
            <TextField
              label="Target Type"
              value={draftTargetType}
              onChange={(e) => setDraftTargetType(e.target.value)}
              placeholder="role, staff, faq…"
            />
            <TextField
              label="Target ID"
              value={draftTargetId}
              onChange={(e) => setDraftTargetId(e.target.value)}
              placeholder="Resource ID"
            />
          </div>

          {(rangeError || isInvalidRange) && (
            <div
              className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
              role="alert"
              style={{ marginTop: 12 }}
            >
              {rangeError ?? "Start IST date cannot be after end IST date."}
            </div>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <Button type="submit" variant="primary" compact>
              Apply Filters
            </Button>
            <Button variant="tertiary" compact onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        </form>
      </Card>

      <div style={{ marginTop: 20 }}>
        {auditQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : err ? (
          <ErrorState
            message={err.userMessage}
            requestId={err.requestId}
            onRetry={() => void auditQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No audit events found"
            description="No audit entries match the selected IST range and filters."
            icon={<ActivityIcon size={24} />}
          />
        ) : (
          <>
            <div className={uiStyles.tableWrap}>
              <table className={uiStyles.table}>
                <thead>
                  <tr>
                    <th>Timestamp (IST)</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target Resource</th>
                    <th>Seq</th>
                    <th style={{ textAlign: "right" }}>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((ev) => (
                    <tr key={ev.id}>
                      <td style={{ fontSize: 13 }}>{formatIst(ev.at)}</td>
                      <td>
                        <StatusBadge tone="neutral">
                          {ev.actor.type}
                          {ev.actor.staffId ? ` · ${ev.actor.staffId}` : ""}
                        </StatusBadge>
                      </td>
                      <td>
                        <code>{ev.action}</code>
                      </td>
                      <td style={{ fontSize: 13 }}>
                        {ev.target.type} · <code>{ev.target.id}</code>
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        #{ev.seq}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <Button
                          variant="tertiary"
                          compact
                          onClick={() => setSelectedEvent(ev)}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditQuery.hasNextPage && (
              <div
                style={{
                  marginTop: 16,
                  display: "flex",
                  justifyContent: "center",
                }}
              >
                <Button
                  variant="secondary"
                  loading={auditQuery.isFetchingNextPage}
                  onClick={() => void auditQuery.fetchNextPage()}
                >
                  Load older events
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <AuditDetailDrawer
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}
