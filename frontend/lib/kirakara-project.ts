import {
  DEFAULT_KIRAKARA_STYLE,
  normalizeKirakaraStyle,
  type KirakaraStyle,
} from "./kirakara-style";
import {
  layoutKirakaraParagraphs,
  kanjiRuby,
  splitReadingMoras,
  type KirakaraLine,
  type KirakaraRomajiPosition,
  type KirakaraRenderUnit,
  type KirakaraRuby,
  type KirakaraTimeline,
} from "./kirakara-timeline";
import { romanizeReadingMoras } from "./japanese-romaji";

export function formatKirakaraTime(milliseconds: number): string {
  const centiseconds = Math.max(0, Math.round(milliseconds / 10));
  const minutes = Math.floor(centiseconds / 6000);
  const seconds = Math.floor((centiseconds % 6000) / 100);
  const fraction = centiseconds % 100;
  return `[${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}:${String(fraction).padStart(2, "0")}]`;
}

export type KirakaraProjectOptions = {
  includeRomaji?: boolean;
};

function isTimingNeutral(character: string): boolean {
  return /^[\p{P}\p{S}\s]$/u.test(character);
}

function normalizeKanaText(text: string): string {
  return text.normalize("NFKC").replace(/[\u30a1-\u30f6]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) - 0x60),
  );
}

function timedMoras(unit: KirakaraRenderUnit) {
  if (unit.moras.length > 0) return unit.moras;
  const readings = splitReadingMoras(unit.reading);
  if (readings.length === 0) return [];
  const duration = Math.max(0, unit.endMs - unit.startMs);
  return readings.map((reading, index) => ({
    reading,
    startMs: unit.startMs + Math.floor(duration * index / readings.length),
    endMs: unit.startMs + Math.floor(duration * (index + 1) / readings.length),
  }));
}

type TimedMoraRange = {
  reading: string;
  startMs: number;
  endMs: number;
  charStart: number;
  charEnd: number;
};

function timedMoraRanges(unit: KirakaraRenderUnit): TimedMoraRange[] {
  let charCursor = 0;
  return timedMoras(unit).flatMap((mora) => {
    const chars = [...normalizeKanaText(mora.reading)]
      .filter((character) => !isTimingNeutral(character));
    if (chars.length === 0) return [];
    const range: TimedMoraRange = {
      reading: chars.join(""),
      startMs: mora.startMs,
      endMs: mora.endMs,
      charStart: charCursor,
      charEnd: charCursor + chars.length,
    };
    charCursor = range.charEnd;
    return [range];
  });
}

type TimedReadingCharacter = {
  char: string;
  startMs: number;
  endMs: number;
};

function timedReadingCharacters(
  moras: TimedMoraRange[],
): TimedReadingCharacter[] {
  return moras.flatMap((mora) => {
    const characters = [...mora.reading];
    const duration = Math.max(0, mora.endMs - mora.startMs);
    return characters.map((char, index) => ({
      char,
      startMs: mora.startMs + duration * index / characters.length,
      endMs: mora.startMs + duration * (index + 1) / characters.length,
    }));
  });
}

function morasForCharacterRange(
  moras: TimedMoraRange[],
  characters: TimedReadingCharacter[],
  charStart: number,
  charEnd: number,
): Array<{ reading: string; startMs: number; endMs: number }> {
  if (charEnd <= charStart) return [];
  const first = moras.findIndex((mora) => mora.charEnd > charStart);
  const last = moras.findLastIndex((mora) => mora.charStart < charEnd);
  if (
    first >= 0
    && last >= first
    && moras[first].charStart === charStart
    && moras[last].charEnd === charEnd
  ) {
    return moras.slice(first, last + 1);
  }
  return characters.slice(charStart, charEnd).map((character) => ({
    reading: character.char,
    startMs: character.startMs,
    endMs: character.endMs,
  }));
}

type KrlPlainCharacter = {
  text: string;
  startMs: number;
  endMs: number;
};

type KrlPlainPiece = {
  kind: "plain";
  text: string;
  characters: KrlPlainCharacter[];
  readingMoras: Array<{ reading: string; startMs: number; endMs: number }>;
  romajiMoras?: string[];
  startMs: number;
  endMs: number;
};

