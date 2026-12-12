# Frameforge

Frameforge is a local studio for turning a song into a storyboarded music video. The interface is React and TypeScript; the API is Node.js and TypeScript. Project data stays on this computer unless you choose an external image-generation tool.

## What it does

- Keeps multiple projects, each with its own title, theme, lyrics, music settings, audio, characters, references, transcript, and video plans.
- Provides a lyrics step, followed by local song generation through ACE-Step 1.5 in ComfyUI.
- Analyzes audio and creates word-level timestamps through a compatible Whisper custom node in ComfyUI.
- Lets you align lyrics and cuts, edit plan names and prompts, and associate start-frame images with plans.
- Checks that character reference images exist before generating plan images or video.
- Generates images with Krea2 in ComfyUI. The ImageGen option copies a request for the repository skill to the clipboard so Codex can perform that step.
- Generates exactly one video clip per plan with MiniMax H3 in ComfyUI. Each plan is limited to 15 seconds; longer passages must be split into separate storyboard plans. A per-plan option can chain a plan to the previous one by sharing the previous clip's final frame with the next clip's opening frame.
- Tracks ComfyUI jobs, shows generated previews, and exports the complete song and video sequence to MP4 with FFmpeg.
- Includes a `song-to-music-video` skill with the project workflow and generation requirements.

## Requirements

- Windows 10 or 11
- Node.js 20.19+ or 22.12+
- ComfyUI for local transcription and model generation
- Comfy CLI for model downloads and workflow submission
- FFmpeg and ffprobe for media probing, extracting a plan's final frame when chaining, and MP4 export

Frameforge itself does not need a system Python installation. ComfyUI custom nodes run in the Python environment managed by your ComfyUI installation. Frameforge does not install ComfyUI or custom-node packs. The setup check reports missing required nodes; install those packs in ComfyUI and restart it if the check reports any.

## Start the app

```powershell
cd C:\path\to\clip-generator
npm install
npm run dev
```

Open the Vite address shown in the terminal (normally `http://127.0.0.1:5173`). The TypeScript API listens on `http://127.0.0.1:8101`.

## First-time setup

1. Start ComfyUI.
2. Open **Configuration** from the bottom of Frameforge's left sidebar.
3. Choose **Vérifier maintenant**. Frameforge searches common local ComfyUI addresses, finds Comfy CLI through ComfyUI Desktop when possible, checks FFmpeg and ffprobe, and checks the models and custom nodes used by its workflows.
4. Choose **Réparer les problèmes détectés** to install FFmpeg through WinGet on Windows and download missing model files through Comfy CLI. The page shows the estimated missing model download size before repair. It does not install ComfyUI or custom-node packs.
5. Choose the default image provider: Krea2 in ComfyUI or ImageGen through Codex.

Settings are stored in `data/config.json`, created on first API startup. `config.example.json` shows its fields. ComfyUI URL, Comfy CLI and FFmpeg paths, Whisper model/device, and the default image provider can also be edited in the Configuration screen. The installed ComfyUI environment is used through its CLI; Frameforge does not launch a system Python interpreter.

## Typical project workflow

1. Create a project and describe its theme.
2. Write or generate lyrics in **Paroles**.
3. Create the song in **Chanson** with ACE-Step 1.5, or import an audio file.
4. Add a reference image for every character in **Personnages** before generating plan images or videos.
5. In **Plans**, analyze and align the timed lyrics, edit cuts and plan prompts, then generate the starting images.
6. In **Vidéo**, generate or regenerate plan videos and export the complete project to MP4.

The app's Codex buttons copy skill requests to the clipboard; they do not start a Codex task automatically. Paste the copied request into Codex. ImageGen also runs through Codex, not through the local ComfyUI server.

## Project links and local data

- Project list: `/projects`
- Project pages: `/projects/<project-id>/<tab>`
- Tabs: `project`, `lyrics`, `song`, `plans`, and `video`
- Setup: `/settings`

Projects and media live in `data/projects/`; exports and temporary files live in `exports/` and `tmp/`. These folders and `data/config.json` are ignored by Git so local audio, references, generated video, and machine paths are not published. Back up these folders separately.

## Checks

```powershell
npm test
npm run build
```

The tests cover API project operations; the build checks the TypeScript API and frontend. They do not prove that a particular ComfyUI custom-node pack, model, prompt, or generated media will work on another machine. The setup screen checks this machine's configured ComfyUI and local dependencies.

## License

GNU GPL version 3 only (`GPL-3.0-only`). See [`LICENSE`](LICENSE).
