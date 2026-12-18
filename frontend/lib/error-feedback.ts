export type ErrorFeedback = {
  title: string;
  description: string;
  solutions: string[];
  technicalDetails: string[];
  retryable: boolean;
};

export type ErrorContext =
  | "upload"
  | "job"
  | "cloud_render"
  | "timeline_review";

export type ValidationErrorCode =
  | "video_required"
  | "lyrics_required"
  | "lyrics_source_conflict"
  | "invalid_video_type"
  | "video_too_large";

const VALIDATION_ERRORS: Record<ValidationErrorCode, ErrorFeedback> = {
  video_required: {
    title: "尚未选取视频",
    description: "创建任务需要一个包含画面与可用音轨的常见格式视频文件。",
    solutions: ["点按“选取视频文件”并选取要处理的视频。"],
    technicalDetails: [],
    retryable: false,
  },
  lyrics_required: {
    title: "尚未提供歌词",
    description: "需要提供歌词文本或歌词文件，才能生成逐字高亮字幕。",
    solutions: [
      "在歌词文本框中粘贴歌词，或选取一个 UTF-8 编码的 TXT 或 LRC 文件。",
      "将每句歌词单独成行，并保持与视频中的演唱顺序一致。",
    ],
    technicalDetails: [],
    retryable: false,
  },
  lyrics_source_conflict: {
    title: "歌词来源重复",
    description: "不能同时提交粘贴的歌词文本与歌词文件。",
    solutions: ["仅保留其中一种歌词来源，移除另一种后再提交。"],
    technicalDetails: [],
    retryable: false,
  },
  invalid_video_type: {
    title: "不支持此视频格式",
    description: "服务器仅接受常见视频容器，并会校验文件内容是否与扩展名一致。",
    solutions: [
      "使用视频转换工具重新导出为 MP4、MOV、MKV、WebM 或 AVI 等常见格式后再上传。",
      "请勿直接更改文件扩展名，服务器会检查文件内部的容器标识。",
    ],
    technicalDetails: [],
    retryable: false,
  },
  video_too_large: {
    title: "视频文件超出大小上限",
    description: "单个视频文件不能超过 1 GB。",
    solutions: [
      "降低视频分辨率或码率，将文件压缩至 1 GB 以内。",
      "裁去不需要的片头或片尾后重新上传。",
    ],
    technicalDetails: [],
    retryable: false,
  },
};

function retryDelay(seconds?: number): string {
  if (!seconds || seconds <= 0) return "稍后";
  if (seconds < 60) return `${seconds} 秒后`;
  return `${Math.ceil(seconds / 60)} 分钟后`;
}

type FastApiValidationIssue = {
  type?: unknown;
  loc?: unknown;
  msg?: unknown;
};

const VALIDATION_FIELD_LABELS: Record<string, string> = {
  audio: "音频文件",
  audio_name: "音频文件名",
  audio_size_bytes: "音频文件大小",
  chunk: "上传分片",
  chunk_size_bytes: "分片大小",
  client_submission_id: "提交编号",
  lyrics_file: "歌词文件",
  lyrics_text: "粘贴歌词",
  original_video_name: "原视频文件名",
  original_video_size_bytes: "原视频大小",
  project_files: "调整数据文件",
  timeline_review: "调整后的时间轴",
  total_chunks: "分片总数",
  video: "视频文件",
  vocal_mode: "人声模式",
};

function parsedValidationIssues(detail?: string | null): FastApiValidationIssue[] {
  const normalized = detail?.trim();
  if (!normalized) return [];
  try {
    const parsed = JSON.parse(normalized) as unknown;
    const issues = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && "detail" in parsed
        ? (parsed as { detail?: unknown }).detail
        : null;
    if (!Array.isArray(issues)) return [];
    return issues.filter(
      (issue): issue is FastApiValidationIssue =>
        Boolean(issue) && typeof issue === "object",
    );
  } catch {
    return [];
  }
}

