import { afterEach, expect, it, vi } from "vitest";
import { events, normalize, probe, type Monitor } from "./checks";

const endpoint: Monitor = {
  name: "Test",
  id: "test",
  kind: "http",
  paused: false,
  target: "https://example.com/",
  samples: [],
};

afterEach(() => vi.unstubAllGlobals());

it("validates inputs before saving a monitor", () => {
  expect(normalize("github", "https://github.com/Org/App/")).toBe("org/app");
  expect(normalize("http", "http://localhost:3000/health")).toBe(
    "http://localhost:3000/health",
  );
  expect(() => normalize("github", "owner/repo/actions")).toThrow();
  for (const value of [
    "https://u:p@example.org",
    "https://example.org/?token=test",
    "javascript:alert(1)",
    "http://example.com",
  ]) {
    expect(() => normalize("http", value)).toThrow();
  }
});

it("omits credentials and distinguishes unreadable checks from HTTP failures", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new Error("Network"));
  vi.stubGlobal("fetch", fetchMock);
  expect(await probe(endpoint)).toMatchObject({
    state: "failed",
    message: "HTTP 503",
  });
  expect(fetchMock).toHaveBeenCalledWith(
    endpoint.target,
    expect.objectContaining({
      credentials: "omit",
      referrerPolicy: "no-referrer",
    }),
  );
  expect((await probe(endpoint)).state).toBe("unknown");
});

it("tracks the latest completed run and treats rate limiting as unknown", async () => {
  const repo = { ...endpoint, kind: "github" as const, target: "owner/repo" };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        workflow_runs: [
          { id: 42, name: "CI", run_number: 7, conclusion: "failure" },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await probe(repo)).toMatchObject({
    run: 42,
    state: "failed",
    message: "CI #7 · failure",
  });
  expect((await probe(repo)).state).toBe("unknown");
});

it("records one incident until a confirmed recovery", () => {
  const states = [
    "passed",
    "failed",
    "failed",
    "unknown",
    "passed",
    "passed",
  ] as const;
  const samples = states.map((state, at) => ({ state, at, message: "sample" }));
  expect(events({ ...endpoint, samples }).map((e) => [e.title, e.at])).toEqual([
    ["Failure", 1],
    ["Recovered", 4],
  ]);
});
