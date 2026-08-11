import { describe, it, expect } from "vitest";
import { canAccessConversation } from "@/lib/authorization";

describe("canAccessConversation", () => {
  it("allows the owning customer to access their conversation", () => {
    const conversation = { customer_id: "cust-1" };
    expect(canAccessConversation(conversation, "cust-1")).toBe(true);
  });

  it("12. denies access to a customer who does not own the conversation", () => {
    const conversation = { customer_id: "cust-1" };
    expect(canAccessConversation(conversation, "cust-2")).toBe(false);
  });
});
