import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { formatIst, type Clock } from "@/core/clock";
import {
  Button,
  Card,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/shared/ui/Primitives";
import { CheckCircleIcon, ClockIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

interface LiveResponse {
  readonly status: "ok";
  readonly serverTime: string;
}

interface ReadyResponse {
  readonly status: "ok";
  readonly checks: { readonly mongo: "up" };
}

export function StatusPage({
  api,
  clock,
}: {
  readonly api: ApiClient;
  readonly clock: Clock;
}) {
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState<LiveResponse | null>(null);
  const [ready, setReady] = useState<ReadyResponse | null>(null);
  const [error, setError] = useState<SafeApiError | null>(null);

  const fetchHealth = useCallback(async () => {
    try {
      const liveData = await api.request<LiveResponse>({
        method: "GET",
        path: "/health/live",
      });
      setLive(liveData);
      setError(null);
      try {
        const readyData = await api.request<ReadyResponse>({
          method: "GET",
          path: "/health/ready",
        });
        setReady(readyData);
      } catch {
        setReady(null);
      }
    } catch (err) {
      setError(
        err instanceof SafeApiError
          ? err
          : new SafeApiError({ code: "UNKNOWN_ERROR", status: 0 }),
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    await fetchHealth();
  }, [fetchHealth]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (active) {
        await fetchHealth();
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchHealth]);

  const checkedAt = live?.serverTime ?? clock.now();

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-main)",
        padding: "40px 24px",
      }}
    >
      <div
        style={{
          maxWidth: 900,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 24,
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1 style={{ fontSize: 32, lineHeight: "40px" }}>System Status</h1>
            <p
              style={{
                margin: "6px 0 0",
                color: "var(--text-secondary)",
                fontSize: 15,
              }}
            >
              Live service availability for Yoga With Renu Tayal platform
            </p>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                marginTop: 10,
                fontSize: 13,
                color: "var(--text-muted)",
              }}
            >
              <ClockIcon size={14} />
              <span>Last checked: {formatIst(checkedAt)}</span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            <Button variant="tertiary" onClick={() => void load()}>
              Refresh
            </Button>
            <Link to="/sign-in">
              <Button variant="secondary">Back to Sign in</Button>
            </Link>
          </div>
        </header>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : error ? (
          <ErrorState
            title="Unable to verify system health"
            message={error.userMessage}
            requestId={error.requestId}
            onRetry={() => void load()}
          />
        ) : (
          <>
            <div className={`${uiStyles.alertBanner} ${uiStyles.alertMint}`}>
              <CheckCircleIcon
                size={20}
                style={{ color: "var(--brand-primary)", flexShrink: 0 }}
              />
              <div>
                <strong style={{ display: "block", fontSize: 15 }}>
                  All core systems operational
                </strong>
                <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  Backend server clock verified at {formatIst(live!.serverTime)}
                </span>
              </div>
            </div>

            <Card>
              <h3 style={{ fontSize: 16, marginBottom: 16 }}>
                Service Components
              </h3>
              <div
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingBottom: 12,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      Admin & Student API
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Health liveness check (/v1/health/live)
                    </div>
                  </div>
                  <StatusBadge tone="mint">Operational</StatusBadge>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      Primary Database (MongoDB)
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Readiness check (/v1/health/ready)
                    </div>
                  </div>
                  <StatusBadge
                    tone={ready?.checks.mongo === "up" ? "mint" : "neutral"}
                  >
                    {ready?.checks.mongo === "up"
                      ? "Operational"
                      : "Status unavailable"}
                  </StatusBadge>
                </div>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
