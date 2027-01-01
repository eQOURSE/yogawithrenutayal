import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { useToast } from "./toastContext";

function ToastProbe() {
  const { pushToast } = useToast();
  pushToast("test toast");
  return null;
}

describe("toast context (FR-114)", () => {
  it("FR-114 provides a safe default outside the shell", () => {
    expect(() => render(<ToastProbe />)).not.toThrow();
  });
});
