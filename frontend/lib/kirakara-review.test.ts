import { describe, expect, it } from "vitest";

import {
  activeKirakaraFrame,
  type KirakaraTimeline,
} from "./kirakara-timeline";
import {
  applyLineEdgeOffset,
  applyLineOffset,
  applyTimelineOffset,
  distributeMoraRange,
  timelineDragOffsetMs,
  timelineReviewPayload,
  updateLineRange,
  updateMoraBoundary,
  updateOuterMoraEdge,
  updateUnitReading,
  updateUnitText,
} from "./kirakara-review";
import { DEFAULT_KIRAKARA_STYLE } from "./kirakara-style";

const timeline: KirakaraTimeline = {
  confidence: 0.9,
  warnings: [],
  durationMs: 3000,
  lines: [
    {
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
          moras: [],
        },
      ],
    },
  ],
};

const overlappingBoundaryTimeline: KirakaraTimeline = {
  confidence: 0.8,
  warnings: ["overlapping_mora_boundaries"],
  durationMs: 2000,
  lines: [{
    text: "あいうえ",
    reading: "あいうえ",
    startMs: 1000,
    endMs: 2000,
    units: [{
      text: "あいうえ",
      reading: "あいうえ",
      startMs: 1000,
      endMs: 2000,
      moras: [
        { reading: "あ", startMs: 1000, endMs: 1500, matched: true },
        { reading: "い", startMs: 1500, endMs: 1500, matched: false },
        { reading: "う", startMs: 1500, endMs: 1500, matched: false },
        { reading: "え", startMs: 1500, endMs: 2000, matched: true },
      ],
    }],
  }],
};

