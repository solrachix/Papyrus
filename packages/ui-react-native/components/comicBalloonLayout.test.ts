import { describe, expect, it } from "vitest";
import { getBalloonTarget } from "./comicBalloonLayout";

const container = { width: 400, height: 800 };

describe("comic balloon layout", () => {
  it("fills the width and stays inside the screen, near the balloon", () => {
    const target = getBalloonTarget({ x: 300, y: 10, width: 90, height: 45 }, container)!;
    expect(target.width).toBeCloseTo(360);
    expect(target.height).toBeCloseTo(180);
    expect(target.x).toBeCloseTo(20);
    expect(target.y).toBe(72);
    const middle = getBalloonTarget({ x: 100, y: 400, width: 90, height: 45 }, container)!;
    expect(middle.y + middle.height / 2).toBeCloseTo(422.5);
  });
  it("limits tall balloons by height and tiny ones by enlargement", () => {
    expect(getBalloonTarget({ x: 100, y: 300, width: 40, height: 120 }, container)!.height).toBeCloseTo(400);
    expect(getBalloonTarget({ x: 100, y: 300, width: 20, height: 10 }, container)!.width).toBeCloseTo(140);
  });
  it("shrinks a balloon already wider than the screen because of the page zoom", () => {
    const target = getBalloonTarget({ x: -200, y: 300, width: 800, height: 300 }, container)!;
    expect(target.width).toBeCloseTo(360);
    expect(target.x).toBeCloseTo(20);
  });
  it("has no place without sizes", () => {
    expect(getBalloonTarget({ x: 0, y: 0, width: 0, height: 10 }, container)).toBeNull();
    expect(getBalloonTarget({ x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 0 })).toBeNull();
  });
});
