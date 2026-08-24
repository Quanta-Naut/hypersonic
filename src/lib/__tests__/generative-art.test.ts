import { describe, expect, it } from "vitest";
import { DISCOVERY_MODES } from "@/engine";
import { MODE_ART } from "@/lib/artwork/generative";

describe("generative playlist artwork", () => {
  it("assigns an art style to every discovery mode", () => {
    for (const m of DISCOVERY_MODES) {
      expect(MODE_ART[m.id], `missing art style for mode "${m.id}"`).toBeDefined();
    }
  });

  it("uses a distinct style per mode", () => {
    const styles = DISCOVERY_MODES.map((m) => MODE_ART[m.id]);
    expect(new Set(styles).size).toBe(styles.length);
  });
});
