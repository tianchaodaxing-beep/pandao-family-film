# 第三方许可 · Third-party notices
这个工具随包带了下面这些第三方文件。它们各自保留原来的许可，许可全文和这些文件放在一起。全部文件跟网页放在同一个目录里，运行时不从别的网站下载任何东西。
This tool bundles the third-party files below. Each keeps its own license; the full license texts sit next to the files. Nothing is downloaded from other sites at run time.

## tinyasr（声音变字幕）
- 版本 / Version: dkaraush/tinyasr，提交 c2e03f26442ab2e4b9e14c3919a85eede2f86d84
- 许可 / License: Apache-2.0
- 来源 / Source: https://github.com/dkaraush/tinyasr
- 说明：tinyasr 的模型文件同样是 Apache-2.0。模型主要用 YODAS v3（ESPnet，CC BY 3.0，来自以知识共享许可发布的 YouTube 音频）训练，见 https://huggingface.co/datasets/espnet/yodas3 。
- Note: the tinyasr model files are Apache-2.0 as well. They were trained primarily on YODAS v3 (ESPnet, CC BY 3.0, Creative Commons-licensed YouTube audio): https://huggingface.co/datasets/espnet/yodas3

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `vendor/tinyasr/tinyasr.wasm` | 885977 | `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7` |
| `vendor/tinyasr/tinyasr-relaxed.wasm` | 881201 | `02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d` |
| `vendor/tinyasr/LICENSE` | 11560 | `3ddf9be5c28fe27dad143a5dc76eea25222ad1dd68934a047064e56ed2fa40c5` |
| `models/asr/zh.tzf.gz` | 37248441 | `5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea` |
| `models/asr/en-ru-uk.tzf.gz` | 33400935 | `5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53` |
| `models/asr/en-es-it-pt.tzf.gz` | 32201841 | `7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20` |
| `models/asr/ar.tzf.gz` | 31288207 | `5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4` |
| `models/asr/hi-mr-ur.tzf.gz` | 31845599 | `5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840` |
| `models/asr/fr-de.tzf.gz` | 32274593 | `bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226` |
| `models/asr/ja.tzf.gz` | 38764152 | `a45ae9ceefd835f445129186d305162ee40a2c7603b2c8bd762e4a51cbb303d7` |
| `models/asr/ko.tzf.gz` | 37771646 | `90628502ceb88b0d06f7d47a0d01f2a2c5be7ff5df940050c8a58837396a24f0` |
| `models/asr/vi.tzf.gz` | 36794081 | `3181dd5e2382c447fb09e204b90dd43f5cf93d44dab32ee20bb2b162cee139bb` |
| `models/asr/LICENSE` | 11560 | `3ddf9be5c28fe27dad143a5dc76eea25222ad1dd68934a047064e56ed2fa40c5` |

## Silero VAD（找出有人说话的片段，随 tinyasr 提供）
- 版本 / Version: 随 tinyasr 提交 c2e03f26442ab2e4b9e14c3919a85eede2f86d84
- 许可 / License: MIT
- 来源 / Source: https://github.com/snakers4/silero-vad

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `models/asr/silero_vad.onnx.gz` | 1936861 | `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13` |
| `models/asr/LICENSE-silero-vad.txt` | 1076 | `51c19c8be941a3fb00ccf58f0bf9053de9f7237a0b37327896eabad32dffe873` |

## ONNX Runtime Web（在网页里跑远近模型，只用 WASM）
- 版本 / Version: onnxruntime-web 1.31.1（npm）
- 许可 / License: MIT（另见 ThirdPartyNotices.txt）
- 来源 / Source: https://github.com/microsoft/onnxruntime

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `vendor/ort/ort.wasm.min.js` | 53796 | `b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443` |
| `vendor/ort/ort-wasm-simd-threaded.mjs` | 24738 | `30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3` |
| `vendor/ort/ort-wasm-simd-threaded.wasm` | 14848852 | `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d` |
| `vendor/ort/LICENSE` | 1073 | `2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c` |
| `vendor/ort/ThirdPartyNotices.txt` | 338088 | `143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3` |

## mp4-muxer（把画面和声音封成 MP4）
- 版本 / Version: mp4-muxer 5.2.2（npm）
- 许可 / License: MIT
- 来源 / Source: https://github.com/Vanilagy/mp4-muxer

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `vendor/mp4-muxer/mp4-muxer.js` | 73921 | `cc4d30bd20b9ffe0b15f59cf0de3e1930626ccd46a5146e36e4d619d7fecf63d` |
| `vendor/mp4-muxer/LICENSE` | 1065 | `75c54aae7ef6ad652f684f9dd3b71e4dcef86ccebd88cf441ceed7f5eec037c5` |

## Depth Anything V2 Small（看照片远近，主用）
- 版本 / Version: q4f16 ONNX，取自 made-in-common/img-auto-parallax 提交 8546ae7878b6ceca7bfcd83f2e982d4020710b63
- 许可 / License: Apache-2.0（只有 Small 是 Apache-2.0）
- 来源 / Source: https://huggingface.co/depth-anything/Depth-Anything-V2-Small ；ONNX：https://huggingface.co/onnx-community/depth-anything-v2-small

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `models/depth/depth-anything-v2-small-q4f16.onnx` | 19126267 | `eca72971aea64216d767c70c534160de53b5435b588d362bac6dbd5a73f9bf1e` |
| `models/depth/LICENSE-2.0.txt` | 11560 | `3ddf9be5c28fe27dad143a5dc76eea25222ad1dd68934a047064e56ed2fa40c5` |

