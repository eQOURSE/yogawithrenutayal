import { describe, expect, it, vi } from "vitest";
import * as roles from "./roles/api";
import * as staff from "./staff/api";
import * as audit from "./audit/api";
import * as content from "./content/api";
import type { ApiClient } from "@/core/network/apiClient";

function fakeApi() {
  return { request: vi.fn().mockResolvedValue({}) } as unknown as ApiClient & {
    request: ReturnType<typeof vi.fn>;
  };
}

describe("feature API request contracts (FR-109, FR-110, FR-114, FR-115, FR-128, FR-129, FR-130)", () => {
  it("FR-109 sends role list, create, update, archive and restore requests", async () => {
    const api = fakeApi();
    await roles.listPermissions(api);
    await roles.listRoles(api, "active");
    await roles.createRole(
      api,
      {
        name: "Editor",
        description: "Content",
        permissions: ["content.manage"],
      },
      "reauth-token",
    );
    await roles.updateRole(
      api,
      "role-1",
      { description: "Updated" },
      "reauth-token",
    );
    await roles.archiveRole(api, "role-1", "reauth-token");
    await roles.restoreRole(api, "role-1", "reauth-token");
    expect(api.request).toHaveBeenCalledTimes(6);
    expect(api.request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: "/admin/roles/role-1/restore",
        reauthToken: "reauth-token",
      }),
    );
  });

  it("FR-114 sends staff paging, detail, invite, update, disable and enable requests", async () => {
    const api = fakeApi();
    await staff.listStaff(api, { limit: 25, cursor: "cursor-1" });
    await staff.getStaffDetail(api, "staff-1");
    await staff.inviteStaff(
      api,
      {
        displayName: "Test Staff",
        email: "staff@example.test",
        phoneNumber: "+910000000001",
        roleIds: [],
      },
      "reauth-token",
    );
    await staff.updateStaff(
      api,
      "staff-1",
      { displayName: "Updated Staff" },
      "reauth-token",
    );
    await staff.disableStaff(api, "staff-1", "reauth-token");
    await staff.enableStaff(api, "staff-1", "reauth-token");
    expect(api.request).toHaveBeenCalledTimes(6);
    expect(api.request).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/admin/staff", method: "POST" }),
    );
  });

  it("FR-115 sends all audit filters and keeps the cursor in the query", async () => {
    const api = fakeApi();
    await audit.listAuditEvents(api, {
      action: "role.updated",
      actorStaffId: "staff-1",
      targetType: "role",
      targetId: "role-1",
      from: "2026-12-15",
      to: "2026-12-16",
      limit: 20,
      cursor: "cursor-2",
    });
    expect(api.request).toHaveBeenCalledWith({
      method: "GET",
      path: "/admin/audit-events",
      query: expect.objectContaining({
        action: "role.updated",
        limit: 20,
        cursor: "cursor-2",
      }),
    });
  });

  it("FR-128/129/130 sends content category, FAQ and policy lifecycle requests", async () => {
    const api = fakeApi();
    await content.listFaqCategories(api);
    await content.createFaqCategory(api, { name: "Help", order: 1 });
    await content.updateFaqCategory(
      api,
      "category-1",
      { order: 2 },
    );
    await content.archiveFaqCategory(api, "category-1");
    await content.restoreFaqCategory(api, "category-1");
    await content.listFaqs(api, { categoryId: "category-1", status: "draft" });
    await content.createFaq(
      api,
      { categoryId: "category-1", question: "Q", answer: "A", order: 1 },
    );
    await content.updateFaq(
      api,
      "faq-1",
      { answer: "Updated" },
    );
    await content.transitionFaq(api, "faq-1", "publish");
    await content.listPolicies(api);
    await content.getPolicyVersion(api, "terms", 2);
    await content.createPolicyDraft(
      api,
      "terms",
      { fromCurrent: true },
    );
    await content.updatePolicyDraft(
      api,
      "terms",
      { title: "Updated" },
    );
    await content.discardPolicyDraft(api, "terms");
    await content.publishPolicyDraft(api, "terms", "reauth-token");
    expect(api.request).toHaveBeenCalledTimes(15);
    expect(api.request).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/admin/policies/terms/drafts/publish",
        method: "POST",
        reauthToken: "reauth-token",
      }),
    );
    for (const call of api.request.mock.calls) {
      const request = call[0] as { path: string; reauthToken?: string };
      if (request.path !== "/admin/policies/terms/drafts/publish") {
        expect(request.reauthToken).toBeUndefined();
      }
    }
  });
});
