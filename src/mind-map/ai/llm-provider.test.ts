import { describe, it, expect } from "vitest";
import {
  LLMProvider,
  AIProviderError,
  AuthenticationError,
  RateLimitError,
  TimeoutError,
  NetworkError,
} from "./llm-provider";
import type { ExpandOptions, SubtreeData, MindMapNode } from "../types";

const defaultExpandOptions: ExpandOptions = {
  depth: 1,
  maxChildren: 3,
  style: "brainstorm",
};

function makeMindMapNode(overrides: Partial<MindMapNode> = {}): MindMapNode {
  return {
    id: "node-1",
    content: "Test Node",
    parentId: null,
    childIds: [],
    position: { x: 0, y: 0 },
    isCollapsed: false,
    isAIGenerated: false,
    metadata: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("LLMProvider", () => {
  describe("successful results (shouldFail = none)", () => {
    it("generateChildren returns valid suggestions", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const results = await provider.generateChildren(
        "Machine Learning",
        ["AI", "Data Science"],
        defaultExpandOptions
      );

      expect(results).toHaveLength(3);
      for (const suggestion of results) {
        expect(suggestion.id).toBeTruthy();
        expect(suggestion.content).toBeTruthy();
        expect(suggestion.confidence).toBeGreaterThan(0);
        expect(suggestion.confidence).toBeLessThanOrEqual(1);
      }
    });

    it("summarize returns a non-empty summary", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const result = await provider.summarize(["topic A", "topic B", "topic C"]);

      expect(result).toBeTruthy();
      expect(result.length).toBeLessThanOrEqual(2000);
      expect(result).toContain("3 items");
    });

    it("summarize returns empty string for empty input", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const result = await provider.summarize([]);
      expect(result).toBe("");
    });

    it("suggestConnections returns valid connection suggestions", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const results = await provider.suggestConnections("main topic", [
        "sibling A",
        "sibling B",
      ]);

      expect(results).toHaveLength(2);
      for (const suggestion of results) {
        expect(suggestion.sourceId).toBeTruthy();
        expect(suggestion.targetId).toBeTruthy();
        expect(suggestion.label).toBeTruthy();
        expect(suggestion.confidence).toBeGreaterThan(0);
        expect(suggestion.confidence).toBeLessThanOrEqual(1);
      }
    });

    it("suggestConnections returns at most 10 suggestions", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const siblings = Array.from({ length: 15 }, (_, i) => `sibling ${i}`);
      const results = await provider.suggestConnections("main", siblings);

      expect(results.length).toBeLessThanOrEqual(10);
    });

    it("reorganize returns valid result", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const subtree: SubtreeData = {
        rootNode: makeMindMapNode({ id: "root", content: "Root" }),
        descendants: [
          makeMindMapNode({ id: "child-1", content: "Child One", parentId: "root" }),
          makeMindMapNode({ id: "child-2", content: "Child Two", parentId: "root" }),
          makeMindMapNode({ id: "child-3", content: "Child Three", parentId: "root" }),
        ],
      };

      const result = await provider.reorganize(subtree);

      expect(result.moves).toBeDefined();
      expect(result.reasoning).toBeTruthy();
      expect(result.moves.length).toBeLessThanOrEqual(20);
    });

    it("reorganize returns empty moves for small subtree", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0 });
      const subtree: SubtreeData = {
        rootNode: makeMindMapNode({ id: "root", content: "Root" }),
        descendants: [makeMindMapNode({ id: "child-1", content: "Only child", parentId: "root" })],
      };

      const result = await provider.reorganize(subtree);
      expect(result.moves).toHaveLength(0);
    });
  });

  describe("error handling", () => {
    it("throws AuthenticationError when shouldFail is 'auth'", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "auth" });

      await expect(
        provider.generateChildren("test", [], defaultExpandOptions)
      ).rejects.toThrow(AuthenticationError);

      await expect(provider.summarize(["test"])).rejects.toThrow(AuthenticationError);
      await expect(provider.suggestConnections("a", ["b"])).rejects.toThrow(AuthenticationError);
    });

    it("AuthenticationError is instance of AIProviderError", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "auth" });

      try {
        await provider.generateChildren("test", [], defaultExpandOptions);
      } catch (e) {
        expect(e).toBeInstanceOf(AuthenticationError);
        expect(e).toBeInstanceOf(AIProviderError);
        expect((e as AuthenticationError).name).toBe("AuthenticationError");
      }
    });

    it("throws RateLimitError when shouldFail is 'rate-limit'", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "rate-limit" });

      await expect(
        provider.generateChildren("test", [], defaultExpandOptions)
      ).rejects.toThrow(RateLimitError);
    });

    it("RateLimitError includes retryAfterMs", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "rate-limit" });

      try {
        await provider.summarize(["test"]);
      } catch (e) {
        expect(e).toBeInstanceOf(RateLimitError);
        expect((e as RateLimitError).retryAfterMs).toBe(60000);
      }
    });

    it("throws TimeoutError when shouldFail is 'timeout'", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "timeout" });

      await expect(
        provider.generateChildren("test", [], defaultExpandOptions)
      ).rejects.toThrow(TimeoutError);
    });

    it("TimeoutError includes timeoutMs", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "timeout", timeout: 15000 });

      try {
        await provider.summarize(["test"]);
      } catch (e) {
        expect(e).toBeInstanceOf(TimeoutError);
        expect((e as TimeoutError).timeoutMs).toBe(15000);
      }
    });

    it("throws NetworkError when shouldFail is 'network'", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "network" });

      await expect(
        provider.generateChildren("test", [], defaultExpandOptions)
      ).rejects.toThrow(NetworkError);

      await expect(provider.summarize(["test"])).rejects.toThrow(NetworkError);
    });

    it("NetworkError is instance of AIProviderError", async () => {
      const provider = new LLMProvider({ simulatedDelay: 0, shouldFail: "network" });

      try {
        await provider.generateChildren("test", [], defaultExpandOptions);
      } catch (e) {
        expect(e).toBeInstanceOf(NetworkError);
        expect(e).toBeInstanceOf(AIProviderError);
        expect((e as NetworkError).name).toBe("NetworkError");
      }
    });
  });

  describe("timeout configuration", () => {
    it("defaults to 30000ms timeout", () => {
      const provider = new LLMProvider();
      // Verify by triggering timeout error which includes the configured timeout
      const provider2 = new LLMProvider({ shouldFail: "timeout", simulatedDelay: 0 });
      expect(
        provider2.generateChildren("test", [], defaultExpandOptions)
      ).rejects.toMatchObject({ timeoutMs: 30000 });
    });

    it("clamps timeout to max 30000ms", async () => {
      const provider = new LLMProvider({
        timeout: 60000,
        shouldFail: "timeout",
        simulatedDelay: 0,
      });

      try {
        await provider.generateChildren("test", [], defaultExpandOptions);
      } catch (e) {
        expect((e as TimeoutError).timeoutMs).toBe(30000);
      }
    });

    it("accepts timeout lower than 30000ms", async () => {
      const provider = new LLMProvider({
        timeout: 5000,
        shouldFail: "timeout",
        simulatedDelay: 0,
      });

      try {
        await provider.generateChildren("test", [], defaultExpandOptions);
      } catch (e) {
        expect((e as TimeoutError).timeoutMs).toBe(5000);
      }
    });
  });

  describe("configurable delay", () => {
    it("respects simulatedDelay before returning", async () => {
      const delayMs = 50;
      const provider = new LLMProvider({ simulatedDelay: delayMs });

      const start = Date.now();
      await provider.generateChildren("test", [], defaultExpandOptions);
      const elapsed = Date.now() - start;

      // Allow some tolerance for timer imprecision
      expect(elapsed).toBeGreaterThanOrEqual(delayMs - 10);
    });

    it("respects simulatedDelay before throwing errors", async () => {
      const delayMs = 50;
      const provider = new LLMProvider({ simulatedDelay: delayMs, shouldFail: "auth" });

      const start = Date.now();
      try {
        await provider.generateChildren("test", [], defaultExpandOptions);
      } catch {
        // expected
      }
      const elapsed = Date.now() - start;

      expect(elapsed).toBeGreaterThanOrEqual(delayMs - 10);
    });

    it("defaults to 100ms delay", async () => {
      const provider = new LLMProvider();

      const start = Date.now();
      await provider.generateChildren("test", [], defaultExpandOptions);
      const elapsed = Date.now() - start;

      expect(elapsed).toBeGreaterThanOrEqual(90); // 100ms with some tolerance
    });
  });

  describe("error class hierarchy", () => {
    it("all custom errors extend AIProviderError", () => {
      expect(new AuthenticationError()).toBeInstanceOf(AIProviderError);
      expect(new RateLimitError()).toBeInstanceOf(AIProviderError);
      expect(new TimeoutError(5000)).toBeInstanceOf(AIProviderError);
      expect(new NetworkError()).toBeInstanceOf(AIProviderError);
    });

    it("all custom errors extend Error", () => {
      expect(new AuthenticationError()).toBeInstanceOf(Error);
      expect(new RateLimitError()).toBeInstanceOf(Error);
      expect(new TimeoutError(5000)).toBeInstanceOf(Error);
      expect(new NetworkError()).toBeInstanceOf(Error);
    });

    it("error names are set correctly", () => {
      expect(new AIProviderError("x").name).toBe("AIProviderError");
      expect(new AuthenticationError().name).toBe("AuthenticationError");
      expect(new RateLimitError().name).toBe("RateLimitError");
      expect(new TimeoutError(1000).name).toBe("TimeoutError");
      expect(new NetworkError().name).toBe("NetworkError");
    });
  });
});
