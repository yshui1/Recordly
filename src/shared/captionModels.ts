export const CAPTION_MODELS = [
	{
		id: "parakeet-v3",
		label: "Parakeet v3",
		engine: "parakeet",
		downloadBytes: 670478772,
		languageDescription: "25 European languages",
		wordTimestamps: true,
	},
	{
		id: "whisper-base",
		label: "Whisper Base",
		engine: "whisper",
		downloadBytes: 147951465,
		languageDescription: "Multilingual · 99 languages",
		wordTimestamps: true,
	},
	{
		id: "whisper-small",
		label: "Whisper Small",
		engine: "whisper",
		downloadBytes: 487601967,
		languageDescription: "Multilingual · 99 languages",
		wordTimestamps: true,
	},
	{
		// Uses a faster-whisper (CTranslate2) model folder the user already has, run
		// through their own Python install. Nothing is downloaded or deleted.
		id: "faster-whisper-local",
		label: "faster-whisper (your model)",
		engine: "faster-whisper",
		downloadBytes: 0,
		languageDescription: "Your model folder · Python · GPU when available",
		wordTimestamps: true,
	},
] as const;

export const LOCAL_FASTER_WHISPER_MODEL_ID = "faster-whisper-local";

/** Local models live in a folder the user picked: they are linked, not downloaded. */
export function isLocalCaptionModel(id: CaptionModelId) {
	return id === LOCAL_FASTER_WHISPER_MODEL_ID;
}

export type CaptionModelId = (typeof CAPTION_MODELS)[number]["id"];
export type CaptionModelDownloadProgress = {
	modelId: CaptionModelId;
	status: "idle" | "downloading" | "downloaded" | "error";
	progress: number;
	path?: string | null;
	error?: string;
};

export function isCaptionModelId(value: unknown): value is CaptionModelId {
	return CAPTION_MODELS.some((model) => model.id === value);
}

export function getCaptionModel(id: CaptionModelId) {
	return CAPTION_MODELS.find((model) => model.id === id)!;
}
