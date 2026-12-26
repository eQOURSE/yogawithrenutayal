import { Link, useNavigate } from "react-router-dom";
import { Button, StatusBadge } from "@/shared/ui/Primitives";
import { LockIcon, SearchIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

export function ForbiddenPage() {
  const navigate = useNavigate();
  return (
    <div className={uiStyles.stateCard}>
      <div className={`${uiStyles.stateIconCircle} ${uiStyles.stateIconError}`}>
        <LockIcon size={24} />
      </div>
      <StatusBadge tone="error">403 · Access Denied</StatusBadge>
      <h1 style={{ fontSize: 26 }}>
        You don't have permission to view this page
      </h1>
      <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
        Your current role does not include access to this module or resource. If
        you believe this is an error, ask the Owner to review your role
        permissions.
      </p>
      <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
        <Link to="/">
          <Button variant="primary">Return to Home</Button>
        </Link>
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Go back
        </Button>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className={uiStyles.stateCard}>
      <div className={`${uiStyles.stateIconCircle} ${uiStyles.stateIconMint}`}>
        <SearchIcon size={24} />
      </div>
      <StatusBadge tone="mint">404 · Page Not Found</StatusBadge>
      <h1 style={{ fontSize: 26 }}>We couldn't find that page</h1>
      <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
        The link may be mistyped, or the page may have moved or is not yet
        available.
      </p>
      <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
        <Link to="/">
          <Button variant="primary">Back to Home</Button>
        </Link>
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Go back
        </Button>
      </div>
    </div>
  );
}
