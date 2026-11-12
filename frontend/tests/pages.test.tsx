import { act } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage, RegisterPage } from "../src/pages/Auth";
import { ApplicationsPage } from "../src/pages/Applications";
import { ResourcesPage } from "../src/pages/Resources";
import { IncidentsPage } from "../src/pages/Incidents";
import { AlertRulesPage } from "../src/pages/AlertRules";
import { AgentsPage } from "../src/pages/Agents";
import { AuthProvider } from "../src/lib/auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  if (root && container) {
    act(() => {
      root!.unmount();
    });
    container.remove();
  }
  container = null;
  root = null;
  vi.unstubAllGlobals();
});

const mockSession = {
  user: { id: "u-1", email: "operator@example.test", name: "Operator", role: "ADMIN" as const },
  token: "mock-jwt-token",
};

function renderWithProviders(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return act(async () => {
    root!.render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialSession={mockSession}>
          <BrowserRouter>{ui}</BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  });
}

describe("Page Components", () => {
  it("renders LoginPage and RegisterPage forms", async () => {
    await renderWithProviders(<LoginPage />);
    expect(container!.textContent).toContain("Sign in");
    expect(container!.querySelector("input[name='email']")).not.toBeNull();
    expect(container!.querySelector("input[name='password']")).not.toBeNull();

    await renderWithProviders(<RegisterPage />);
    expect(container!.textContent).toContain("Create an account");
    expect(container!.querySelector("input[name='name']")).not.toBeNull();
  });

  it("renders ApplicationsPage with fetched applications", async () => {
    const mockApps = {
      data: [
        {
          id: "app-1",
          name: "Payment Gateway",
          environment: "PRODUCTION",
          baseUrl: "https://pay.internal",
          healthCheckPath: "/healthz",
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/applications")) {
          return Promise.resolve(
            new Response(JSON.stringify(mockApps), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
        return Promise.resolve(new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 }));
      })
    );

    await renderWithProviders(<ApplicationsPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("Payment Gateway");
    expect(container!.textContent).toContain("PRODUCTION");
  });

  it("renders ResourcesPage with fetched resources", async () => {
    const mockApps = {
      data: [{ id: "app-1", name: "Payment Gateway", environment: "PRODUCTION" }],
      meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
    };

    const mockResources = {
      data: [
        {
          id: "res-1",
          name: "Worker 01",
          hostname: "worker-01.internal",
          operatingSystem: "Linux",
          environment: "PRODUCTION",
          agents: [{ id: "ag-1", status: "ACTIVE", lastSeenAt: new Date().toISOString() }],
          applications: [{ id: "app-1", name: "Payment Gateway" }],
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/applications")) {
          return Promise.resolve(new Response(JSON.stringify(mockApps), { status: 200 }));
        }
        if (url.includes("/api/resources")) {
          return Promise.resolve(new Response(JSON.stringify(mockResources), { status: 200 }));
        }
        return Promise.resolve(new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 }));
      })
    );

    await renderWithProviders(<ResourcesPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("worker-01.internal");
    expect(container!.textContent).toContain("Worker 01");
  });

  it("renders IncidentsPage with active incidents", async () => {
    const mockIncidents = {
      data: [
        {
          id: "inc-1",
          title: "High CPU Violation",
          severity: "HIGH",
          status: "OPEN",
          createdAt: new Date().toISOString(),
          events: [{ id: "ev-1", eventType: "CREATED", message: "Threshold breach", createdAt: new Date().toISOString() }],
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(mockIncidents), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    await renderWithProviders(<IncidentsPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("High CPU Violation");
  });

  it("renders AlertRulesPage with alert rules", async () => {
    const mockRules = {
      data: [
        {
          id: "rule-1",
          name: "High CPU Alert",
          scope: "GLOBAL",
          metricType: "CPU_USAGE",
          operator: "GREATER_THAN",
          threshold: 85,
          durationSeconds: 60,
          severity: "HIGH",
          enabled: true,
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(mockRules), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    await renderWithProviders(<AlertRulesPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("High CPU Alert");
  });

  it("renders AgentsPage with agents list", async () => {
    const mockResources = {
      data: [{ id: "res-1", name: "Worker 01", hostname: "worker-01.internal" }],
      meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
    };

    const mockAgents = {
      data: [
        {
          id: "agent-1",
          resourceId: "res-1",
          status: "ACTIVE",
          lastSeenAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/resources")) {
          return Promise.resolve(new Response(JSON.stringify(mockResources), { status: 200 }));
        }
        if (url.includes("/api/agents")) {
          return Promise.resolve(new Response(JSON.stringify(mockAgents), { status: 200 }));
        }
        return Promise.resolve(new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 }));
      })
    );

    await renderWithProviders(<AgentsPage />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("ACTIVE");
  });
});
