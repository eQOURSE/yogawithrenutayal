import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import type { SessionStore } from "@/core/auth/sessionStore";
import { useSession } from "@/core/auth/sessionStore";
import { SafeApiError } from "@/core/errors/ApiError";
import { formatIst } from "@/core/clock";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { useToast } from "@/shared/ui/toastContext";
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
import uiStyles from "@/shared/ui/ui.module.css";
import { StudentActionModal, type StudentAction } from "./StudentActionModal";
import {
  STUDENT_STATUSES,
  blockStudent,
  getStudent,
  liftSuspension,
  listStudents,
  studentKeys,
  suspendStudent,
  unblockStudent,
  type StudentDetail,
  type StudentListItem,
  type StudentQuery,
  type StudentStatus,
} from "./api";

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;

function displayName(student: Pick<StudentListItem, "fullName">) {
  return student.fullName?.trim() || "Deleted account";
}

function maskedPhone(phone?: string) {
  return phone ? `••••••${phone.slice(-4)}` : "—";
}

function statusTone(status: StudentStatus) {
  return status === "active"
    ? "mint"
    : status === "blocked"
      ? "error"
      : "warning";
}

const STATUS_LABELS: Record<StudentStatus, string> = {
  active: "Active",
  suspended: "Suspended",
  blocked: "Blocked",
  pending_deletion: "Pending deletion",
  purged: "Deleted",
};

function statusLabel(status: StudentStatus) {
  return STATUS_LABELS[status];
}

