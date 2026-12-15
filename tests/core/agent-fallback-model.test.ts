import { describe, expect, test } from "bun:test";
import { agentManager } from "../../src/core/agent";
import { providerManager } from "../../src/core/providers";
import { createProviderAccountPool } from "../../src/core/provider-account-pool";
import { createProviderRoutingFixture } from "./provider-routing.fixture";

const { createdAgentIds, createdProviderIds } = createProviderRoutingFixture();

describe("Agent fallback model chaining", () => {
  test("fallback model chains to the fallback provider when the fallback model also rate limits", async () => {
    const seen: Array<{ authorization: string; model: string }> = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get("Authorization") || "";
      const body = JSON.parse(String(init?.body || "{}")) as { model?: string };
      seen.push({ authorization, model: body.model || "" });
      if (authorization === "Bearer fallback-chain-backup-key") {
        return Response.json({
          id: "fallback-chain-response",
          object: "chat.completion",
          model: "gpt-5.2",
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content: "fallback-provider-ok" },
            },
          ],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        });
      }
      return Response.json(
        { error: { message: "model rate limit exceeded" } },
        { status: 429, headers: { "Retry-After": "0" } }
      );
    }) as typeof fetch;

    const primary = providerManager.create({
      provider: "openai",
      name: "Fallback Chain Primary",
      api_key: "fallback-chain-primary-key",
    });
    const backup = providerManager.create({
      provider: "openai",
      name: "Fallback Chain Backup",
      api_key: "fallback-chain-backup-key",
    });
    createdProviderIds.push(primary.id, backup.id);
    const agent = agentManager.create({
      name: "Fallback Chain Agent",
      type: "main",
      provider_id: primary.id,
      fallback_provider_id: backup.id,
      model: "gpt-5.2",
      fallback_model: "gpt-5.1",
      tools: [],
    });
    createdAgentIds.push(agent.id);

    const result = await agentManager.execute(
      agent.id,
      [{ role: "user", content: "answer through the chain" }],
      { useTools: false, sessionId: "fallback-chain-session" }
    );

    expect(result.content).toBe("fallback-provider-ok");
    expect(result.failure).toBeUndefined();
    expect(new Set(seen.map((entry) => entry.model))).toEqual(new Set(["gpt-5.2", "gpt-5.1"]));
    expect(seen.some((entry) => entry.authorization === "Bearer fallback-chain-backup-key")).toBe(
      true
    );
  });

  test("fallback model stays reachable on a pooled provider after the primary model rate limits", async () => {
    const seen: Array<{ authorization: string; model: string }> = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get("Authorization") || "";
      const body = JSON.parse(String(init?.body || "{}")) as { model?: string };
      seen.push({ authorization, model: body.model || "" });
      if (body.model === "gpt-5.1") {
        return Response.json({
          id: "pooled-fallback-model-response",
          object: "chat.completion",
          model: "gpt-5.1",
          choices: [
            {
              index: 0,
              finish_reason: "stop",
              message: { role: "assistant", content: "pooled-fallback-model-ok" },
            },
          ],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        });
      }
      return Response.json(
        { error: { message: "model rate limit exceeded" } },
        { status: 429, headers: { "Retry-After": "0" } }
      );
    }) as typeof fetch;

    const primary = providerManager.create({
      provider: "openai",
      name: "Pooled Fallback Model Primary",
      api_key: "pooled-fallback-model-primary-key",
    });
    const backup = providerManager.create({
      provider: "openai",
      name: "Pooled Fallback Model Backup",
      api_key: "pooled-fallback-model-backup-key",
    });
    createdProviderIds.push(primary.id, backup.id);
    const pool = createProviderAccountPool(
      {
        name: "Pooled fallback models",
        provider: "openai",
        accounts: [
          { providerId: primary.id, priority: 10 },
          { providerId: backup.id, priority: 20 },
        ],
      },
      [primary, backup]
    );
    const agent = agentManager.create({
      name: "Pooled Fallback Model Agent",
      type: "main",
      provider_id: primary.id,
      provider_pool_id: pool.id,
      model: "gpt-5.2",
      fallback_model: "gpt-5.1",
      tools: [],
    });
    createdAgentIds.push(agent.id);

    const result = await agentManager.execute(
      agent.id,
      [{ role: "user", content: "answer with the fallback model" }],
      { useTools: false, sessionId: "pooled-fallback-model-session" }
    );

    expect(result.content).toBe("pooled-fallback-model-ok");
    expect(result.failure).toBeUndefined();
    expect(seen.some((entry) => entry.model === "gpt-5.1")).toBe(true);
    const firstFallbackIndex = seen.findIndex((entry) => entry.model === "gpt-5.1");
    expect(seen.slice(0, firstFallbackIndex).every((entry) => entry.model === "gpt-5.2")).toBe(
      true
    );
    const firstFallback = seen[firstFallbackIndex];
    expect(firstFallback?.authorization).toBe("Bearer pooled-fallback-model-primary-key");
  });
});
