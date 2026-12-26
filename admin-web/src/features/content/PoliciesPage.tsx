import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import {
  POLICY_TYPES,
  POLICY_TYPE_LABELS,
  contentKeys,
  createPolicyDraft,
  discardPolicyDraft,
  getPolicyVersion,
  listPolicies,
  publishPolicyDraft,
  updatePolicyDraft,
  type PolicyMetadataRecord,
  type PolicyType,
  type PublishedPolicyRecord,
} from "./api";
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatusBadge,
  TextAreaField,
  TextField,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import { MarkdownPreview } from "@/shared/ui/MarkdownPreview";
import uiStyles from "@/shared/ui/ui.module.css";

const MAX_BODY_CHARS = 100_000;
const MAX_BODY_BYTES = 256 * 1024;

export function PoliciesPage({ api }: { readonly api: ApiClient }) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [viewingPublished, setViewingPublished] =
    useState<PublishedPolicyRecord | null>(null);
  const [editingDraft, setEditingDraft] = useState<{
    readonly type: PolicyType;
    readonly version: number;
    readonly title: string;
    readonly body: string;
  } | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const policiesQuery = useQuery({
    queryKey: contentKeys.policies,
    queryFn: () => listPolicies(api),
  });

  const rows = policiesQuery.data ?? [];

  function findLatestPublished(
    type: PolicyType,
  ): PolicyMetadataRecord | undefined {
    return rows
      .filter((r) => r.type === type && r.status === "published")
      .sort((a, b) => b.version - a.version)[0];
  }

  function findActiveDraft(type: PolicyType): PolicyMetadataRecord | undefined {
    return rows.find((r) => r.type === type && r.status === "draft");
  }

  async function openPublished(type: PolicyType, version: number) {
    try {
      const data = await getPolicyVersion(api, type, version);
      setViewingPublished(data);
    } catch (err) {
      const safe =
        err instanceof SafeApiError
          ? err
          : new SafeApiError({ code: "UNKNOWN_ERROR", status: 500 });
      pushToast(safe.userMessage, "error");
    }
  }

  async function openOrCreateDraft(type: PolicyType, fromCurrent: boolean) {
    setDraftError(null);
    const existing = findActiveDraft(type);
    if (existing) {
      // Backend stores draft text on PATCH/GET; initialize editor from existing metadata or published copy
      const published = findLatestPublished(type);
      const publishedBody = published
        ? await getPolicyVersion(api, type, published.version)
            .then((p) => p.body)
            .catch(() => "")
        : "";
      setEditingDraft({
        type,
        version: existing.version,
        title: existing.title,
        body: publishedBody,
      });
      return;
    }

    const result = await run((reauthToken) =>
      createPolicyDraft(
        api,
        type,
        {
          fromCurrent,
          ...(!fromCurrent
            ? { title: POLICY_TYPE_LABELS[type], body: "" }
            : {}),
        },
        reauthToken,
      ),
    );
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "POLICY_DRAFT_EXISTS") {
        pushToast(result.error.userMessage);
        await queryClient.invalidateQueries({ queryKey: contentKeys.policies });
        return;
      }
      pushToast(result.error.userMessage, "error");
      return;
    }

    setEditingDraft({
      type,
      version: result.data.version,
      title: result.data.title,
      body: result.data.body,
    });
    await queryClient.invalidateQueries({ queryKey: contentKeys.policies });
  }

  function validateDraft(title: string, body: string): string | null {
    if (title.trim().length < 2 || title.trim().length > 120) {
      return "Policy title must be between 2 and 120 characters.";
    }
    if (body.length > MAX_BODY_CHARS) {
      return "Policy body cannot exceed 100,000 characters.";
    }
    const byteLength = new TextEncoder().encode(body).length;
    if (byteLength > MAX_BODY_BYTES) {
      return "Encoded policy body cannot exceed 256 KB.";
    }
    return null;
  }

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDraft) return;
    setDraftError(null);
    const validation = validateDraft(editingDraft.title, editingDraft.body);
    if (validation) {
      setDraftError(validation);
      return;
    }

    const result = await run((reauthToken) =>
      updatePolicyDraft(
        api,
        editingDraft.type,
        { title: editingDraft.title.trim(), body: editingDraft.body },
        reauthToken,
      ),
    );
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      setDraftError(result.error.userMessage);
      return;
    }
    pushToast("Policy draft saved.");
    await queryClient.invalidateQueries({ queryKey: contentKeys.policies });
  }

  async function handlePublishDraft() {
    if (!editingDraft) return;
    const validation = validateDraft(editingDraft.title, editingDraft.body);
    if (validation) {
      setConfirmPublish(false);
      setDraftError(validation);
      return;
    }

    const saveRes = await run((reauthToken) =>
      updatePolicyDraft(
        api,
        editingDraft.type,
        { title: editingDraft.title.trim(), body: editingDraft.body },
        reauthToken,
      ),
    );
    if (saveRes.status !== "success") {
      setConfirmPublish(false);
      if (saveRes.status === "error") setDraftError(saveRes.error.userMessage);
      return;
    }

    const pubRes = await run((reauthToken) =>
      publishPolicyDraft(api, editingDraft.type, reauthToken),
    );
    setConfirmPublish(false);
    if (pubRes.status === "cancelled") return;
    if (pubRes.status === "error") {
      setDraftError(pubRes.error.userMessage);
      return;
    }

    pushToast(
      `Published ${POLICY_TYPE_LABELS[editingDraft.type]} v${pubRes.data.version}.`,
    );
    setEditingDraft(null);
    await queryClient.invalidateQueries({ queryKey: contentKeys.policies });
  }

  async function handleDiscardDraft() {
    if (!editingDraft) return;
    const result = await run((reauthToken) =>
      discardPolicyDraft(api, editingDraft.type, reauthToken),
    );
    setConfirmDiscard(false);
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      setDraftError(result.error.userMessage);
      return;
    }
    pushToast("Policy draft discarded.");
    setEditingDraft(null);
    await queryClient.invalidateQueries({ queryKey: contentKeys.policies });
  }

  if (editingDraft) {
    return (
      <div>
        <PageHeader
          title={`Edit Draft — ${POLICY_TYPE_LABELS[editingDraft.type]}`}
          subtitle="Publishing creates an immutable version and logs an audit event."
          actions={
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <StatusBadge tone="peach">
                Draft v{editingDraft.version}
              </StatusBadge>
              <Button variant="secondary" onClick={() => setEditingDraft(null)}>
                Back to Policies
              </Button>
              <Button
                variant="destructive"
                onClick={() => setConfirmDiscard(true)}
                disabled={isPending}
              >
                Discard Draft
              </Button>
              <Button
                variant="primary"
                onClick={() => setConfirmPublish(true)}
                disabled={isPending}
              >
                Publish Version v{editingDraft.version}
              </Button>
            </div>
          }
        />

        {/* TODO(Phase0): policy re-acceptance (FR-131) — add re-acceptance trigger only once Phase 0 decision is approved. */}

        {draftError && (
          <div
            className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
            role="alert"
            style={{ marginBottom: 16 }}
          >
            {draftError}
          </div>
        )}

        <form
          onSubmit={handleSaveDraft}
          style={{ display: "flex", flexDirection: "column", gap: 20 }}
        >
          <Card>
            <TextField
              label="Policy title"
              value={editingDraft.title}
              onChange={(e) =>
                setEditingDraft((prev) =>
                  prev ? { ...prev, title: e.target.value } : null,
                )
              }
            />
          </Card>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 20,
            }}
          >
            <Card>
              <TextAreaField
                label="Markdown body (max 100,000 chars / 256 KB)"
                value={editingDraft.body}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, body: e.target.value } : null,
                  )
                }
                style={{
                  minHeight: 340,
                  fontFamily: "var(--font-mono)",
                  fontSize: 13,
                }}
              />
              <div
                style={{
                  marginTop: 14,
                  display: "flex",
                  justifyContent: "flex-end",
                }}
              >
                <Button type="submit" variant="primary" loading={isPending}>
                  Save Draft
                </Button>
              </div>
            </Card>

            <Card>
              <h3 style={{ fontSize: 15, marginBottom: 12 }}>
                Live Sanitized Preview
              </h3>
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  minHeight: 340,
                }}
              >
                <MarkdownPreview markdown={editingDraft.body} />
              </div>
            </Card>
          </div>
        </form>

        <ConfirmDialog
          open={confirmPublish}
          title={`Publish ${POLICY_TYPE_LABELS[editingDraft.type]} v${editingDraft.version}?`}
          description="Published policy versions are immutable and cannot be edited after publishing. A new draft will be required for future changes."
          confirmLabel="Publish immutable version"
          loading={isPending}
          onCancel={() => setConfirmPublish(false)}
          onConfirm={() => void handlePublishDraft()}
        />

        <ConfirmDialog
          open={confirmDiscard}
          title="Discard policy draft?"
          description="This permanently deletes the unpublished draft for this policy type."
          confirmLabel="Discard Draft"
          destructive
          loading={isPending}
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => void handleDiscardDraft()}
        />
      </div>
    );
  }

  const err = policiesQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Legal & Platform Policies"
        subtitle="Manage the 5 official student policies. Published versions are immutable; edits are prepared in a single draft per policy type."
      />

      {policiesQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err ? (
        <ErrorState
          message={err.userMessage}
          requestId={err.requestId}
          onRetry={() => void policiesQuery.refetch()}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {POLICY_TYPES.map((type) => {
            const published = findLatestPublished(type);
            const draft = findActiveDraft(type);

            return (
              <Card key={type}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <h3 style={{ fontSize: 17 }}>
                        {POLICY_TYPE_LABELS[type]}
                      </h3>
                      {published ? (
                        <StatusBadge tone="mint">
                          Current: v{published.version}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">
                          Not yet published
                        </StatusBadge>
                      )}
                      {draft && (
                        <StatusBadge tone="peach">
                          Draft v{draft.version}
                        </StatusBadge>
                      )}
                    </div>
                    <div
                      style={{ fontSize: 13, color: "var(--text-secondary)" }}
                    >
                      {published?.publishedAt
                        ? `Last published ${formatIst(published.publishedAt)}`
                        : "No published version on record."}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {published && (
                      <Button
                        variant="secondary"
                        compact
                        onClick={() =>
                          void openPublished(type, published.version)
                        }
                      >
                        View Published (Read-only)
                      </Button>
                    )}

                    {draft ? (
                      <Button
                        variant="primary"
                        compact
                        onClick={() => void openOrCreateDraft(type, true)}
                      >
                        Edit Draft
                      </Button>
                    ) : (
                      <>
                        {published && (
                          <Button
                            variant="primary"
                            compact
                            loading={isPending}
                            onClick={() => void openOrCreateDraft(type, true)}
                          >
                            Draft from Current
                          </Button>
                        )}
                        <Button
                          variant={published ? "tertiary" : "primary"}
                          compact
                          loading={isPending}
                          onClick={() => void openOrCreateDraft(type, false)}
                        >
                          New Blank Draft
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(viewingPublished)}
        title={
          viewingPublished
            ? `${POLICY_TYPE_LABELS[viewingPublished.type]} — v${viewingPublished.version}`
            : ""
        }
        onClose={() => setViewingPublished(null)}
        maxWidth={760}
        footer={
          <Button variant="secondary" onClick={() => setViewingPublished(null)}>
            Close
          </Button>
        }
      >
        {viewingPublished && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <StatusBadge tone="mint">
                Active Published Version · Immutable
              </StatusBadge>
              <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Published {formatIst(viewingPublished.publishedAt)}
              </span>
            </div>

            <div
              style={{
                padding: 20,
                borderRadius: 12,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <MarkdownPreview markdown={viewingPublished.body} />
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
