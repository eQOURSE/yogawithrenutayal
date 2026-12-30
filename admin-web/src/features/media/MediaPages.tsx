/* eslint-disable react-refresh/only-export-components */
import { useEffect, useMemo, useState } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { formatIst } from "@/core/clock";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { MarkdownPreview } from "@/shared/ui/MarkdownPreview";
import { useToast } from "@/shared/ui/toastContext";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "@/shared/ui/Primitives";
import uiStyles from "@/shared/ui/ui.module.css";
import {
  createMedia,
  createTaxonomy,
  deleteMedia,
  getMedia,
  listMedia,
  listTaxonomy,
  mediaKeys,
  setTaxonomyStatus,
  updateMedia,
  updateTaxonomy,
  type MediaDetail,
  type MediaFilters,
  type TaxonomyKind,
  type TaxonomyRecord,
} from "./api";

export const MEDIA_STATUS_LABELS = {
  awaiting_upload: "Waiting for upload",
  uploading: "Uploading",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
} as const;
export function formatMediaDuration(seconds?: number) {
  if (seconds === undefined || seconds === null) return "—";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${Math.floor(total / 60)}:${s}`;
}
function errorOf(error: unknown) {
  return error instanceof SafeApiError ? error : null;
}
function kindLabel(kind: TaxonomyKind) {
  return kind === "category" ? "Category" : "Difficulty level";
}

export function TaxonomyPage({
  api,
  kind,
}: {
  readonly api: ApiClient;
  readonly kind: TaxonomyKind;
}) {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [editing, setEditing] = useState<TaxonomyRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [order, setOrder] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [mutationPending, setMutationPending] = useState(false);
  const [confirm, setConfirm] = useState<TaxonomyRecord | null>(null);
  const query = useQuery({
    queryKey: mediaKeys.taxonomy(kind),
    queryFn: () => listTaxonomy(api, kind),
  });
  const label = kindLabel(kind);
  const max = kind === "category" ? 60 : 40;
  function open(record?: TaxonomyRecord) {
    setEditing(record ?? null);
    setFormOpen(true);
    setName(record?.name ?? "");
    setOrder(String(record?.order ?? 0));
    setError(null);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const n = name.trim();
    const o = Number(order);
    if (n.length < 2 || n.length > max) {
      setError(`${label} name must be between 2 and ${max} characters.`);
      return;
    }
    if (!Number.isInteger(o) || o < 0) {
      setError("Display order must be a non-negative integer.");
      return;
    }
    setMutationPending(true);
    try {
      if (editing) {
        await updateTaxonomy(api, kind, editing.id, { name: n, order: o });
      } else {
        await createTaxonomy(api, kind, { name: n, order: o });
      }
    } catch (cause) {
      setError(
        errorOf(cause)?.userMessage ?? "Something went wrong. Try again.",
      );
      return;
    } finally {
      setMutationPending(false);
    }
    setEditing(null);
    setFormOpen(false);
    setName("");
    setOrder("0");
    pushToast(`${label} saved.`);
    await qc.invalidateQueries({ queryKey: mediaKeys.taxonomy(kind) });
  }
  async function toggle() {
    if (!confirm) return;
    setMutationPending(true);
    try {
      await setTaxonomyStatus(
        api,
        kind,
        confirm.id,
        confirm.status === "active" ? "inactive" : "active",
      );
    } catch (cause) {
      setError(
        errorOf(cause)?.userMessage ?? "Something went wrong. Try again.",
      );
    } finally {
      setMutationPending(false);
    }
    setConfirm(null);
    await qc.invalidateQueries({ queryKey: mediaKeys.taxonomy(kind) });
  }
  const records = [...(query.data ?? [])].sort((a, b) => a.order - b.order);
  return (
    <div>
      <PageHeader
        title={kind === "category" ? "Video Categories" : "Difficulty Levels"}
        subtitle="Manage reusable video picker values."
        actions={
          <Button onClick={() => open()} variant="primary">
            New {label}
          </Button>
        }
      />
      {query.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : query.error ? (
        <ErrorState
          message={errorOf(query.error)?.userMessage ?? "Something went wrong."}
          onRetry={() => void query.refetch()}
        />
      ) : records.length === 0 ? (
        <EmptyState
          title={`No ${label.toLowerCase()} values yet`}
          description={`Create a ${label.toLowerCase()} to use in videos.`}
        />
      ) : (
        <div className={uiStyles.tableWrap}>
          <table className={uiStyles.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Display order</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.order}</td>
                  <td>
                    <StatusBadge
                      tone={r.status === "active" ? "mint" : "neutral"}
                    >
                      {r.status === "active" ? "Active" : "Inactive"}
                    </StatusBadge>
                  </td>
                  <td>
                    <Button compact variant="secondary" onClick={() => open(r)}>
                      Edit
                    </Button>{" "}
                    <Button
                      compact
                      variant="secondary"
                      onClick={() => setConfirm(r)}
                    >
                      {r.status === "active" ? "Deactivate" : "Reactivate"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {formOpen ? (
        <Card>
          <h2>{editing ? `Edit ${label}` : `New ${label}`}</h2>
          <form noValidate onSubmit={(e) => void save(e)}>
            <TextField
              label={`${label} name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={error ?? undefined}
            />
            <TextField
              label="Display order"
              type="number"
              min={0}
              step={1}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            />
            <Button type="submit" variant="primary" loading={mutationPending}>
              Save {label}
            </Button>
          </form>
        </Card>
      ) : null}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={`${confirm?.status === "active" ? "Deactivate" : "Reactivate"} ${label.toLowerCase()}?`}
        description={
          confirm?.status === "active"
            ? "It's hidden from the pickers. Videos that already use it keep it."
            : "It will be available in the pickers again."
        }
        confirmLabel={
          confirm?.status === "active" ? "Deactivate" : "Reactivate"
        }
        onCancel={() => setConfirm(null)}
        onConfirm={() => void toggle()}
        loading={mutationPending}
      />
    </div>
  );
}

