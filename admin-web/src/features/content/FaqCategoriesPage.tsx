import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import {
  archiveFaqCategory,
  contentKeys,
  createFaqCategory,
  listFaqCategories,
  restoreFaqCategory,
  updateFaqCategory,
  type FaqCategoryRecord,
} from "./api";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  TextField,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import { FolderIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

export function FaqCategoriesPage({ api }: { readonly api: ApiClient }) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [editing, setEditing] = useState<FaqCategoryRecord | null>(null);
  const [name, setName] = useState("");
  const [order, setOrder] = useState("1");
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    readonly cat: FaqCategoryRecord;
    readonly mode: "archive" | "restore";
  } | null>(null);

  const categoriesQuery = useQuery({
    queryKey: contentKeys.faqCategories,
    queryFn: () => listFaqCategories(api),
  });

  function startEdit(cat: FaqCategoryRecord) {
    setEditing(cat);
    setName(cat.name);
    setOrder(String(cat.order));
    setNameError(null);
    setFormError(null);
  }

  function resetForm() {
    setEditing(null);
    setName("");
    setOrder("1");
    setNameError(null);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNameError(null);
    setFormError(null);

    const trimmedName = name.trim();
    const parsedOrder = Number(order);
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      setNameError("Category name must be between 2 and 60 characters.");
      return;
    }
    if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
      setFormError("Display order must be a non-negative integer.");
      return;
    }

    const result = await run((reauthToken) =>
      editing
        ? updateFaqCategory(
            api,
            editing.id,
            { name: trimmedName, order: parsedOrder },
            reauthToken,
          )
        : createFaqCategory(
            api,
            { name: trimmedName, order: parsedOrder },
            reauthToken,
          ),
    );

    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "CATEGORY_NAME_TAKEN") {
        setNameError(result.error.userMessage);
        return;
      }
      setFormError(result.error.userMessage);
      return;
    }

    pushToast(editing ? "Category updated." : "Category created.");
    resetForm();
    await queryClient.invalidateQueries({
      queryKey: contentKeys.faqCategories,
    });
  }

  async function handleArchiveRestore() {
    if (!confirmTarget) return;
    const { cat, mode } = confirmTarget;
    const result = await run((reauthToken) =>
      mode === "archive"
        ? archiveFaqCategory(api, cat.id, reauthToken)
        : restoreFaqCategory(api, cat.id, reauthToken),
    );
    setConfirmTarget(null);
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      pushToast(result.error.userMessage, "error");
      return;
    }
    pushToast(mode === "archive" ? "Category archived." : "Category restored.");
    await queryClient.invalidateQueries({
      queryKey: contentKeys.faqCategories,
    });
  }

  const categories = [...(categoriesQuery.data ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  const err = categoriesQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="FAQ Categories"
        subtitle="Organize student help topics displayed in the mobile app."
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.4fr 1fr",
          gap: 20,
          alignItems: "start",
        }}
      >
        <div>
          {categoriesQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : err ? (
            <ErrorState
              message={err.userMessage}
              requestId={err.requestId}
              onRetry={() => void categoriesQuery.refetch()}
            />
          ) : categories.length === 0 ? (
            <EmptyState
              title="No FAQ categories yet"
              description="Create your first category on the right to begin organizing FAQs."
              icon={<FolderIcon size={24} />}
            />
          ) : (
            <div className={uiStyles.tableWrap}>
              <table className={uiStyles.table}>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Category Name</th>
                    <th>Status</th>
                    <th>Updated (IST)</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td style={{ fontWeight: 600 }}>{cat.order}</td>
                      <td style={{ fontWeight: 600 }}>{cat.name}</td>
                      <td>
                        <StatusBadge
                          tone={cat.status === "active" ? "mint" : "neutral"}
                        >
                          {cat.status === "active" ? "Active" : "Archived"}
                        </StatusBadge>
                      </td>
                      <td
                        style={{ fontSize: 13, color: "var(--text-secondary)" }}
                      >
                        {formatIst(cat.updatedAt)}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div
                          style={{
                            display: "inline-flex",
                            gap: 8,
                            justifyContent: "flex-end",
                          }}
                        >
                          <Button
                            variant="secondary"
                            compact
                            onClick={() => startEdit(cat)}
                          >
                            Edit
                          </Button>
                          {cat.status === "active" ? (
                            <Button
                              variant="destructive"
                              compact
                              onClick={() =>
                                setConfirmTarget({ cat, mode: "archive" })
                              }
                            >
                              Archive
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              compact
                              onClick={() =>
                                setConfirmTarget({ cat, mode: "restore" })
                              }
                            >
                              Restore
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Card>
          <h2 style={{ fontSize: 20, marginBottom: 14 }}>
            {editing ? `Edit Category — ${editing.name}` : "Create Category"}
          </h2>
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            {formError && (
              <div
                className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
                role="alert"
              >
                {formError}
              </div>
            )}

            <TextField
              label="Category name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={nameError ?? undefined}
              placeholder="e.g. Daily Premieres & Attendance"
            />

            <TextField
              label="Display order"
              type="number"
              min={0}
              step={1}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              helper="Non-negative integer; lower numbers appear first."
            />

            <div
              style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}
            >
              {editing && (
                <Button variant="secondary" onClick={resetForm}>
                  Clear / New
                </Button>
              )}
              <Button type="submit" variant="primary" loading={isPending}>
                {editing ? "Save Changes" : "Save Category"}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.mode === "archive"
            ? "Archive category?"
            : "Restore category?"
        }
        description={
          confirmTarget?.mode === "archive"
            ? `Archiving "${confirmTarget.cat.name}" hides it from active category selection.`
            : `Restoring "${confirmTarget?.cat.name}" makes it available for FAQs again.`
        }
        confirmLabel={confirmTarget?.mode === "archive" ? "Archive" : "Restore"}
        destructive={confirmTarget?.mode === "archive"}
        loading={isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleArchiveRestore()}
      />
    </div>
  );
}
