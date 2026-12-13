import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { buildKirakaraProject } from "@/lib/kirakara-project";
import {
  assertKirakaraPlayerProject,
  parseKirakaraPlayerKrl,
} from "@/lib/kirakara-player-parser";
import type { KirakaraTimeline } from "@/lib/kirakara-timeline";

const vendorRoot = path.dirname(fileURLToPath(import.meta.url));

function walk(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

describe("vendored Kirakara Player engine", () => {
  it("matches the recorded upstream commit", () => {
    const upstream = JSON.parse(
      fs.readFileSync(path.join(vendorRoot, "UPSTREAM.json"), "utf8"),
    ) as { repository: string; commit: string };
    expect(upstream.repository).toBe("https://github.com/FMPeach/Kirakara-Player");
    expect(upstream.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("keeps every vendored file byte-identical to the manifest", () => {
    const manifest = new Map(
      fs.readFileSync(path.join(vendorRoot, "MANIFEST.sha256"), "utf8")
        .trim()
        .split("\n")
        .map((line) => {
          const [hash, relative] = line.split(/\s{2}/);
          return [relative, hash] as const;
        }),
    );
    for (const [relative, hash] of manifest) {
      const absolute = path.join(vendorRoot, relative);
      expect(fs.existsSync(absolute), relative).toBe(true);
      const actual = createHash("sha256")
        .update(fs.readFileSync(absolute))
        .digest("hex");
      expect(actual, relative).toBe(hash);
    }

    const actualFiles = walk(path.join(vendorRoot, "js"))
      .map((file) => path.relative(vendorRoot, file).split(path.sep).join("/"))
      .concat(["LICENSE", "README.upstream.md"])
      .sort();
    expect(actualFiles).toEqual([...manifest.keys()].sort());
  });

  it("parses explicit multiline pagination from the upstream engine", () => {
    const krl = [
      'config {"fontSize":62,"line1Y":450,"line2Y":563}',
      "",
      "【>LRC】",
      "[00:10:00]第一行[00:11:00]",
      "[00:12:00]第二行[00:13:00]",
      "[00:14:00]第三行[00:15:00]",
    ].join("\n");
    const lyrics = parseKirakaraPlayerKrl(krl);
    expect(lyrics).toHaveLength(3);
    expect(lyrics.paging?.enabled).toBe(true);
    expect(lyrics.map((line) => line.displayRow)).toEqual([1, 2, 3]);
    expect(lyrics.map((line) => line.alignment)).toEqual(["L", "R", "C"]);
  });

  it("parses our exported KRL with the upstream timings", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 3000,
      lines: [{
        text: "君の",
        reading: "きみの",
        startMs: 1000,
        endMs: 3000,
        units: [
          {
            text: "君",
            reading: "きみ",
            startMs: 1000,
            endMs: 2000,
            moras: [
              { reading: "き", startMs: 1000, endMs: 1500, matched: true },
              { reading: "み", startMs: 1500, endMs: 2000, matched: true },
            ],
          },
          {
            text: "の",
            reading: "の",
            startMs: 2000,
            endMs: 3000,
            moras: [
              { reading: "の", startMs: 2000, endMs: 3000, matched: true },
            ],
          },
        ],
      }],
    };

    const project = buildKirakaraProject(timeline);
    expect(() => assertKirakaraPlayerProject(project, 1)).not.toThrow();
    const lyrics = parseKirakaraPlayerKrl(project);
    expect(lyrics).toHaveLength(1);
    const [kanji, kana] = lyrics[0].chars;
    expect(kanji.text).toBe("君");
    expect(kanji.startTime).toBeCloseTo(1, 2);
    expect(kanji.endTime).toBeCloseTo(2, 2);
    expect(kanji.rubyChars?.map(({ char }) => char)).toEqual(["き", "み"]);
    expect(kana.text).toBe("の");
    expect(kana.startTime).toBeCloseTo(2, 2);
    expect(kana.endTime).toBeCloseTo(3, 2);
  });

  it("accepts multi-paragraph exports including punctuation", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 6000,
      lines: [
        {
          text: "君、",
          reading: "きみ",
          startMs: 1000,
          endMs: 2000,
          units: [
            {
              text: "君",
              reading: "きみ",
              startMs: 1000,
              endMs: 2000,
              moras: [
                { reading: "き", startMs: 1000, endMs: 1500, matched: true },
                { reading: "み", startMs: 1500, endMs: 2000, matched: true },
              ],
            },
            { text: "、", reading: "", startMs: 2000, endMs: 2000, moras: [] },
          ],
        },
        {
          text: "の",
          reading: "の",
          startMs: 5000,
          endMs: 6000,
          units: [{
            text: "の",
            reading: "の",
            startMs: 5000,
            endMs: 6000,
            moras: [
              { reading: "の", startMs: 5000, endMs: 6000, matched: true },
            ],
          }],
        },
      ],
    };

    const project = buildKirakaraProject(timeline);
    expect(() => assertKirakaraPlayerProject(project, 2)).not.toThrow();
    expect(() => assertKirakaraPlayerProject(project, 3)).toThrow("2/3");
    expect(parseKirakaraPlayerKrl(project).paging?.enabled).not.toBe(true);
  });
});
