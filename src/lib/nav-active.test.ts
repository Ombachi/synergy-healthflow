import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { activeNavUrl } from "./nav-active";

const urls = ["/attendance", "/attendance?view=team", "/hr/documents", "/hr/documents?view=manage", "/dashboard"];

describe("menu highlighting", () => {
  it("highlights Team attendance, not My attendance, on the team view", () => {
    assert.equal(activeNavUrl(urls, "/attendance", "?view=team"), "/attendance?view=team");
  });
  it("highlights the personal link when no view is chosen", () => {
    assert.equal(activeNavUrl(urls, "/attendance", ""), "/attendance");
    assert.equal(activeNavUrl(urls, "/hr/documents", "?view=other"), "/hr/documents");
  });
  it("highlights nothing for a page that is not in the menu", () => {
    assert.equal(activeNavUrl(urls, "/unknown", ""), null);
  });
});
