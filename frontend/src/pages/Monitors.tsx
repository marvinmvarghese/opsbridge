import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  CircleCheck,
  CircleX,
  Clock3,
  Globe,
  GitBranch,
  History,
  Monitor as Screen,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  events,
  interval,
  normalize,
  probe,
  type Kind,
  type Monitor,
} from "../lib/checks";
import { useAuth } from "../lib/auth-context";
import "./monitors.css";

const storage = "opsbridge.monitors.v1";
const repo = "marvinmvarghese/opsbridge";
const labels = {
  passed: "Passing",
  failed: "Failed",
  unknown: "Unverified",
  paused: "Paused",
  waiting: "Checking",
};
const time = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function initial(): Monitor[] {
  try {
    const raw = localStorage.getItem(storage);
    if (raw) {
      const saved: Monitor[] = JSON.parse(raw);
      if (Array.isArray(saved))
        return saved.filter(
          (m) =>
            ["http", "github"].includes(m.kind) &&
            normalize(m.kind, m.target) === m.target &&
            Array.isArray(m.samples),
        );
    }
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return [
    {
      id: "home",
      name: "OpsBridge homepage",
      kind: "http",
      target: location.origin + "/",
      paused: false,
      samples: [],
    },
  ];
}

function AddMonitor({
  kind,
  save,
  close,
}: {
  kind: Kind;
  save: (m: Monitor) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState(kind);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close} aria-labelledby="new-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          try {
            const target = normalize(type, String(form.get("target")));
            const name =
              String(form.get("name")).trim() ||
              (type === "github" ? target : new URL(target).hostname);
            save({
              id: crypto.randomUUID(),
              kind: type,
              target,
              name,
              paused: false,
              samples: [],
            });
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <div className="between">
          <h2 id="new-title">Add monitor</h2>
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="tools">
          {(["http", "github"] as const).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={k === type}
              onClick={() => {
                setType(k);
                setError("");
              }}
            >
              {k === "http" ? "HTTP endpoint" : "GitHub Actions"}
            </button>
          ))}
        </div>
        <label>
          {type === "github" ? "Public repository" : "URL"}
          <input
            key={type}
            name="target"
            placeholder={
              type === "github"
                ? "owner/repository"
                : "https://example.com/health"
            }
            required
            maxLength={500}
            defaultValue={type === "github" ? repo : ""}
          />
        </label>
        <small>
          {type === "github"
            ? "Checks the latest completed run across all workflows every 5 minutes."
            : "Checks every minute. Use an endpoint that allows browser requests from this origin. Never enter secrets."}
        </small>
        <label>
          Display name (optional)
          <input name="name" maxLength={60} placeholder="e.g. Checkout API" />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary">Save and check</button>
      </form>
    </dialog>
  );
}