function validationIssueField(issue: FastApiValidationIssue): {
  key: string;
  path: string;
} {
  const location = Array.isArray(issue.loc)
    ? issue.loc.filter(
        (part): part is string | number =>
          typeof part === "string" || typeof part === "number",
      )
    : [];
  const key = [...location]
    .reverse()
    .find((part): part is string =>
      typeof part === "string" && !["body", "path", "query"].includes(part),
    ) ?? "request";
  return { key, path: location.join(".") || key };
}

function validationIssueReason(issue: FastApiValidationIssue): string {
  const type = typeof issue.type === "string" ? issue.type.toLowerCase() : "";
  const message = typeof issue.msg === "string" ? issue.msg.trim() : "";
  if (type === "missing" || /field required/iu.test(message)) return "未提供";
  if (type.includes("too_long")) return "内容过长";
  if (type.includes("too_short")) return "内容为空或过短";
  if (type.includes("less_than")) return "超出允许范围";
  if (type.includes("greater_than")) return "低于允许范围";
  if (type.includes("parsing") || type.includes("type")) return "格式无效";
  if (/^[\u3400-\u9fff]/u.test(message) && message.length <= 120) {
    return message.replace(/[。.]$/u, "");
  }
  return "格式不符合要求";
}

function structuredValidationFeedback(
  context: ErrorContext,
  status: number,
  detail?: string | null,
): ErrorFeedback | null {
  const issues = parsedValidationIssues(detail);
  if (!issues.length) return null;
  const summaries = issues.slice(0, 4).map((issue) => {
    const { key } = validationIssueField(issue);
    return `${VALIDATION_FIELD_LABELS[key] ?? "提交参数"}${validationIssueReason(issue)}`;
  });
  const technicalDetails = [
    `HTTP 状态码：${status}`,
    ...issues.slice(0, 8).map((issue) => {
      const { path } = validationIssueField(issue);
      const type = typeof issue.type === "string" ? issue.type : "invalid";
      return `校验字段：${path}（${type}）`;
    }),
  ];
  return {
    title: "提交内容未通过校验",
    description: `需要修改以下项目：${summaries.join("；")}。`,
    solutions: [
      context === "cloud_render"
        ? "点按“返回修改”，检查时间轴、注音与字幕样式后重新提交。"
        : "点按“返回修改”，检查对应素材或输入项后重新提交。",
      "其余已选取的有效内容将保留，无需重新填写。",
    ],
    technicalDetails,
    retryable: false,
  };
}

function readableValidationDescription(detail?: string | null): string {
  const normalized = detail?.trim() ?? "";
  if (/original_video_name.*(?:mp4|supported video)/iu.test(normalized)) {
    return "原视频文件名或格式不受支持，服务器无法识别待处理视频。";
  }
  if (/必须提供歌词|lyrics.*required/iu.test(normalized)) {
    return "未收到有效歌词，无法创建字幕生成任务。";
  }
  if (
    normalized.length <= 180 &&
    /[\u3400-\u9fff]/u.test(normalized) &&
    !/<!doctype|<html|traceback|authorization|api[_ -]?key/iu.test(normalized)
  ) {
    return `服务器校验结果：${normalized}`;
  }
  return "视频、歌词或提交参数中存在不符合要求的项目，请按下方建议返回检查。";
}

function httpDetails(status: number, detail?: string | null): string[] {
  const details = [`HTTP 状态码：${status}`];
  const normalizedDetail = detail?.trim();
  const looksLikeHtml = normalizedDetail
    ? /<!doctype|<html|<head|<body/iu.test(normalizedDetail)
    : false;
  if (normalizedDetail && !looksLikeHtml) {
    details.push(
      `服务器信息：${
        normalizedDetail.length > 800
          ? `${normalizedDetail.slice(0, 800)}…`
          : normalizedDetail
      }`,
    );
  }
  return details;
}

export function validationErrorFeedback(
  code: ValidationErrorCode,
): ErrorFeedback {
  return VALIDATION_ERRORS[code];
}

