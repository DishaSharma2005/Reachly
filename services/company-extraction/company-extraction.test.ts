import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { normalizeDomain, normalizeStartupRecord, normalizeWebsiteUrl, normalizeWhitespace } = require("./normalize.ts") as typeof import("./normalize");
const { validateCsvStartupRecord, validateStartupRecord } = require("./schema.ts") as typeof import("./schema");

describe("normalizeDomain", () => {
  it("strips protocol, www, path, trailing slash, query params, and fragments", () => {
    assert.equal(
      normalizeDomain("https://www.Example-Test.COM/about/team/?ref=1#top"),
      "example-test.com"
    );
    assert.equal(normalizeDomain("http://sub.example.in/"), "sub.example.in");
    assert.equal(normalizeDomain("  WWW.Example.org/contact  "), "example.org");
    assert.equal(normalizeDomain("example.co.in?a=1#b"), "example.co.in");
  });

  it("handles missing or empty websites safely", () => {
    assert.equal(normalizeDomain(null), null);
    assert.equal(normalizeDomain(undefined), null);
    assert.equal(normalizeDomain("   "), null);
    assert.equal(normalizeDomain("https://"), null);
  });
});

describe("normalizeWhitespace", () => {
  it("collapses extra whitespace while preserving readable casing", () => {
    assert.equal(
      normalizeWhitespace("  Sample   Tech   Pvt   Ltd  "),
      "Sample Tech Pvt Ltd"
    );
    assert.equal(normalizeWhitespace("\tFinTech\n\nSaaS "), "FinTech SaaS");
    assert.equal(normalizeWhitespace("   "), null);
    assert.equal(normalizeWhitespace(null), null);
  });
});

describe("normalizeWebsiteUrl", () => {
  it("preserves http(s) scheme and adds https:// to bare domains", () => {
    assert.equal(
      normalizeWebsiteUrl("  https://example.in/about  "),
      "https://example.in/about"
    );
    assert.equal(normalizeWebsiteUrl("example.in"), "https://example.in");
    assert.equal(normalizeWebsiteUrl(""), null);
  });
});

describe("validateStartupRecord", () => {
  it("accepts a valid minimal startup record with only name", () => {
    const result = validateStartupRecord({ name: "  Sample   Org  " });
    assert.equal(result.success, true);
    if (result.success) {
      assert.equal(result.data.name, "Sample   Org");
      assert.equal(result.data.website, null);
      assert.equal(result.data.source_url, null);
      assert.equal(normalizeStartupRecord(result.data).name, "Sample Org");
    }
  });

  it("accepts a full valid startup record and normalizes it", () => {
    const result = validateStartupRecord({
      name: "  Example   Ventures ",
      website: "https://www.Example.in/careers?src=dir",
      description: "  B2B   infrastructure   platform  ",
      industry: "  Developer   Tools ",
      location: "  Bengaluru,   India ",
      funding_stage: "Seed",
      source_name: "Public Directory",
      source_url: "https://directory.example.org/listings/123",
    });

    assert.equal(result.success, true);
    if (result.success) {
      const normalized = normalizeStartupRecord(result.data);
      assert.equal(normalized.name, "Example Ventures");
      assert.equal(normalized.normalized_domain, "example.in");
      assert.equal(normalized.industry, "Developer Tools");
      assert.equal(normalized.location, "Bengaluru, India");
      assert.equal(
        normalized.source_url,
        "https://directory.example.org/listings/123"
      );
    }
  });

  it("rejects missing or empty startup name", () => {
    const missing = validateStartupRecord({});
    assert.equal(missing.success, false);

    const blank = validateStartupRecord({ name: "   " });
    assert.equal(blank.success, false);
    if (!blank.success) {
      assert.equal(blank.errors[0]?.field, "name");
    }
  });

  it("rejects invalid website and source_url values", () => {
    const badWebsite = validateStartupRecord({
      name: "Valid Name",
      website: "not a valid url",
    });
    assert.equal(badWebsite.success, false);
    if (!badWebsite.success) {
      assert.equal(badWebsite.errors[0]?.field, "website");
    }

    const badProtocol = validateStartupRecord({
      name: "Valid Name",
      website: "javascript:alert(1)",
    });
    assert.equal(badProtocol.success, false);

    const badSourceUrl = validateStartupRecord({
      name: "Valid Name",
      source_url: "example.org/no-scheme",
    });
    assert.equal(badSourceUrl.success, false);
    if (!badSourceUrl.success) {
      assert.equal(badSourceUrl.errors[0]?.field, "source_url");
    }
  });
});

describe("validateCsvStartupRecord", () => {
  it("requires a valid http(s) source_url and defaults source_name to CSV import", () => {
    const missingSource = validateCsvStartupRecord({
      name: "Sample Org",
      website: "https://sample.in",
    });
    assert.equal(missingSource.success, false);
    if (!missingSource.success) {
      assert.equal(missingSource.errors[0]?.field, "source_url");
    }

    const invalidSource = validateCsvStartupRecord({
      name: "Sample Org",
      source_url: "ftp://sample.in/about",
    });
    assert.equal(invalidSource.success, false);
    if (!invalidSource.success) {
      assert.equal(invalidSource.errors[0]?.field, "source_url");
    }

    const valid = validateCsvStartupRecord({
      name: "Sample Org",
      source_url: "https://sample.in/about",
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.source_name, "CSV import");
      assert.equal(valid.data.source_url, "https://sample.in/about");
    }
  });
});
