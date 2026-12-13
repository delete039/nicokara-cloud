import configSource from "../vendor/kirakara-player/js/shared/config.js?raw";
import multilineSource from "../vendor/kirakara-player/js/shared/multiline.js?raw";
import parserSource from "../vendor/kirakara-player/js/parser.js?raw";
import titleSource from "../vendor/kirakara-player/js/shared/title.js?raw";

export type KirakaraPlayerRubyChar = {
  char: string;
  offsetSec: number;
};

export type KirakaraPlayerChar = {
  text: string;
  startTime: number;
  endTime: number;
  ruby?: string | null;
  rubyChars?: KirakaraPlayerRubyChar[] | null;
  ruby2?: string | null;
  ruby2Chars?: KirakaraPlayerRubyChar[] | null;
  rubySpan?: number;
  roles?: string[] | null;
  roleExplicit?: boolean;
};

export type KirakaraPlayerLine = {
  chars: KirakaraPlayerChar[];
  startTime: number;
  endTime: number;
  tailAuto?: boolean;
  paragraph?: number;
  paraStartTime?: number;
  walkDoneTime?: number;
  slotAvailableTime?: number;
  slotReplacedTime?: number;
  displayEndTime?: number;
  lineInParagraph?: number;
  entryTime?: number;
  isFirstInParagraph?: boolean;
  isLastInParagraph?: boolean;
  displayRow?: number;
  groupEndTime?: number;
  fadeInParagraph?: boolean;
  fadeOutParagraph?: boolean;
  alignment?: string;
  [key: string]: unknown;
};

export type KirakaraPlayerPaging = {
  enabled?: boolean;
  requested?: boolean;
  frames?: Array<{ time: number; lines: KirakaraPlayerLine[] }>;
};

export type KirakaraPlayerLyrics = KirakaraPlayerLine[] & {
  paging?: KirakaraPlayerPaging;
};

type PlayerEngine = {
  parseLyrics: (
    lrcRaw: string,
    entryBuf: number,
    config: Record<string, unknown>,
  ) => KirakaraPlayerLyrics;
  getEntryBuf: (config: Record<string, unknown>) => number;
  normalizeConfig: (config: Record<string, unknown>) => Record<string, unknown>;
};

let engine: PlayerEngine | null = null;

function loadEngine(): PlayerEngine {
  if (engine) return engine;
  const scopeWindow: Record<string, unknown> = {
    ENTRY_BUF: 2,
    EXIT_BUF: 2,
    _hasDualRuby: false,
  };
  const factory = new Function(
    "window",
    "document",
    [
      titleSource,
      configSource,
      multilineSource,
      "const KiraMultiline = window.KiraMultiline;",
      parserSource,
      "return { parseLyrics, getEntryBuf, normalizeConfig };",
    ].join("\n"),
  );
  engine = factory(scopeWindow, {}) as PlayerEngine;
  return engine;
}

type KirakaraPlayerProjectSource = {
  config: Record<string, unknown> | null;
  lyrics: string;
};

/**
 * Splits a KRL project using the Player's import rules. The Player removes
 * the leading config block before handing lyrics to `parseLyrics`; keeping
 * that boundary here prevents config strings from being parsed as lyrics.
 */
export function splitKirakaraPlayerProject(
  raw: string,
): KirakaraPlayerProjectSource {
  const head = /^config\s*\{/m.exec(raw);
  if (!head || head.index === undefined) {
    return { config: null, lyrics: raw };
  }
  const start = head.index + head[0].length - 1;
  let depth = 1;
  let end = start + 1;
  while (depth > 0 && end < raw.length) {
    if (raw[end] === "{") depth += 1;
    else if (raw[end] === "}") depth -= 1;
    end += 1;
  }
  if (depth !== 0) return { config: null, lyrics: raw };
  const json = raw.slice(start, end).replace(/,(\s*[}\]])/g, "$1");
  let config: Record<string, unknown> | null = null;
  try {
    config = JSON.parse(json) as Record<string, unknown>;
  } catch {
    // The Player still imports the remaining lyrics when config JSON is bad.
  }
  return { config, lyrics: raw.slice(end).trim() };
}

/** Extracts the leading `config { ... }` block using the Player's own rules. */
export function extractKirakaraPlayerConfig(
  raw: string,
): Record<string, unknown> | null {
  return splitKirakaraPlayerProject(raw).config;
}

/**
 * Runs the vendored Kirakara Player engine (`js/parser.js`) unchanged.
 *
 * The Player's scripts are classic globals rather than ES modules, so the
 * source is evaluated with a small `window` shim. Keeping the files byte
 * identical lets `scripts/sync-kirakara-player.mjs` take future upstream
 * releases without re-porting parsing or pagination behavior.
 */
export function parseKirakaraPlayerKrl(
  raw: string,
  config?: Record<string, unknown> | null,
): KirakaraPlayerLyrics {
  const engine = loadEngine();
  const project = splitKirakaraPlayerProject(raw);
  const resolvedConfig = engine.normalizeConfig(
    config ?? project.config ?? {},
  );
  return engine.parseLyrics(
    project.lyrics,
    engine.getEntryBuf(resolvedConfig),
    resolvedConfig,
  );
}

/**
 * Refuses to hand the user a KRL file the real Player engine cannot read.
 *
 * Player drops source lines with no characters, so callers should pass the
 * number of playable lines rather than the raw source line count. When
 * `expectedLines` is supplied, the parsed character stream is also compared
 * with the intended text so a line that silently loses characters cannot
 * pass the count check.
 */
export function assertKirakaraPlayerProject(
  raw: string,
  expectedLineCount: number,
  expectedLines?: string[],
): void {
  const lyrics = parseKirakaraPlayerKrl(raw);
  if (lyrics.length !== expectedLineCount) {
    throw new RangeError(
      `Kirakara Player 无法完整解析该工程（${lyrics.length}/${expectedLineCount} 行）`,
    );
  }
  if (!expectedLines) return;
  const actualLines = lyrics.map((line) =>
    line.chars.map(({ text }) => text).join(""),
  );
  const mismatch = actualLines.findIndex(
    (text, index) => text !== expectedLines[index],
  );
  if (mismatch >= 0 || actualLines.length !== expectedLines.length) {
    const lineNumber = mismatch >= 0 ? mismatch + 1 : actualLines.length + 1;
    throw new RangeError(
      `Kirakara Player 解析出的歌词文本与工程不一致（第 ${lineNumber} 行）`,
    );
  }
}
