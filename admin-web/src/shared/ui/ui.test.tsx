/**
 * Component tests for MarkdownPreview, UI kit, and AppShell (FR-114, FR-129).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { MarkdownPreview } from "./MarkdownPreview";
import { AppShell } from "@/shared/components/AppShell";
import { MockClock } from "@/core/clock";
import type { SessionState } from "@/core/auth/sessionStore";
import {
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Drawer,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
  TextField,
} from "./Primitives";

describe("MarkdownPreview (FR-129)", () => {
  it("FR-129 renders safe Markdown and blocks javascript: links and raw HTML", () => {
    const md = [
      "# Policy Heading",
      "",
      "Visit [Yoga Site](https://yogawithrenutayal.com) or [Bad](javascript:alert(1)).",
      "",
      "<script>alert('xss')</script>",
    ].join("\n");

    const { container } = render(<MarkdownPreview markdown={md} />);
    expect(
      screen.getByRole("heading", { name: "Policy Heading" }),
    ).toBeInTheDocument();

    const safeLink = screen.getByRole("link", { name: "Yoga Site" });
    expect(safeLink).toHaveAttribute("href", "https://yogawithrenutayal.com");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.queryByRole("link", { name: "Bad" })).toBeNull();
    expect(screen.getByText(/Bad/)).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("AppShell (FR-114)", () => {
  it("FR-114 shows only permitted navigation modules, staff name, IST time, and sign-out", async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();
    const clock = new MockClock(new Date("2026-12-16T10:30:00.000Z")); // 16:00 IST

    const session: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-1",
        displayName: "Ananya Sharma",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-1",
      permissions: ["roles.manage", "content.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    render(
      <MemoryRouter initialEntries={["/roles"]}>
        <AppShell
          session={session}
          clock={clock}
          isOnline={true}
          onSignOut={onSignOut}
        >
          <div>Page Content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText("Yoga With Renu Tayal")).toBeInTheDocument();
    expect(screen.getByText("Ananya Sharma")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText(/16:00 IST/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Roles & Permissions/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Staff Directory/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});

describe("UI states and controls (FR-114, FR-129)", () => {
  it("FR-114 renders inputs, badges, cards, loading and error states", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <Button onClick={onChange}>Save</Button>
        <TextField label="Name" onChange={onChange} />
        <TextAreaField label="Body" onChange={onChange} />
        <SelectField label="Choice" onChange={onChange}>
          <option value="one">One</option>
        </SelectField>
        <Checkbox label="Accept" onChange={onChange} />
        <StatusBadge tone="mint">Active</StatusBadge>
        <Card>Card content</Card>
        <PageHeader title="Page title" subtitle="Page subtitle" />
        <EmptyState title="Nothing here" description="Create one" />
        <ErrorState message="Safe error" onRetry={onChange} />
        <LoadingSkeleton rows={2} />
      </>,
    );
    await user.type(screen.getByLabelText("Name"), "Test");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByLabelText("Accept"));
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Safe error")).toBeInTheDocument();
    expect(onChange).toHaveBeenCalled();
  });

  it("FR-114 opens and closes modal, drawer and confirmation dialog", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <Modal open title="Modal title" onClose={onClose}>
          Modal body
        </Modal>
        <Drawer open title="Drawer title" onClose={onClose}>
          Drawer body
        </Drawer>
        <ConfirmDialog
          open
          title="Confirm action"
          description="Confirm this test action"
          confirmLabel="Confirm"
          onCancel={onClose}
          onConfirm={onClose}
        />
      </>,
    );
    expect(
      screen.getByRole("dialog", { name: /Modal title/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Drawer body")).toBeInTheDocument();
    expect(screen.getByText("Confirm this test action")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MarkdownPreview branches (FR-129)", () => {
  it("FR-129 renders headings, lists, quotes, emphasis, code and an empty preview", () => {
    render(
      <MarkdownPreview
        markdown={[
          "### Third",
          "## Second",
          "# First **bold** *italic* `code`",
          "- one",
          "- two",
          "> quote",
          "paragraph",
        ].join("\n")}
      />,
    );
    expect(screen.getByRole("heading", { name: "Third" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /First/ })).toBeInTheDocument();
    expect(screen.getByText("one")).toBeInTheDocument();
    expect(screen.getByText("quote")).toBeInTheDocument();
    expect(screen.getByText("bold")).toBeInTheDocument();
    expect(screen.getByText("italic")).toBeInTheDocument();
    expect(screen.getByText("code")).toBeInTheDocument();
    const { unmount } = render(<MarkdownPreview markdown="" />);
    expect(screen.getByText(/Nothing to preview/i)).toBeInTheDocument();
    unmount();
  });
});
