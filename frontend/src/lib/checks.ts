export type Kind = "http" | "github";
export type Sample = {
  at: number;
  state: "passed" | "failed" | "unknown";
  message: string;
  ms?: number;
  run?: number;
};
export type Monitor = {
  id: string;
  name: string;
  target: string;
  kind: Kind;
  paused: boolean;
  samples: Sample[];
};

export function normalize(kind: Kind, input: string) {
  const value = input.trim();
  if (kind === "github") {
    const repo = value
      .replace(/^https:\/\/github\.com\//i, "")
      .replace(/\/$/, "");
    if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/\.+$/.test(repo)) {
      throw Error("Enter a public repository like owner/project.");
    }
    return repo.toLowerCase();
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error("Enter a full URL starting with https://.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw Error("Use HTTPS or a local development URL.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw Error("Remove credentials, query parameters and fragments.");
  }
  return url.href;
}

export function interval(m: Monitor) {
  return m.kind === "github" ? 300_000 : 60_000;
}

export async function probe(m: Monitor): Promise<Sample> {
  const start = performance.now();
  const github = m.kind === "github";
  const target = github
    ? "https://api.github.com/repos/" +
      m.target +
      "/actions/runs?status=completed&per_page=1"
    : m.target;
  const unknown = (message: string): Sample => ({
    at: Date.now(),
    state: "unknown",
    message,
  });
  try {
    const demo =
      import.meta.env.DEV &&
      m.id === "example" &&
      target === location.origin + "/__example/checkout";
    const response = await fetch(
      demo ? target + (m.samples.length ? "/200" : "/503") : target,
      {
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!github) {
      const ms = Math.round(performance.now() - start);
      void response.body?.cancel().catch(() => {});
      return {
        at: Date.now(),
        state: response.ok ? "passed" : "failed",
        ms,
        message: "HTTP " + response.status,
      };
    }
    if (!response.ok)
      return unknown(
        response.status === 404
          ? "Check the public repository name"
          : response.status === 403 || response.status === 429
            ? "GitHub access limited. Try again later."
            : "GitHub returned " + response.status,
      );
    const run = (await response.json()).workflow_runs?.[0];
    if (!run) return unknown("No completed runs yet");
    return {
      at: Date.now(),
      run: run.id,
      state:
        run.conclusion === "success"
          ? "passed"
          : [
                "failure",
                "timed_out",
                "startup_failure",
                "action_required",
              ].includes(run.conclusion)
            ? "failed"
            : "unknown",
      message: run.name + " #" + run.run_number + " · " + run.conclusion,
    };
  } catch (error) {
    return unknown(
      error instanceof Error && error.name === "TimeoutError"
        ? "Timed out after 10 seconds"
        : "No response. Check the network and CORS settings.",
    );
  }
}

export function events(m: Monitor) {
  let failing = false;
  return m.samples.flatMap((sample) => {
    if (sample.state === "unknown" || failing === (sample.state === "failed"))
      return [];
    failing = !failing;
    return [
      { ...sample, name: m.name, title: failing ? "Failure" : "Recovered" },
    ];
  });
}
