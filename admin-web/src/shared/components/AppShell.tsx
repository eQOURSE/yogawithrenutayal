import { NavLink, useLocation } from "react-router-dom";
import { clsx } from "clsx";
import type { ReactNode } from "react";
import { visibleModules } from "@/core/access/guards";
import type { SessionState } from "@/core/auth/sessionStore";
import { formatIst, type Clock } from "@/core/clock";
import type { ModuleGroup } from "@/features/registry/modules";
import { Button, StatusBadge } from "@/shared/ui/Primitives";
import {
  ActivityIcon,
  BookOpenIcon,
  ClockIcon,
  FileTextIcon,
  FolderIcon,
  HelpCircleIcon,
  HomeIcon,
  LogOutIcon,
  ShieldIcon,
  UsersIcon,
} from "@/shared/ui/Icons";
import styles from "./AppShell.module.css";

interface AppShellProps {
  readonly session: SessionState;
  readonly clock: Clock;
  readonly isOnline?: boolean;
  readonly onSignOut: () => void;
  readonly signingOut?: boolean;
  readonly children: ReactNode;
}

function moduleIcon(key: string) {
  switch (key) {
    case "roles":
      return <ShieldIcon size={18} />;
    case "staff":
      return <UsersIcon size={18} />;
    case "audit":
      return <ActivityIcon size={18} />;
    case "faq-categories":
      return <FolderIcon size={18} />;
    case "faqs":
      return <HelpCircleIcon size={18} />;
    case "policies":
      return <BookOpenIcon size={18} />;
    default:
      return <FileTextIcon size={18} />;
  }
}

const GROUP_ORDER: readonly ModuleGroup[] = [
  "Account Admin",
  "Content",
  "Students",
  "Media & Premieres",
  "Billing",
  "Operations",
  "Engagement",
];

export function AppShell({
  session,
  clock,
  isOnline = true,
  onSignOut,
  signingOut = false,
  children,
}: AppShellProps) {
  const location = useLocation();
  const modules = visibleModules(session);

  const grouped = GROUP_ORDER.map((group) => ({
    group,
    items: modules.filter((m) => m.group === group),
  })).filter((entry) => entry.items.length > 0);

  const currentModule = modules.find(
    (m) =>
      location.pathname === m.path ||
      location.pathname.startsWith(`${m.path}/`),
  );

  const breadcrumb = currentModule
    ? `${currentModule.group} / ${currentModule.label}`
    : location.pathname === "/"
      ? "Home"
      : "Admin Panel";

  const staffName =
    session.status === "signedIn" ? session.staff.displayName : "Staff";
  const isOwner = session.status === "signedIn" && session.staff.isOwner;
  const hasNoAccess = session.status === "signedIn" && modules.length === 0;

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Primary navigation">
        <div className={styles.brandBlock}>
          <span className={styles.brandTitle}>Yoga With Renu Tayal</span>
          <StatusBadge tone="mint">Admin</StatusBadge>
        </div>

        <nav className={styles.nav}>
          <div className={styles.navGroup}>
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                clsx(styles.navLink, isActive && styles.navLinkActive)
              }
            >
              <HomeIcon size={18} />
              <span>Home</span>
            </NavLink>
          </div>

          {grouped.map(({ group, items }) => (
            <div key={group} className={styles.navGroup}>
              <span className={styles.navGroupLabel}>{group}</span>
              {items.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.path}
                  className={({ isActive }) =>
                    clsx(styles.navLink, isActive && styles.navLinkActive)
                  }
                >
                  {moduleIcon(item.key)}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topBar}>
          <div className={styles.topBarContext}>{breadcrumb}</div>

          <div className={styles.topBarRight}>
            {!isOnline && (
              <StatusBadge tone="warning">Offline</StatusBadge>
            )}
            <span className={styles.istPill} title="Indian Standard Time">
              <ClockIcon size={14} />
              <span>{formatIst(clock.now())}</span>
            </span>

            {session.status === "signedIn" && (
              <div className={styles.staffChip}>
                <span>{staffName}</span>
                {isOwner ? (
                  <StatusBadge tone="peach">Owner</StatusBadge>
                ) : hasNoAccess ? (
                  <StatusBadge tone="neutral">No Roles Assigned</StatusBadge>
                ) : (
                  <StatusBadge tone="mint">Staff</StatusBadge>
                )}
              </div>
            )}

            <Button
              variant="secondary"
              compact
              onClick={onSignOut}
              loading={signingOut}
            >
              <LogOutIcon size={16} />
              <span>Sign out</span>
            </Button>
          </div>
        </header>

        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}
