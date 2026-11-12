import { describe, expect, it } from "vitest";

import { parseEnvironment } from "../src/config/env.js";

describe("environment configuration", () => {
  it("uses safe defaults for a local development server", () => {
    expect(parseEnvironment({})).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      TELEMETRY_STALE_AFTER_SECONDS: 300,
      MISSING_TELEMETRY_EVALUATION_INTERVAL_SECONDS: 60,
      CORS_ALLOWED_ORIGINS: ["http://localhost:8080"],
    });
  });

  it("parses comma-separated CORS allowed origins and strips trailing slashes", () => {
    const parsed = parseEnvironment({
      CORS_ALLOWED_ORIGINS: "http://localhost:8080/, https://dashboard.example.com",
    });
    expect(parsed.CORS_ALLOWED_ORIGINS).toEqual([
      "http://localhost:8080",
      "https://dashboard.example.com",
    ]);
  });

  it("rejects an invalid port", () => {
    expect(() => parseEnvironment({ PORT: "70000" })).toThrow(
      "Invalid environment configuration: PORT.",
    );
  });

  it("rejects an unsupported runtime mode", () => {
    expect(() => parseEnvironment({ NODE_ENV: "local" })).toThrow(
      "Invalid environment configuration: NODE_ENV.",
    );
  });
});
