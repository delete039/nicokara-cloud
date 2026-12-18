import {
  closeLineMoraGaps,
  kanjiRuby,
  splitReadingMoras,
  type KirakaraLine,
  type KirakaraMora,
  type KirakaraRenderUnit,
  type KirakaraTimeline,
} from "./kirakara-timeline";
import { kirakaraStylePayload, type KirakaraStyle } from "./kirakara-style";

export type TimelineReviewPayload = {
  source_revision?: string;
  base_saved_at?: string | null;
  lines: Array<{
    start_ms: number;
    end_ms: number;
    tokens: Array<{
      surface: string;
      reading: string;
      start_ms: number;
      end_ms: number;
      moras: Array<{
        reading: string;
        start_ms: number;
        end_ms: number;
      }>;
      romaji_moras?: string[];
      romaji_position?: "above" | "below";
    }>;
  }>;
  style?: ReturnType<typeof kirakaraStylePayload>;
};

export class TimelineReviewValidationError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = "TimelineReviewValidationError";
  }
}

function durationMs(timeline: KirakaraTimeline): number {
  return timeline.lines.reduce((latest, line) => Math.max(latest, line.endMs), 0);
}

export function timelineDragOffsetMs(
  deltaPixels: number,
  trackWidthPixels: number,
  timelineDurationMs: number,
): number {
  if (
    !Number.isFinite(deltaPixels) ||
    !Number.isFinite(trackWidthPixels) ||
    !Number.isFinite(timelineDurationMs) ||
    trackWidthPixels <= 0 ||
    timelineDurationMs <= 0
  ) return 0;
  return Math.round(deltaPixels / trackWidthPixels * timelineDurationMs);
}

function mapRange(value: number, oldStart: number, oldEnd: number, nextStart: number, nextEnd: number) {
  if (oldEnd <= oldStart) return nextStart;
  const ratio = (value - oldStart) / (oldEnd - oldStart);
  return Math.round(nextStart + ratio * (nextEnd - nextStart));
}

function scaleMora(
  mora: KirakaraMora,
  oldStart: number,
  oldEnd: number,
  nextStart: number,
  nextEnd: number,
): KirakaraMora {
  return {
    ...mora,
    startMs: mapRange(mora.startMs, oldStart, oldEnd, nextStart, nextEnd),
    endMs: mapRange(mora.endMs, oldStart, oldEnd, nextStart, nextEnd),
  };
}

function distributeMoras(
  moras: KirakaraMora[],
  startMs: number,
  endMs: number,
): KirakaraMora[] {
  const duration = Math.max(0, endMs - startMs);
  return moras.map((mora, index) => ({
    ...mora,
    startMs: startMs + Math.floor(duration * index / moras.length),
    endMs: startMs + Math.floor(duration * (index + 1) / moras.length),
  }));
}

type LineMoraReference = {
  unitIndex: number;
  moraIndex: number;
};

function distributeMoraReferences(line: KirakaraLine): LineMoraReference[] {
  return line.units.flatMap((unit, unitIndex) =>
    unit.moras.map((_, moraIndex) => ({ unitIndex, moraIndex })),
  );
}

function distributeMoraStart(line: KirakaraLine, reference: LineMoraReference): number {
  const unit = line.units[reference.unitIndex];
  return reference.moraIndex === 0
    ? unit.startMs
    : unit.moras[reference.moraIndex - 1].endMs;
}

function distributeMoraEnd(line: KirakaraLine, reference: LineMoraReference): number {
  const unit = line.units[reference.unitIndex];
  return reference.moraIndex === unit.moras.length - 1
    ? unit.endMs
    : unit.moras[reference.moraIndex].endMs;
}

