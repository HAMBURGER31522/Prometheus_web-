import { describe, expect, it } from "vitest";

import { parseCustomZoom, stepZoom } from "./zoom";

describe("reading zoom", () => {
  it("steps by 10% between 80% and 160%", () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(1.6, 1)).toBe(1.6);
    expect(stepZoom(0.8, -1)).toBe(0.8);
  });

  it("does not drift after many steps", () => {
    let zoom = 1;
    for (let i = 0; i < 5; i++) zoom = stepZoom(zoom, 1);
    expect(zoom).toBe(1.5);
  });

  it("resets to 100%", () => {
    expect(stepZoom(1.4, 0)).toBe(1);
  });

  it("parses and clamps custom user percentage input between 50% and 200%", () => {
    expect(parseCustomZoom("135", 1)).toBe(1.35);
    expect(parseCustomZoom("125%", 1)).toBe(1.25);
    expect(parseCustomZoom("300", 1)).toBe(2);
    expect(parseCustomZoom("20", 1)).toBe(0.5);
    expect(parseCustomZoom("abc", 1.2)).toBe(1.2);
  });
});