describe("Kirakara timeline review", () => {
  it("converts a horizontal timeline drag to a millisecond offset", () => {
    expect(timelineDragOffsetMs(75, 600, 4000)).toBe(500);
    expect(timelineDragOffsetMs(-150, 600, 4000)).toBe(-1000);
    expect(timelineDragOffsetMs(100, 0, 4000)).toBe(0);
  });

  it("moves one line with every token and mora by the same offset", () => {
    const updated = applyLineOffset(timeline, 0, 750);

    expect(updated.lines[0]).toMatchObject({ startMs: 1750, endMs: 3750 });
    expect(updated.lines[0].units[0]).toMatchObject({
      startMs: 1750,
      endMs: 2750,
    });
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 1750, endMs: 2250, matched: true },
      { reading: "み", startMs: 2250, endMs: 2750, matched: true },
    ]);
    expect(updated.lines[0].units[1]).toMatchObject({
      startMs: 2750,
      endMs: 3750,
    });
    expect(updated.durationMs).toBe(3750);
  });

  it("resizes a line start and proportionally adapts every token and mora", () => {
    const updated = applyLineEdgeOffset(timeline, 0, "start", 500);

    expect(updated.lines[0]).toMatchObject({ startMs: 1500, endMs: 3000 });
    expect(updated.lines[0].units[0]).toMatchObject({
      startMs: 1500,
      endMs: 2250,
    });
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 1500, endMs: 1875, matched: true },
      { reading: "み", startMs: 1875, endMs: 2250, matched: true },
    ]);
    expect(updated.lines[0].units[1]).toMatchObject({
      startMs: 2250,
      endMs: 3000,
    });
  });

  it("resizes a line end and proportionally adapts every token and mora", () => {
    const updated = applyLineEdgeOffset(timeline, 0, "end", 2000);

    expect(updated.lines[0]).toMatchObject({ startMs: 1000, endMs: 5000 });
    expect(updated.lines[0].units[0]).toMatchObject({
      startMs: 1000,
      endMs: 3000,
    });
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 1000, endMs: 2000, matched: true },
      { reading: "み", startMs: 2000, endMs: 3000, matched: true },
    ]);
    expect(updated.lines[0].units[1]).toMatchObject({
      startMs: 3000,
      endMs: 5000,
    });
    expect(updated.durationMs).toBe(5000);
  });

  it("REQ-MORA-EDGE-01 keeps the line start aligned with the adjusted first Mora", () => {
    const updated = updateOuterMoraEdge(timeline, 0, "start", 1200);

    expect(updated.lines[0]).toMatchObject({ startMs: 1200, endMs: 3000 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 1200, endMs: 2000 });
    expect(updated.lines[0].units[0].moras[0]).toMatchObject({ startMs: 1200, endMs: 1500 });
    expect(updated.lines[0].units[0].moras[1]).toEqual(timeline.lines[0].units[0].moras[1]);
  });

  it("REQ-MORA-EDGE-02 keeps the line end aligned with the adjusted last Mora", () => {
    const updated = updateOuterMoraEdge(timeline, 0, "end", 2800);

    expect(updated.lines[0]).toMatchObject({ startMs: 1000, endMs: 2800 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 1000, endMs: 2800 });
    expect(updated.lines[0].units[1]).toMatchObject({ startMs: 2000, endMs: 2800 });
    expect(updated.lines[0].units.flatMap((unit) => unit.moras).at(-1)).toMatchObject({ endMs: 2800 });
    expect(updated.lines[0].units[0].moras[0]).toEqual(timeline.lines[0].units[0].moras[0]);
    expect(updated.durationMs).toBe(2800);
  });

  it("evenly distributes all Mora in a line without changing its outer range", () => {
    const uneven: KirakaraTimeline = {
      ...timeline,
      lines: [{
        ...timeline.lines[0],
        units: [{
          ...timeline.lines[0].units[0],
          moras: [
            { reading: "き", startMs: 1000, endMs: 1200, matched: true },
            { reading: "み", startMs: 1800, endMs: 2000, matched: true },
          ],
        }, timeline.lines[0].units[1]],
      }],
    };
    const updated = distributeMoraRange(uneven, 0);
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 1000, endMs: 1500, matched: true },
      { reading: "み", startMs: 1500, endMs: 2000, matched: true },
    ]);
  });

  it("distributes a selected continuous Mora range and rejects gaps", () => {
    const source: KirakaraTimeline = {
      ...timeline,
      lines: [{
        ...timeline.lines[0],
        units: [{
          ...timeline.lines[0].units[0],
          moras: [
            { reading: "き", startMs: 1000, endMs: 1100, matched: true },
            { reading: "み", startMs: 1400, endMs: 1500, matched: true },
            { reading: "の", startMs: 1900, endMs: 2000, matched: true },
          ],
        }],
      }],
    };
    const updated = distributeMoraRange(source, 0, [0, 1]);
    expect(updated.lines[0].units[0].moras.slice(0, 2)).toEqual([
      { reading: "き", startMs: 1000, endMs: 1250, matched: true },
      { reading: "み", startMs: 1250, endMs: 1500, matched: true },
    ]);
    expect(() => distributeMoraRange(source, 0, [0, 2])).toThrow("连续的字");
  });

  it("keeps every token boundary synchronized after distributing a whole line", () => {
    const source: KirakaraTimeline = {
      ...timeline,
      durationMs: 2000,
      lines: [{
        ...timeline.lines[0],
        text: "甲乙",
        reading: "かきくけ",
        endMs: 2000,
        units: [
          {
            text: "甲",
            reading: "かき",
            startMs: 1000,
            endMs: 1300,
            moras: [
              { reading: "か", startMs: 1000, endMs: 1100, matched: true },
              { reading: "き", startMs: 1100, endMs: 1300, matched: true },
            ],
          },
          {
            text: "乙",
            reading: "くけ",
            startMs: 1700,
            endMs: 2000,
            moras: [
              { reading: "く", startMs: 1700, endMs: 1800, matched: true },
              { reading: "け", startMs: 1800, endMs: 2000, matched: true },
            ],
          },
        ],
      }],
    };

    const updated = distributeMoraRange(source, 0);
    expect(updated.lines[0].units.map(({ startMs, endMs }) => [startMs, endMs]))
      .toEqual([[1000, 1500], [1500, 2000]]);

    const frame = activeKirakaraFrame(updated, 1600);
    expect(frame?.lines[0].units.map((unit) => unit.characters)).toEqual([
      [
        { text: "甲", progress: 1 },
      ],
      [
        { text: "乙", progress: expect.closeTo(0.2, 5) },
      ],
    ]);
  });

  it("distributes punctuation and whitespace units with the surrounding Mora", () => {
    const source: KirakaraTimeline = {
      ...timeline,
      durationMs: 2000,
      lines: [{
        ...timeline.lines[0],
        text: "君、の",
        reading: "きみの",
        startMs: 1000,
        endMs: 2000,
        units: [
          {
            text: "君",
            reading: "きみ",
            startMs: 1000,
            endMs: 1500,
            moras: [
              { reading: "き", startMs: 1000, endMs: 1250, matched: true },
              { reading: "み", startMs: 1250, endMs: 1500, matched: true },
            ],
          },
          {
            text: "、",
            reading: "",
            startMs: 1500,
            endMs: 1600,
            moras: [],
          },
          {
            text: " ",
            reading: "",
            startMs: 1600,
            endMs: 1600,
            moras: [],
          },
          {
            text: "の",
            reading: "の",
            startMs: 1600,
            endMs: 2000,
            moras: [
              { reading: "の", startMs: 1600, endMs: 2000, matched: true },
            ],
          },
        ],
      }],
    };

    const updated = distributeMoraRange(source, 0);
    expect(updated.lines[0].units.map(({ startMs, endMs }) => [startMs, endMs]))
      .toEqual([
        [1000, 1400],
        [1400, 1600],
        [1600, 1800],
        [1800, 2000],
      ]);
    expect(() => timelineReviewPayload(updated)).not.toThrow();
  });

  it("ripples neighboring lines instead of clamping a dragged line", () => {
    const withNeighbors: KirakaraTimeline = {
      ...timeline,
      durationMs: 4500,
      lines: [
        {
          text: "前",
          reading: "まえ",
          startMs: 0,
          endMs: 800,
          units: [
            { text: "前", reading: "まえ", startMs: 0, endMs: 800, moras: [] },
          ],
        },
        timeline.lines[0],
        {
          text: "後",
          reading: "あと",
          startMs: 3500,
          endMs: 4500,
          units: [
            { text: "後", reading: "あと", startMs: 3500, endMs: 4500, moras: [] },
          ],
        },
      ],
    };

    const movedRight = applyLineOffset(withNeighbors, 1, 1000);
    expect(movedRight.lines[1]).toMatchObject({ startMs: 2000, endMs: 4000 });
    expect(movedRight.lines[1].units[0].moras[0]).toMatchObject({
      startMs: 2000,
      endMs: 2500,
    });
    expect(movedRight.lines[2]).toMatchObject({ startMs: 4000, endMs: 4500 });

    const movedIntoPreviousGap = applyLineOffset(withNeighbors, 1, -400);
    expect(movedIntoPreviousGap.lines[0]).toMatchObject({ startMs: 0, endMs: 600 });
    expect(movedIntoPreviousGap.lines[1]).toMatchObject({ startMs: 600, endMs: 2600 });

    const movedLeft = applyLineOffset(withNeighbors, 1, -1000);
    expect(movedLeft.lines[1]).toMatchObject({ startMs: 800, endMs: 2800 });
    expect(movedLeft.lines[1].units[0]).toMatchObject({
      startMs: 800,
      endMs: 1800,
    });

    const resizedStart = applyLineEdgeOffset(withNeighbors, 1, "start", -1000);
    expect(resizedStart.lines[1]).toMatchObject({ startMs: 800, endMs: 3000 });
    expect(resizedStart.lines[1].units[0]).toMatchObject({
      startMs: 800,
      endMs: 1900,
    });

    const resizedEnd = applyLineEdgeOffset(withNeighbors, 1, "end", 1000);
    expect(resizedEnd.lines[1]).toMatchObject({ startMs: 1000, endMs: 3500 });
    expect(resizedEnd.lines[1].units[0]).toMatchObject({
      startMs: 1000,
      endMs: 2250,
    });
  });

  it("clamps a negative line move without collapsing token durations", () => {
    const updated = applyLineOffset(timeline, 0, -1500);

    expect(updated.lines[0]).toMatchObject({ startMs: 0, endMs: 2000 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 0, endMs: 1000 });
    expect(updated.lines[0].units[0].moras[1]).toMatchObject({
      startMs: 500,
      endMs: 1000,
    });
  });

  it("rescales token and mora timing when a line range changes", () => {
    const updated = updateLineRange(timeline, 0, 2000, 6000);

    expect(updated.lines[0]).toMatchObject({ startMs: 2000, endMs: 6000 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 2000, endMs: 4000 });
    expect(updated.lines[0].units[0].moras[0]).toMatchObject({
      startMs: 2000,
      endMs: 3000,
    });
    expect(updated.durationMs).toBe(6000);
  });

  it("redistributes collapsed token and mora timing when a zero-length line is repaired", () => {
    const collapsed: KirakaraTimeline = {
      confidence: 0,
      warnings: ["partial_alignment"],
      durationMs: 25050,
      lines: [{
        text: "僕ら、",
        reading: "ぼくら、",
        startMs: 25050,
        endMs: 25050,
        units: [
          {
            text: "僕ら",
            reading: "ぼくら",
            startMs: 25050,
            endMs: 25050,
            moras: [
              { reading: "ぼく", startMs: 25050, endMs: 25050, matched: false },
              { reading: "ら", startMs: 25050, endMs: 25050, matched: false },
            ],
          },
          {
            text: "は",
            reading: "は",
            startMs: 25050,
            endMs: 25050,
            moras: [
              { reading: "は", startMs: 25050, endMs: 25050, matched: false },
            ],
          },
          {
            text: "、",
            reading: "、",
            startMs: 25050,
            endMs: 25050,
            moras: [],
          },
        ],
      }],
    };

    const updated = updateLineRange(collapsed, 0, 20000, 23000);

    expect(updated.lines[0]).toMatchObject({ startMs: 20000, endMs: 23000 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 20000, endMs: 22000 });
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "ぼく", startMs: 20000, endMs: 21000, matched: false },
      { reading: "ら", startMs: 21000, endMs: 22000, matched: false },
    ]);
    expect(updated.lines[0].units[1]).toMatchObject({ startMs: 22000, endMs: 23000 });
    expect(updated.lines[0].units[1].moras[0]).toMatchObject({
      startMs: 22000,
      endMs: 23000,
    });
    expect(updated.lines[0].units[2]).toMatchObject({ startMs: 23000, endMs: 23000 });

    const adjusted = updateMoraBoundary(updated, 0, 0, 20500);
    expect(adjusted.lines[0].units[0].moras[0]).toMatchObject({ endMs: 20500 });
    expect(adjusted.lines[0].units[0].moras[1]).toMatchObject({ startMs: 20500 });
  });

  it("moves one boundary shared by two moras", () => {
    const updated = updateMoraBoundary(timeline, 0, 0, 1750);

    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 1000, endMs: 1750, matched: true },
      { reading: "み", startMs: 1750, endMs: 2000, matched: true },
    ]);
    expect(updated.lines[0]).toMatchObject({ startMs: 1000, endMs: 3000 });
  });

  it("moves a selected boundary right out of an overlapping mora cluster", () => {
    const updated = updateMoraBoundary(overlappingBoundaryTimeline, 0, 1, 1600);
    const moras = updated.lines[0].units[0].moras;

    expect(moras[1].endMs).toBe(1600);
    expect(moras[2].startMs).toBe(1600);
    expect(moras[2].endMs).toBeGreaterThanOrEqual(1600);
    expect(moras[3].startMs).toBe(moras[2].endMs);
    expect(updated.lines[0]).toMatchObject({ startMs: 1000, endMs: 2000 });
  });

  it("moves a selected boundary left out of an overlapping mora cluster", () => {
    const updated = updateMoraBoundary(overlappingBoundaryTimeline, 0, 1, 1400);
    const moras = updated.lines[0].units[0].moras;

    expect(moras[1].endMs).toBe(1400);
    expect(moras[2].startMs).toBe(1400);
    expect(moras[0].endMs).toBeLessThanOrEqual(1400);
    expect(moras[1].startMs).toBe(moras[0].endMs);
    expect(updated.lines[0]).toMatchObject({ startMs: 1000, endMs: 2000 });
  });

  it("keeps unit and punctuation timing continuous when expanding a boundary cluster", () => {
    const source: KirakaraTimeline = {
      ...overlappingBoundaryTimeline,
      lines: [{
        ...overlappingBoundaryTimeline.lines[0],
        text: "あ、いう、え",
        units: [
          {
            text: "あ",
            reading: "あ",
            startMs: 1000,
            endMs: 1500,
            moras: [
              { reading: "あ", startMs: 1000, endMs: 1500, matched: true },
            ],
          },
          { text: "、", reading: "、", startMs: 1500, endMs: 1500, moras: [] },
          {
            text: "いう",
            reading: "いう",
            startMs: 1500,
            endMs: 1500,
            moras: [
              { reading: "い", startMs: 1500, endMs: 1500, matched: false },
              { reading: "う", startMs: 1500, endMs: 1500, matched: false },
            ],
          },
          { text: "、", reading: "、", startMs: 1500, endMs: 1500, moras: [] },
          {
            text: "え",
            reading: "え",
            startMs: 1500,
            endMs: 2000,
            moras: [
              { reading: "え", startMs: 1500, endMs: 2000, matched: true },
            ],
          },
        ],
      }],
    };

    const updated = updateMoraBoundary(source, 0, 1, 1600);
    const units = updated.lines[0].units;

    expect(units[1]).toMatchObject({ startMs: 1500, endMs: 1500 });
    expect(units[2]).toMatchObject({ startMs: 1500, endMs: 1610 });
    expect(units[2].moras).toEqual([
      { reading: "い", startMs: 1500, endMs: 1600, matched: false },
      { reading: "う", startMs: 1600, endMs: 1610, matched: false },
    ]);
    expect(units[3]).toMatchObject({ startMs: 1610, endMs: 1610 });
    expect(units[4]).toMatchObject({ startMs: 1610, endMs: 2000 });
    expect(units[4].moras[0]).toMatchObject({ startMs: 1610, endMs: 2000 });
  });

  it("clamps an ordinary boundary without pushing its neighbors", () => {
    const source: KirakaraTimeline = {
      ...overlappingBoundaryTimeline,
      lines: [{
        ...overlappingBoundaryTimeline.lines[0],
        units: [{
          ...overlappingBoundaryTimeline.lines[0].units[0],
          moras: [
            { reading: "あ", startMs: 1000, endMs: 1300, matched: true },
            { reading: "い", startMs: 1300, endMs: 1500, matched: true },
            { reading: "う", startMs: 1500, endMs: 1700, matched: true },
            { reading: "え", startMs: 1700, endMs: 2000, matched: true },
          ],
        }],
      }],
    };

    const updated = updateMoraBoundary(source, 0, 1, 1900);
    const moras = updated.lines[0].units[0].moras;

    expect(moras[1].endMs).toBe(1690);
    expect(moras[2]).toMatchObject({ startMs: 1690, endMs: 1700 });
    expect(moras[3]).toMatchObject({ startMs: 1700, endMs: 2000 });
  });

  it("moves a mora boundary across token and punctuation units", () => {
    const source: KirakaraTimeline = {
      ...timeline,
      lines: [{
        ...timeline.lines[0],
        text: "君、の",
        units: [
          timeline.lines[0].units[0],
          { text: "、", reading: "、", startMs: 2000, endMs: 2000, moras: [] },
          {
            text: "の",
            reading: "の",
            startMs: 2200,
            endMs: 3000,
            moras: [
              { reading: "の", startMs: 2200, endMs: 3000, matched: true },
            ],
          },
        ],
      }],
    };

    const updated = updateMoraBoundary(source, 0, 1, 2100);

    expect(updated.lines[0].units[0]).toMatchObject({ endMs: 2100 });
    expect(updated.lines[0].units[0].moras[1]).toMatchObject({ endMs: 2100 });
    expect(updated.lines[0].units[1]).toMatchObject({ startMs: 2100, endMs: 2100 });
    expect(updated.lines[0].units[2]).toMatchObject({ startMs: 2100 });
    expect(updated.lines[0].units[2].moras[0]).toMatchObject({ startMs: 2100 });
  });

  it("offsets the complete timeline without producing negative timestamps", () => {
    const updated = applyTimelineOffset(timeline, -1500);

    expect(updated.lines[0]).toMatchObject({ startMs: 0, endMs: 2000 });
    expect(updated.lines[0].units[0]).toMatchObject({ startMs: 0, endMs: 1000 });
    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "き", startMs: 0, endMs: 500, matched: true },
      { reading: "み", startMs: 500, endMs: 1000, matched: true },
    ]);
  });

  it("rejects a manually entered line range that overlaps a neighbor", () => {
    const withNext: KirakaraTimeline = {
      ...timeline,
      durationMs: 5000,
      lines: [
        timeline.lines[0],
        {
          text: "次",
          reading: "つぎ",
          startMs: 3500,
          endMs: 5000,
          units: [
            { text: "次", reading: "つぎ", startMs: 3500, endMs: 5000, moras: [] },
          ],
        },
      ],
    };

    expect(() => updateLineRange(withNext, 0, 1000, 3600)).toThrow(
      "第 1 行不能与下一行重叠",
    );
    expect(() => updateLineRange(withNext, 1, 2900, 5000)).toThrow(
      "第 2 行不能与上一行重叠",
    );
  });

  it("rejects zero-duration mora timing before sending a review", () => {
    const compressed = updateLineRange(timeline, 0, 0, 1);

    expect(() => timelineReviewPayload(compressed)).toThrow(
      "第 1 行第 1 个词元的第 1 个 Mora 时间无效",
    );
  });

  it("updates a token reading and rebuilds the line reading", () => {
    const updated = updateUnitReading(timeline, 0, 0, "きみ");

    expect(updated.lines[0].units[0].reading).toBe("きみ");
    expect(updated.lines[0].reading).toBe("きみの");
  });

  it("updates a token surface and rebuilds the line text without changing timing", () => {
    const updated = updateUnitText(timeline, 0, 0, "僕");

    expect(updated.lines[0].text).toBe("僕の");
    expect(updated.lines[0].units[0]).toMatchObject({
      text: "僕",
      reading: "きみ",
      startMs: 1000,
      endMs: 2000,
    });
    expect(updated.lines[0].units[0].moras).toEqual(
      timeline.lines[0].units[0].moras,
    );
  });

  it("rebuilds mora segments when a token reading changes", () => {
    const updated = updateUnitReading(timeline, 0, 0, "きょう");

    expect(updated.lines[0].units[0].moras).toEqual([
      { reading: "きょ", startMs: 1000, endMs: 1500, matched: true },
      { reading: "う", startMs: 1500, endMs: 2000, matched: true },
    ]);
  });

  it("serializes editable mora timing for cloud rendering", () => {
    expect(timelineReviewPayload(timeline)).toEqual({
      lines: [
        {
          start_ms: 1000,
          end_ms: 3000,
          tokens: [
            {
              surface: "君",
              reading: "きみ",
              start_ms: 1000,
              end_ms: 2000,
              moras: [
                { reading: "き", start_ms: 1000, end_ms: 1500 },
                { reading: "み", start_ms: 1500, end_ms: 2000 },
              ],
            },
            {
              surface: "の",
              reading: "の",
              start_ms: 2000,
              end_ms: 3000,
              moras: [],
            },
          ],
        },
      ],
    });
  });

  it("serializes the shared Kirakara style for cloud rendering", () => {
    expect(
      timelineReviewPayload(timeline, {
        ...DEFAULT_KIRAKARA_STYLE,
        fontSize: 72,
        upperY: 410,
      }).style,
    ).toMatchObject({ font_size: 72, upper_y: 410 });
  });

  it("serializes post-timing romaji and its independent render style for cloud export", () => {
    const exportTimeline: KirakaraTimeline = {
      ...timeline,
      lines: timeline.lines.map((line) => ({
        ...line,
        units: line.units.map((unit) => ({
          ...unit,
          romajiMoras: unit.text === "君" ? ["ki", "mi"] : ["no"],
          romajiPosition: "above" as const,
        })),
      })),
    };
    const payload = timelineReviewPayload(exportTimeline, {
      ...DEFAULT_KIRAKARA_STYLE,
      romajiFollowRuby: false,
      romajiSize: 42,
      romajiLetterSpacing: 7,
      romajiOffset: 11,
    });

    expect(payload.lines[0].tokens[0]).toMatchObject({
      romaji_moras: ["ki", "mi"],
      romaji_position: "above",
    });
    expect(payload.style).toMatchObject({
      romaji_follow_ruby: false,
      romaji_size: 42,
      romaji_letter_spacing: 7,
      romaji_offset: 11,
    });
  });
});