/** Evenly distributes a continuous range of Mora while keeping its outer edges fixed. */
export function distributeMoraRange(
  timeline: KirakaraTimeline,
  lineIndex: number,
  moraIndexes?: number[],
): KirakaraTimeline {
  const line = timeline.lines[lineIndex];
  if (!line) throw new RangeError("歌词行不存在");
  const references = distributeMoraReferences(line);
  if (references.length === 0) throw new RangeError("当前歌词行没有可平分的字");

  const indexes = [...new Set(moraIndexes ?? references.map((_, index) => index))]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < references.length)
    .sort((left, right) => left - right);
  if (indexes.length === 0) throw new RangeError("当前没有选中的字");
  for (let index = 1; index < indexes.length; index += 1) {
    if (indexes[index] !== indexes[index - 1] + 1) {
      throw new RangeError("请选取连续的字后再平分时长。");
    }
  }

  const first = references[indexes[0]];
  const last = references[indexes.at(-1) as number];
  const startMs = distributeMoraStart(line, first);
  const endMs = distributeMoraEnd(line, last);
  const duration = Math.max(0, endMs - startMs);
  const units = line.units.map((unit) => ({
    ...unit,
    moras: unit.moras.map((mora) => ({ ...mora })),
  }));

  // Punctuation and whitespace have no Mora, but they still occupy a visual
  // character interval. Distributing only the Mora leaves those units on their
  // old timings, which makes them overlap the newly distributed neighbours and
  // fails timeline validation. Treat every unit inside the selected range as
  // one slot so the whole character sequence keeps a valid, ordered timing.
  const selected = new Set(indexes);
  const slots: Array<
    | { kind: "mora"; unitIndex: number; moraIndex: number }
    | { kind: "unit"; unitIndex: number; weight: number }
  > = [];
  for (
    let unitIndex = first.unitIndex;
    unitIndex <= last.unitIndex;
    unitIndex += 1
  ) {
    const unit = units[unitIndex];
    if (unit.moras.length === 0) {
      slots.push({
        kind: "unit",
        unitIndex,
        weight: Math.max(1, [...unit.text].length),
      });
      continue;
    }
    unit.moras.forEach((_, moraIndex) => {
      const reference = references.findIndex(
        (candidate) =>
          candidate.unitIndex === unitIndex && candidate.moraIndex === moraIndex,
      );
      if (selected.has(reference)) {
        slots.push({ kind: "mora", unitIndex, moraIndex });
      }
    });
  }

  const totalWeight = slots.reduce(
    (total, slot) => total + (slot.kind === "mora" ? 1 : slot.weight),
    0,
  );
  let consumedWeight = 0;
  slots.forEach((slot) => {
    const weight = slot.kind === "mora" ? 1 : slot.weight;
    const slotStart = startMs + Math.floor(
      duration * consumedWeight / totalWeight,
    );
    consumedWeight += weight;
    const slotEnd = startMs + Math.floor(
      duration * consumedWeight / totalWeight,
    );
    if (slot.kind === "mora") {
      const mora = units[slot.unitIndex].moras[slot.moraIndex];
      mora.startMs = slotStart;
      mora.endMs = slotEnd;
      return;
    }
    const unit = units[slot.unitIndex];
    unit.startMs = slotStart;
    unit.endMs = slotEnd;
  });

  // The renderer uses a token's outer edges for its first and last Mora.
  // Keep those edges in sync for every token touched by the selection; when a
  // range crosses token boundaries, leaving either edge stale makes adjacent
  // characters share one rendered time slice.
  const firstSelectedMoraByUnit = new Map<number, number>();
  const lastSelectedMoraByUnit = new Map<number, number>();
  indexes.forEach((moraIndex) => {
    const reference = references[moraIndex];
    firstSelectedMoraByUnit.set(
      reference.unitIndex,
      Math.min(
        reference.moraIndex,
        firstSelectedMoraByUnit.get(reference.unitIndex) ?? reference.moraIndex,
      ),
    );
    lastSelectedMoraByUnit.set(
      reference.unitIndex,
      Math.max(
        reference.moraIndex,
        lastSelectedMoraByUnit.get(reference.unitIndex) ?? reference.moraIndex,
      ),
    );
  });

  firstSelectedMoraByUnit.forEach((firstMoraIndex, unitIndex) => {
    const unit = units[unitIndex];
    const lastMoraIndex = lastSelectedMoraByUnit.get(unitIndex) as number;
    if (firstMoraIndex === 0) {
      unit.startMs = unit.moras[0]?.startMs ?? unit.startMs;
    }
    if (lastMoraIndex === unit.moras.length - 1) {
      unit.endMs = unit.moras.at(-1)?.endMs ?? unit.endMs;
    }
  });

  const lines = timeline.lines.map((candidate, candidateIndex) =>
    candidateIndex === lineIndex ? { ...candidate, units } : candidate,
  );
  return { ...timeline, lines };
}

