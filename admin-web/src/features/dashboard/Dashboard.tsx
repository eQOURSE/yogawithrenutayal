import { Link } from "react-router-dom";
import { visibleModules } from "@/core/access/guards";
import type { SessionState } from "@/core/auth/sessionStore";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  StatusBadge,
} from "@/shared/ui/Primitives";
import {
  ActivityIcon,
  BookOpenIcon,
  ChevronRightIcon,
  FolderIcon,
  HelpCircleIcon,
  ShieldIcon,
  UsersIcon,
} from "@/shared/ui/Icons";

function tileIcon(key: string) {
  switch (key) {
    case "roles":
      return <ShieldIcon size={22} />;
    case "staff":
      return <UsersIcon size={22} />;
    case "audit":
      return <ActivityIcon size={22} />;
    case "faq-categories":
      return <FolderIcon size={22} />;
    case "faqs":
      return <HelpCircleIcon size={22} />;
    default:
      return <BookOpenIcon size={22} />;
  }
}

export function Dashboard({
  session,
  onSignOut,
}: {
  readonly session: SessionState;
  readonly onSignOut: () => void;
}) {
  const modules = visibleModules(session);
  const name =
    session.status === "signedIn" ? session.staff.displayName : "Team";

  if (modules.length === 0) {
    return (
      <EmptyState
        title="No modules assigned yet"
        description="Your account is signed in, but you do not currently have permissions to access any admin modules. Please contact the platform Owner to request a role assignment."
        icon={<ShieldIcon size={24} />}
        action={
          <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
            <Button variant="secondary" onClick={onSignOut}>
              Sign out
            </Button>
            <Link to="/status">
              <Button variant="tertiary">Check System Status</Button>
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${name}`}
        subtitle="Choose a module to manage operations for Yoga With Renu Tayal."
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
          gap: 16,
        }}
      >
        {modules.map((mod) => (
          <Link key={mod.key} to={mod.path} style={{ display: "block" }}>
            <Card>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  height: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: "var(--brand-secondary)",
                      color: "var(--brand-primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {tileIcon(mod.key)}
                  </div>
                  <StatusBadge tone="neutral">{mod.group}</StatusBadge>
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <h3 style={{ fontSize: 16 }}>{mod.label}</h3>
                    <ChevronRightIcon
                      size={18}
                      style={{ color: "var(--brand-primary)" }}
                    />
                  </div>
                  <p
                    style={{
                      margin: "6px 0 0",
                      fontSize: 13,
                      color: "var(--text-secondary)",
                    }}
                  >
                    {mod.description}
                  </p>
                </div>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
