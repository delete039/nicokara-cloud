export const SITE_COPY = {
  icp: "津ICP备2026017628号",
  icpUrl: "https://beian.miit.gov.cn/",
} as const;

export const HOME_COPY = {
  introduction:
    "上传原版 MV 和日语歌词。浏览器支持时，视频保留在当前设备，仅上传音频到服务器；确认假名注音后，由高精度时间轴引擎自动生成 Mora 时间轴与逐字字幕。",
  steps: [
    {
      title: "提交素材",
      text: "选取常见格式的视频，粘贴歌词或导入 UTF-8 编码的 TXT 或 LRC 文件。",
    },
    {
      title: "确认假名注音",
      text: "服务器整理歌词读音后会先暂停。逐项确认或修正假名，再由高精度时间轴引擎对齐时间轴。",
    },
    {
      title: "对齐与导出",
      text: "高精度时间轴引擎按确认后的读音生成 Mora 时间轴；主模型不可用时自动切换备用方案。完成后可在浏览器中预览、微调时间并导出视频。",
    },
  ],
  callToAction: "开始创建",
  author: {
    qq: "280475274",
    bilibili: "esrgt",
    xiaohongshu: "esr",
    repositoryLabel: "本项目已开源",
    repositoryUrl: "https://github.com/delete039/nicokara-cloud",
    message: "欢迎关注项目进展，或提交问题反馈与改进建议。",
    acknowledgements: [
      {
        developer: "FMPeach",
        developerUrl: "https://github.com/FMPeach",
        project: "Kirakara-Player",
        projectUrl: "https://github.com/FMPeach/Kirakara-Player",
        description: "本项目的字幕预览、样式配置与渲染适配参考了该项目。",
      },
      {
        developer: "moriwx",
        developerUrl: "https://github.com/moriwx",
        project: "FA-Kara",
        projectUrl: "https://github.com/moriwx/FA-Kara",
        description: "本项目的歌词发音标注、非静音处理与 MMS 强制对齐参考并适配了该项目。",
      },
    ],
  },
  metadataDescription:
    "上传原版 MV 和日语歌词，自动生成带逐字高亮与假名注音的ニコカラ视频。",
} as const;

export const UPLOAD_COPY = {
  videoSectionTitle: "视频素材",
  videoPrompt: "选取视频文件",
  videoHelp:
    "支持最大 1 GB 的 MP4、MOV、M4V、MKV、WebM、AVI、WMV、FLV、MPEG、TS、3GP 或 OGV 文件。请确保视频包含可正常播放的音轨。",
  lyricsSectionTitle: "歌词内容",
  lyricsHint: "请将每句歌词单独成行，以免单行过长超出字幕画面。",
  vocalSectionTitle: "人声模式",
  vocalOnLabel: "ON VOCAL",
  vocalOffLabel: "OFF VOCAL",
  offVocalHint:
    "服务器会使用 MDX 模型分离人声并生成伴奏音轨，处理耗时相应增加。",
  uploadProgressTitle: "正在上传素材",
  uploadProgressDescription: "上传完成后将自动前往任务状态页。",
  uploadingButton: "正在上传…",
  submitButton: "提交生成任务",
  footer:
    "排队期间请保持页面打开；进入任务页后可关闭页面，保留当前链接即可随时返回查看结果。",
} as const;

export const JOB_COPY = {
  backToUpload: "返回上传页",
  loading: "正在读取任务状态…",
  currentProgress: "当前进度",
  queuePosition: "等待队列中的位置",
  queueTotal: "个等待任务",
  canceling: "正在取消…",
  cancelQueuedConfirm: "确定要退出排队吗？退出后需要重新上传才能再次生成。",
  cancelProcessingConfirm: "确定要取消当前任务吗？服务器将停止后续处理。",
  canceledNotice: "任务已取消，服务器已停止后续处理。临时文件将按清理策略自动移除。",
  retryFailed: "重新加入队列",
  submittedVideo: "已提交的视频",
  taskId: "任务 ID",
  lyricsSource: "歌词来源",
  pastedLyrics: "粘贴文本",
  textFileLyrics: "TXT 或 LRC 文件",
  resultHeading: "生成结果",
  downloadTranscript: "下载原始歌声识别数据",
  downloadLyrics: "下载歌词处理数据",
  downloadTimeline: "下载歌词时间轴",
  downloadAssSubtitle: "下载 ASS 字幕",
  downloadReviewedLyrics: "下载调整后注音",
  downloadReviewedTimeline: "下载调整后时间轴",
  downloadReviewedAss: "下载调整后 ASS 字幕",
  downloadSubtitle: "下载 Kirakara 工程（.krl）",
  unsupportedVideo: "当前浏览器无法播放此视频，请下载后查看。",
  downloadVideo: "下载视频",
  createAnother: "创建新任务",
} as const;