export function distributeLineMoras(
  timeline: KirakaraTimeline,
  lineIndex: number,
): KirakaraTimeline {
  return distributeMoraRange(timeline, lineIndex);
}

function scaleUnit(
  unit: KirakaraRenderUnit,
  oldStart: number,
  oldEnd: number,
  nextStart: number,
  nextEnd: number,
): KirakaraRenderUnit {
  const startMs = mapRange(unit.startMs, oldStart, oldEnd, nextStart, nextEnd);
  const endMs = mapRange(unit.endMs, oldStart, oldEnd, nextStart, nextEnd);
  const hasMoraDuration = unit.moras.some((mora) => mora.endMs > mora.startMs);
  return {
    ...unit,
    startMs,
    endMs,
    moras: unit.moras.length > 0 && !hasMoraDuration
      ? distributeMoras(unit.moras, startMs, endMs)
      : unit.moras.map((mora) =>
          scaleMora(mora, oldStart, oldEnd, nextStart, nextEnd),
        ),
  };
}

function redistributeLineUnits(
  line: KirakaraLine,
  startMs: number,
  endMs: number,
): KirakaraRenderUnit[] {
  let weights = line.units.map((unit) =>
    unit.moras.length || splitReadingMoras(unit.reading).length,
  );
  let totalWeight = weights.reduce((total, weight) => total + weight, 0);
  if (totalWeight === 0) {
    weights = line.units.map(() => 1);
    totalWeight = Math.max(1, weights.length);
  }

  const duration = endMs - startMs;
  let consumedWeight = 0;
  return line.units.map((unit, index) => {
    const unitStart = startMs + Math.floor(
      duration * consumedWeight / totalWeight,
    );
    consumedWeight += weights[index];
    const unitEnd = startMs + Math.floor(
      duration * consumedWeight / totalWeight,
    );
    return {
      ...unit,
      startMs: unitStart,
      endMs: unitEnd,
      moras: distributeMoras(unit.moras, unitStart, unitEnd),
    };
  });
}

export function updateLineRange(
  timeline: KirakaraTimeline,
  lineIndex: number,
  startMs: number,
  endMs: number,
): KirakaraTimeline {
  const nextStart = Math.max(0, Math.round(startMs));
  const nextEnd = Math.round(endMs);
  if (nextEnd <= nextStart) throw new RangeError("结束时间必须晚于开始时间");
  const current = timeline.lines[lineIndex];
  if (!current) throw new RangeError("歌词行不存在");
  const previous = timeline.lines[lineIndex - 1];
  const next = timeline.lines[lineIndex + 1];
  if (previous && nextStart < previous.endMs) {
    throw new RangeError(`第 ${lineIndex + 1} 行不能与上一行重叠`);
  }
  if (next && nextEnd > next.startMs) {
    throw new RangeError(`第 ${lineIndex + 1} 行不能与下一行重叠`);
  }

  const hasUnitDuration = current.units.some(
    (unit) => unit.endMs > unit.startMs,
  );

  const lines = timeline.lines.map((line, index): KirakaraLine =>
    index !== lineIndex
      ? line
      : {
          ...line,
          startMs: nextStart,
          endMs: nextEnd,
          units: line.endMs <= line.startMs || !hasUnitDuration
            ? redistributeLineUnits(line, nextStart, nextEnd)
            : line.units.map((unit) =>
                scaleUnit(
                  unit,
                  line.startMs,
                  line.endMs,
                  nextStart,
                  nextEnd,
                ),
              ),
        },
  );
  return { ...timeline, lines, durationMs: durationMs({ ...timeline, lines }) };
}

