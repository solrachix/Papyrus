import { describe, expect, it } from "vitest";
import { estimateTextWidth, getBalloonTarget, inkFor, layoutBalloonText } from "./comicBalloonLayout";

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

describe("translated text in the balloon", () => {
  const size = { width: 320, height: 160 };
  /** An ellipse with a thin tail at the bottom. */
  const oval = Array.from({ length: 48 }, (_, row) => {
    if (row >= 40) return [0.2, 0.26];
    const y = (row + 0.5) / 20 - 1;
    const half = Math.sqrt(1 - y * y) * 0.46;
    return [0.5 - half, 0.5 + half];
  }).flat();

  it("keeps every line inside the outline, in order", () => {
    const text = "Não sei o que você está procurando, mas aqui não tem nada parecido com isso";
    const layout = layoutBalloonText(text, oval, size)!;
    expect(layout.lines.map((line) => line.text).join(" ")).toBe(text);
    expect(layout.lines.length).toBeGreaterThan(1);
    for (const line of layout.lines) {
      expect(estimateTextWidth(line.text) * layout.fontSize).toBeLessThanOrEqual(line.width);
      for (const y of [line.y + layout.lineHeight * 0.1, line.y + layout.lineHeight * 0.9]) {
        const row = Math.floor((y / size.height) * 48);
        expect(line.x).toBeGreaterThanOrEqual(oval[row * 2]! * size.width - 0.01);
        expect(line.x + line.width).toBeLessThanOrEqual(oval[row * 2 + 1]! * size.width + 0.01);
      }
      expect(line.y + layout.lineHeight).toBeLessThanOrEqual((40 / 48) * size.height + 0.01);
    }
  });
  it("writes a short line large and a long one small", () => {
    const short = layoutBalloonText("Olá!", oval, size)!;
    const long = layoutBalloonText("palavra ".repeat(22), oval, size)!;
    expect(short.fontSize).toBe(34);
    expect(long.fontSize).toBeLessThan(short.fontSize);
  });
  it("keeps the lines on one axis when the last rows lean to a side", () => {
    const leaning = Array.from({ length: 48 }, (_, row) => (row < 30 ? [0.1, 0.9] : [0.3, 0.9])).flat();
    const { lines } = layoutBalloonText("Cenoura! Você é tão fofo por ter pensado em me trazer ao concurso!", leaning, size)!;
    const centres = lines.map((line) => line.x + line.width / 2);
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThan(1);
  });
  it("gives up when the text cannot fit or there is no room", () => {
    expect(layoutBalloonText("palavra ".repeat(300), oval, size)).toBeNull();
    expect(layoutBalloonText("Olá", new Array(96).fill(0), size)).toBeNull();
    expect(layoutBalloonText(" ", oval, size)).toBeNull();
  });
  it("chooses the ink by the paper", () => {
    expect(inkFor("#fefefe")).toBe("#111111");
    expect(inkFor("#204020")).toBe("#ffffff");
  });
});
