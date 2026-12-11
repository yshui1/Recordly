import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { BrowserWindow, dialog, type WebContents } from "electron";
import { readAppSetting, writeAppSetting } from "../../appSettingsStore";
import type { CaptionCuePayload, CaptionWordPayload } from "../types";
import { buildCaptionTextFromWords } from "./parser";

const execFileAsync = promisify(execFile);

export const FASTER_WHISPER_MODEL_SETTING = "recordly.captions.fasterWhisper.modelPath";
export const FASTER_WHISPER_PYTHON_ENV = "RECORDLY_FASTER_WHISPER_PYTHON";

// A CTranslate2 Whisper export always has these; tokenizer.json is optional because
// faster-whisper can fetch it from the base model when the folder lacks it.
const REQUIRED_MODEL_FILES = ["model.bin", "config.json"];

/**
 * Runs faster-whisper on a 16 kHz WAV and prints one JSON document to stdout.
 * It prefers CUDA and falls back to the CPU when the GPU or its libraries are missing.
 */
export const FASTER_WHISPER_SCRIPT = String.raw`
import json, sys

def main():
    model_dir, wav_path, language = sys.argv[1], sys.argv[2], sys.argv[3]
    try:
        from faster_whisper import WhisperModel
    except ImportError as error:
        print(json.dumps({"error": "missing-faster-whisper", "detail": str(error)}))
        return 3

    language = None if language in ("", "auto") else language
    attempts = [("cuda", "float16"), ("cpu", "int8")]
    last_error = None
    for device, compute_type in attempts:
        try:
            model = WhisperModel(model_dir, device=device, compute_type=compute_type)
            segments, info = model.transcribe(
                wav_path,
                language=language,
                beam_size=5,
                best_of=5,
                condition_on_previous_text=False,
                vad_filter=True,
                word_timestamps=True,
            )
            output = []
            for segment in segments:
                words = [
                    {"word": w.word, "start": w.start, "end": w.end}
                    for w in (segment.words or [])
                ]
                output.append({
                    "start": segment.start,
                    "end": segment.end,
                    "text": segment.text,
                    "words": words,
                })
            print(json.dumps({
                "device": device,
                "language": info.language,
                "segments": output,
            }))
            return 0
        except Exception as error:
            last_error = error
            print(f"[faster-whisper] {device} failed: {error}", file=sys.stderr)
    print(json.dumps({"error": "transcription-failed", "detail": str(last_error)}))
    return 4

sys.exit(main())
`;

type FasterWhisperWord = { word?: unknown; start?: unknown; end?: unknown };
type FasterWhisperSegment = {
	start?: unknown;
	end?: unknown;
	text?: unknown;
	words?: FasterWhisperWord[];
};
type FasterWhisperOutput = {
	error?: string;
	detail?: string;
	device?: string;
	segments?: FasterWhisperSegment[];
};

function toMs(value: unknown) {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.round(value * 1000)
		: null;
}

/** Converts faster-whisper segments into caption cues with word timings. */
export function parseFasterWhisperSegments(segments: FasterWhisperSegment[]): CaptionCuePayload[] {
	const cues: CaptionCuePayload[] = [];
	for (const segment of segments) {
		const words: CaptionWordPayload[] = [];
		for (const word of segment.words ?? []) {
			const raw = typeof word.word === "string" ? word.word : "";
			const text = raw.trim();
			const startMs = toMs(word.start);
			const endMs = toMs(word.end);
			if (!text || startMs === null || endMs === null) continue;
			words.push({
				text,
				startMs,
				endMs: Math.max(startMs + 1, endMs),
				// Explicit either way: the phrase segmenter adds a space when this is absent,
				// which would split CJK words that faster-whisper emits without spaces.
				...(words.length > 0 ? { leadingSpace: /^\s/.test(raw) } : {}),
			});
		}
		const segmentText = typeof segment.text === "string" ? segment.text.trim() : "";
		const startMs = words[0]?.startMs ?? toMs(segment.start);
		const endMs = words[words.length - 1]?.endMs ?? toMs(segment.end);
		if ((!words.length && !segmentText) || startMs === null || endMs === null) continue;
		cues.push({
			id: `caption-${cues.length + 1}`,
			startMs,
			endMs: Math.max(startMs + 1, endMs),
			text: words.length ? buildCaptionTextFromWords(words) : segmentText,
			...(words.length ? { words } : {}),
		});
	}
	return cues;
}

/** Reads the last JSON line the helper printed; Python libraries may log above it. */
export function parseFasterWhisperStdout(stdout: string): FasterWhisperOutput {
	const line = stdout
		.split(/\r?\n/)
		.map((value) => value.trim())
		.reverse()
		.find((value) => value.startsWith("{"));
	if (!line) throw new Error("faster-whisper did not return a transcript.");
	return JSON.parse(line) as FasterWhisperOutput;
}

export async function assertFasterWhisperModelFolder(folder: string) {
	const stats = await fs.stat(folder).catch(() => null);
	if (!stats?.isDirectory())
		throw new Error(`The faster-whisper model folder was not found at ${folder}.`);
	for (const name of REQUIRED_MODEL_FILES) {
		const file = await fs.stat(path.join(folder, name)).catch(() => null);
		if (!file?.isFile())
			throw new Error(
				`${folder} is not a faster-whisper model folder: ${name} is missing. Choose the folder that contains model.bin and config.json.`,
			);
	}
}

