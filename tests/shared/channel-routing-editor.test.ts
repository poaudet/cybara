import { describe, expect, test } from "bun:test";
import { parseChannelRoutes } from "../../shared/channel-routing-editor";

describe("channel routing editor", () => {
  test("preserves route order and multiple conditions", () => {
    const routes = [
      { match: { chat_type: "group", chat_id: "-123" }, agent_id: "one" },
      { match: { sender_id: "456" }, agent_id: "two" },
    ];
    expect(parseChannelRoutes(JSON.stringify(routes))).toEqual(routes);
    expect(parseChannelRoutes("[]")).toEqual([]);
  });

  test("rejects malformed or nonmatching rules", () => {
    for (const value of [
      "bad",
      "{}",
      '[{"match":{},"agent_id":"one"}]',
      '[{"match":{"sender_id":""},"agent_id":"one"}]',
      '[{"match":{"chat_type":"unknown"},"agent_id":"one"}]',
      '[{"match":{"message":"hi"},"agent_id":"one"}]',
      '[{"match":{"sender_id":"1"},"agent_id":""}]',
    ]) {
      expect(() => parseChannelRoutes(value)).toThrow();
    }
  });
});
