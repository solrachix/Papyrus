import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("comic balloon finder", () => {
  it("finds the balloon under the tap and nothing on the art", () => {
    const root = resolve(process.cwd(), "packages/engine-native");
    const directory = mkdtempSync(join(tmpdir(), "papyrus-comic-balloon-"));
    const executable = join(directory, "balloon-test");
    try {
      execFileSync(process.env.CXX || "c++", [
        "-std=c++17", "-O1", "-Wall", "-Wextra", "-Werror", "-fsanitize=address,undefined",
        `-I${join(root, "vendor/libarchive")}`,
        join(root, "vendor/libarchive/PapyrusComicBalloon.cpp"),
        join(root, "tests/PapyrusComicBalloonTest.cpp"),
        "-o", executable,
      ]);
      execFileSync(executable);
      expect(true).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 60_000);
});
