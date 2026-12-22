import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { displayFileName, formatRoleLabel, isImageAttachment, unreadByThread } from "./message-display";

describe("message bubbles", () => {
  test("departmental roles read as words", () => {
    assert.equal(formatRoleLabel("lab_tech"), "Lab tech");
    assert.equal(formatRoleLabel("facility_admin"), "Facility admin");
    assert.equal(formatRoleLabel(null), "");
  });
  test("image attachments are previewed even when the stored type is missing", () => {
    assert.equal(isImageAttachment({ mime_type: "image/png", file_name: "x" }), true);
    assert.equal(isImageAttachment({ mime_type: null, file_name: "scan.JPG" }), true);
    assert.equal(isImageAttachment({ mime_type: "application/pdf", file_name: "report.pdf" }), false);
  });
});

describe("new conversation contacts", () => {
  test("platform administrators and yourself are never offered, and nobody is listed twice", async () => {
    const { pickableContacts } = await import("./message-display");
    const directory = [
      { id: "me", role: "doctor" }, { id: "nurse", role: "nurse" }, { id: "nurse", role: "dept_manager" },
      { id: "boss", role: "superadmin" }, { id: "both", role: "doctor" }, { id: "both", role: "superadmin" },
    ];
    assert.deepEqual(pickableContacts(directory, "me").map((d) => d.id), ["nurse"]);
  });
});

describe("unread messages", () => {
  const reads = [{ thread_id: "t1", last_read_at: "2026-12-20T10:00:00Z" }, { thread_id: "t2", last_read_at: null }];
  test("counts only other people's messages newer than the last read time", () => {
    const counts = unreadByThread([
      { thread_id: "t1", sender_id: "other", created_at: "2026-12-20T09:00:00Z" },
      { thread_id: "t1", sender_id: "other", created_at: "2026-12-20T11:00:00Z" },
      { thread_id: "t1", sender_id: "me", created_at: "2026-12-20T12:00:00Z" },
      { thread_id: "t2", sender_id: "other", created_at: "2026-12-01T08:00:00Z" },
      { thread_id: "t3", sender_id: "other", created_at: "2026-12-21T08:00:00Z" },
    ], reads, "me");
    assert.deepEqual(counts, { t1: 1, t2: 1 });
  });
});

describe("attachment names", () => {
  test("long camera file names are shortened and keep their extension", () => {
    const long = `${"a1b2c3d4".repeat(16)}.jpg`;
    const shown = displayFileName(long);
    assert.equal(shown.length, 36);
    assert.ok(shown.endsWith(".jpg"));
    assert.equal(displayFileName("scan.pdf"), "scan.pdf");
  });
});
