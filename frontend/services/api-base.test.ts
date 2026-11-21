import { describe, expect, it } from "vitest";

import { resolveApiBase } from "./api-base";

describe("resolveApiBase", () => {
  it("defaults to the same-origin reverse proxy", () => {
    expect(resolveApiBase(undefined)).toBe("/api/v1");
    expect(resolveApiBase("   ")).toBe("/api/v1");
  });

  it("keeps a relative API base", () => {
    expect(resolveApiBase("/api/v1")).toBe("/api/v1");
    expect(resolveApiBase("/api/v1/")).toBe("/api/v1");
  });

  it("keeps a remote absolute API base", () => {
    expect(
      resolveApiBase("https://api.example.com/v1/", "https://www.nicokara.icu"),
    ).toBe("https://api.example.com/v1");
  });

  it("replaces a build-time loopback origin on a remote page", () => {
    expect(
      resolveApiBase("http://localhost:8000/api/v1", "https://www.nicokara.icu"),
    ).toBe("/api/v1");
    expect(
      resolveApiBase("http://127.0.0.1:8000/api/v1", "https://www.nicokara.icu"),
    ).toBe("/api/v1");
    expect(resolveApiBase("http://localhost:8000/api/v1")).toBe("/api/v1");
  });

  it("keeps a loopback origin when the page itself is local", () => {
    expect(
      resolveApiBase("http://localhost:8000/api/v1", "http://localhost:3000"),
    ).toBe("http://localhost:8000/api/v1");
    expect(
      resolveApiBase("http://127.0.0.1:8000/api/v1", "http://127.0.0.1:3000"),
    ).toBe("http://127.0.0.1:8000/api/v1");
  });

  it("ignores unusable absolute values", () => {
    expect(resolveApiBase("not a url")).toBe("/api/v1");
    expect(resolveApiBase("ftp://example.com/api")).toBe("/api/v1");
  });
});