export function StudentsListPage({ api }: { readonly api: ApiClient }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const initialPhone = searchParams.get("phone") ?? "";
  const initialStatus = searchParams.get("status") as StudentStatus | null;
  const [q, setQ] = useState(initialQ);
  const [phone, setPhone] = useState(initialPhone);
  const [status, setStatus] = useState<StudentStatus | "all">(
    initialStatus ?? "all",
  );
  const [filterError, setFilterError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      const trimmedQ = q.trim();
      const trimmedPhone = phone.trim();
      if (trimmedQ && (trimmedQ.length < 2 || trimmedQ.length > 50)) {
        setFilterError("Name search must be between 2 and 50 characters.");
        return;
      }
      if (trimmedPhone && !PHONE_PATTERN.test(trimmedPhone)) {
        setFilterError("Enter a valid international phone number.");
        return;
      }
      setFilterError(null);
      if (trimmedQ) next.set("q", trimmedQ);
      else next.delete("q");
      if (trimmedPhone) next.set("phone", trimmedPhone);
      else next.delete("phone");
      if (status === "all") next.delete("status");
      else next.set("status", status);
      next.delete("cursor");
      if (next.toString() !== searchParams.toString()) setSearchParams(next);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [q, phone, status, searchParams, setSearchParams]);

  const query: StudentQuery = useMemo(
    () => ({
      ...(searchParams.get("q") ? { q: searchParams.get("q")! } : {}),
      ...(searchParams.get("phone")
        ? { phone: searchParams.get("phone")! }
        : {}),
      ...(searchParams.get("status")
        ? { status: searchParams.get("status") as StudentStatus }
        : {}),
      limit: 25,
    }),
    [searchParams],
  );
  const phoneIsValid = !phone.trim() || PHONE_PATTERN.test(phone.trim());
  const qIsValid = !q.trim() || (q.trim().length >= 2 && q.trim().length <= 50);
  const studentsQuery = useInfiniteQuery({
    queryKey: studentKeys.list(query),
    enabled: phoneIsValid && qIsValid,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listStudents(api, { ...query, cursor: pageParam }),
    getNextPageParam: (page) => page.nextCursor || undefined,
  });
  const items = studentsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const err = studentsQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Students"
        subtitle="Search student accounts and manage their access status."
      />
      <Card variant="surface">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "2fr 1fr 1fr",
            gap: 12,
            alignItems: "end",
          }}
        >
          <TextField
            label="Search by name"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Starts with…"
          />
          <TextField
            label="Phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            helper="Include the country code, for example +91…"
          />
          <label className={uiStyles.fieldLabel}>
            Status
            <select
              aria-label="Filter by student status"
              className={uiStyles.select}
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as StudentStatus | "all")
              }
            >
              <option value="all">All statuses</option>
              {STUDENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filterError && (
          <div role="alert" style={{ marginTop: 12 }}>
            {filterError}
          </div>
        )}
      </Card>
      <div style={{ marginTop: 20 }}>
        {studentsQuery.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : err ? (
          <ErrorState
            message={err.userMessage}
            requestId={err.requestId}
            onRetry={() => void studentsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No students match these filters."
            description="Try changing or clearing your filters."
          />
        ) : (
          <>
            <div className={uiStyles.tableWrap}>
              <table className={uiStyles.table}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Joined (IST)</th>
                    <th>Last sign-in (IST)</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((student) => (
                    <tr key={student.id}>
                      <td>
                        <Link
                          to={`/students/${student.id}`}
                          style={{
                            color: "var(--brand-primary)",
                            fontWeight: 600,
                          }}
                        >
                          {displayName(student)}
                        </Link>
                      </td>
                      <td>{maskedPhone(student.phoneNumber)}</td>
                      <td>
                        <StatusBadge tone={statusTone(student.status)}>
                          {statusLabel(student.status)}
                        </StatusBadge>
                      </td>
                      <td>{formatIst(student.createdAt)}</td>
                      <td>
                        {student.lastSignInAt
                          ? formatIst(student.lastSignInAt)
                          : "Never"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {studentsQuery.hasNextPage && (
              <div style={{ marginTop: 16, textAlign: "center" }}>
                <Button
                  variant="secondary"
                  loading={studentsQuery.isFetchingNextPage}
                  onClick={() => void studentsQuery.fetchNextPage()}
                >
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function profileRows(student: StudentDetail) {
  return [
    ["Phone number", student.phoneNumber],
    ["Email", student.email],
    ["Date of birth", student.dateOfBirth],
    ["Gender", student.gender],
    ["Joined", student.createdAt ? formatIst(student.createdAt) : undefined],
  ].filter((row): row is [string, string] => Boolean(row[1]));
}

export function StudentDetailPage({
  api,
  session,
}: {
  readonly api: ApiClient;
  readonly session: SessionStore;
}) {
  const { id = "" } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();
  const sessionState = useSession(session);
  const [action, setAction] = useState<StudentAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const detailQuery = useQuery({
    queryKey: studentKeys.detail(id),
    queryFn: () => getStudent(api, id),
    enabled: Boolean(id),
  });
  const student = detailQuery.data;
  const err = detailQuery.error as SafeApiError | null;
  const permissions =
    sessionState.status === "signedIn" ? sessionState.permissions : [];
  const canSuspend = permissions.includes("students.suspend");
  const isSuperAdmin =
    sessionState.status === "signedIn" && sessionState.staff.isSuperAdmin;

  const actionForStatus: Record<StudentStatus, StudentAction[]> = {
    active: ["suspend", "block"],
    suspended: ["lift", "block"],
    blocked: isSuperAdmin ? ["unblock"] : [],
    pending_deletion: [],
    purged: [],
  };

  async function submitAction(reason: string, subscriptionNote?: string) {
    if (!student || !action) return;
    const result = await run((reauthToken) => {
      if (action === "suspend")
        return suspendStudent(
          api,
          student.id,
          { reason, subscriptionNote },
          reauthToken,
        );
      if (action === "lift")
        return liftSuspension(api, student.id, { reason }, reauthToken);
      if (action === "block")
        return blockStudent(api, student.id, { reason }, reauthToken);
      return unblockStudent(api, student.id, { reason }, reauthToken);
    });
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      setActionError(result.error.userMessage);
      if (result.error.code === "INVALID_STATE") await detailQuery.refetch();
      return;
    }
    setAction(null);
    setActionError(null);
    pushToast("Student status updated.");
    await queryClient.invalidateQueries({ queryKey: studentKeys.all });
  }

  return (
    <div>
      <div style={{ marginBottom: 12, fontSize: 13 }}>
        <Link to="/students" style={{ color: "var(--brand-primary)" }}>
          Students
        </Link>{" "}
        / {student ? displayName(student) : id}
      </div>
      {detailQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err ? (
        <ErrorState
          title={err.code === "NOT_FOUND" ? "Student not found" : undefined}
          message={err.userMessage}
          requestId={err.requestId}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : student ? (
        <>
          <PageHeader
            title={displayName(student)}
            subtitle={`Student ID: ${student.id}`}
            actions={
              <StatusBadge tone={statusTone(student.status)}>
                {statusLabel(student.status)}
              </StatusBadge>
            }
          />
          {student.status === "purged" ? (
            <Card>
              <p>Personal data was removed after the 30-day recovery window.</p>
              <dl>
                <dt>Status</dt>
                <dd>{statusLabel(student.status)}</dd>
                <dt>Joined</dt>
                <dd>{formatIst(student.createdAt)}</dd>
                <dt>Purged</dt>
                <dd>{student.purgedAt ? formatIst(student.purgedAt) : "—"}</dd>
              </dl>
            </Card>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 20,
                }}
              >
                <Card>
                  <h2>Profile</h2>
                  <dl>
                    {profileRows(student).map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "140px 1fr",
                          marginBottom: 10,
                        }}
                      >
                        <dt style={{ color: "var(--text-muted)" }}>{label}</dt>
                        <dd style={{ margin: 0 }}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
                <Card>
                  <h2>Status</h2>
                  <dl>
                    <dt>Reason</dt>
                    <dd>{student.statusReason ?? "—"}</dd>
                    <dt>Changed</dt>
                    <dd>
                      {student.statusChangedAt
                        ? formatIst(student.statusChangedAt)
                        : "—"}
                    </dd>
                    <dt>Changed by</dt>
                    <dd>{student.statusChangedBy ?? "—"}</dd>
                    <dt>Subscription note</dt>
                    <dd>{student.subscriptionNote ?? "—"}</dd>
                  </dl>
                  {student.status === "pending_deletion" && (
                    <p>
                      <strong>Deletion requested</strong>
                      {student.purgeAfter
                        ? ` · Purge date ${formatIst(student.purgeAfter)}`
                        : ""}
                    </p>
                  )}
                </Card>
              </div>
              {student.acceptances && (
                <Card>
                  <h2>Policy acceptances</h2>
                  <table className={uiStyles.table}>
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Version</th>
                        <th>Accepted at (IST)</th>
                        <th>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {student.acceptances.map((item) => (
                        <tr key={`${item.type}-${item.version}`}>
                          <td>{item.type}</td>
                          <td>{item.version}</td>
                          <td>{formatIst(item.acceptedAt)}</td>
                          <td>{item.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              )}
            </>
          )}
          {actionForStatus[student.status].length > 0 && canSuspend && (
            <Card>
              <h2>Account actions</h2>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {actionForStatus[student.status].map((item) => (
                  <Button
                    key={item}
                    variant={item === "block" ? "destructive" : "secondary"}
                    onClick={() => {
                      setActionError(null);
                      setAction(item);
                    }}
                  >
                    {item === "lift"
                      ? "Lift suspension"
                      : item[0].toUpperCase() + item.slice(1)}
                  </Button>
                ))}
              </div>
            </Card>
          )}
          {(student.status === "pending_deletion" ||
            student.status === "purged") && (
            <p>This account is managed by the student's deletion request.</p>
          )}
          <StudentActionModal
            key={action ?? "closed"}
            action={action}
            saving={isPending}
            serverError={actionError}
            onClose={() => setAction(null)}
            onSubmit={(reason, note) => void submitAction(reason, note)}
          />
        </>
      ) : null}
    </div>
  );
}
