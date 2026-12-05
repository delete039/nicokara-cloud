export type QueueAheadEntry = {
  position: number;
  status: string;
  stage?: string | null;
  progress: number;
};

export type Job = {
  id: string;
  status: string;
  stage: string;
  progress: number;
  original_video_name: string;
  video_size_bytes: number;
  video_sha256: string;
  lyrics_source:
    | "text"
    | "file"
    | "reviewed_lyrics"
    | "reviewed_timeline"
    | "reviewed_subtitle"
    | null;
  vocal_mode?: "on" | "off";
  alignment_mode?: "auto" | "standard" | "multivoice" | "robust";
  off_vocal_conversion?: boolean;
  instrumental_ready?: boolean;
  has_timeline?: boolean;
  has_transcript?: boolean;
  render_pending?: boolean;
  available_vocal_modes?: Array<"on" | "off">;
  render_vocal_mode?: "on" | "off" | null;
  client_submission_id?: string | null;
  input_mode?: "VIDEO" | "AUDIO_ONLY";
  source_upload_size_bytes?: number | null;
  source_upload_sha256?: string | null;
  error_code: string | null;
  error_message: string | null;
  queue_position?: number | null;
  queue_size?: number | null;
  queue_ahead?: QueueAheadEntry[];
  created_at: string;
  updated_at: string;
};

export type ProcessedLyricToken = {
  surface: string;
  reading: string;
  alignment_pronunciation?: string | null;
};

export type ProcessedLyricLine = {
  source: string;
  surface: string;
  reading: string;
  tokens: ProcessedLyricToken[];
};

export type ProcessedLyrics = {
  provider: string;
  source_text: string;
  lines: ProcessedLyricLine[];
  warnings: string[];
};

export type ReadingReviewPayload = {
  lines: Array<{
    surface: string;
    tokens: Array<{ surface: string; reading: string }>;
  }>;
};