export function MonitorPage() {
  const { session } = useAuth();
  const [list, setList] = useState(initial);
  const [adding, setAdding] = useState<Kind>();
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState<string[]>([]);
  const [unsaved, setUnsaved] = useState(false);
  const running = useRef(new Set<string>());
  const check = useCallback(async (m: Monitor) => {
    if (running.current.has(m.id) || m.paused) return;
    running.current.add(m.id);
    setBusy([...running.current]);
    try {
      const result = await probe(m);
      setList((prev) =>
        prev.map((item) =>
          item.id === m.id && !item.paused
            ? { ...item, samples: [...item.samples, result].slice(-60) }
            : item,
        ),
      );
    } finally {
      running.current.delete(m.id);
      setBusy([...running.current]);
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(list));
    } catch {
      queueMicrotask(() => setUnsaved(true));
    }
    function tick() {
      if (document.hidden) return;
      for (const m of list)
        if (Date.now() - (m.samples.at(-1)?.at ?? 0) >= interval(m))
          void check(m);
    }
    tick();
    const timer = setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [list, check]);
  const active = list.filter((m) => !m.paused);
  const count = (state: string) =>
    active.filter((m) => m.samples.at(-1)?.state === state).length;
  const log = list.flatMap(events).sort((a, b) => b.at - a.at);
  const stats = [
    { text: "Monitors", value: list.length, icon: Screen },
    { text: "Passing", value: count("passed"), icon: CircleCheck },
    { text: "Failed", value: count("failed"), icon: CircleX },
    { text: "Unverified", value: count("unknown"), icon: Clock3 },
  ];
  return (
    <div className="watch">
      <div className="bar">
        <div className="wrap between">
          <div className="brand">
            <Activity />
            OpsBridge
          </div>
          <Link to={session ? "/overview" : "/login"}>
            {session ? "Team dashboard" : "Team sign in"} <ArrowUpRight />
          </Link>
        </div>
      </div>
      <main className="wrap">
        <div className="between intro">
          <div>
            <small className="eyebrow">PERSONAL WORKSPACE</small>
            <h1>My monitors</h1>
          </div>
          <button className="primary" onClick={() => setAdding("http")}>
            <Plus />
            Add monitor
          </button>
        </div>
        <p className="note">
          {unsaved
            ? "Storage unavailable. Changes will be lost on refresh."
            : "Saved in this browser."}{" "}
          Checks run while this tab is visible.
        </p>
        <div className="numbers">
          {stats.map(({ text, value, icon: Icon }) => (
            <div key={text}>
              <Icon />
              <span>{text}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
        <div className="tabs">
          <button aria-pressed={!history} onClick={() => setHistory(false)}>
            <Activity />
            Monitors
          </button>
          <button aria-pressed={history} onClick={() => setHistory(true)}>
            <History />
            Activity ({log.length})
          </button>
        </div>
        {history ? (
          <section className="sheet">
            {!log.length && (
              <p>Failures and recoveries will appear here as checks run.</p>
            )}
            {log.map((event, i) => (
              <div className="entry" key={i}>
                <span className={"pill " + event.state}>{event.title}</span>
                <strong>{event.name}</strong>
                <span>{event.message}</span>
                <small>{time(event.at)}</small>
              </div>
            ))}
          </section>
        ) : (
          <>
            <section className="sheet">
              {!list.length && (
                <p>Add your first monitor to start recording checks.</p>
              )}
              {list.map((m) => {
                const last = m.samples.at(-1);
                const state = m.paused ? "paused" : (last?.state ?? "waiting");
                const Icon = m.kind === "github" ? GitBranch : Globe;
                const samples = m.samples.slice(-30);
                const toggle = () =>
                  setList((prev) =>
                    prev.map((item) =>
                      item.id === m.id
                        ? { ...item, paused: !item.paused }
                        : item,
                    ),
                  );
                return (
                  <article key={m.id}>
                    <div className="identity">
                      <Icon />
                      <div>
                        <h3>{m.name}</h3>
                        <small>{m.target}</small>
                      </div>
                    </div>
                    <div className="reading">
                      <span className={"pill " + state}>{labels[state]}</span>
                      {last?.run ? (
                        <a
                          href={
                            "https://github.com/" +
                            m.target +
                            "/actions/runs/" +
                            last.run
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          {last.message}
                          <ArrowUpRight />
                        </a>
                      ) : (
                        <small>
                          {last?.message}
                          {last?.ms != null && " · " + last.ms + " ms"}
                        </small>
                      )}
                    </div>
                    <div className="strip">
                      <div className="bars" aria-label="Last 30 checks">
                        {Array.from({ length: 30 }, (_, i) => {
                          const s = samples[i - 30 + samples.length];
                          return (
                            <i
                              key={i}
                              className={s?.state}
                              title={s && time(s.at) + " · " + s.message}
                            />
                          );
                        })}
                      </div>
                      <small>
                        {last ? time(last.at) : "First check"} ·{" "}
                        {interval(m) / 60000} min
                      </small>
                    </div>
                    <div className="tools">
                      <button
                        title="Check now"
                        aria-label={"Check " + m.name + " now"}
                        disabled={busy.includes(m.id) || m.paused}
                        onClick={() => check(m)}
                      >
                        <RefreshCw
                          className={busy.includes(m.id) ? "spin" : ""}
                        />
                      </button>
                      <button
                        title={m.paused ? "Resume" : "Pause"}
                        aria-label={(m.paused ? "Resume " : "Pause ") + m.name}
                        onClick={toggle}
                      >
                        {m.paused ? <Play /> : <Pause />}
                      </button>
                      <button
                        title="Remove"
                        aria-label={"Remove " + m.name}
                        onClick={() => {
                          if (
                            confirm(
                              "Remove " + m.name + " and its local history?",
                            )
                          )
                            setList((prev) =>
                              prev.filter((item) => item.id !== m.id),
                            );
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
            <div className="ideas">
              <button onClick={() => setAdding("http")}>
                <Globe />
                <span>
                  Check an API
                  <small>Track HTTP status and response time.</small>
                </span>
                <Plus />
              </button>
              <button onClick={() => setAdding("github")}>
                <GitBranch />
                <span>
                  Watch GitHub Actions
                  <small>See the latest result and open the run.</small>
                </span>
                <Plus />
              </button>
            </div>
          </>
        )}
        {import.meta.env.DEV && (
          <div className="example">
            {list.some((m) => m.id === "example") ? (
              "Local demo · Use Check now on Example checkout to see it recover, then open Activity."
            ) : (
              <button
                onClick={() => {
                  setHistory(false);
                  setList((prev) => [
                    {
                      id: "example",
                      kind: "http",
                      name: "Example checkout · Local demo",
                      target: location.origin + "/__example/checkout",
                      paused: false,
                      samples: [],
                    },
                    ...prev,
                  ]);
                }}
              >
                Try a simulated outage →
              </button>
            )}
          </div>
        )}
        <footer>
          History covers up to 60 checks per monitor. Unverified checks don’t
          count as failures.{" "}
          <a href={"https://github.com/" + repo}>
            Source code <ArrowUpRight />
          </a>
        </footer>
      </main>
      {adding && (
        <AddMonitor
          kind={adding}
          close={() => setAdding(undefined)}
          save={(m) => {
            if (list.some((item) => item.target === m.target))
              throw Error("This monitor already exists.");
            setList((prev) => [m, ...prev]);
            setAdding(undefined);
            setHistory(false);
          }}
        />
      )}
    </div>
  );
}
