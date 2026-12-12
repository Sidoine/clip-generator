---
name: song-to-music-video
description: Create or finish a song-driven music video in this Frameforge repository, from lyric-aligned storyboard and character references through ComfyUI clip generation and verified FFmpeg MP4 export. Use for start-to-finish clip production or rendering an existing song project; skip for advice or a single unrelated image.
---

# Song to Music Video

Use this workflow to turn a project theme and song into a finished, lyric-aware music video in this repository. Work in the user's selected project, preserve any supplied audio, and keep production state recoverable as music and clips are generated.

Frameforge's Codex buttons copy a call to this repository skill followed by one scoped request: write lyrics and music settings, prepare lyric-aligned plans and prompts, create or replace a single character reference, or create and attach ImageGen plan-opening references. Follow only the requested scope; do not start later production stages or launch unrelated image/video jobs unless the request asks for them. Before generating any plan-opening images, verify that every character listed in the project has a valid visual reference whose file exists under that project's `references/`. If any character reference is missing, stop before generating plan images, report the missing character names, and complete those character references first. For ImageGen plan-reference requests, generate one opening image for each requested plan, use the project's style and verified character references, save images under that project's `references/`, and update only the matching scene image references.

## 1. Inspect the project and source material

- Read the repo `README.md`, relevant `AGENTS.md` files, and the active project's `project.json`, transcript, reference images, and production notes before changing anything.
- Treat character-reference completion as a hard precondition for plan-opening image generation: every listed character must have a nonempty `reference_url` or `reference_image` that resolves to an existing local file. Do not start a batch with missing character references.
- Find the song and project-specific context in the files the user identifies. New projects may contain only a title and theme at first; don't assume their lyrics, characters, story, or audio duration.
- Preserve supplied audio. If no audio exists, follow the lyrics-and-song creation stage below before planning the storyboard.
- Measure available audio duration with `ffprobe` when available. Record when a duration or transcription could not be measured instead of inventing it.
- Keep project files together under `data/projects/<project-id>/`: `project.json`, `media/`, `references/`, `workflows/`, and `renders/`.

## 2. Establish lyrics and musical structure

- Prefer supplied, canonical lyrics when present. If a new project has no lyrics, write original lyrics from its title/theme and character context, with a clear song structure and recurring chorus. Save them in the project `lyrics` field. Also define `music_style`, `music_bpm` and a reasonable `song_duration` target for ACE-Step 1.5; keep those choices editable.
- For a project without an audio track, generate the song from the saved lyrics and music direction with the local ComfyUI ACE-Step 1.5 workflow `workflows/ace-step1-5-audio.json`. Confirm the local ComfyUI is available and the workflow remains valid, set its lyrics, style, BPM and duration from the project, submit the job, wait for completion and fetch its audio output into `data/projects/<project-id>/media/`. Update `audio_url` and measure the actual `duration` with `ffprobe`. Do not claim a queued job is finished.
- If a supplied audio track exists, do not replace it or generate a new song unless requested. Prefer its canonical lyrics when present; otherwise transcribe with the project's available Whisper path, including word timestamps where supported.
- Treat automatic recognition of sung lyrics and interpolated word timings as estimates. Compare the transcript with known lyrics and correct the text without pretending that estimated timings are exact.
- Mark verse, pre-chorus, chorus, bridge, instrumental and outro boundaries. Place narrative shot cuts at stanza/section boundaries; do not cut in the middle of a stanza just to meet a model's clip-duration limit.
- Check the resulting cuts against the audio duration. Keep the sequence gapless and ordered. Preserve editable cut times in the Transcription workflow.

## Character reference requests

- If the request names a specific character ID or name and asks only for a character reference, inspect that character's existing name, description, the project theme, and graphic style. Generate one clear, full-body or otherwise compositionally useful reference image that preserves the described identity and is easy to recognize in later shots.
- Save the image inside `data/projects/<project-id>/references/` and update only that character's `reference_url` (or the repository's existing image-reference field) in `project.json`. Preserve its name, description, all other characters, scenes, prompts, and generation state.
- Do not generate plan-opening images, edit the storyboard, or launch video jobs for a single-character-reference request. If the character does not yet have a sufficiently specific description, update nothing and ask for the missing visual details.

## 3. Build a varied storyboard before rendering

- Make the storyboard express the song's story and lyrical progression, not just a collection of generic shots. Vary location, framing, depth, camera angle, subject blocking and scale. Avoid repeating a side-by-side character lineup in every image.
- Keep two distinct prompts per narrative plan:
  - **Image prompt:** what should be visible in the opening frame, without repeating a style that is already established by the character/style reference.
  - **Motion and camera prompt:** what the characters do, how the camera moves, and how the action follows the lyric or instrumental moment.