export function applyTimelineOffset(
  timeline: KirakaraTimeline,
  offsetMs: number,
): KirakaraTimeline {
  const requestedOffset = Number.isFinite(offsetMs) ? Math.round(offsetMs) : 0;
  const earliestStart = timeline.lines.reduce(
    (earliest, line) => Math.min(earliest, line.startMs),
    Number.POSITIVE_INFINITY,
  );
  const appliedOffset = Number.isFinite(earliestStart)
    ? Math.max(requestedOffset, -earliestStart)
    : requestedOffset;
  const shift = (value: number) => Math.round(value + appliedOffset);
  const lines = timeline.lines.map((line) => ({
    ...line,
    startMs: shift(line.startMs),
    endMs: shift(line.endMs),
    units: line.units.map((unit) => ({
      ...unit,
      startMs: shift(unit.startMs),
      endMs: shift(unit.endMs),
      moras: unit.moras.map((mora) => ({
        ...mora,
        startMs: shift(mora.startMs),
        endMs: shift(mora.endMs),
      })),
    })),
  }));
  return { ...timeline, lines, durationMs: durationMs({ ...timeline, lines }) };
}

export function applyLineOffset(
  timeline: KirakaraTimeline,
  lineIndex: number,
  offsetMs: number,
): KirakaraTimeline {
  const current = timeline.lines[lineIndex];
  if (!current) throw new RangeError("歌词行不存在");

  const requestedShift = Number.isFinite(offsetMs) ? Math.round(offsetMs) : 0;
  const nextStart = Math.max(0, current.startMs + requestedShift);
  const appliedShift = nextStart - current.startMs;
  const lines = timeline.lines.map((line, index) =>
    index === lineIndex ? shiftLine(line, appliedShift) : { ...line },
  );

  // Moving a line uses ripple behavior: overlapping neighbors follow the edit
  // by adapting their touching boundary first, preserving the other edge.
  // If a neighbor would collapse, fall back to shifting that neighbor and
  // the lines behind it while preserving their duration.
  if (appliedShift < 0) {
    for (let index = lineIndex - 1; index >= 0; index -= 1) {
      const nextLine = lines[index + 1];
      const previousLine = lines[index];
      if (previousLine.endMs <= nextLine.startMs) continue;
      const requestedNeighborShift = nextLine.startMs - previousLine.endMs;
      if (nextLine.startMs > previousLine.startMs + 1) {
        lines[index] = resizeLineBoundary(previousLine, "end", nextLine.startMs);
      } else {
        const neighborShift = Math.max(requestedNeighborShift, -previousLine.startMs);
        lines[index] = shiftLine(previousLine, neighborShift);
      }
    }
  }

  // If there is no remaining room before the first line, keep the timeline
  // valid by placing the edited line immediately after its predecessor.
  const previous = lines[lineIndex - 1];
  if (previous && lines[lineIndex].startMs < previous.endMs) {
    lines[lineIndex] = shiftLine(
      lines[lineIndex],
      previous.endMs - lines[lineIndex].startMs,
    );
  }

  for (let index = lineIndex + 1; index < lines.length; index += 1) {
    const previousLine = lines[index - 1];
    const nextLine = lines[index];
    if (nextLine.startMs < previousLine.endMs) {
      if (previousLine.endMs < nextLine.endMs - 1) {
        lines[index] = resizeLineBoundary(nextLine, "start", previousLine.endMs);
      } else {
        lines[index] = shiftLine(nextLine, previousLine.endMs - nextLine.startMs);
      }
    }
  }
  return { ...timeline, lines, durationMs: durationMs({ ...timeline, lines }) };
}

function shiftLine(line: KirakaraLine, shiftMs: number): KirakaraLine {
  const shiftTime = (value: number) => value + shiftMs;
  return {
    ...line,
    startMs: shiftTime(line.startMs),
    endMs: shiftTime(line.endMs),
    units: line.units.map((unit) => ({
      ...unit,
      startMs: shiftTime(unit.startMs),
      endMs: shiftTime(unit.endMs),
      moras: unit.moras.map((mora) => ({
        ...mora,
        startMs: shiftTime(mora.startMs),
        endMs: shiftTime(mora.endMs),
      })),
    })),
  };
}

