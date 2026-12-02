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