type KrlRubyPiece = {
  kind: "ruby";
  text: string;
  readingMoras: Array<{ reading: string; startMs: number; endMs: number }>;
  romajiMoras?: string[];
  startMs: number;
  endMs: number;
};

type KrlPiece = KrlPlainPiece | KrlRubyPiece;

function plainCharacters(
  text: string,
  readingCharacters: TimedReadingCharacter[],
  fallbackStartMs: number,
  fallbackEndMs: number,
): KrlPlainCharacter[] {
  const characters = [...text];
  if (characters.length === 0) return [];
  const timings: Array<{ startMs: number; endMs: number } | null> =
    new Array(characters.length).fill(null);
  const contentIndexes = characters
    .map((character, index) => ({ character, index }))
    .filter(({ character }) => !isTimingNeutral(character))
    .map(({ index }) => index);

  if (contentIndexes.length === readingCharacters.length) {
    contentIndexes.forEach((characterIndex, readingIndex) => {
      timings[characterIndex] = {
        startMs: readingCharacters[readingIndex].startMs,
        endMs: readingCharacters[readingIndex].endMs,
      };
    });
  } else if (contentIndexes.length > 0) {
    const startMs = readingCharacters[0]?.startMs ?? fallbackStartMs;
    const endMs = readingCharacters.at(-1)?.endMs ?? fallbackEndMs;
    const duration = Math.max(0, endMs - startMs);
    contentIndexes.forEach((characterIndex, index) => {
      timings[characterIndex] = {
        startMs: startMs + duration * index / contentIndexes.length,
        endMs: startMs + duration * (index + 1) / contentIndexes.length,
      };
    });
  }

  for (let index = 0; index < characters.length;) {
    if (timings[index]) {
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < characters.length && timings[end] === null) end += 1;
    const previous = timings.slice(0, index).reverse().find(Boolean) ?? null;
    const next = timings.slice(end).find(Boolean) ?? null;
    const gapStart = previous?.endMs ?? fallbackStartMs;
    const gapEnd = next?.startMs ?? fallbackEndMs;
    const duration = Math.max(0, gapEnd - gapStart);
    for (let slot = index; slot < end; slot += 1) {
      const offset = slot - index;
      timings[slot] = {
        startMs: gapStart + duration * offset / (end - index),
        endMs: gapStart + duration * (offset + 1) / (end - index),
      };
    }
    index = end;
  }

  let previousEnd = fallbackStartMs;
  return characters.map((character, index) => {
    const timing = timings[index]!;
    const startMs = Math.max(previousEnd, Math.round(timing.startMs));
    const endMs = Math.max(startMs, Math.round(timing.endMs));
    previousEnd = endMs;
    return { text: character, startMs, endMs };
  });
}

function plainPiece(
  unit: KirakaraRenderUnit,
  text: string,
  readingMoras: Array<{ reading: string; startMs: number; endMs: number }>,
  readingCharacters: TimedReadingCharacter[],
  fallbackStartMs: number,
  fallbackEndMs: number,
  includeRomaji: boolean,
): KrlPlainPiece | null {
  const characters = plainCharacters(
    text,
    readingCharacters,
    fallbackStartMs,
    fallbackEndMs,
  );
  if (characters.length === 0) return null;
  const hasNeutral = [...text].some(isTimingNeutral);
  const allMoras = timedMoraRanges(unit);
  const romajiMoras = includeRomaji && !hasNeutral && readingMoras.length > 0
    ? unit.romajiMoras?.length === allMoras.length
      && readingMoras.length === allMoras.length
      ? unit.romajiMoras
      : romanizeReadingMoras(
        readingMoras.map((mora) => mora.reading),
        text,
      )
    : undefined;
  return {
    kind: "plain",
    text,
    characters,
    readingMoras,
    romajiMoras,
    startMs: characters[0].startMs,
    endMs: characters.at(-1)!.endMs,
  };
}

type KirakaraRubyRun = KirakaraRuby & {
  startCharacter: number;
  endCharacter: number;
};

