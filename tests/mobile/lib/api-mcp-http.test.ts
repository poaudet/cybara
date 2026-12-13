import { describe, expect, test } from "bun:test";
import { CybaraMobileApi } from "../../../apps/mobile/src/lib/api";

describe("mobile MCP HTTP access", () => {
  test("sends explicit allow and removal requests", async () => {
    const calls: unknown[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        calls.push(await request.json());
        return Response.json({ success: true });
      },
    });
    try {
      const api = new CybaraMobileApi({
        id: "test",
        name: "Test gateway",
        baseUrl: server.url.origin,
        apiKey: "test-key",
        createdAt: "2026-09-11T00:00:00.000Z",
      });
      await api.createMcpServer({
        name: "Local",
        url: "http://127.0.0.1:8000/mcp",
        allowHttpOrigin: true,
      });
      await api.updateGatewayAuthSettings({ mcpHttpAllowlistRemove: "http://127.0.0.1:8000" });
      expect(calls).toEqual([
        {
          name: "Local",
          url: "http://127.0.0.1:8000/mcp",
          allowHttpOrigin: true,
          enabled: true,
        },
        { mcpHttpAllowlistRemove: "http://127.0.0.1:8000" },
      ]);
    } finally {
      await server.stop(true);
    }
  });
});
