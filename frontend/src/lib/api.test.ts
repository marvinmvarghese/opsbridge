import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("API client", () => {
  it("adds the dashboard bearer token and returns JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { ok: true } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api("/api/dashboard/summary", "jwt-value")).resolves.toEqual({ data: { ok: true } });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer jwt-value");
  });

  it("turns an API error into a usable exception", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Denied" } }), { status: 403, headers: { "Content-Type": "application/json" } })));
    await expect(api("/api/incidents", "jwt-value")).rejects.toEqual(new ApiError(403, "Denied"));
  });
});