function rubyRuns(unit: KirakaraRenderUnit): KirakaraRubyRun[] {
  const characters = [...unit.text];
  const source = unit.ruby ?? kanjiRuby(unit.text, unit.reading);
  return source
    .map((ruby) => ({
      ...ruby,
      startCharacter: Math.max(0, Math.min(characters.length, ruby.startCharacter)),
      endCharacter: Math.max(0, Math.min(characters.length, ruby.endCharacter)),
    }))
    .filter((ruby) => ruby.endCharacter > ruby.startCharacter && ruby.text.trim())
    .sort((left, right) => left.startCharacter - right.startCharacter);
}

function unitPieces(
  unit: KirakaraRenderUnit,
  includeRomaji: boolean,
): KrlPiece[] {
  const characters = [...unit.text];
  const moras = timedMoraRanges(unit);
  const readingCharacters = timedReadingCharacters(moras);
  const readingText = readingCharacters.map(({ char }) => char).join("");
  const runs = rubyRuns(unit);
  if (runs.length === 0) {
    const piece = plainPiece(
      unit,
      unit.text,
      moras,
      readingCharacters,
      unit.startMs,
      unit.endMs,
      includeRomaji,
    );
    return piece ? [piece] : [];
  }

  const pieces: KrlPiece[] = [];
  let surfaceCursor = 0;
  let readingCursor = 0;
  let emittedEndMs = unit.startMs;
  for (const run of runs) {
    if (run.startCharacter < surfaceCursor) continue;
    const runReading = normalizeKanaText(run.text)
      .replace(/[\p{P}\p{S}\s]/gu, "");
    let readingStart = runReading
      ? readingText.indexOf(runReading, readingCursor)
      : -1;
    if (readingStart < 0) readingStart = readingCursor;
    const readingEnd = Math.min(
      readingText.length,
      readingStart + runReading.length,
    );

    if (run.startCharacter > surfaceCursor) {
      const gapText = characters
        .slice(surfaceCursor, run.startCharacter)
        .join("");
      const gapStartMs = Math.max(
        emittedEndMs,
        readingCursor > 0
          ? readingCharacters[readingCursor - 1]?.endMs ?? unit.startMs
          : unit.startMs,
      );
      const gapEndMs = readingCharacters[readingStart]?.startMs ?? unit.endMs;
      const gapPiece = plainPiece(
        unit,
        gapText,
        morasForCharacterRange(moras, readingCharacters, readingCursor, readingStart),
        readingCharacters.slice(readingCursor, readingStart),
        gapStartMs,
        Math.max(gapStartMs, gapEndMs),
        includeRomaji,
      );
      if (gapPiece) {
        pieces.push(gapPiece);
        emittedEndMs = Math.max(emittedEndMs, gapPiece.endMs);
      }
    }

    const runMoras = morasForCharacterRange(
      moras,
      readingCharacters,
      readingStart,
      readingEnd,
    );
    const runText = characters
      .slice(run.startCharacter, run.endCharacter)
      .join("");
    if (runMoras.length > 0) {
      const allMoras = timedMoraRanges(unit);
      const romajiMoras = includeRomaji
        ? unit.romajiMoras?.length === allMoras.length
          ? selectRomajiMoras(
            unit.romajiMoras,
            allMoras,
            readingStart,
            readingEnd,
          )
          : romanizeReadingMoras(
            runMoras.map((mora) => mora.reading),
            runText,
          )
        : undefined;
      pieces.push({
        kind: "ruby",
        text: runText,
        readingMoras: runMoras,
        romajiMoras,
        startMs: runMoras[0].startMs,
        endMs: runMoras.at(-1)!.endMs,
      });
      emittedEndMs = Math.max(emittedEndMs, runMoras.at(-1)!.endMs);
    } else {
      const fallbackStartMs = Math.max(
        emittedEndMs,
        readingCharacters[readingStart]?.startMs ?? unit.startMs,
      );
      const fallback = plainPiece(
        unit,
        runText,
        [],
        [],
        fallbackStartMs,
        Math.max(
          fallbackStartMs,
          readingCharacters[readingEnd - 1]?.endMs ?? unit.endMs,
        ),
        includeRomaji,
      );
      if (fallback) {
        pieces.push(fallback);
        emittedEndMs = Math.max(emittedEndMs, fallback.endMs);
      }
    }

    readingCursor = readingEnd;
    surfaceCursor = run.endCharacter;
  }

  if (surfaceCursor < characters.length) {
    const tailText = characters.slice(surfaceCursor).join("");
    const tailStartMs = Math.max(
      emittedEndMs,
      readingCursor > 0
        ? readingCharacters[readingCursor - 1]?.endMs ?? unit.startMs
        : unit.startMs,
    );
    const tailPiece = plainPiece(
      unit,
      tailText,
      morasForCharacterRange(
        moras,
        readingCharacters,
        readingCursor,
        readingText.length,
      ),
      readingCharacters.slice(readingCursor),
      tailStartMs,
      Math.max(tailStartMs, unit.endMs),
      includeRomaji,
    );
    if (tailPiece) pieces.push(tailPiece);
  }

  return pieces;
}

