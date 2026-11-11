import { act } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "../src/pages/Dashboard";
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

describe("Dashboard UI", () => {
  it("renders summary statistics and active incident counts", async () => {
    const mockSummary = {
      data: {
        totalApplications: 4,
        totalResources: 8,
        healthyResources: 7,
        unhealthyResources: 1,
        activeIncidents: 2,
        incidentCountsBySeverity: {
          LOW: 0,
          MEDIUM: 1,
          HIGH: 1,
          CRITICAL: 0,
        },
        recentIncidents: [
          {
            id: "inc-1",
            title: "High CPU usage on node-01",
            severity: "HIGH",
            status: "OPEN",
            createdAt: new Date().toISOString(),
          },
        ],
        telemetryStaleAfterSeconds: 300,
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(mockSummary), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    const mockSession = {
      user: { id: "u-1", email: "operator@example.test", name: "Operator", role: "ADMIN" as const },
      token: "mock-jwt-token",
    };

    await act(async () => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialSession={mockSession}>
            <BrowserRouter>
              <DashboardPage />
            </BrowserRouter>
          </AuthProvider>
        </QueryClientProvider>
      );
    });

    // Wait for react-query data resolution
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(container!.textContent).toContain("Operations overview");
    expect(container!.textContent).toContain("Applications4");
    expect(container!.textContent).toContain("Resources8");
    expect(container!.textContent).toContain("Healthy7");
    expect(container!.textContent).toContain("Unhealthy1");
    expect(container!.textContent).toContain("Active incidents2");
    expect(container!.textContent).toContain("High CPU usage on node-01");
  });
});