function resizeLineBoundary(
  line: KirakaraLine,
  edge: LineEdge,
  boundaryMs: number,
): KirakaraLine {
  if (edge === "start") {
    const nextStart = Math.min(line.endMs - 1, Math.max(0, Math.round(boundaryMs)));
    return {
      ...line,
      startMs: nextStart,
      units: line.units.map((unit) => scaleUnit(
        unit,
        line.startMs,
        line.endMs,
        nextStart,
        line.endMs,
      )),
    };
  }
  const nextEnd = Math.max(line.startMs + 1, Math.round(boundaryMs));
  return {
    ...line,
    endMs: nextEnd,
    units: line.units.map((unit) => scaleUnit(
      unit,
      line.startMs,
      line.endMs,
      line.startMs,
      nextEnd,
    )),
  };
}

export type LineEdge = "start" | "end";
export type OuterMoraEdge = "start" | "end";

const MIN_RESIZED_LINE_DURATION_MS = 100;

export function applyLineEdgeOffset(
  timeline: KirakaraTimeline,
  lineIndex: number,
  edge: LineEdge,
  offsetMs: number,
): KirakaraTimeline {
  const current = timeline.lines[lineIndex];
  if (!current) throw new RangeError("歌词行不存在");

  const previous = timeline.lines[lineIndex - 1];
  const next = timeline.lines[lineIndex + 1];
  const currentDuration = current.endMs - current.startMs;
  const minimumDuration = Math.min(
    MIN_RESIZED_LINE_DURATION_MS,
    Math.max(1, currentDuration),
  );
  const offset = Number.isFinite(offsetMs) ? Math.round(offsetMs) : 0;

  if (edge === "start") {
    const minimumStart = Math.max(0, previous?.endMs ?? 0);
    const maximumStart = current.endMs - minimumDuration;
    const nextStart = Math.min(
      maximumStart,
      Math.max(minimumStart, current.startMs + offset),
    );
    return updateLineRange(timeline, lineIndex, nextStart, current.endMs);
  }

  const minimumEnd = current.startMs + minimumDuration;
  const maximumEnd = next?.startMs ?? Number.POSITIVE_INFINITY;
  const nextEnd = Math.min(
    maximumEnd,
    Math.max(minimumEnd, current.endMs + offset),
  );
  return updateLineRange(timeline, lineIndex, current.startMs, nextEnd);
}

export function updateOuterMoraEdge(
  timeline: KirakaraTimeline,
  lineIndex: number,
  edge: OuterMoraEdge,
  timeMs: number,
): KirakaraTimeline {
  const line = timeline.lines[lineIndex];
  if (!line) throw new RangeError("歌词行不存在");
  const references = lineMoraReferences(line);
  const reference = edge === "start" ? references[0] : references.at(-1);
  if (!reference) throw new RangeError("当前歌词行没有 Mora");

  const sourceMora = line.units[reference.unitIndex].moras[reference.moraIndex];
  const previous = timeline.lines[lineIndex - 1];
  const next = timeline.lines[lineIndex + 1];
  const requested = Number.isFinite(timeMs)
    ? Math.round(timeMs)
    : edge === "start" ? sourceMora.startMs : sourceMora.endMs;
  const nextTime = edge === "start"
    ? Math.min(sourceMora.endMs - 1, Math.max(previous?.endMs ?? 0, requested))
    : Math.max(sourceMora.startMs + 1, Math.min(next?.startMs ?? Number.POSITIVE_INFINITY, requested));
  const lines = timeline.lines.map((candidate, candidateIndex): KirakaraLine => {
    if (candidateIndex !== lineIndex) return candidate;
    return {
      ...candidate,
      ...(edge === "start" ? { startMs: nextTime } : { endMs: nextTime }),
      units: candidate.units.map((unit, unitIndex) => ({
        ...unit,
        startMs: edge === "start"
          ? unitIndex === reference.unitIndex ? nextTime : Math.max(unit.startMs, nextTime)
          : Math.min(unit.startMs, nextTime),
        endMs: edge === "end"
          ? unitIndex === reference.unitIndex ? nextTime : Math.min(unit.endMs, nextTime)
          : Math.max(unit.endMs, nextTime),
        moras: unit.moras.map((mora, moraIndex) => unitIndex !== reference.unitIndex || moraIndex !== reference.moraIndex
          ? mora
          : {
              ...mora,
              ...(edge === "start" ? { startMs: nextTime } : { endMs: nextTime }),
            }),
      })),
    };
  });
  return { ...timeline, lines, durationMs: durationMs({ ...timeline, lines }) };
}