function selectRomajiMoras(
  romajiMoras: string[],
  moras: TimedMoraRange[],
  charStart: number,
  charEnd: number,
): string[] {
  const first = moras.findIndex((mora) => mora.charEnd > charStart);
  const last = moras.findLastIndex((mora) => mora.charStart < charEnd);
  if (first < 0 || last < first) return [];
  return romajiMoras.slice(first, last + 1);
}

/**
 * Attach the optional secondary layer without changing the aligned timeline.
 *
 * This intentionally runs after review/alignment has produced final mora
 * boundaries.  The renderer can therefore receive either this cloned timeline
 * (kana + romaji) or the original timeline (kana only) without re-aligning.
 */
export function attachKirakaraRomaji(
  timeline: KirakaraTimeline,
  position: KirakaraRomajiPosition = "above",
): KirakaraTimeline {
  return {
    ...timeline,
    lines: timeline.lines.map((line) => ({
      ...line,
      units: line.units.map((unit) => {
        const readings = timedMoras(unit).map((mora) => mora.reading);
        return {
          ...unit,
          romajiPosition: position,
          romajiMoras: readings.length
            ? romanizeReadingMoras(readings, unit.text)
            : [],
        };
      }),
    })),
  };
}

function taggedLayer(
  readings: string[],
  timestamps: number[],
): string {
  return readings
    .map((reading, index) => `${formatKirakaraTime(timestamps[index] ?? timestamps[0] ?? 0)}${reading}`)
    .join("");
}

function escapePlainKrlText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/【/g, "\\【");
}

function pieceKrl(piece: KrlPiece, includeRomaji: boolean): string {
  if (piece.kind === "ruby") {
    const timestamps = piece.readingMoras.map((mora) => mora.startMs);
    const primary = taggedLayer(
      piece.readingMoras.map((mora) => mora.reading),
      timestamps,
    );
    if (!includeRomaji) return `{${piece.text}|${primary}}`;
    const romaji = taggedLayer(
      piece.romajiMoras ?? [],
      timestamps,
    );
    return romaji
      ? `{${piece.text}|${primary}>${romaji}}`
      : `{${piece.text}|${primary}}`;
  }

  if (includeRomaji && piece.romajiMoras?.length) {
    const romaji = taggedLayer(
      piece.romajiMoras,
      piece.readingMoras.map((mora) => mora.startMs),
    );
    return `{${piece.text}|>${romaji}}`;
  }
  return piece.characters
    .map((character) =>
      `${formatKirakaraTime(character.startMs)}${escapePlainKrlText(character.text)}`,
    )
    .join("");
}

function lineKrl(line: KirakaraLine, includeRomaji: boolean): string {
  if (line.units.length === 0) {
    return line.text
      ? `${formatKirakaraTime(line.startMs)}${escapePlainKrlText(line.text)}${formatKirakaraTime(line.endMs)}`
      : "";
  }
  const pieces = line.units.flatMap((unit) => unitPieces(unit, includeRomaji));
  let body = "";
  let previousEnd: number | null = null;
  for (const piece of pieces) {
    if (previousEnd !== null && piece.startMs - previousEnd >= 1) {
      body += formatKirakaraTime(previousEnd);
    }
    body += pieceKrl(piece, includeRomaji);
    previousEnd = piece.endMs;
  }
  if (!body) {
    return line.text
      ? `${formatKirakaraTime(line.startMs)}${escapePlainKrlText(line.text)}${formatKirakaraTime(line.endMs)}`
      : "";
  }
  return `${body}${formatKirakaraTime(Math.max(line.endMs, previousEnd ?? line.endMs))}`;
}

