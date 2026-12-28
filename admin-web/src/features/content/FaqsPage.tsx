import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import {
  availableFaqActions,
  contentKeys,
  createFaq,
  listFaqCategories,
  listFaqs,
  transitionFaq,
  updateFaq,
  type FaqAction,
  type FaqRecord,
  type FaqStatus,
} from "./api";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import { MarkdownPreview } from "@/shared/ui/MarkdownPreview";
import { HelpCircleIcon, PlusIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

function statusTone(status: FaqStatus) {
  if (status === "published") return "mint" as const;
  if (status === "draft") return "peach" as const;
  return "neutral" as const;
}

export function FaqsPage({ api }: { readonly api: ApiClient }) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [search, setSearch] = useState("");

  const [editorMode, setEditorMode] = useState<"list" | "edit">("list");
  const [editingFaq, setEditingFaq] = useState<FaqRecord | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [order, setOrder] = useState("1");
  const [formError, setFormError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: contentKeys.faqCategories,
    queryFn: () => listFaqCategories(api),
  });

  const faqsQuery = useQuery({
    queryKey: contentKeys.faqs({
      categoryId: filterCategory || undefined,
      status: filterStatus || undefined,
    }),
    queryFn: () =>
      listFaqs(api, {
        ...(filterCategory ? { categoryId: filterCategory } : {}),
        ...(filterStatus ? { status: filterStatus } : {}),
      }),
  });

  const categories = categoriesQuery.data ?? [];
  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const activeCategories = categories.filter((c) => c.status === "active");

  function openNewEditor() {
    setEditingFaq(null);
    setCategoryId(activeCategories[0]?.id ?? "");
    setQuestion("");
    setAnswer("");
    setOrder("1");
    setFormError(null);
    setCategoryError(null);
    setEditorMode("edit");
  }

  function openExistingEditor(faq: FaqRecord) {
    setEditingFaq(faq);
    setCategoryId(faq.categoryId);
    setQuestion(faq.question);
    setAnswer(faq.answer);
    setOrder(String(faq.order));
    setFormError(null);
    setCategoryError(null);
    setEditorMode("edit");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setCategoryError(null);

    const trimmedQ = question.trim();
    const trimmedA = answer.trim();
    const parsedOrder = Number(order);

    if (!categoryId) {
      setCategoryError("Select a category.");
      return;
    }
    if (trimmedQ.length < 5 || trimmedQ.length > 300) {
      setFormError("Question must be between 5 and 300 characters.");
      return;
    }
    if (trimmedA.length < 1 || trimmedA.length > 5000) {
      setFormError("Answer must be between 1 and 5000 characters.");
      return;
    }
    if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
      setFormError("Display order must be a non-negative integer.");
      return;
    }

    const result = await run((reauthToken) =>
      editingFaq
        ? updateFaq(
            api,
            editingFaq.id,
            {
              categoryId,
              question: trimmedQ,
              answer: trimmedA,
              order: parsedOrder,
            },
            reauthToken,
          )
        : createFaq(
            api,
            {
              categoryId,
              question: trimmedQ,
              answer: trimmedA,
              order: parsedOrder,
            },
            reauthToken,
          ),
    );

    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "CATEGORY_NOT_FOUND") {
        setCategoryError(result.error.userMessage);
        void queryClient.invalidateQueries({
          queryKey: contentKeys.faqCategories,
        });
        return;
      }
      if (result.error.code === "INVALID_STATE") {
        setFormError(result.error.userMessage);
        void queryClient.invalidateQueries({ queryKey: contentKeys.allFaqs });
        return;
      }
      setFormError(result.error.userMessage);
      return;
    }

    pushToast(editingFaq ? "FAQ saved." : "FAQ draft created.");
    setEditingFaq(result.data);
    await queryClient.invalidateQueries({ queryKey: contentKeys.allFaqs });
  }

  async function handleLifecycle(action: FaqAction) {
    if (!editingFaq) return;
    setFormError(null);
    const result = await run((reauthToken) =>
      transitionFaq(api, editingFaq.id, action, reauthToken),
    );
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "INVALID_STATE") {
        await queryClient.invalidateQueries({ queryKey: contentKeys.allFaqs });
      }
      setFormError(result.error.userMessage);
      return;
    }
    setEditingFaq(result.data);
    pushToast(`FAQ ${action}ed.`);
    await queryClient.invalidateQueries({ queryKey: contentKeys.allFaqs });
  }

  const filteredFaqs = (faqsQuery.data ?? []).filter((faq) => {
    const matchesSearch = faq.question
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    const matchesCategory =
      !filterCategory || faq.categoryId === filterCategory;
    const matchesStatus = !filterStatus || faq.status === filterStatus;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  if (editorMode === "edit") {
    const isArchived = editingFaq?.status === "archived";
    const actions = editingFaq ? availableFaqActions(editingFaq.status) : [];

    return (
      <div>
        <PageHeader
          title={editingFaq ? "Edit FAQ" : "New FAQ"}
          subtitle="Markdown is sanitized on render. Raw HTML tags and unsafe links are never rendered."
          actions={
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              {editingFaq && (
                <StatusBadge tone={statusTone(editingFaq.status)}>
                  {editingFaq.status}
                </StatusBadge>
              )}
              <Button variant="secondary" onClick={() => setEditorMode("list")}>
                Back to FAQ List
              </Button>
              {actions.includes("archive") && (
                <Button
                  variant="destructive"
                  loading={isPending}
                  onClick={() => void handleLifecycle("archive")}
                >
                  Archive
                </Button>
              )}
              {actions.includes("unpublish") && (
                <Button
                  variant="secondary"
                  loading={isPending}
                  onClick={() => void handleLifecycle("unpublish")}
                >
                  Unpublish
                </Button>
              )}
              {actions.includes("publish") && (
                <Button
                  variant="primary"
                  loading={isPending}
                  onClick={() => void handleLifecycle("publish")}
                >
                  Publish
                </Button>
              )}
            </div>
          }
        />

        {formError && (
          <div
            className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
            role="alert"
            style={{ marginBottom: 16 }}
          >
            {formError}
          </div>
        )}

        <form
          onSubmit={handleSave}
          style={{ display: "flex", flexDirection: "column", gap: 20 }}
        >
          <Card>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 2fr 140px",
                gap: 16,
              }}
            >
              <SelectField
                label="Category"
                value={categoryId}
                disabled={isArchived}
                error={categoryError ?? undefined}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Select category…</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>

              <TextField
                label="Question"
                value={question}
                disabled={isArchived}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. How does daily premiere attendance work?"
              />

              <TextField
                label="Order"
                type="number"
                min={0}
                step={1}
                disabled={isArchived}
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              />
            </div>
          </Card>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 20,
            }}
          >
            <Card>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <h3 style={{ fontSize: 15 }}>Markdown Answer</h3>
                <StatusBadge tone="mint">Sanitized Markdown only</StatusBadge>
              </div>
              <TextAreaField
                label="Answer body"
                disabled={isArchived}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                style={{
                  minHeight: 280,
                  fontFamily: "var(--font-mono)",
                  fontSize: 13,
                }}
                helper="Supports headings, bold, italic, lists, blockquotes, and http/https/mailto links."
              />
              {!isArchived && (
                <div
                  style={{
                    marginTop: 14,
                    display: "flex",
                    justifyContent: "flex-end",
                  }}
                >
                  <Button type="submit" variant="primary" loading={isPending}>
                    Save FAQ
                  </Button>
                </div>
              )}
            </Card>

            <Card>
              <h3 style={{ fontSize: 15, marginBottom: 12 }}>
                Live Student App Preview
              </h3>
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  minHeight: 280,
                }}
              >
                <MarkdownPreview markdown={answer} />
              </div>
            </Card>
          </div>
        </form>
      </div>
    );
  }

  const err = faqsQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Frequently Asked Questions"
        subtitle="Create, filter, and publish student help articles."
        actions={
          <Button variant="primary" onClick={openNewEditor}>
            <PlusIcon size={18} />
            <span>New FAQ</span>
          </Button>
        }
      />

      <div
        style={{
          display: "flex",
          gap: 12,
          marginBottom: 16,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          type="search"
          aria-label="Search FAQs"
          placeholder="Search by question…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={uiStyles.input}
          style={{ maxWidth: 280, minHeight: 42 }}
        />

        <select
          aria-label="Filter by category"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className={uiStyles.select}
          style={{ maxWidth: 240, minHeight: 42 }}
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className={uiStyles.select}
          style={{ maxWidth: 180, minHeight: 42 }}
        >
          <option value="">All Statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {faqsQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err ? (
        <ErrorState
          message={err.userMessage}
          requestId={err.requestId}
          onRetry={() => void faqsQuery.refetch()}
        />
      ) : filteredFaqs.length === 0 ? (
        <EmptyState
          title="No FAQs match these filters"
          description="Create a new FAQ or adjust your category and status filters."
          icon={<HelpCircleIcon size={24} />}
        />
      ) : (
        <div className={uiStyles.tableWrap}>
          <table className={uiStyles.table}>
            <thead>
              <tr>
                <th>Question</th>
                <th>Category</th>
                <th>Status</th>
                <th>Order</th>
                <th>Updated (IST)</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredFaqs.map((faq) => (
                <tr key={faq.id}>
                  <td style={{ fontWeight: 600, maxWidth: 360 }}>
                    {faq.question}
                  </td>
                  <td>
                    <StatusBadge tone="mint">
                      {categoryNameMap.get(faq.categoryId) ?? faq.categoryId}
                    </StatusBadge>
                  </td>
                  <td>
                    <StatusBadge tone={statusTone(faq.status)}>
                      {faq.status}
                    </StatusBadge>
                  </td>
                  <td>{faq.order}</td>
                  <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    {formatIst(faq.updatedAt)}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <Button
                      variant="secondary"
                      compact
                      onClick={() => openExistingEditor(faq)}
                    >
                      {faq.status === "archived" ? "View" : "Edit"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