const MIN_MORA_DURATION_MS = 10;
type MoraReference = {
  unitIndex: number;
  moraIndex: number;
};

function lineMoraReferences(line: KirakaraLine): MoraReference[] {
  return line.units.flatMap((unit, unitIndex) =>
    unit.moras.map((_, moraIndex) => ({ unitIndex, moraIndex })),
  );
}

function moraStartTime(line: KirakaraLine, reference: MoraReference): number {
  const unit = line.units[reference.unitIndex];
  return reference.moraIndex === 0
    ? unit.startMs
    : unit.moras[reference.moraIndex - 1].endMs;
}

function moraEndTime(line: KirakaraLine, reference: MoraReference): number {
  const unit = line.units[reference.unitIndex];
  return reference.moraIndex === unit.moras.length - 1
    ? unit.endMs
    : unit.moras[reference.moraIndex].endMs;
}

export function updateMoraBoundary(
  timeline: KirakaraTimeline,
  lineIndex: number,
  boundaryIndex: number,
  timeMs: number,
): KirakaraTimeline {
  const line = timeline.lines[lineIndex];
  if (!line) throw new RangeError("歌词行不存在");
  const references = lineMoraReferences(line);
  const left = references[boundaryIndex];
  const right = references[boundaryIndex + 1];
  if (!left || !right) throw new RangeError("Mora 分界不存在");

  const boundaryTimes = references.slice(0, -1).map((reference) =>
    moraEndTime(line, reference),
  );
  const currentBoundary = boundaryTimes[boundaryIndex];
  const requestedBoundary = Number.isFinite(timeMs)
    ? Math.round(timeMs)
    : currentBoundary;
  let clusterStart = boundaryIndex;
  let clusterEnd = boundaryIndex;
  while (clusterStart > 0 && boundaryTimes[clusterStart - 1] === currentBoundary) {
    clusterStart -= 1;
  }
  while (
    clusterEnd < boundaryTimes.length - 1
    && boundaryTimes[clusterEnd + 1] === currentBoundary
  ) {
    clusterEnd += 1;
  }

  const nextBoundaryTimes = [...boundaryTimes];
  if (clusterStart === clusterEnd) {
    const leftStart = moraStartTime(line, left);
    const rightEnd = moraEndTime(line, right);
    const availableDuration = Math.max(0, rightEnd - leftStart);
    const minimumDuration = Math.min(
      MIN_MORA_DURATION_MS,
      Math.floor(availableDuration / 2),
    );
    nextBoundaryTimes[boundaryIndex] = Math.min(
      rightEnd - minimumDuration,
      Math.max(leftStart + minimumDuration, requestedBoundary),
    );
  } else {
    const leftAnchor = moraStartTime(line, references[clusterStart]);
    const rightAnchor = moraEndTime(line, references[clusterEnd + 1]);
    const intervalCount = clusterEnd - clusterStart + 2;
    const minimumDuration = Math.min(
      MIN_MORA_DURATION_MS,
      Math.floor(Math.max(0, rightAnchor - leftAnchor) / intervalCount),
    );
    const intervalsBeforeTarget = boundaryIndex - clusterStart + 1;
    const intervalsAfterTarget = clusterEnd - boundaryIndex + 1;
    nextBoundaryTimes[boundaryIndex] = Math.min(
      rightAnchor - minimumDuration * intervalsAfterTarget,
      Math.max(
        leftAnchor + minimumDuration * intervalsBeforeTarget,
        requestedBoundary,
      ),
    );

    // Spread only the original overlap cluster; ordinary neighboring boundaries stay fixed.
    for (let index = boundaryIndex - 1; index >= clusterStart; index -= 1) {
      nextBoundaryTimes[index] = Math.min(
        boundaryTimes[index],
        nextBoundaryTimes[index + 1] - minimumDuration,
      );
    }
    for (let index = boundaryIndex + 1; index <= clusterEnd; index += 1) {
      nextBoundaryTimes[index] = Math.max(
        boundaryTimes[index],
        nextBoundaryTimes[index - 1] + minimumDuration,
      );
    }
  }

  const updatedBoundaries = clusterStart === clusterEnd
    ? [boundaryIndex]
    : Array.from(
        { length: clusterEnd - clusterStart + 1 },
        (_, offset) => clusterStart + offset,
      );

  const lines = timeline.lines.map((candidate, candidateIndex): KirakaraLine => {
    if (candidateIndex !== lineIndex) return candidate;
    const units = candidate.units.map((unit) => ({
      ...unit,
      moras: unit.moras.map((mora) => ({ ...mora })),
    }));
    for (const currentBoundaryIndex of updatedBoundaries) {
      const currentLeft = references[currentBoundaryIndex];
      const currentRight = references[currentBoundaryIndex + 1];
      const nextBoundary = nextBoundaryTimes[currentBoundaryIndex];
      const leftUnit = units[currentLeft.unitIndex];
      const rightUnit = units[currentRight.unitIndex];
      leftUnit.moras[currentLeft.moraIndex].endMs = nextBoundary;
      rightUnit.moras[currentRight.moraIndex].startMs = nextBoundary;
      if (currentLeft.unitIndex === currentRight.unitIndex) continue;

      leftUnit.endMs = nextBoundary;
      rightUnit.startMs = nextBoundary;
      for (
        let unitIndex = currentLeft.unitIndex + 1;
        unitIndex < currentRight.unitIndex;
        unitIndex += 1
      ) {
        units[unitIndex].startMs = nextBoundary;
        units[unitIndex].endMs = nextBoundary;
      }
    }
    return {
      ...candidate,
      units,
    };
  });
  return { ...timeline, lines };
}