export function networkErrorFeedback(context: ErrorContext): ErrorFeedback {
  return {
    title: "无法连接服务器",
    description:
      context === "upload"
        ? "视频尚未完成提交。浏览器未收到服务器响应，可能是网络连接中断、代理超时或服务正在重启。"
        : context === "timeline_review"
          ? "暂时无法同步时间轴草稿。当前页面中的更改仍会保留，稍后可重试存储。"
          : "暂时无法读取任务状态。任务可能仍在服务器继续处理，页面会自动重试连接。",
    solutions: [
      "确认网络连接正常后刷新页面或重试。",
      "若其他设备同样无法访问，请联系管理员检查 Nginx 与 Nicokara 服务状态。",
      context === "upload"
        ? "请勿连续重复提交大文件；先确认任务是否已创建，或稍后重新上传。"
        : "保留当前任务链接与任务 ID，待连接恢复后继续查看。",
    ],
    technicalDetails: ["网络请求未收到有效的 HTTP 响应。"],
    retryable: true,
  };
}

export function httpErrorFeedback(
  context: ErrorContext,
  status: number,
  detail?: string | null,
  retryAfterSeconds?: number,
): ErrorFeedback {
  const technicalDetails = httpDetails(status, detail);

  if (status === 400 || status === 422) {
    const fieldFeedback = structuredValidationFeedback(
      context,
      status,
      detail,
    );
    if (fieldFeedback) return fieldFeedback;
  }

  if (status === 524) {
    return {
      title: "服务器响应超时，正在确认任务",
      description:
        context === "upload"
          ? "Cloudflare 等待服务器响应超时，但任务可能已创建并开始处理。页面将优先按本次提交编号恢复任务。"
          : "代理等待服务器响应超时，任务可能仍在继续处理。返回任务页即可继续查看状态。",
      solutions: [
        "等待页面自动恢复或刷新任务页，请勿重复提交同一份素材。",
        "若 2 分钟后仍无法恢复，请记录发生时间与任务链接并联系管理员。",
        "管理员可检查后端任务日志，避免上传或建单请求执行耗时过长的同步操作。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (context === "timeline_review" && (status === 400 || status === 422)) {
    const lineNumber = detail?.match(/line\s+(\d+)/iu)?.[1];
    const tokenNumber = detail?.match(/token\s+(\d+)/iu)?.[1];
    const moraNumber = detail?.match(/mora\s+(\d+)/iu)?.[1];
    const location = lineNumber
      ? `第 ${lineNumber} 行${tokenNumber ? `第 ${tokenNumber} 个词元` : ""}${
          moraNumber ? `的第 ${moraNumber} 个 Mora` : ""
        }`
      : null;
    let problem = "时间范围或歌词结构无效";
    if (detail?.match(/overlap/iu)) problem = "与上一行时间重叠";
    else if (detail?.match(/mora count/iu)) problem = "Mora 数量与读音不一致";
    else if (detail?.match(/mora timing/iu)) problem = "Mora 时间无效或相互重叠";
    else if (detail?.match(/token count/iu)) problem = "词元数量与原始歌词不一致";
    else if (detail?.match(/token.*timing/iu)) problem = "词元时间无效或相互重叠";
    else if (detail?.match(/time range/iu)) problem = "结束时间未晚于开始时间";

    return {
      title: "调整后的时间轴无效",
      description: location
        ? `${location}${problem}，暂时无法生成下载文件。`
        : "调整后的时间轴与服务器存储的歌词结构不一致，暂时无法生成下载文件。",
      solutions: [
        lineNumber
          ? `返回时间轴编辑器修正第 ${lineNumber} 行，然后再下载。`
          : "刷新任务页以重新读取服务器时间轴，然后再次调整。",
        "确认相邻歌词行互不重叠，且每项结束时间均晚于开始时间。",
      ],
      technicalDetails,
      retryable: false,
    };
  }

  if (context === "cloud_render" && (status === 400 || status === 422)) {
    const lineMatch = detail?.match(/line\s+(\d+)/iu);
    const lineNumber = lineMatch?.[1];
    return {
      title: "时间轴调整数据无效",
      description: lineNumber
        ? `第 ${lineNumber} 行的时间范围或词元时间不符合要求，服务器无法生成云端导出字幕。`
        : "调整后的时间轴与服务器存储的歌词结构不一致，暂时无法进入云端导出队列。",
      solutions: [
        "检查相邻歌词是否重叠，并确认每行结束时间晚于开始时间。",
        "刷新任务页重新读取服务器时间轴；若问题持续，请保留下方技术信息。",
      ],
      technicalDetails,
      retryable: false,
    };
  }

  if (context === "cloud_render" && status === 409) {
    return {
      title: "云端导出状态已更新",
      description:
        "任务可能已进入队列，或重新选取的视频与原素材不一致。页面将优先同步最新状态，必要时可刷新后查看。",
      solutions: [
        "刷新任务页查看队列位置或导出进度，请勿重复提交同一视频。",
        "若任务仍可编辑，请重新选取文件名和大小与原上传记录一致的视频。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (context === "timeline_review" && status === 409) {
    return {
      title: "云端时间轴草稿暂不可用",
      description:
        "服务器上的原始时间轴或草稿版本已更新，当前页面暂时无法恢复或存储草稿。",
      solutions: [
        "刷新任务页重新读取最新时间轴后再继续调整。",
        "若当前页面有未存储的修改，可先下载调整后时间轴作为备份。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 413) {
    return {
      title: "上传文件超出大小限制",
      description: "服务器拒绝了本次上传，视频、歌词或请求体大小超出允许上限。",
      solutions: [
        "将视频压缩至 1 GB 以内后重新上传。",
        "确保 TXT 或 LRC 歌词文件小于 1 MB 且使用 UTF-8 编码。",
        "本地开发时，请确认前端的 /api/v1 请求已正确代理至 127.0.0.1:8000。",
        "生产部署时，请管理员检查 Nginx 的 client_max_body_size 配置。",
      ],
      technicalDetails,
      retryable: false,
    };
  }

  if (status === 415) {
    return {
      title: "上传文件格式无效",
      description: "服务器检测到视频不是有效的受支持容器，或歌词文件并非 UTF-8 文本。",
      solutions: [
        "将视频重新编码为常见格式，请勿仅修改文件扩展名。",
        "将歌词文件另存为 UTF-8 编码的 TXT 或 LRC 文件。",
      ],
      technicalDetails,
      retryable: false,
    };
  }

  if (status === 422 || status === 400) {
    return {
      title: "提交内容未通过校验",
      description: readableValidationDescription(detail),
      solutions: [
        "点按“返回修改”，确认已选取受支持的视频且仅使用一种歌词来源。",
        "修改对应内容后重新提交；若问题持续，请将下方技术信息提供给管理员。",
      ],
      technicalDetails,
      retryable: false,
    };
  }

  if (status === 429) {
    return {
      title: "并发任务数已达上限",
      description:
        "当前来源已有多个任务在等待或处理中。为保障所有用户正常排队，暂时无法创建新任务。",
      solutions: [
        "等待现有任务完成，或在任务状态页取消不需要的任务后再提交。",
        "若多人共用同一网络出口，请确认是否已有其他任务正在运行。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 503 && detail?.toLowerCase().includes("queue")) {
    const delay = retryDelay(retryAfterSeconds);
    return {
      title: "服务器处理队列已满",
      description: `当前等待处理的任务较多，请在${delay}重试。`,
      solutions: [
        `等待约${delay}后再重新上传。`,
        "请勿重复提交同一视频，现有任务完成后队列会自动空出名额。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 502 || status === 504) {
    return {
      title: "服务器网关暂不可用",
      description: "Nginx 未能及时连接后端服务，服务可能正在更新、重启或处理超时。",
      solutions: [
        "等待 1 至 2 分钟后刷新页面。",
        "管理员可检查 Nginx 错误日志及 nicokara-backend、nicokara-frontend 服务状态。",
        "若在上传大视频时出现 504，请管理员核查代理读写超时设置。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 503) {
    return {
      title: "服务暂不可用",
      description: "服务可能正在重启、部署新版本或暂时缺少可用资源。",
      solutions: [
        "等待 1 至 2 分钟后重试。",
        "管理员可运行 systemctl status nicokara-backend nicokara-frontend 检查服务状态。",
      ],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 404) {
    return {
      title: context === "job" ? "找不到此任务或任务已过期" : "找不到上传接口",
      description:
        context === "job"
          ? "服务器中不存在此任务。任务可能已超过保留时长被自动清理，或链接不完整。"
          : "当前站点未提供预期的上传接口，可能是前后端版本或 Nginx 路由配置不一致。",
      solutions:
        context === "job"
          ? ["返回上传页创建新任务。", "核对浏览器中的任务链接是否完整。"]
          : [
              "刷新页面后重试。",
              "管理员应确认前端配置使用 /api/v1，并检查 Nginx 的 /api/ 代理规则。",
            ],
      technicalDetails,
      retryable: false,
    };
  }

  if (status === 409) {
    return {
      title: "任务结果尚未就绪",
      description: "服务器仍在处理此任务，当前文件暂不可下载。",
      solutions: ["留在任务状态页等待处理完成后再下载。"],
      technicalDetails,
      retryable: true,
    };
  }

  if (status === 410) {
    return {
      title: "任务文件已过期清理",
      description: "任务记录仍然保留，但对应的输入或输出文件已过期并被移除。",
      solutions: ["重新上传原视频与歌词以创建新任务。"],
      technicalDetails,
      retryable: false,
    };
  }

  return {
    title:
      status >= 500
        ? context === "job"
          ? "无法读取任务状态"
          : context === "cloud_render"
            ? "云端导出提交失败"
            : "任务提交失败"
        : "请求未能完成",
    description:
      status >= 500
        ? context === "job"
          ? "服务器暂时无法返回最新状态。任务可能仍在继续处理，页面会自动重试读取。"
          : context === "cloud_render"
            ? "服务器未能完成本次云端导出提交。当前页面中的时间轴与预览内容仍会保留。"
            : "服务器未能完成本次任务提交。请先确认任务是否已创建，再决定是否重新上传。"
        : "服务器拒绝了当前请求，请检查提交内容或任务链接。",
    solutions: [
      "稍后重试。",
      "若问题持续出现，请将下方技术信息与发生时间提供给管理员排查日志。",
    ],
    technicalDetails,
    retryable: status >= 500,
  };
}

type JobFailureDefinition = Omit<
  ErrorFeedback,
  "technicalDetails" | "retryable"
>;

const JOB_FAILURES: Record<string, JobFailureDefinition> = {
  VOCAL_REMOVAL_FAILED: {
    title: "人声分离失败",
    description: "服务器未能使用 MDX 模型生成伴奏音轨，原任务无法继续渲染。",
    solutions: [
      "重新上传并选取 ON VOCAL，可跳过人声分离继续制作。",
      "确认原视频包含正常的立体声音轨，而非损坏或静音文件。",
      "管理员应检查 MDX 模型文件、可用磁盘空间与 nicokara-backend 日志。",
    ],
  },
  AUDIO_EXTRACTION_FAILED: {
    title: "音频提取失败",
    description: "服务器无法从视频中提取可用于分析的音轨。",
    solutions: [
      "确认视频可以正常播放且包含有效音轨。",
      "将视频重新编码为包含标准音视频轨的 MP4、MOV 或 MKV 后再上传。",
      "管理员应确认 FFmpeg 可正常调用，并按任务 ID 检查后端日志。",
    ],
  },
  FFMPEG_UNAVAILABLE: {
    title: "服务器音视频工具不可用",
    description: "服务器无法启动 FFmpeg，暂时不能转换音频或处理视频。",
    solutions: [
      "管理员应确认运行环境中已安装 FFmpeg。",
      "管理员应检查 NICOKARA_FFMPEG_PATH 是否指向有效的 FFmpeg 可执行文件，修改后重启后端服务。",
      "此为服务器环境问题，请在修复配置后重新提交任务。",
    ],
  },
  TRANSCRIPTION_FAILED: {
    title: "歌声时间分析失败",
    description: "服务器未能生成可供歌词对齐使用的歌声时间信息。",
    solutions: [
      "确认视频音轨清晰且并非静音。",
      "尝试使用时长较短或码率较低的视频，避免服务器内存不足。",
      "管理员应检查语音模型缓存、网络连通性、可用内存与后端日志。",
    ],
  },
  LYRIC_PROCESSING_FAILED: {
    title: "歌词整理失败",
    description: "服务器无法完成歌词分句、日语读音整理或 Ruby 注音处理。",
    solutions: [
      "移除歌词中的网页标签、异常控制字符和多余空白后重试。",
      "确保 TXT 文件使用 UTF-8 编码，且每句歌词单独成行。",
      "管理员应按任务 ID 检查歌词处理与 DeepSeek 降级日志。",
    ],
  },
  ALIGNMENT_FAILED: {
    title: "歌词时间轴对齐失败",
    description:
      "高精度时间轴对齐引擎（Yohane / MMS）与备用对齐方案均未能生成完整、可靠的时间轴。",
    solutions: [
      "确保歌词与视频中的实际演唱内容一致，不包含翻译、时间标签或附加说明。",
      "将每句歌词单独成行，并保持与演唱顺序一致。",
      "训读、古语或特殊唱法可写作 {漢字|かな}；英文等特殊发音可写作 [表记|romaji]。",
      "删去视频中未演唱的段落，或补全明显缺失的歌词后重试。",
      "若同一素材反复失败，请将任务 ID 提供给管理员检查对齐模型、音频处理与可用内存。",
    ],
  },
  SUBTITLE_GENERATION_FAILED: {
    title: "ASS 字幕生成失败",
    description: "时间轴已生成，但服务器未能输出可烧录的 ASS 字幕文件。",
    solutions: [
      "将过长的歌词拆分为多行，并移除特殊控制字符后重试。",
      "管理员应检查服务器日文字体配置与字幕生成日志。",
    ],
  },
  VIDEO_RENDERING_FAILED: {
    title: "视频合成失败",
    description: "字幕已生成，但 FFmpeg 未能成功输出最终 MP4 视频。",
    solutions: [
      "稍后重试，以避开服务器临时高负载或磁盘空间不足。",
      "尝试使用分辨率或码率较低的原视频。",
      "管理员应检查剩余磁盘空间、FFmpeg/libass、日文字体及后端日志。",
    ],
  },
  SERVICE_RESTARTED: {
    title: "任务因服务重启而中断",
    description: "处理期间服务器发生重启，当前任务无法从中断处继续。",
    solutions: [
      "点按“重新加入队列”，或返回上传页重新创建任务。",
      "若服务器正在发布更新，请待部署完成后再提交。",
      "管理员可排查服务重启原因，避免在存在活跃任务时执行发布。",
    ],
  },
};

export function jobFailureFeedback(
  errorCode: string | null,
  stage: string,
  serverMessage: string | null,
  jobId: string,
  inputMode?: "VIDEO" | "AUDIO_ONLY",
): ErrorFeedback {
  const audioOnlyExtractionFailure: JobFailureDefinition = {
    title: "音频转换失败",
    description: "服务器无法将浏览器上传的音频转换为分析所需的格式。",
    solutions: [
      "重新提交任务，以排除分片上传后文件不完整的情况。",
      "管理员应确认 FFmpeg 可用，并按任务 ID 排查后端音频转换日志。",
      "若同一素材反复失败，请将任务 ID 提供给管理员核查已上传的音频文件。",
    ],
  };
  const definition = (
    errorCode === "AUDIO_EXTRACTION_FAILED" && inputMode === "AUDIO_ONLY"
      ? audioOnlyExtractionFailure
      : errorCode
        ? JOB_FAILURES[errorCode]
        : undefined
  ) ?? {
      title: "任务处理失败",
      description: "服务器未能完成当前任务，具体原因需结合任务日志进一步确认。",
      solutions: [
        "检查素材内容后重试或创建新任务。",
        "若问题持续出现，请将任务 ID、错误代码与失败阶段提供给管理员。",
      ],
    };
  const technicalDetails = [`任务 ID：${jobId}`, `失败阶段：${stage}`];
  if (errorCode) technicalDetails.push(`错误代码：${errorCode}`);
  if (serverMessage?.trim()) {
    technicalDetails.push(`服务器信息：${serverMessage.trim()}`);
  }

  return {
    ...definition,
    technicalDetails,
    retryable: false,
  };
}
