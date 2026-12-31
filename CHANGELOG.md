# Changelog

## 1.0.2 (2027-01-01)

- Added three bundled royalty-free nostalgic background music tracks (`Warm piano`, `Summer guitar`, `Quiet memories`, Kevin MacLeod / CC BY 4.0) plus `No music`, all loaded locally with zero external requests.
- Automatic speech-aware ducking and vocal clarity EQ carve when voice is present (warm intro, gentle ducking under speech, tender swell & fade-out on tail); typed-only films also include background music in both preview and exported MP4.
- Default demo ("See an example") now plays the 1988 Chinese family story with warm piano BGM automatically.

## 1.0.1 (2026-12-31)

- Updated built-in example to a 1988 late-summer Chinese family photo story (3 vintage-styled photos with precomputed depth maps, natural Chinese narration audio, and word-level synchronized captions), plus matching 10-language example copy.

## 1.0.0 (2026-12-31)

- First version: photos → voice (record, upload or type) → word-by-word captions → depth-layered moving photos → MP4.
- Speech recognition on the device with tinyasr (WebAssembly), nine model files covering ten languages plus Traditional Chinese, downloaded on first use and kept in the browser.
- Depth with Depth Anything V2 Small in ONNX Runtime Web (WASM only); FastDepth as backup; a flat pan-and-zoom when WebGL is missing.
- "Look here": tie a caption word to a spot in a photo; the camera eases there by the time the word is spoken, never leaving the photo.
- MP4 export with WebCodecs (H.264 + AAC) and mp4-muxer; MediaRecorder fallback named by its real format.
- Interface in ten languages, right-to-left for Arabic; phone-first layout.
- Layout of the frame kept in one place (`LOOKS` in `render.js`) so the look can change without touching camera or caption timing.