export function updateUnitReading(
  timeline: KirakaraTimeline,
  lineIndex: number,
  unitIndex: number,
  reading: string,
): KirakaraTimeline {
  const line = timeline.lines[lineIndex];
  if (!line?.units[unitIndex]) throw new RangeError("歌词词元不存在");
  const lines = timeline.lines.map((candidate, candidateIndex) => {
    if (candidateIndex !== lineIndex) return candidate;
    const units = candidate.units.map((unit, index) => {
      if (index !== unitIndex) return unit;
      const nextReading = reading.trim();
      const moraReadings = splitReadingMoras(nextReading);
      const duration = unit.endMs - unit.startMs;
      return {
        ...unit,
        reading: nextReading,
        moras: nextReading === unit.reading
          ? unit.moras
          : moraReadings.map((moraReading, moraIndex) => ({
              reading: moraReading,
              startMs: unit.startMs + Math.floor(
                duration * moraIndex / moraReadings.length,
              ),
              endMs: unit.startMs + Math.floor(
                duration * (moraIndex + 1) / moraReadings.length,
              ),
              matched: true,
            })),
        ruby: kanjiRuby(unit.text, nextReading),
      };
    });
    return { ...candidate, units, reading: units.map((unit) => unit.reading).join("") };
  });
  return { ...timeline, lines };
}

export function updateUnitText(
  timeline: KirakaraTimeline,
  lineIndex: number,
  unitIndex: number,
  text: string,
): KirakaraTimeline {
  const line = timeline.lines[lineIndex];
  if (!line?.units[unitIndex]) throw new RangeError("歌词词元不存在");
  const lines = timeline.lines.map((candidate, candidateIndex) => {
    if (candidateIndex !== lineIndex) return candidate;
    const units = candidate.units.map((unit, index) => index === unitIndex
      ? {
          ...unit,
          text,
          ruby: kanjiRuby(text, unit.reading),
        }
      : unit);
    return { ...candidate, units, text: units.map((unit) => unit.text).join("") };
  });
  return { ...timeline, lines };
}

