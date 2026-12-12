# Frameforge

Frameforge is a local music-video planning and production studio. It combines a React and TypeScript interface with a TypeScript/Node.js backend to organize lyrics, timed transcripts, characters, storyboard scenes, ComfyUI generations, and FFmpeg exports.

The app is designed to work with locally installed models and workflows. It does not include model weights or user project media. Local project files are ignored by Git by default.

## Features

- Manage multiple projects with URL-addressable project tabs.
- Store project title, theme, lyrics, music direction, character references, and audio locally.
- Align timestamped transcript words with editable scene cuts.
- Keep opening-image and motion/camera prompts separate for each scene.
- Submit image, audio, and video workflows to a local ComfyUI instance, track jobs, and preview generated media.
- Continue a scene from the previous scene's opening image when configured.
- Export a project as MP4 with FFmpeg using the source song as its soundtrack.
- Copy scoped requests for the included `song-to-music-video` Codex skill to the clipboard.

## Requirements

- Windows 10/11
- Node.js 20.19+ or 22.12+
- No system Python installation. ComfyUI uses its own bundled Python environment for custom nodes.
- FFmpeg with `ffprobe` for media probing and MP4 export
- ComfyUI for local model generation and transcription

The workflows in `workflows/` are examples for compatible local ComfyUI installations. The Configuration screen checks for the model weights used by Frameforge and can download missing weights through Comfy CLI. Custom-node availability is checked as well; installing third-party node packs may require a separate ComfyUI setup step. Supported options depend on the workflow and local installation.

## Start on Windows

```powershell
cd C:\path\to\clip-generator
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://127.0.0.1:5173`). The API uses `http://127.0.0.1:8101`. The app can be used for project and storyboard editing without ComfyUI; model-backed actions require ComfyUI and the matching local models/nodes.

On first launch, use **Configuration** at the bottom of the left sidebar to discover ComfyUI, check model availability, and repair missing dependencies. Settings are saved in `data/config.json`; `config.example.json` documents the available fields. The app can also discover Comfy CLI through ComfyUI Desktop's configuration. Model downloads and FFmpeg installation start only when you choose **Repair**.

The default image provider (Krea2 or ImageGen), ComfyUI URL, Whisper settings, and optional executable paths are configurable from this screen. The project does not install or manage ComfyUI's Python runtime.

## Local data and privacy

Projects and generated media are stored under `data/projects/`. Exports and temporary files are stored under `exports/` and `tmp/`. These folders are excluded from Git so songs, reference images, transcripts, generated video, and other personal project material are not published accidentally. Back them up separately if needed.

## Direct project links

The project list is `/projects`. Project tabs use `/projects/<project-id>/<tab>`, with `project`, `lyrics`, `song`, `plans`, and `video` as tab names. Browser back/forward navigation and page reload preserve the selected route.

## Tests and build

```powershell
npm test
npm run build
```

These checks cover the application code. They do not verify the quality of locally generated media or guarantee a particular model workflow will run on every ComfyUI installation.

## License

This project is distributed under the GNU General Public License, version 3 only. See [`LICENSE`](LICENSE).
