import type {
  AdminAction,
  AdminDailyTrafficInput,
  AdminLogFilters,
  AdminLogsResponse,
  AdminJobTimelineResponse,
  AdminTimelineFilters,
  AdminTrafficReport,
  AdminOverview,
} from "@/types/admin";


import { API_BASE } from "./api-base";
const ADMIN_NOT_CONFIGURED_MESSAGE =
  "管理员监控尚未启用。请在服务器配置 NICOKARA_ADMIN_TOKEN 后重启服务。";


export class AdminApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}


async function adminRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new AdminApiError(0, "无法连接管理员监控接口。");
  }

  if (!response.ok) {
    let detail = response.statusText || "请求失败";
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // Keep the HTTP status text when the response is not JSON.
    }
    if (
      response.status === 503 &&
      detail === "Admin monitoring is not configured."
    ) {
      detail = ADMIN_NOT_CONFIGURED_MESSAGE;
    }
    throw new AdminApiError(response.status, detail);
  }
  return (await response.json()) as T;
}


export function getAdminOverview(token: string): Promise<AdminOverview> {
  return adminRequest<AdminOverview>(token, "/admin/overview");
}


export function getAdminTraffic(
  token: string,
  dateFrom: string,
  dateTo: string,
): Promise<AdminTrafficReport> {
  const search = new URLSearchParams({
    date_from: dateFrom,
    date_to: dateTo,
  });
  return adminRequest<AdminTrafficReport>(
    token,
    `/admin/traffic?${search.toString()}`,
  );
}


export function updateAdminDailyTraffic(
  token: string,
  day: string,
  input: AdminDailyTrafficInput,
): Promise<AdminTrafficReport> {
  return adminRequest<AdminTrafficReport>(
    token,
    `/admin/traffic/daily/${encodeURIComponent(day)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}


export function getAdminLogs(
  token: string,
  filters: AdminLogFilters = {},
): Promise<AdminLogsResponse> {
  const search = new URLSearchParams();
  if (filters.level) search.set("level", filters.level);
  if (filters.category) search.set("category", filters.category);
  if (filters.event) search.set("event", filters.event);
  if (filters.component) search.set("component", filters.component);
  if (filters.stage) search.set("stage", filters.stage);
  if (filters.referenceId) search.set("reference_id", filters.referenceId);
  if (filters.runId) search.set("run_id", filters.runId);
  if (filters.requestId) search.set("request_id", filters.requestId);
  if (filters.createdFrom) search.set("created_from", filters.createdFrom);
  if (filters.createdTo) search.set("created_to", filters.createdTo);
  if (filters.query) search.set("query", filters.query);
  if (filters.order) search.set("order", filters.order);
  search.set("limit", String(filters.limit ?? 50));
  search.set("offset", String(filters.offset ?? 0));
  return adminRequest<AdminLogsResponse>(
    token,
    `/admin/logs?${search.toString()}`,
  );
}


export function getAdminJobTimeline(
  token: string,
  jobId: string,
  filters: AdminTimelineFilters = {},
): Promise<AdminJobTimelineResponse> {
  const search = new URLSearchParams();
  if (filters.runId) search.set("run_id", filters.runId);
  search.set("order", filters.order ?? "asc");
  search.set("limit", String(filters.limit ?? 200));
  search.set("offset", String(filters.offset ?? 0));
  return adminRequest<AdminJobTimelineResponse>(
    token,
    `/admin/jobs/${encodeURIComponent(jobId)}/timeline?${search.toString()}`,
  );
}


export function cancelAdminUploadTicket(
  token: string,
  ticketId: string,
): Promise<AdminAction> {
  return adminRequest<AdminAction>(
    token,
    `/admin/upload-tickets/${ticketId}/cancel`,
    { method: "POST" },
  );
}


export function cancelAdminJob(
  token: string,
  jobId: string,
): Promise<AdminAction> {
  return adminRequest<AdminAction>(token, `/admin/jobs/${jobId}/cancel`, {
    method: "POST",
  });
}


export function requeueAdminJob(
  token: string,
  jobId: string,
): Promise<AdminAction> {
  return adminRequest<AdminAction>(token, `/admin/jobs/${jobId}/requeue`, {
    method: "POST",
  });
}
