import { afterEach, describe, expect, it, vi } from "vitest";
import {
  lookupBuiltInDictionary, parseDefinitionBlocks, resetBuiltInDictionaryCacheForTests,
  shardBucket, wordCandidates,
} from "./dictionaryPacks";

describe("dictionaryPacks lemmatization, sharding & structured sense parser", () => {
  afterEach(() => {
    resetBuiltInDictionaryCacheForTests();
    vi.restoreAllMocks();
  });

  it("generates inflected morphological candidates and shard buckets", () => {
    expect(wordCandidates("Payments")).toContain("payment");
    expect(wordCandidates("businesses")).toContain("business");
    expect(wordCandidates("measured")).toContain("measure");
    expect(wordCandidates("comparing")).toContain("compare");
    expect(wordCandidates("stopped")).toContain("stop");
    expect(wordCandidates("leaves")).toContain("leave");
    expect(wordCandidates("paid")).toContain("pay");
    expect(shardBucket("Optimizing")).toBe("o");
    expect(shardBucket("123")).toBe("_misc");
  });

  it("loads only the single alphabetical shard needed for a built-in lookup", async () => {
    const requested: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url === "/dictionaries/ecdict-zh/o.json") {
        return new Response(JSON.stringify({
          version: 1,
          id: "ecdict-zh",
          bucket: "o",
          entries: {
            optimize: { headword: "optimize", phonetic: "/ˈɒptɪmaɪz/", text: "vt. 优化；使最优化" },
          },
        }), { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }));

    const dict = { id: "ecdict-zh", name: "内置英汉双解", language: "en-zh" as const, shardBase: "/dictionaries/ecdict-zh" };
    const hit = await lookupBuiltInDictionary(dict, "Optimizing");
    expect(hit).toEqual({ headword: "optimize", phonetic: "/ˈɒptɪmaɪz/", text: "vt. 优化；使最优化" });
    expect(requested).toEqual(["/dictionaries/ecdict-zh/o.json"]);

    // Subsequent lookup in the same shard uses in-memory cache with zero extra fetches
    await lookupBuiltInDictionary(dict, "Optimize");
    expect(requested).toEqual(["/dictionaries/ecdict-zh/o.json"]);
  });

  it("parses Oxford/Longman numbered senses and bilingual examples", () => {
    const parsed = parseDefinitionBlocks(
      "verb\n\n1. 到达\nto reach a place\n例句 We arrived early.\n我们早到了。",
    );
    expect(parsed.headerPos).toBe("verb");
    expect(parsed.senses).toEqual([
      {
        index: "1",
        primary: "到达",
        secondary: "to reach a place",
        examples: [{ en: "We arrived early.", zh: "我们早到了。" }],
      },
    ]);
  });

  it("parses ECDICT part-of-speech lines cleanly and keeps raw HTML as safe text", () => {
    const ecdict = parseDefinitionBlocks("n. 付款, 支付\nv. 偿还");
    expect(ecdict.senses).toEqual([
      { pos: "n.", primary: "付款, 支付", examples: [] },
      { pos: "v.", primary: "偿还", examples: [] },
    ]);

    const untrusted = parseDefinitionBlocks("To look for similarities or differences.\n<b>Plain text</b>");
    expect(untrusted.senses[0].primary).toBe("To look for similarities or differences.");
    expect(untrusted.senses[0].examples[0].en).toBe("<b>Plain text</b>");
  });
});
