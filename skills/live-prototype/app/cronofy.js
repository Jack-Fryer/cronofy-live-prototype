// A small Cronofy client. No dependencies.
const REGIONS = {
  us: ["United States", "api.cronofy.com", "app.cronofy.com"],
  uk: ["United Kingdom", "api-uk.cronofy.com", "app-uk.cronofy.com"],
  de: ["Germany", "api-de.cronofy.com", "app-de.cronofy.com"],
  ca: ["Canada", "api-ca.cronofy.com", "app-ca.cronofy.com"],
  au: ["Australia", "api-au.cronofy.com", "app-au.cronofy.com"],
  sg: ["Singapore", "api-sg.cronofy.com", "app-sg.cronofy.com"],
};

class CronofyError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function createClient({ region, accessToken, clientSecret, log = () => {} }) {
  // The test suite points this at a local stand-in. Ignored in normal use.
  const base =
    process.env.NODE_ENV === "test" && process.env.TEST_API_BASE
      ? process.env.TEST_API_BASE
      : `https://${REGIONS[region][1]}`;

  async function call(label, method, url, body, token = accessToken) {
    const target = url.startsWith("http") ? url : base + url;
    // Operation URLs come from Cronofy's responses. Never send a token anywhere else.
    const { protocol, hostname, origin } = new URL(target);
    const isCronofy = protocol === "https:" && (hostname === "cronofy.com" || hostname.endsWith(".cronofy.com"));
    if (!isCronofy && origin !== new URL(base).origin) throw new CronofyError("Unexpected API address", 0);

    let res;
    try {
      res = await fetch(target, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json, text/event-stream",
          ...(body ? { "Content-Type": "application/json; charset=utf-8" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new CronofyError("Couldn't reach Cronofy. Check your internet connection and try again.", 0);
    }
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text.replace(/^(event:.*\n)?data: /, "") || "{}");
    } catch {
      /* Not JSON. The status is still useful. */
    }
    log({ label, method, path: url.startsWith("http") ? "(URL returned by Cronofy)" : url, status: res.status });
    if (res.status === 401) {
      throw new CronofyError(
        token === clientSecret && token !== accessToken
          ? "Cronofy didn't accept the client secret. Check you copied the client secret, not the client ID, from the Overview page of the application your sandbox is in. Also check that Meeting Agents is enabled there."
          : "Cronofy didn't accept the access token. It may have expired, or belong to a different data center.",
        401, json
      );
    }
    if (!res.ok) {
      const detail =
        json.integration_operation_result?.result_detail ||
        json.integration_operation_result?.result ||
        (json.errors ? JSON.stringify(json.errors) : "") || text.slice(0, 200);
      throw new CronofyError(`Cronofy returned ${res.status}${detail ? `: ${detail}` : ""}`, res.status, json);
    }
    return json;
  }

  return {
    members: async () =>
      (await call("Listed the sandbox members", "GET", "/v1/organizational_unit_members")).organizational_unit_members,

    createRequest: async (body) =>
      (await call("Created the Scheduling Request", "POST", "/v1/scheduling_requests", body)).scheduling_request,

    getRequest: async (id) =>
      (await call("Checked the Scheduling Request", "POST", "/v1/scheduling_requests/query", { scheduling_request_ids: [id] }))
        .scheduling_requests?.[0]?.scheduling_request,

    cancelRequest: (id) => call("Canceled the Scheduling Request", "POST", "/v1/scheduling_requests/cancel", { scheduling_request_id: id }),

    slots: async (url) => (await call("Asked for available times", "POST", url)).integration_operation_result,

    selectSlot: (url, start) => call("Booked the chosen time", "POST", url, { start }),

    reopen: (url) => call("Started rescheduling the meeting", "POST", url),

    sendNotetaker: async (joinUrl, email) =>
      (await call("Sent the notetaker to a call", "POST", "/v1/meeting_agents",
        { join_url: joinUrl, on_behalf_of_attendee: { email } }, clientSecret)).meeting_agent,

    mcpTool: async (name, args) => {
      const res = await call(`MCP Server: ${name}`, "POST", "/v1/mcp_server", {
        jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name, arguments: args },
      });
      if (res.error) throw new CronofyError(`MCP Server: ${res.error.message}`, 502, res);
      const text = res.result?.content?.find((c) => c.type === "text")?.text;
      if (res.result?.isError) throw new CronofyError(`MCP Server: ${text || "the tool call failed"}`, 502, res);
      if (res.result?.structuredContent) return res.result.structuredContent;
      try { return JSON.parse(text); } catch { return { text }; }
    },
  };
}

module.exports = { REGIONS, CronofyError, createClient };
