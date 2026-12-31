# Told in Photos: old photos with a loved one's voice

[简体中文](README.md) · English

Pick 1 to 10 old photos and record someone in your family talking (or upload a recording, or just type). The photos move gently in depth, the words become captions that light up as they're spoken, and you save an MP4 you can send to the family.

No install, no sign-up. Your photos and voice never leave your device: everything is computed on it, and the page only loads its own bundled model files.

## Getting started

The page has to be served; double-clicking `index.html` won't work, because browsers don't let local files load the models.

- Windows: double-click `Start-tool.cmd` (needs Node.js). It opens `http://127.0.0.1:8640/`.
- Any system: run `node serve.cjs` in this folder, then open `http://127.0.0.1:8640/`.
- On a website: upload the whole folder as it is. No server-side code is needed.

1. **Pick old photos** from your phone or computer. Drag a thumbnail left or right to reorder (keyboard: focus it and use the arrow keys).
2. **Their words**: choose the language spoken, then record, upload or type. Up to 3 minutes; longer recordings are flagged, and you can keep just the first 3 minutes.
3. **Captions**: tap "Turn speech into captions". The first time you use a language, its speech file downloads (31–39 MB) and is kept in the browser. Tap any word to fix it or nudge its timing.
4. **Look here**: tap a word in the captions, then "Look here", then tap a spot in the photo. When that word is spoken, the camera slowly moves to that spot. Skip it and the film still works.
5. **Save as video**: portrait 1080×1920 or landscape 1920×1080, with progress and a cancel button.

## Languages

Interface: 中文, English, Español, العربية, हिन्दी, Português, Français, 日本語, 한국어, Tiếng Việt. The first visit follows the browser language; switch at the top right and the choice is remembered. A `?lang=en` style parameter in the address also works. Arabic runs right to left, captions included.

The spoken language is chosen separately: the ten above plus Traditional Chinese.

## Requirements

- Saving MP4 needs WebCodecs (recent Chrome, Edge, Safari 16.4+ and others). Other browsers record while playing and save whatever format they can (possibly WebM); the page says so.
- Depth runs in WebAssembly; WebGPU is not needed. Without WebGL, photos pan and slowly zoom instead, and the film still saves.
- Large photos are scaled to 2048 px on the long side first. If a browser can't open a HEIC photo, the page explains how to get a JPEG.

## Privacy

The page's Content Security Policy only allows connections to its own origin (`connect-src 'self' blob: data:`), so there is nowhere for photos or recordings to go. Nothing is saved automatically; the page warns before you leave with unsaved work.

## Development and tests

`npm test` (Node.js 20+) runs the unit tests: time allocation, caption line breaks, camera staying inside the photo, keys for all ten languages, right-to-left, file names and photo orientation.

How the frame is laid out (photo box, background, caption position) lives in `LOOKS` in `render.js`; how the camera moves is `cameraAt` in `core.js`; how words light up is `drawCaption` in `render.js`. Changing the look only touches `LOOKS`.

## License

Free for personal and non-commercial use. Commercial use needs a separate written license: [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com). See [LICENSE](LICENSE). Third-party components, models and example photos: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
