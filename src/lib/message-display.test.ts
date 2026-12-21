import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { formatRoleLabel, isImageAttachment } from "./message-display";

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
