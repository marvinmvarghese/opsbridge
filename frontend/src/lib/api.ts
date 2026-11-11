export type User = { id: string; email: string; name: string; role: "ADMIN" | "OPERATOR" | "VIEWER" };
export type Page<T> = { data: T[]; meta: { page: number; pageSize: number; total: number; totalPages: number } };
export type Application = { id: string; name: string; environment: string; description?: string | null; baseUrl: string; healthCheckPath: string; archivedAt?: string | null };
export type Resource = { id: string; name: string; hostname: string; operatingSystem: string; environment: string; location?: string | null; agents: { id: string; status: string; lastSeenAt?: string | null }[]; applications: Application[] };
export type Incident = { id: string; title: string; severity: string; status: string; resourceId?: string | null; applicationId?: string | null; createdAt: string; events?: { id: string; eventType: string; message: string; createdAt: string }[] };
export type AlertRule = { id: string; name: string; scope: string; metricType: string; operator: string; threshold: number; durationSeconds: number; severity: string; enabled: boolean; applicationId?: string | null; resourceId?: string | null };

const baseUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function api<T>(path: string, token?: string | null, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, body.error?.message ?? "Request failed.");
  return body as T;
}
