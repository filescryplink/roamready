export interface ErrorLog {
  id: string;
  at: number;
  level: "error" | "warn" | "info";
  source: string;
  message: string;
}

export const MAX_ERROR_LOGS = 500;

export function sanitizeErrorLog(raw: unknown): ErrorLog | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<ErrorLog>;
  const message = String(r.message ?? "").slice(0, 1000).trim();
  if (!message) return null;
  return {
    id: String(r.id ?? "").slice(0, 60) || `log-${Date.now()}`,
    at: Number(r.at) || Date.now(),
    level: r.level === "warn" || r.level === "info" ? r.level : "error",
    source: String(r.source ?? "worker").slice(0, 80),
    message,
  };
}

export function parseErrorLogs(raw: unknown): ErrorLog[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(sanitizeErrorLog).filter((x): x is ErrorLog => Boolean(x))
    .slice(0, MAX_ERROR_LOGS);
}

export function appendErrorLog(logs: ErrorLog[], entry: ErrorLog): ErrorLog[] {
  return [entry, ...logs].slice(0, MAX_ERROR_LOGS);
}

export function formatErrorLog(log: ErrorLog): string {
  return `[${new Date(log.at).toISOString()}] ${log.level.toUpperCase()} ${log.source}: ${log.message}`;
}
