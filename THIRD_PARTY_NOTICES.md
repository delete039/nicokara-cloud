# 第三方许可说明

## Kirakara Player

本项目的 KRL 格式、歌词布局、DOM 实时预览和 Canvas 导出行为参考并适配自
[FMPeach/Kirakara-Player](https://github.com/FMPeach/Kirakara-Player)。

上游引擎以未修改的源码形式保存在 `frontend/vendor/kirakara-player/`，固定提交
`45b85d0fdaa2588183e6a76b828d0258b9cbcd4d`；同步方式和完整性校验见
[Kirakara Player 上游核对](docs/integrations/KIRAKARA_PLAYER_AUDIT.md)。
当前已接入上游解析器；主预览和视频导出仍使用项目自研渲染链路，具体差异以该
核对文档为准。

```text
MIT License

Copyright (c) 2026 键盘Office

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## FA-Kara

本项目的歌词注音标记、罗马音 token、非静音区间压缩与时间回映射、
MMS 强制对齐和句首/尾音修正逻辑参考并适配自
[moriwx/FA-Kara](https://github.com/moriwx/FA-Kara)。本次完整核对基于上游提交
`029a3e8d03645b2dd56931eff7092175cebf8379`。

```text
MIT License

Copyright (c) 2025 moriwx

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
