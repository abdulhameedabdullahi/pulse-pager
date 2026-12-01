import { describe, expect, it } from "vitest";
import {
  findForbiddenReferences,
  stripCommentsAndStrings,
} from "../test-utils/purityScan";

describe("purity scanner", () => {
  it("passes documentId (whole-word match)", () => {
    expect(findForbiddenReferences('const documentId = "a";')).toEqual([]);
  });

  it("passes a comment that mentions document", () => {
    expect(findForbiddenReferences("// uses document for nothing")).toEqual([]);
  });

  it("fails document.body and Date.now()", () => {
    const found = findForbiddenReferences("document.body; Date.now();");
    expect(found).toContain("document");
    expect(found).toContain("Date.now");
  });

  it("keeps ${} expressions in template literals and allows whitespace", () => {
    expect(findForbiddenReferences("const a = `x ${Date . now()} y`;")).toContain(
      "Date.now",
    );
    expect(findForbiddenReferences("const a = `window ${1}`;")).toEqual([]);
    expect(findForbiddenReferences("new   Date (0)")).toContain("new Date(");
    expect(stripCommentsAndStrings("a /* x */ b")).not.toContain("x");
  });
});