export function timelineReviewPayload(
  timeline: KirakaraTimeline,
  style?: KirakaraStyle,
): TimelineReviewPayload {
  const payload: TimelineReviewPayload = {
    ...(timeline.sourceRevision ? { source_revision: timeline.sourceRevision } : {}),
    lines: timeline.lines.map((sourceLine) => {
      const line = closeLineMoraGaps(sourceLine);
      return {
        start_ms: line.startMs,
        end_ms: line.endMs,
        tokens: line.units.map((unit) => ({
          surface: unit.text,
          reading: unit.reading,
          start_ms: unit.startMs,
          end_ms: unit.endMs,
          moras: unit.moras.map((mora) => ({
            reading: mora.reading,
            start_ms: mora.startMs,
            end_ms: mora.endMs,
          })),
          ...(unit.romajiMoras ? { romaji_moras: unit.romajiMoras } : {}),
          ...(unit.romajiPosition ? { romaji_position: unit.romajiPosition } : {}),
        })),
      };
    }),
    ...(style ? { style: kirakaraStylePayload(style) } : {}),
  };
  assertTimelineReviewPayload(payload);
  return payload;
}

export function assertTimelineReviewPayload(
  payload: TimelineReviewPayload,
): void {
  let previousLineEnd = 0;
  payload.lines.forEach((line, lineIndex) => {
    const lineNumber = lineIndex + 1;
    if (
      !Number.isFinite(line.start_ms)
      || !Number.isFinite(line.end_ms)
      || line.start_ms < 0
      || line.end_ms <= line.start_ms
    ) {
      throw new TimelineReviewValidationError(
        `第 ${lineNumber} 行的结束时间必须晚于开始时间`,
      );
    }
    if (lineIndex > 0 && line.start_ms < previousLineEnd) {
      throw new TimelineReviewValidationError(
        `第 ${lineNumber} 行与上一行时间重叠`,
      );
    }

    let previousTokenEnd = line.start_ms;
    line.tokens.forEach((token, tokenIndex) => {
      const tokenNumber = tokenIndex + 1;
      if (typeof token.surface !== "string") {
        throw new TimelineReviewValidationError(
          `第 ${lineNumber} 行第 ${tokenNumber} 个词元的主歌词无效`,
        );
      }
      if (
        !Number.isFinite(token.start_ms)
        || !Number.isFinite(token.end_ms)
        || token.start_ms < line.start_ms
        || token.end_ms > line.end_ms
        || token.end_ms < token.start_ms
        || token.start_ms < previousTokenEnd
      ) {
        throw new TimelineReviewValidationError(
          `第 ${lineNumber} 行第 ${tokenNumber} 个词元的时间范围无效`,
        );
      }

      const expectedMoras = splitReadingMoras(token.reading);
      if (token.moras.length > 0 && token.moras.length !== expectedMoras.length) {
        throw new TimelineReviewValidationError(
          `第 ${lineNumber} 行第 ${tokenNumber} 个词元的 Mora 数量与读音不一致`,
        );
      }

      let previousMoraEnd = token.start_ms;
      token.moras.forEach((mora, moraIndex) => {
        const moraNumber = moraIndex + 1;
        const normalizedReading = splitReadingMoras(mora.reading);
        if (
          normalizedReading.length !== 1
          || normalizedReading[0] !== expectedMoras[moraIndex]
        ) {
          throw new TimelineReviewValidationError(
            `第 ${lineNumber} 行第 ${tokenNumber} 个词元的第 ${moraNumber} 个 Mora 读音不一致`,
          );
        }
        if (
          !Number.isFinite(mora.start_ms)
          || !Number.isFinite(mora.end_ms)
          || mora.start_ms < token.start_ms
          || mora.end_ms > token.end_ms
          || mora.end_ms <= mora.start_ms
          || mora.start_ms < previousMoraEnd
        ) {
          throw new TimelineReviewValidationError(
            `第 ${lineNumber} 行第 ${tokenNumber} 个词元的第 ${moraNumber} 个 Mora 时间无效`,
          );
        }
        previousMoraEnd = mora.end_ms;
      });
      previousTokenEnd = token.end_ms;
    });
    previousLineEnd = line.end_ms;
  });
}
