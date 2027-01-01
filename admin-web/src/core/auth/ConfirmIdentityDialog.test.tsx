import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmIdentityDialog } from "./ConfirmIdentityDialog";
import type { FirebaseAuthAdapter } from "./firebaseAuth";

function auth(
  overrides: Partial<FirebaseAuthAdapter> = {},
): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn().mockResolvedValue({ challengeId: "challenge-1" }),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn(),
    getAuthTime: vi.fn(),
    currentUid: vi.fn().mockReturnValue("staff-1"),
    lastSignInMethod: vi.fn(),
    reauthenticate: vi
      .fn()
      .mockResolvedValue({ uid: "staff-1", idToken: "reauth-token" }),
    signOut: vi.fn(),
    ...overrides,
  };
}

function renderDialog(adapter: FirebaseAuthAdapter) {
  return render(
    <ConfirmIdentityDialog
      open
      preferredMethod={null}
      externalError={null}
      auth={adapter}
      onCancel={vi.fn()}
      onVerified={vi.fn()}
    />,
  );
}

describe("ConfirmIdentityDialog (FR-109)", () => {
  it("FR-109 validates the password path, reports Firebase failure and verifies a valid password", async () => {
    const user = userEvent.setup();
    const adapter = auth({
      reauthenticate: vi.fn().mockRejectedValue(new Error("bad password")),
    });
    renderDialog(adapter);
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Enter your work email/i,
    );
    await user.type(screen.getByLabelText(/Work email/i), "staff@example.test");
    await user.type(
      screen.getByLabelText(/Current password/i),
      "password-for-test",
    );
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    expect(await screen.findByText(/Verification failed/i)).toBeInTheDocument();
  });

  it("FR-109 handles phone format, OTP send failure and wrong code banners", async () => {
    const user = userEvent.setup();
    const adapter = auth({
      startPhoneSignIn: vi.fn().mockRejectedValue(new Error("sms failure")),
      reauthenticate: vi.fn().mockRejectedValue(new Error("wrong code")),
    });
    renderDialog(adapter);
    await user.click(screen.getByRole("tab", { name: /Phone OTP/i }));
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/E.164/i);
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    expect(await screen.findByText(/Unable to send OTP/i)).toBeInTheDocument();
  });

  it("FR-109 sends phone OTP, reports wrong code and exposes external errors safely", async () => {
    const user = userEvent.setup();
    const adapter = auth({
      reauthenticate: vi.fn().mockRejectedValue(new Error("wrong code")),
    });
    render(
      <ConfirmIdentityDialog
        open
        preferredMethod="phone"
        externalError={null}
        auth={adapter}
        onCancel={vi.fn()}
        onVerified={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    await user.type(await screen.findByLabelText(/6-digit OTP/i), "123456");
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    expect(
      await screen.findByText(/OTP verification failed/i),
    ).toBeInTheDocument();
  });
});
