import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app.js";

describe("CORS configuration", () => {
  it("handles OPTIONS preflight from the approved frontend origin", async () => {
    const res = await request(app)
      .options("/api/auth/register")
      .set("Origin", "http://localhost:8080")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:8080");
    expect(res.headers["access-control-allow-methods"]).toContain("POST");
    expect(res.headers["access-control-allow-methods"]).toContain("GET");
    expect(res.headers["access-control-allow-methods"]).toContain("OPTIONS");
    expect(res.headers["access-control-allow-headers"]).toMatch(/content-type/i);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("denies CORS preflight headers for an unapproved origin", async () => {
    const res = await request(app)
      .options("/api/auth/register")
      .set("Origin", "http://unapproved.attacker.test")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("attaches Access-Control-Allow-Origin header to actual requests from approved origin", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:8080");

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:8080");
  });

  it("does not attach Access-Control-Allow-Origin to actual requests from unapproved origin", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://unapproved.attacker.test");

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
