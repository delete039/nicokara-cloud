import { describe, expect, it } from "vitest";

import {
  buildKirakaraProject,
  kirakaraLinePlainText,
  serializeKirakaraLrc,
} from "./kirakara-project";
import {
  assertKirakaraPlayerProject,
  parseKirakaraPlayerKrl,
} from "./kirakara-player-parser";
import type { KirakaraRenderUnit, KirakaraTimeline } from "./kirakara-timeline";

function timelineWithUnits(
  text: string,
  reading: string,
  units: KirakaraRenderUnit[],
): KirakaraTimeline {
  return {
    confidence: 1,
    warnings: [],
    durationMs: units.at(-1)?.endMs ?? 0,
    lines: [{
      text,
      reading,
      startMs: units[0]?.startMs ?? 0,
      endMs: units.at(-1)?.endMs ?? 0,
      units,
    }],
  };
}

describe("Kirakara Player KRL parity", () => {
  it("keeps mixed kana and kanji runs on their own ruby groups", () => {
    const timeline = timelineWithUnits("無き声", "なきこえ", [{
      text: "無き声",
      reading: "なきこえ",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "な", startMs: 1000, endMs: 1250, matched: true },
        { reading: "き", startMs: 1250, endMs: 1500, matched: true },
        { reading: "こ", startMs: 1500, endMs: 1700, matched: true },
        { reading: "え", startMs: 1700, endMs: 2000, matched: true },
      ],
      ruby: [
        { text: "な", startCharacter: 0, endCharacter: 1 },
        { text: "こえ", startCharacter: 2, endCharacter: 3 },
      ],
    }]);

    const lyrics = parseKirakaraPlayerKrl(buildKirakaraProject(timeline));
    const chars = lyrics[0].chars;

    expect(chars.map(({ text }) => text)).toEqual(["無", "き", "声"]);
    expect(chars.map(({ startTime }) => startTime)).toEqual([
      expect.closeTo(1, 2),
      expect.closeTo(1.25, 2),
      expect.closeTo(1.5, 2),
    ]);
    expect(chars.map(({ endTime }) => endTime)).toEqual([
      expect.closeTo(1.25, 2),
      expect.closeTo(1.5, 2),
      expect.closeTo(2, 2),
    ]);
    expect(chars[0].ruby).toBe("な");
    expect(chars[0].rubySpan).toBe(1);
    expect(chars[1].ruby).toBeNull();
    expect(chars[2].ruby).toBe("こえ");
    expect(chars[2].rubySpan).toBe(1);
    expect(chars[2].rubyChars?.map(({ char }) => char)).toEqual(["こ", "え"]);
    expect(chars[2].rubyChars?.map(({ offsetSec }) => offsetSec)).toEqual([
      expect.closeTo(0, 2),
      expect.closeTo(0.2, 2),
    ]);

    const withRomaji = parseKirakaraPlayerKrl(
      buildKirakaraProject(timeline, undefined, { includeRomaji: true }),
    )[0].chars;
    expect(withRomaji.map(({ text }) => text)).toEqual(["無", "き", "声"]);
    expect(withRomaji.map(({ ruby2 }) => ruby2)).toEqual(["na", "ki", "koe"]);
    expect(withRomaji[2].ruby2Chars?.map(({ char }) => char)).toEqual(["ko", "e"]);
  });

  it("respects an explicit empty ruby list instead of re-adding kanji ruby", () => {
    const timeline = timelineWithUnits("君", "きみ", [{
      text: "君",
      reading: "きみ",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "き", startMs: 1000, endMs: 1500, matched: true },
        { reading: "み", startMs: 1500, endMs: 2000, matched: true },
      ],
      ruby: [],
    }]);

    const lrc = serializeKirakaraLrc(timeline);
    expect(lrc).not.toContain("{君|");

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["君"]);
    expect(chars[0].ruby).toBeNull();
  });

  it("writes explicit timestamps for punctuation and whitespace units", () => {
    const timeline = timelineWithUnits("君、 の", "きみの", [
      {
        text: "君",
        reading: "きみ",
        startMs: 1000,
        endMs: 1400,
        moras: [
          { reading: "き", startMs: 1000, endMs: 1200, matched: true },
          { reading: "み", startMs: 1200, endMs: 1400, matched: true },
        ],
      },
      { text: "、", reading: "", startMs: 1400, endMs: 1600, moras: [] },
      { text: " ", reading: "", startMs: 1600, endMs: 1800, moras: [] },
      {
        text: "の",
        reading: "の",
        startMs: 1800,
        endMs: 2000,
        moras: [
          { reading: "の", startMs: 1800, endMs: 2000, matched: true },
        ],
      },
    ]);

    const lrc = serializeKirakaraLrc(timeline);
    expect(lrc).toContain("[00:01:40]、[00:01:60] ");

    const lyrics = parseKirakaraPlayerKrl(buildKirakaraProject(timeline));
    const chars = lyrics[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["君", "、", " ", "の"]);
    expect(chars.map(({ startTime }) => startTime)).toEqual([
      expect.closeTo(1, 2),
      expect.closeTo(1.4, 2),
      expect.closeTo(1.6, 2),
      expect.closeTo(1.8, 2),
    ]);
    expect(chars.map(({ endTime }) => endTime)).toEqual([
      expect.closeTo(1.4, 2),
      expect.closeTo(1.6, 2),
      expect.closeTo(1.8, 2),
      expect.closeTo(2, 2),
    ]);
  });

  it("anchors leading and trailing spaces so Player line trimming cannot drop them", () => {
    const timeline = timelineWithUnits(" 君 ", "きみ", [
      { text: " ", reading: "", startMs: 1000, endMs: 1100, moras: [] },
      {
        text: "君",
        reading: "きみ",
        startMs: 1100,
        endMs: 1500,
        moras: [
          { reading: "き", startMs: 1100, endMs: 1300, matched: true },
          { reading: "み", startMs: 1300, endMs: 1500, matched: true },
        ],
      },
      { text: " ", reading: "", startMs: 1500, endMs: 1600, moras: [] },
    ]);

    const lrc = serializeKirakaraLrc(timeline);
    expect(lrc).toBe(
      "[00:01:00] {君|[00:01:10]き[00:01:30]み}[00:01:50] [00:01:60]",
    );

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual([" ", "君", " "]);
    expect(chars[0].startTime).toBeCloseTo(1, 2);
    expect(chars[0].endTime).toBeCloseTo(1.1, 2);
    expect(chars[2].startTime).toBeCloseTo(1.5, 2);
    expect(chars[2].endTime).toBeCloseTo(1.6, 2);
  });

  it("uses per-character tags without losing uneven mora timing", () => {
    const timeline = timelineWithUnits("そう", "そう", [{
      text: "そう",
      reading: "そう",
      startMs: 1000,
      endMs: 1600,
      moras: [
        { reading: "そ", startMs: 1000, endMs: 1200, matched: true },
        { reading: "う", startMs: 1200, endMs: 1600, matched: true },
      ],
    }]);

    const lrc = serializeKirakaraLrc(timeline);
    expect(lrc).toBe("[00:01:00]そ[00:01:20]う[00:01:60]");

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["そ", "う"]);
    expect(chars[0].startTime).toBeCloseTo(1, 2);
    expect(chars[0].endTime).toBeCloseTo(1.2, 2);
    expect(chars[1].startTime).toBeCloseTo(1.2, 2);
    expect(chars[1].endTime).toBeCloseTo(1.6, 2);
  });

  it("escapes plain text that would otherwise become a Player role tag", () => {
    const timeline = timelineWithUnits("【@miku】", "【@miku】", [{
      text: "【@miku】",
      reading: "【@miku】",
      startMs: 1000,
      endMs: 2000,
      moras: [],
    }]);

    const lrc = serializeKirakaraLrc(timeline);
    expect(lrc.startsWith("[00:01:00]\\【")).toBe(true);
    expect(lrc).not.toContain("【@miku】");

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text).join("")).toBe("【@miku】");
    expect(chars.every(({ roles }) => !roles || roles.length === 0)).toBe(true);
  });

  it("keeps romaji timing when the base text is kana only", () => {
    const timeline = timelineWithUnits("そう", "そう", [{
      text: "そう",
      reading: "そう",
      startMs: 1000,
      endMs: 1600,
      moras: [
        { reading: "そ", startMs: 1000, endMs: 1200, matched: true },
        { reading: "う", startMs: 1200, endMs: 1600, matched: true },
      ],
      romajiMoras: ["so", "u"],
    }]);

    const lrc = serializeKirakaraLrc(timeline, { includeRomaji: true });
    expect(lrc).toContain("{そう|>[00:01:00]so[00:01:20]u}");

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline, undefined, {
      includeRomaji: true,
    }))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["そ", "う"]);
    expect(chars[0].ruby2).toBe("sou");
    expect(chars[0].ruby2Chars?.map(({ char }) => char)).toEqual(["so", "u"]);
    expect(chars[0].ruby2Chars?.map(({ offsetSec }) => offsetSec)).toEqual([
      expect.closeTo(0, 2),
      expect.closeTo(0.2, 2),
    ]);
  });

  it("uses the Player's own entry buffer instead of a fixed two seconds", () => {
    const timeline = timelineWithUnits("君", "きみ", [{
      text: "君",
      reading: "きみ",
      startMs: 5000,
      endMs: 6000,
      moras: [
        { reading: "き", startMs: 5000, endMs: 5500, matched: true },
        { reading: "み", startMs: 5500, endMs: 6000, matched: true },
      ],
    }]);

    const lyrics = parseKirakaraPlayerKrl(buildKirakaraProject(timeline));
    expect(lyrics[0].entryTime).toBeCloseTo(5 - (0.666 + 0.5 + 3), 2);
  });

  it("keeps punctuation between ruby runs on the reading boundary", () => {
    const timeline = timelineWithUnits("君、の", "きみの", [{
      text: "君、の",
      reading: "きみの",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "き", startMs: 1000, endMs: 1200, matched: true },
        { reading: "み", startMs: 1200, endMs: 1400, matched: true },
        { reading: "の", startMs: 1400, endMs: 2000, matched: true },
      ],
      ruby: [
        { text: "きみ", startCharacter: 0, endCharacter: 1 },
        { text: "の", startCharacter: 2, endCharacter: 3 },
      ],
    }]);

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["君", "、", "の"]);
    expect(chars.map(({ startTime }) => startTime)).toEqual([
      expect.closeTo(1, 2),
      expect.closeTo(1.4, 2),
      expect.closeTo(1.4, 2),
    ]);
    expect(chars.map(({ endTime }) => endTime)).toEqual([
      expect.closeTo(1.4, 2),
      expect.closeTo(1.4, 2),
      expect.closeTo(2, 2),
    ]);
    expect(chars.every((char) => char.endTime >= char.startTime)).toBe(true);
  });

  it("does not pull trailing punctuation back over the sung character", () => {
    const timeline = timelineWithUnits("君、", "きみ", [{
      text: "君、",
      reading: "きみ",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "き", startMs: 1000, endMs: 1500, matched: true },
        { reading: "み", startMs: 1500, endMs: 2000, matched: true },
      ],
      ruby: [{ text: "きみ", startCharacter: 0, endCharacter: 1 }],
    }]);

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["君", "、"]);
    expect(chars[0].startTime).toBeCloseTo(1, 2);
    expect(chars[0].endTime).toBeCloseTo(2, 2);
    expect(chars[1].startTime).toBeCloseTo(2, 2);
    expect(chars[1].endTime).toBeCloseTo(2, 2);
  });

  it("keeps uneven timing for non-kana plain text", () => {
    const timeline = timelineWithUnits("ABC", "ABC", [{
      text: "ABC",
      reading: "ABC",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "A", startMs: 1000, endMs: 1100, matched: true },
        { reading: "B", startMs: 1100, endMs: 1200, matched: true },
        { reading: "C", startMs: 1200, endMs: 2000, matched: true },
      ],
    }]);

    const chars = parseKirakaraPlayerKrl(buildKirakaraProject(timeline))[0].chars;
    expect(chars.map(({ text }) => text)).toEqual(["A", "B", "C"]);
    expect(chars.map(({ startTime }) => startTime)).toEqual([
      expect.closeTo(1, 2),
      expect.closeTo(1.1, 2),
      expect.closeTo(1.2, 2),
    ]);
    expect(chars.map(({ endTime }) => endTime)).toEqual([
      expect.closeTo(1.1, 2),
      expect.closeTo(1.2, 2),
      expect.closeTo(2, 2),
    ]);
  });

  it("keeps config-only timestamps and trailing commas out of the lyrics", () => {
    const timeline = timelineWithUnits("君", "きみ", [{
      text: "君",
      reading: "きみ",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "き", startMs: 1000, endMs: 1500, matched: true },
        { reading: "み", startMs: 1500, endMs: 2000, matched: true },
      ],
    }]);
    const project = buildKirakaraProject(timeline).replace(
      '"groups": []',
      '"groups": [{"kind":"title","value":"[00:01:00] fake lyric"}],',
    );

    const lyrics = parseKirakaraPlayerKrl(project);
    expect(lyrics).toHaveLength(1);
    expect(lyrics[0].chars.map(({ text }) => text)).toEqual(["君"]);
  });

  it("checks playable lines and their text instead of blank source lines", () => {
    const timeline: KirakaraTimeline = {
      confidence: 1,
      warnings: [],
      durationMs: 2000,
      lines: [
        { text: "", reading: "", startMs: 500, endMs: 800, units: [] },
        {
          text: "君",
          reading: "きみ",
          startMs: 1000,
          endMs: 2000,
          units: [{
            text: "君",
            reading: "きみ",
            startMs: 1000,
            endMs: 2000,
            moras: [
              { reading: "き", startMs: 1000, endMs: 1500, matched: true },
              { reading: "み", startMs: 1500, endMs: 2000, matched: true },
            ],
          }],
        },
      ],
    };
    const project = buildKirakaraProject(timeline);
    const expectedLines = timeline.lines
      .map(kirakaraLinePlainText)
      .filter((line) => line.length > 0);

    expect(expectedLines).toEqual(["君"]);
    expect(() =>
      assertKirakaraPlayerProject(project, expectedLines.length, expectedLines)
    ).not.toThrow();
    expect(() =>
      assertKirakaraPlayerProject(project, 1, ["君、"])
    ).toThrow("文本");
  });
});
