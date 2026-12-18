import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cancelAdminUploadTicket,
  getAdminLogs,
  getAdminJobTimeline,
  getAdminOverview,
  getAdminTraffic,
  requeueAdminJob,
  updateAdminDailyTraffic,
} from "./admin-api";


afterEach(() => {
  vi.unstubAllGlobals();
});


describe("admin API", () => {
  it("explains how to enable admin monitoring when the server is unconfigured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ detail: "Admin monitoring is not configured." }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(getAdminOverview("secret-token")).rejects.toMatchObject({
      status: 503,
      message: "管理员监控尚未启用。请在服务器配置 NICOKARA_ADMIN_TOKEN 后重启服务。",
    });
  });

  it("loads the monitor overview with a bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          generated_at: "2026-08-05T00:00:00+00:00",
          upload_counts: { WAITING: 2 },
          job_counts: { PROCESSING: 1 },
          upload_tickets: [],
          jobs: [],
          runner: { healthy: true },
          resources: {},
          audit_events: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const overview = await getAdminOverview("secret-token");

    expect(overview.upload_counts.WAITING).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/overview",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
        cache: "no-store",
      }),
    );
  });

  it("sends administrator actions to their protected endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ id: "target-1", status: "CANCELED" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await cancelAdminUploadTicket("secret-token", "ticket-1");
    await requeueAdminJob("secret-token", "job-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/admin/upload-tickets/ticket-1/cancel",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/admin/jobs/job-1/requeue",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("loads a selected traffic range and saves a daily correction", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(
      new Response(
        JSON.stringify({ pageviews: 10, visits: 5, series: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ));
    vi.stubGlobal("fetch", fetchMock);

    await getAdminTraffic("secret-token", "2026-09-01", "2026-09-05");
    await updateAdminDailyTraffic("secret-token", "2026-09-06", {
      pageviews: 9,
      visits: 4,
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/admin/traffic?date_from=2026-09-01&date_to=2026-09-05",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/admin/traffic/daily/2026-09-06",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ pageviews: 9, visits: 4 }),
        headers: expect.objectContaining({
          Authorization: "Bearer secret-token",
          "Content-Type": "application/json",
        }),
      }),
    );
  });

  it("loads filtered event logs with pagination and a bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ items: [], total: 0, limit: 50, offset: 50 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await getAdminLogs("secret-token", {
      level: "ERROR",
      category: "task",
      referenceId: "job / 1",
      event: "stage.fallback",
      component: "fa_kara",
      stage: "ALIGNING",
      runId: "run-2",
      requestId: "request-2",
      query: "MMS 失败",
      order: "asc",
      limit: 50,
      offset: 50,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/logs?level=ERROR&category=task&event=stage.fallback&component=fa_kara&stage=ALIGNING&reference_id=job+%2F+1&run_id=run-2&request_id=request-2&query=MMS+%E5%A4%B1%E8%B4%A5&order=asc&limit=50&offset=50",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
        cache: "no-store",
      }),
    );
  });

  it("loads a stable task timeline for one run", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          job_id: "job-1",
          run_ids: ["run-1"],
          items: [],
          total: 0,
          limit: 200,
          offset: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await getAdminJobTimeline("secret-token", "job-1", {
      runId: "run-1",
      order: "asc",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/jobs/job-1/timeline?run_id=run-1&order=asc&limit=200&offset=0",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
      }),
    );
  });
});
