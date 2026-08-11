import { describe, it, expect } from "vitest";
import { shouldSendNotification } from "@/lib/escalation-idempotency";

describe("shouldSendNotification (escalation idempotency)", () => {
  it("sends when there is no prior notification record", () => {
    expect(shouldSendNotification(undefined)).toBe(true);
  });

  it("sends when a prior attempt failed", () => {
    expect(shouldSendNotification("failed")).toBe(true);
  });

  it("11. does not send again once a notification has already been sent", () => {
    expect(shouldSendNotification("sent")).toBe(false);
  });
});