- Compose each opening frame to enable the requested motion: leave enough camera distance and headroom for the subject, and preserve clear negative space in the direction of travel or camera movement. Avoid starting on an extreme close-up when the motion prompt asks the subject or camera to move toward the lens; otherwise the subject may leave frame before the move can read. Check the opening image against the motion prompt before generation, and revise either framing or movement when they conflict.
- Preserve each project's canonical character identities and visual constraints in both prompt types when relevant. Apply only the identities documented by the active project; never carry characters or story details over from another project.
- In lyrical sections, prompt the lead character to visibly sing with readable mouth movement in most shots. Keep instrumental passages instrumental.
- Create a dedicated reference image for each narrative plan when the storyboard needs a new setting or composition. Each plan is exactly one generated clip and must be 15 seconds or shorter.
- Review images and prompts in the storyboard before launching a long batch. Confirm that the visual variety, character identity, singer actions, and lyric boundaries are right.

## 4. Preflight ComfyUI and the chosen video model

- When the ComfyUI connector is available, call `mcp__comfy_local__server_info` first. Confirm the running server, target host, GPU and VRAM. Check `system_stats` before heavy generation; if VRAM is occupied, request `free_memory` and recheck before submitting work.
- Discover installed/local video templates and models instead of assuming a model name. Prefer the user's chosen model. This repo has been used with the local MiniMax H3 Image-to-Video template; generation can take several minutes per clip, even on a 16 GB RTX GPU.
- Distinguish a free/local workflow from an API/partner workflow. Do not silently select a paid route or spend credits. Ask the user before using a paid model or external service when consent is not already explicit.
- If a template is newly fetched, inspect its notes and slots and require its `local_check.runnable` to be true before running. Validate custom workflows. If required nodes/models are missing, explain the missing dependency; installing a third-party node pack requires the user's confirmation.
- Prefer the ComfyUI connector's workflow and job tools (`run_workflow` with `wait:false`, `job` status/watch, `fetch_outputs`, and `upload_file`) for local generations. The app's generic `/scenes/{scene_id}/generate` adapter only accepts a configured API-format graph and one prompt input; it does not automatically map every H3 subgraph input.

## 5. Generate one clip per plan in lyric order

- Do not launch the full batch until the storyboard, reference images, prompts, and stanza cuts are ready. Render one pilot when the model or workflow is unproven; inspect its character stability, movement, and output dimensions before continuing.
- Generate one clip for each plan in timeline order. Keep each plan at 15 seconds maximum for MiniMax H3. If a moment needs longer coverage, make separate storyboard plans with their own titles and prompts; never create hidden/internal clips inside a plan.
- The per-plan **Chain with previous plan** option starts this plan from the preceding plan's final frame. If this plan has a start image, the preceding clip can use it as its ending image; otherwise extract the preceding clip's final frame and use that as this plan's start image. This links two distinct plans and never divides one plan into multiple clips.
- Never loop a video to fill a long plan. Persist each plan's own image, prompt, ComfyUI job ID, output file and completion status.
- Persist each workflow, prompt, Comfy job ID, output file and completion status. Fetch output files into the project `renders/` folder and attach their paths to the corresponding project scenes. Keep the chain resumable after a failed job; check job status/error before retrying and never create accidental duplicate jobs.
- MiniMax H3 may produce native audio. Use the original song as the final soundtrack unless the user explicitly requests a different audio treatment.

## 6. Assemble and verify the MP4

- Ensure FFmpeg and `ffprobe` are available to the process doing the export. The API checks `PATH`; an FFmpeg installed by WinGet may not be visible to an already-running server. In that case, use the discovered executable directly or update the server environment and restart it before claiming the app's export route works.
- Normalize each plan's rendered clip to a common frame size, frame rate, pixel format and H.264 encoding without stretching the image. Trim each clip to its storyboard duration, concatenate the plan clips in order, and mux the original song as AAC. Do not use H3's generated audio as a replacement for the source track.
- The app export route requires every scene to have an existing `video_url`. Verify all scene files are attached before invoking `/api/projects/{id}/export`.
- Verify the final file with `ffprobe`: video/audio streams exist, duration matches the song, and resolution/frame rate/codecs match the export settings. Inspect a contact sheet sampled across the clip and listen to beginning/end transitions when practical. Look for continuity breaks, unexpected limbs, duplicated/looped motion, blank frames, and unintentional cuts.
- Keep a production note of what was actually tested locally versus what relies on model availability, external APIs, or estimates. Do not describe a queued job or a preview as a completed final render.

## 7. Hand off clearly

Provide a direct link to the finished MP4 and state its verified duration, resolution and audio/video formats. Mention any material limitation, such as a ComfyUI job failure, estimated lyric timing, or an export route that could not see FFmpeg. Keep generated references, workflows, one output per plan and the final MP4 in the project so the result can be reviewed and regenerated.