## FastDepth（看照片远近，主模型加载不了时的备用）
- 版本 / Version: 320×256 ONNX，取自 img-auto-parallax 提交 8546ae7878b6ceca7bfcd83f2e982d4020710b63
- 许可 / License: MIT
- 来源 / Source: https://github.com/dwofk/fast-depth

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `models/depth/fastdepth-320x256.onnx` | 5420454 | `dfc532a08f0ee34283d890d845e3824973f17240ad1d7eb617d9959ec8dc23c9` |
| `models/depth/LICENSE-fastdepth.txt` | 1088 | `1b1d19039a7dad3fda9564a78d0125fa4be1581d76087ac10aa2bf128f9edc8d` |

## img-auto-parallax 的模型说明与许可（只拿了它附带的两个模型，没有用它的代码）
- 版本 / Version: 提交 8546ae7878b6ceca7bfcd83f2e982d4020710b63
- 许可 / License: MIT
- 来源 / Source: https://github.com/made-in-common/img-auto-parallax

| 文件 File | 大小 Bytes | sha256 |
|---|---:|---|
| `models/depth/NOTICE.md` | 1200 | `bf32c3605306373ac3f5a4694c4050809ab390d59c7af8ea47366f1a4277bda3` |
| `models/depth/LICENSE-img-auto-parallax.md` | 1123 | `b109b386fe7b56ad2f1a70dbe6881f4315daac94ad8136cd9eb47f15b993448d` |

## 「先看看效果」用的示例照片与音频 · Example photos & voice
三张示例照片为虚构的 1988 年夏末中国家庭生活场景原创制作（不涉及真人肖像与商标），统一按八九十年代冲印老相纸风格处理。`demo/*-depth.png` 是本工具用上面的 Depth Anything V2 Small 从这三张照片算出来的远近图；`demo/voice-zh.mp3` 与 `demo/words-zh.json` 为配套中文口述示例及对应词级时间轴。

All three example photos are original fictional scenes of a late-1980s Chinese family (no real-person portraits or trademarks), styled as vintage paper prints. `demo/*-depth.png` are depth maps computed from these photos by this tool with Depth Anything V2 Small; `demo/voice-zh.mp3` and `demo/words-zh.json` provide the bundled Chinese narration example and word timings.

| 文件 File | 说明 Description | 大小 Bytes | sha256 |
|---|---|---:|---|
| `demo/1.jpg` | 1988 夏末院子里修童车链 | 396359 | `15a91a13ccc665227c2c7b8c57c9a09a3e0b149d3d9137dab2f8000600887d5d` |
| `demo/2.jpg` | 屋里递来凉水冰着的西瓜 | 350702 | `123e02cedcbc92797e19e07341147e4f9e12a8a031c3de01d3a9af360d43c4a2` |
| `demo/3.jpg` | 傍晚单元门台阶上摇蒲扇 | 371510 | `2c5d0e4e4b1d526317905891a5c2fc9846a4e99646eb70ca428cea16ad2e0d17` |
| `demo/1-depth.png` | depth map of demo/1.jpg | 46045 | `8324aee4e9f2ff3f94dfed8012b02cb53318a414cef912a6e02fbb0ee6deb386` |
| `demo/2-depth.png` | depth map of demo/2.jpg | 55801 | `7a9f4a6caefa9a58be49c4ef878d5385dadec59dac42712319f24ad15c822ff1` |
| `demo/3-depth.png` | depth map of demo/3.jpg | 45774 | `b57e088e61bd78e34051cfb8c59b65dfeb0d7b391f856dec67528397d373794a` |
| `demo/voice-zh.mp3` | 中文示例口述音频（23.6 秒） | 568050 | `8aadc5736c382b28daef3ab3e7ca59ac4986418d88252afda171171cb64b1bf6` |
| `demo/words-zh.json` | 中文示例逐字时间轴 | 4740 | `8f8df033322f7b2d49c8ecd6449e697c4e32f1fdba91685b45c9d19020d4737f` |

## 内置怀旧背景音乐 · Bundled background music (Kevin MacLeod)
- 曲目 / Tracks:
  - *"Heartwarming"* — Kevin MacLeod (incompetech.com) → `bgm/warm-piano.mp3`
  - *"Clear Air"* — Kevin MacLeod (incompetech.com) → `bgm/summer-guitar.mp3`
  - *"Touching Moments Two - Higher"* — Kevin MacLeod (incompetech.com) → `bgm/quiet-memories.mp3`
- 许可 / License: Creative Commons: By Attribution 4.0 License (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- 来源 / Source: https://incompetech.com/music/royalty-free/music.html
- 说明 / Note: 已统一做 -16 LUFS 响度平衡、淡入淡出裁剪与本地静态打包，不从外网拉取；混音时说话声起自动闪避，不压人声。

| 文件 File | 原曲名 Original Title | 大小 Bytes | sha256 |
|---|---|---:|---|
| `bgm/warm-piano.mp3` | Heartwarming (Kevin MacLeod) | 853223 | `8fe3317954cfcb010723402e40958ff14b9deb4892a315ade951470e42c104c6` |
| `bgm/summer-guitar.mp3` | Clear Air (Kevin MacLeod) | 817491 | `54ac39ebb36e243870e0c98967dc274cc96a78bbaddb262a16c8d0287ad060cb` |
| `bgm/quiet-memories.mp3` | Touching Moments Two - Higher (Kevin MacLeod) | 817523 | `2cf1a4f7051615b364514ce89de35e22920ef85727f12bd789a91c5254b32886` |
