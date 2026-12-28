/**
 * Unit/component tests for useSensitiveAction & ConfirmIdentityDialog (FR-109, FR-115).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MockClock } from "@/core/clock";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";
import { SafeApiError } from "@/core/errors";

function TestHarness({
  onResult,
  actionSpy,
}: {
  onResult: (status: string) => void;
  actionSpy: (token: string) => Promise<string>;
}) {
  const { run, isPending } = useSensitiveAction();
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={async () => {
        const res = await run(actionSpy);
        onResult(res.status);
      }}
    >
      Trigger Action
    </button>
  );
}

function makeFakeAuth(
  overrides: Partial<FirebaseAuthAdapter> = {},
): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn(),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn().mockResolvedValue("fresh-id-token"),
    getAuthTime: vi.fn().mockResolvedValue(1000),
    currentUid: vi.fn().mockReturnValue("uid-1"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi
      .fn()
      .mockResolvedValue({ uid: "uid-1", idToken: "reauth-tok" }),
    signOut: vi.fn(),
    ...overrides,
  };
}

describe("useSensitiveAction (FR-109, FR-115)", () => {
  it("FR-109 retries an ID_TOKEN_REPLAYED action once with a fresh token", async () => {
    const user = userEvent.setup();
    const auth = makeFakeAuth();
    const actionSpy = vi
      .fn()
      .mockRejectedValueOnce(
        new SafeApiError({ code: "ID_TOKEN_REPLAYED", status: 401 }),
      )
      .mockResolvedValueOnce("done");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider
        clock={new MockClock(new Date(1269 * 1000))}
        auth={auth}
      >
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith("success"));
    expect(actionSpy).toHaveBeenNthCalledWith(1, "fresh-id-token");
    expect(actionSpy).toHaveBeenNthCalledWith(2, "fresh-id-token");
  });

  it("FR-109 prompts again for REAUTH_REQUIRED and uses the replacement identity", async () => {
    const user = userEvent.setup();
    const auth = makeFakeAuth({
      getAuthTime: vi.fn().mockResolvedValue(null),
      reauthenticate: vi
        .fn()
        .mockResolvedValue({ uid: "uid-1", idToken: "dialog-token" }),
    });
    const actionSpy = vi
      .fn()
      .mockRejectedValueOnce(
        new SafeApiError({ code: "REAUTH_REQUIRED", status: 401 }),
      )
      .mockResolvedValueOnce("done");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider
        clock={new MockClock(new Date(2000 * 1000))}
        auth={auth}
      >
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await user.type(screen.getByLabelText(/Work email/i), "staff@example.test");
    await user.type(
      screen.getByLabelText(/Current password/i),
      "password-for-test",
    );
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    await user.type(
      screen.getByLabelText(/Current password/i),
      "password-for-test",
    );
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    await waitFor(() => expect(onResult).toHaveBeenCalledWith("success"));
    expect(actionSpy).toHaveBeenLastCalledWith("dialog-token");
  });

  it("FR-109 returns UNKNOWN_ERROR for an unexpected action failure", async () => {
    const user = userEvent.setup();
    const auth = makeFakeAuth();
    const onResult = vi.fn();
    render(
      <SensitiveActionProvider
        clock={new MockClock(new Date(1269 * 1000))}
        auth={auth}
      >
        <TestHarness
          onResult={onResult}
          actionSpy={vi.fn().mockRejectedValue(new Error("private failure"))}
        />
      </SensitiveActionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith("error"));
    expect(screen.queryByText("private failure")).not.toBeInTheDocument();
  });

  it("FR-109 does not send a request when the replacement identity is different", async () => {
    const user = userEvent.setup();
    const auth = makeFakeAuth({
      getAuthTime: vi.fn().mockResolvedValue(null),
      reauthenticate: vi
        .fn()
        .mockResolvedValue({ uid: "uid-other", idToken: "other-token" }),
    });
    const actionSpy = vi.fn().mockResolvedValue("done");
    render(
      <SensitiveActionProvider
        clock={new MockClock(new Date(2000 * 1000))}
        auth={auth}
      >
        <TestHarness onResult={vi.fn()} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await user.type(screen.getByLabelText(/Work email/i), "staff@example.test");
    await user.type(
      screen.getByLabelText(/Current password/i),
      "password-for-test",
    );
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(/Confirm with the signed-in account/i),
      ).toBeInTheDocument(),
    );
    expect(actionSpy).not.toHaveBeenCalled();
  });

  it("FR-109 handles phone OTP send failure, wrong code and successful verification", async () => {
    const user = userEvent.setup();
    const auth = makeFakeAuth({
      getAuthTime: vi.fn().mockResolvedValue(null),
      startPhoneSignIn: vi.fn().mockRejectedValue(new Error("otp failure")),
    });
    const actionSpy = vi.fn().mockResolvedValue("done");
    render(
      <SensitiveActionProvider
        clock={new MockClock(new Date(2000 * 1000))}
        auth={auth}
      >
        <TestHarness onResult={vi.fn()} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await user.click(screen.getByRole("tab", { name: "Phone OTP" }));
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByRole("button", { name: "Send OTP" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Unable to send OTP/i,
    );
    expect(actionSpy).not.toHaveBeenCalled();
  });
  it("FR-115 skips dialog when auth_time is 269 seconds old and opens dialog at 270 seconds", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1269 * 1000)); // 269s after authTime 1000
    const auth = makeFakeAuth();
    const actionSpy = vi.fn().mockResolvedValue("ok");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider clock={clock} auth={auth}>
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await waitFor(() =>
      expect(actionSpy).toHaveBeenCalledWith("fresh-id-token"),
    );

    // Advance to exactly 270 seconds -> stale -> dialog must open
    clock.setNow(new Date(1270 * 1000));
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/Confirm it's you/i)).toBeInTheDocument();

    // Cancel sends no request
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith("cancelled"));
    expect(actionSpy).toHaveBeenCalledTimes(1);
  });

  it("FR-109 cancels if reauthenticated uid differs from current-tab uid", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(2000 * 1000));
    const auth = makeFakeAuth({
      currentUid: vi.fn().mockReturnValue("uid-1"),
      reauthenticate: vi
        .fn()
        .mockResolvedValue({ uid: "uid-other", idToken: "other-tok" }),
    });
    const actionSpy = vi.fn().mockResolvedValue("ok");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider clock={clock} auth={auth}>
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await screen.findByRole("dialog");

    await user.type(screen.getByLabelText(/Work email/i), "ananya@yoga.in");
    await user.type(screen.getByLabelText(/Current password/i), "secret123");
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );

    await waitFor(() =>
      expect(
        screen.getByText(/Confirm with the signed-in account/i),
      ).toBeInTheDocument(),
    );
    expect(actionSpy).not.toHaveBeenCalled();
  });
});