export function MediaVideosPage({ api }: { readonly api: ApiClient }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [filterError, setFilterError] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(params.get("categoryId") ?? "");
  const [difficultyId, setDifficultyId] = useState(
    params.get("difficultyId") ?? "",
  );
  const [processingStatus, setProcessingStatus] = useState(
    params.get("processingStatus") ?? "",
  );
  const [includeDeleted, setIncludeDeleted] = useState(
    params.get("includeDeleted") === "true",
  );
  const categories = useQuery({
    queryKey: mediaKeys.taxonomy("category"),
    queryFn: () => listTaxonomy(api, "category"),
  });
  const difficulties = useQuery({
    queryKey: mediaKeys.taxonomy("difficulty"),
    queryFn: () => listTaxonomy(api, "difficulty"),
  });
  const filters: MediaFilters = useMemo(
    () => ({
      q: params.get("q") || undefined,
      categoryId: params.get("categoryId") || undefined,
      difficultyId: params.get("difficultyId") || undefined,
      processingStatus: params.get("processingStatus") || undefined,
      includeDeleted:
        params.get("includeDeleted") === "true" ? true : undefined,
      limit: 25,
    }),
    [params],
  );
  const query = useInfiniteQuery({
    queryKey: mediaKeys.list(filters),
    queryFn: ({ pageParam }) =>
      listMedia(api, { ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  function applySearch() {
    const trimmedQ = q.trim();
    if (trimmedQ && (trimmedQ.length < 2 || trimmedQ.length > 100)) {
      setFilterError("Search must be between 2 and 100 characters.");
      return;
    }
    setFilterError(null);
    const next = new URLSearchParams(params);
    if (trimmedQ) next.set("q", trimmedQ);
    else next.delete("q");
    if (categoryId) next.set("categoryId", categoryId);
    else next.delete("categoryId");
    if (difficultyId) next.set("difficultyId", difficultyId);
    else next.delete("difficultyId");
    if (processingStatus) next.set("processingStatus", processingStatus);
    else next.delete("processingStatus");
    if (includeDeleted) next.set("includeDeleted", "true");
    else next.delete("includeDeleted");
    setParams(next);
  }
  return (
    <div>
      <PageHeader
        title="Video Library"
        subtitle="Video details, categories and difficulty. Upload arrives in a later release."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              navigate("/media/videos/new");
            }}
          >
            Add video
          </Button>
        }
      />
      <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
        <TextField
          label="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className={uiStyles.select}
        >
          <option value="">All categories</option>
          {(categories.data ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by difficulty"
          value={difficultyId}
          onChange={(e) => setDifficultyId(e.target.value)}
          className={uiStyles.select}
        >
          <option value="">All difficulty levels</option>
          {(difficulties.data ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by processing status"
          value={processingStatus}
          onChange={(e) => setProcessingStatus(e.target.value)}
          className={uiStyles.select}
        >
          <option value="">All processing statuses</option>
          {Object.entries(MEDIA_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={applySearch}>
          Apply filters
        </Button>
        <label>
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => {
              setIncludeDeleted(e.target.checked);
            }}
          />{" "}
          Include deleted
        </label>
      </div>
      {filterError ? <div role="alert">{filterError}</div> : null}
      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.error ? (
        <ErrorState
          message={errorOf(query.error)?.userMessage ?? "Something went wrong."}
          onRetry={() => void query.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No videos found"
          description="Try another filter or add a video."
        />
      ) : (
        <div className={uiStyles.tableWrap}>
          <table className={uiStyles.table}>
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Difficulty</th>
                <th>Instructor</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Created (IST)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/media/videos/${item.id}`}>{item.title}</Link>
                    {item.deletedAt ? (
                      <StatusBadge tone="error">Deleted</StatusBadge>
                    ) : null}
                  </td>
                  <td>{item.category.name}</td>
                  <td>{item.difficulty.name}</td>
                  <td>{item.instructorName}</td>
                  <td>{MEDIA_STATUS_LABELS[item.processingStatus]}</td>
                  <td>{formatMediaDuration(item.durationSeconds)}</td>
                  <td>{formatIst(item.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {query.hasNextPage ? (
            <Button
              onClick={() => void query.fetchNextPage()}
              variant="secondary"
            >
              Load more
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function useTaxonomies(api: ApiClient) {
  const categories = useQuery({
    queryKey: mediaKeys.taxonomy("category"),
    queryFn: () => listTaxonomy(api, "category"),
  });
  const difficulties = useQuery({
    queryKey: mediaKeys.taxonomy("difficulty"),
    queryFn: () => listTaxonomy(api, "difficulty"),
  });
  return {
    categories: categories.data ?? [],
    difficulties: difficulties.data ?? [],
    loading: categories.isLoading || difficulties.isLoading,
  };
}
function initialValues(record?: MediaDetail) {
  return {
    title: record?.title ?? "",
    description: record?.description ?? "",
    categoryId: record?.category.id ?? "",
    difficultyId: record?.difficulty.id ?? "",
    instructorName: record?.instructorName ?? "",
  };
}
export function MediaEditorPage({ api }: { readonly api: ApiClient }) {
  const id = useParams().id;
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const tax = useTaxonomies(api);
  const detail = useQuery({
    queryKey: mediaKeys.detail(id ?? "new"),
    queryFn: () => getMedia(api, id!),
    enabled: Boolean(id),
  });
  const [values, setValues] = useState(() => initialValues(detail.data));
  const [error, setError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [difficultyError, setDifficultyError] = useState<string | null>(null);
  const [mutationPending, setMutationPending] = useState(false);
  // The query result is the external source of truth for the initial form state.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (detail.data) setValues(initialValues(detail.data));
  }, [detail.data]);
  if (detail.isLoading || tax.loading) return <LoadingSkeleton rows={5} />;
  if (detail.error)
    return (
      <ErrorState
        message={errorOf(detail.error)?.userMessage ?? "Something went wrong."}
      />
    );
  const record = detail.data;
  if (record?.deletedAt) return <MediaDetailPage api={api} />;
  const activeCategories = tax.categories.filter(
    (x) => x.status === "active" || x.id === record?.category.id,
  );
  const activeDifficulties = tax.difficulties.filter(
    (x) => x.status === "active" || x.id === record?.difficulty.id,
  );
  const set = (key: keyof typeof values, value: string) =>
    setValues((old) => ({ ...old, [key]: value }));
  const original = initialValues(record);
  const changed = Object.keys(values).some(
    (key) =>
      values[key as keyof typeof values] !==
      original[key as keyof typeof original],
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setCategoryError(null);
    setDifficultyError(null);
    if (!values.categoryId) setCategoryError("Select a category.");
    if (!values.difficultyId) setDifficultyError("Select a difficulty level.");
    if (!values.categoryId || !values.difficultyId) return;
    if (values.title.trim().length < 3 || values.title.trim().length > 150) {
      setError("Title must be between 3 and 150 characters.");
      return;
    }
    if (values.description.length > 5000) {
      setError("Description must be 5000 characters or fewer.");
      return;
    }
    if (
      values.instructorName.trim().length < 2 ||
      values.instructorName.trim().length > 100
    ) {
      setError("Instructor name must be between 2 and 100 characters.");
      return;
    }
    const body = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => value !== original[key as keyof typeof original],
      ),
    );
    if (Object.keys(body).length === 0) return;
    setMutationPending(true);
    try {
      const result = id
        ? await updateMedia(api, id, body)
        : await createMedia(api, values);
      pushToast("Video saved.");
      navigate(`/media/videos/${result.id}`);
    } catch (cause) {
      const apiError = errorOf(cause);
      if (apiError?.code === "CATEGORY_NOT_FOUND") {
        setCategoryError(apiError.userMessage);
      } else if (apiError?.code === "DIFFICULTY_NOT_FOUND") {
        setDifficultyError(apiError.userMessage);
      } else {
        setError(apiError?.userMessage ?? "Something went wrong. Try again.");
      }
    } finally {
      setMutationPending(false);
    }
  }
  return (
    <div>
      <PageHeader title={id ? "Edit video" : "New video"} />
      <form onSubmit={(e) => void save(e)}>
        <Card>
          <TextField
            label="Title"
            value={values.title}
            onChange={(e) => set("title", e.target.value)}
            error={error ?? undefined}
          />
          <TextAreaField
            label="Description"
            value={values.description}
            onChange={(e) => set("description", e.target.value)}
          />
          <MarkdownPreview markdown={values.description} />
          <SelectField
            label="Category"
            value={values.categoryId}
            error={categoryError ?? undefined}
            onChange={(e) => set("categoryId", e.target.value)}
          >
            <option value="">Select a category</option>
            {activeCategories.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.status === "inactive" ? " (inactive)" : ""}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Difficulty"
            value={values.difficultyId}
            error={difficultyError ?? undefined}
            onChange={(e) => set("difficultyId", e.target.value)}
          >
            <option value="">Select a difficulty level</option>
            {activeDifficulties.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.status === "inactive" ? " (inactive)" : ""}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Instructor"
            value={values.instructorName}
            onChange={(e) => set("instructorName", e.target.value)}
          />
          <Button
            type="submit"
            variant="primary"
            loading={mutationPending}
            disabled={Boolean(id) && !changed}
          >
            Save
          </Button>
        </Card>
      </form>
    </div>
  );
}

export function MediaDetailPage({ api }: { readonly api: ApiClient }) {
  const id = useParams().id!;
  const navigate = useNavigate();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();
  const query = useQuery({
    queryKey: mediaKeys.detail(id),
    queryFn: () => getMedia(api, id),
  });
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (query.isLoading) return <LoadingSkeleton rows={5} />;
  if (query.error)
    return (
      <ErrorState
        message={errorOf(query.error)?.userMessage ?? "Something went wrong."}
      />
    );
  const video = query.data!;
  function formatPremiereDates(details: unknown) {
    const days = (details as { days?: unknown } | undefined)?.days;
    if (!Array.isArray(days)) return null;
    const formatted = days
      .filter((day): day is string => typeof day === "string")
      .map((day) => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
        const instant = match
          ? new Date(
              Date.UTC(
                Number(match[1]),
                Number(match[2]) - 1,
                Number(match[3]),
              ),
            )
          : day;
        const formatted = formatIst(instant).split(",")[0];
        if (formatted !== "Invalid date") return formatted;
        if (match) {
          const month = [
            "Jan",
            "Feb",
            "Mar",
            "Apr",
            "May",
            "Jun",
            "Jul",
            "Aug",
            "Sep",
            "Oct",
            "Nov",
            "Dec",
          ][Number(match[2]) - 1];
          return `${match[3]} ${month} ${match[1]}`;
        }
        return formatted;
      })
      .join(", ");
    return formatted || null;
  }
  async function remove() {
    const result = await run((token) => deleteMedia(api, id, token));
    if (result.status === "error") {
      const dates =
        result.error.code === "MEDIA_IN_USE"
          ? formatPremiereDates(result.error.details)
          : null;
      setError(
        dates
          ? `This video is used by upcoming premieres (including: ${dates}).`
          : result.error.userMessage,
      );
      return;
    }
    if (result.status === "success") {
      pushToast("Video deleted.");
      setConfirm(false);
      await query.refetch();
    }
  }
  return (
    <div>
      <PageHeader
        title={video.title}
        actions={
          !video.deletedAt ? (
            <>
              <Button
                variant="secondary"
                onClick={() => navigate(`/media/videos/${id}/edit`)}
              >
                Edit
              </Button>
              <Button variant="destructive" onClick={() => setConfirm(true)}>
                Delete
              </Button>
            </>
          ) : undefined
        }
      />
      {video.deletedAt ? (
        <div role="alert">
          Deleted on {formatIst(video.deletedAt)}. Its history is kept.
        </div>
      ) : null}
      {error ? <div role="alert">{error}</div> : null}
      <Card>
        <p>Category: {video.category.name}</p>
        <p>Difficulty: {video.difficulty.name}</p>
        <p>Instructor: {video.instructorName}</p>
        <p>Status: {MEDIA_STATUS_LABELS[video.processingStatus]}</p>
        <p>Duration: {formatMediaDuration(video.durationSeconds)}</p>
        <p>Added (IST): {formatIst(video.createdAt)}</p>
        <p>Updated (IST): {formatIst(video.updatedAt)}</p>
        <MarkdownPreview markdown={video.description} />
      </Card>
      <ConfirmDialog
        open={confirm}
        title="Delete this video permanently?"
        description="Past premieres, attendance and reports keep its details."
        confirmLabel="Delete"
        destructive
        loading={isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
