import { describe, expect, test } from "bun:test";
import { CybaraMobileApi } from "../../../apps/mobile/src/lib/api";
import {
  listMobileBotRoles,
  normalizeMobileBot,
  updateMobileBot,
} from "../../../apps/mobile/src/lib/apiBots";

describe("mobile custom bot roles", () => {
  test("loads custom roles from the gateway and preserves their identifiers", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () =>
        Response.json({
          roles: [
            { id: "homelab_admin", title: "Admin", description: "Operations", focus: "Care" },
          ],
        }),
    });
    try {
      const api = new CybaraMobileApi({
        id: "test",
        name: "Test gateway",
        baseUrl: server.url.origin,
        apiKey: "test-key",
        createdAt: "2026-09-11T00:00:00.000Z",
      });
      expect(await listMobileBotRoles(api)).toEqual([
        { id: "homelab_admin", title: "Admin", description: "Operations", focus: "Care" },
      ]);
      expect(normalizeMobileBot({ id: "bot", role: "homelab_admin" }).role).toBe("homelab_admin");
    } finally {
      await server.stop(true);
    }
  });

  test("submits fallback and prompt updates without changing the configured role", async () => {
    let update: unknown;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        update = await request.json();
        return Response.json({ bot: { id: "bot", system_prompt: "  prompt  " } });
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
      const bot = await updateMobileBot(api, "bot", {
        fallbackModel: "",
        systemPrompt: "  prompt  ",
        manifestKey: "managed-bot",
        memoryEnabled: false,
        config: { tool_profile: "local_only" },
      });
      expect(update).toEqual({
        fallback_model: "",
        system_prompt: "  prompt  ",
        manifest_key: "managed-bot",
        memory_enabled: false,
        config: { tool_profile: "local_only" },
      });
      expect(bot.systemPrompt).toBe("  prompt  ");
    } finally {
      await server.stop(true);
    }
  });

  test("does not report success when the gateway rejects an update", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => Response.json({ success: false, error: "Update rejected" }),
    });
    try {
      const api = new CybaraMobileApi({
        id: "test",
        name: "Test gateway",
        baseUrl: server.url.origin,
        apiKey: "test-key",
        createdAt: "2026-09-11T00:00:00.000Z",
      });
      await expect(updateMobileBot(api, "bot", { name: "New" })).rejects.toThrow("Update rejected");
    } finally {
      await server.stop(true);
    }
  });
});