export function getConfiguredFasterWhisperModelFolder() {
	const value = readAppSetting(FASTER_WHISPER_MODEL_SETTING);
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function setConfiguredFasterWhisperModelFolder(folder: string | null) {
	if (!writeAppSetting(FASTER_WHISPER_MODEL_SETTING, folder))
		throw new Error("Could not save the faster-whisper model folder.");
}

export async function getFasterWhisperModelStatus() {
	const folder = getConfiguredFasterWhisperModelFolder();
	if (!folder) return { success: true, exists: false, path: null };
	try {
		await assertFasterWhisperModelFolder(folder);
		return { success: true, exists: true, path: folder };
	} catch (error) {
		return {
			success: true,
			exists: false,
			path: null,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

/**
 * Asks for the model folder, checks it, and saves it. The folder is only linked:
 * Recordly never copies, moves, or deletes the user's model files.
 */
export async function chooseFasterWhisperModelFolder(sender: WebContents) {
	const current = getConfiguredFasterWhisperModelFolder();
	const options: Electron.OpenDialogOptions = {
		title: "Choose faster-whisper model folder",
		buttonLabel: "Use This Folder",
		properties: ["openDirectory"],
		...(current ? { defaultPath: current } : {}),
	};
	const owner = BrowserWindow.fromWebContents(sender);
	const result = owner
		? await dialog.showOpenDialog(owner, options)
		: await dialog.showOpenDialog(options);
	if (result.canceled || !result.filePaths[0])
		throw new Error("Choose the folder that contains your faster-whisper model.bin.");
	const folder = result.filePaths[0];
	await assertFasterWhisperModelFolder(folder);
	setConfiguredFasterWhisperModelFolder(folder);
	return folder;
}

/**
 * Python launchers to try, most specific first. The override comes only from the
 * environment, never from renderer-writable settings, because it is executed.
 */
export function getFasterWhisperPythonCandidates(
	env: NodeJS.ProcessEnv = process.env,
	platform: NodeJS.Platform = process.platform,
) {
	const override = env[FASTER_WHISPER_PYTHON_ENV]?.trim();
	const configured = override ? [{ command: override, args: [] as string[] }] : [];
	const defaults =
		platform === "win32"
			? [
					{ command: "python", args: [] },
					{ command: "py", args: ["-3"] },
				]
			: [
					{ command: "python3", args: [] },
					{ command: "python", args: [] },
				];
	return [...configured, ...defaults];
}

function describeFailure(output: FasterWhisperOutput) {
	if (output.error === "missing-faster-whisper")
		return "Python is installed but faster-whisper is not. Run `pip install faster-whisper`, or set RECORDLY_FASTER_WHISPER_PYTHON to the Python that has it.";
	return `faster-whisper could not transcribe the audio. ${output.detail ?? ""}`.trim();
}

export async function transcribeFasterWhisperAudio(options: {
	wavPath: string;
	modelFolder: string;
	scriptPath: string;
	language?: string;
	timeoutMs: number;
}): Promise<CaptionCuePayload[]> {
	await assertFasterWhisperModelFolder(options.modelFolder);
	await fs.writeFile(options.scriptPath, FASTER_WHISPER_SCRIPT, "utf8");
	const language = options.language?.trim() || "auto";
	let lastError: unknown = null;
	for (const python of getFasterWhisperPythonCandidates()) {
		try {
			const { stdout } = await execFileAsync(
				python.command,
				[
					...python.args,
					options.scriptPath,
					options.modelFolder,
					options.wavPath,
					language,
				],
				{
					// The script's own folder holds nothing else, so no stray module shadows a library.
					cwd: path.dirname(options.scriptPath),
					env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
					timeout: options.timeoutMs,
					maxBuffer: 64 * 1024 * 1024,
					windowsHide: true,
				},
			);
			const output = parseFasterWhisperStdout(stdout);
			if (output.error) throw new Error(describeFailure(output));
			console.info(`[auto-captions] faster-whisper ran on ${output.device ?? "unknown"}`);
			return parseFasterWhisperSegments(output.segments ?? []);
		} catch (error) {
			const failure = error as { code?: unknown; stdout?: unknown };
			// This launcher does not exist (9009 is the Windows Store "python" alias stub).
			if (failure?.code === "ENOENT" || failure?.code === 9009) {
				lastError = error;
				continue;
			}
			// The helper exits non-zero after printing why; prefer that explanation.
			let reported: FasterWhisperOutput | null = null;
			try {
				reported =
					typeof failure?.stdout === "string"
						? parseFasterWhisperStdout(failure.stdout)
						: null;
			} catch {
				reported = null;
			}
			if (reported?.error) throw new Error(describeFailure(reported));
			throw error;
		}
	}
	throw new Error(
		`Python was not found, so faster-whisper cannot run. Install Python with faster-whisper, or set RECORDLY_FASTER_WHISPER_PYTHON to its python.exe. ${lastError instanceof Error ? lastError.message : ""}`.trim(),
	);
}
