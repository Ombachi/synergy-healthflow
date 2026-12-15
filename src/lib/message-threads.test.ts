import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupThreadsByContact } from "./message-threads";

describe("conversations by person", () => {
  it("merges separate threads with the same person into one conversation, newest first", () => {
    const threads = [
      { id: "t1", subject: "test", updated_at: "2026-12-04T19:22:38Z" },
      { id: "t2", subject: "Appointment", updated_at: "2026-12-14T11:09:05Z" },
      { id: "t3", subject: "test results", updated_at: "2026-12-14T11:09:32Z" },
      { id: "t4", subject: "Team", updated_at: "2026-12-10T00:00:00Z" },
    ];
    const parts = [
      ...["t1", "t2", "t3"].flatMap((thread_id) => [{ thread_id, user_id: "me" }, { thread_id, user_id: "pat" }]),
      { thread_id: "t4", user_id: "me" }, { thread_id: "t4", user_id: "a" }, { thread_id: "t4", user_id: "b" },
    ];
    const out = groupThreadsByContact(threads, parts, "me");
    assert.equal(out.length, 2);
    assert.deepEqual(out[0], { key: "user:pat", kind: "direct", contactIds: ["pat"], threadIds: ["t3", "t2", "t1"], updated_at: "2026-12-14T11:09:32Z", subject: "test results" });
    assert.equal(out[1]?.kind, "group");
  });
});
