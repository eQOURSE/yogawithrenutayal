import { Link } from "react-router-dom";
import { Button, Card } from "@/shared/ui/Primitives";
import { AlertTriangleIcon } from "@/shared/ui/Icons";

export function ConfigErrorPage({
  invalidVariableNames,
  onRetry,
}: {
  readonly invalidVariableNames: readonly string[];
  readonly onRetry: () => void;
}) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-surface)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div style={{ width: "100%", maxWidth: 520 }}>
        <Card>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "9999px",
                background: "var(--error-surface)",
                color: "var(--error)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AlertTriangleIcon size={24} />
            </div>

            <h1 style={{ fontSize: 28, lineHeight: "36px" }}>
              Unable to start Admin Panel
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: 14,
                color: "var(--text-secondary)",
              }}
            >
              Required application configuration could not be verified at
              start-up. Protected routes and sign-in are disabled until
              configuration is restored.
            </p>

            <div
              style={{
                width: "100%",
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                padding: 16,
                textAlign: "left",
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  color: "var(--text-secondary)",
                  marginBottom: 8,
                }}
              >
                Invalid or missing environment variables
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  fontSize: 13,
                  color: "var(--text-primary)",
                }}
              >
                {invalidVariableNames.map((name) => (
                  <li key={name}>
                    <code>{name}</code> — Missing or invalid
                  </li>
                ))}
              </ul>
              <p
                style={{
                  margin: "10px 0 0",
                  fontSize: 12,
                  color: "var(--text-muted)",
                }}
              >
                No sensitive configuration values are displayed.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                gap: 12,
                justifyContent: "center",
                flexWrap: "wrap",
                marginTop: 4,
              }}
            >
              <Button variant="primary" onClick={onRetry}>
                Retry start-up
              </Button>
              <Link to="/status">
                <Button variant="secondary">Check System Status</Button>
              </Link>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