export function serializeKirakaraLrc(
  timeline: KirakaraTimeline,
  options: KirakaraProjectOptions = {},
): string {
  const includeRomaji = options.includeRomaji ?? false;
  const exportTimeline = includeRomaji
    ? attachKirakaraRomaji(timeline)
    : timeline;
  const layout = layoutKirakaraParagraphs(exportTimeline.lines);
  const lyricLines = layout.map(({ line, paragraph }, index) => {
    const body = lineKrl(line, includeRomaji);
    const paragraphBreak = index > 0 && paragraph !== layout[index - 1].paragraph
      ? "\n"
      : "";
    return `${paragraphBreak}${body}`;
  });
  return lyricLines.join("\n");
}

export function kirakaraProjectConfig(style: KirakaraStyle) {
  const value = normalizeKirakaraStyle(style);
  return {
    fontSize: value.fontSize,
    letterSpacing: value.letterSpacing,
    fontFamily: value.fontFamily,
    fontBold: value.fontBold,
    rubySize: value.rubySize,
    rubyOffset: value.rubyOffset,
    rubyLetterSpacing: value.rubyLetterSpacing,
    rubyBold: true,
    rubyStrokeWidth: Math.round(value.strokeWidth * 0.8),
    ruby2Size: 22,
    ruby2Offset: 3,
    ruby2LetterSpacing: 1,
    ruby2Bold: true,
    ruby2StrokeWidth: 2,
    rubyIsolateEnabled: true,
    colorBefore: value.colorBefore,
    colorAfter: value.colorAfter,
    strokeColorBefore: value.strokeColorBefore,
    strokeColorAfter: value.strokeColorAfter,
    strokeWidth: value.strokeWidth,
    line1X: value.horizontalMargin,
    line1Y: value.upperY,
    line2Right: value.horizontalMargin,
    line2Y: value.lowerY,
    bgColor: "#008000",
    fadeEnabled: true,
    fadeParagraphOnly: true,
    fadeDurationMs: 666,
    indicatorEnabled: true,
    indicatorDuration: 3,
    indicatorSize: 34,
    indicatorSpacing: 12,
    indicatorStrokeWidth: 3,
    indicatorStrokeColor: "#000000",
    indicatorFillColor: "#ebebeb",
    indicatorFadeRatio: 0,
    indicatorOffsetX: 0,
    indicatorOffsetY: 8,
    characterProfiles: {},
    roleLabelPrefix: "",
    roleLabelSeparator: "",
    roleLabelSuffix: "：",
    songTitle: {
      enabled: false,
      durationSec: 6,
      textFade: true,
      prelude: {
        enabled: false,
        fadeEnabled: false,
        fadeDurationMs: 666,
      },
      groups: [],
    },
  };
}

export function buildKirakaraProject(
  timeline: KirakaraTimeline,
  style: KirakaraStyle = DEFAULT_KIRAKARA_STYLE,
  options: KirakaraProjectOptions = {},
): string {
  const config = JSON.stringify(kirakaraProjectConfig(style), null, 4);
  return `config ${config}\n\n\n${serializeKirakaraLrc(timeline, options)}`;
}

export function kirakaraProjectFileName(videoName: string): string {
  const stem = videoName.replace(/\.[^.]+$/u, "").trim() || "nicokara";
  return `${stem.replace(/[\\/:*?"<>|]/gu, "_")}.krl`;
}

/**
 * Text the Player will display for a source line. Empty lines produce an
 * empty string and are intentionally dropped by the Player parser.
 */
export function kirakaraLinePlainText(line: KirakaraLine): string {
  const fromUnits = line.units.map((unit) => unit.text).join("");
  return fromUnits || line.text;
}
