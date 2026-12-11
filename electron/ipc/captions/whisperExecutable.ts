import path from "node:path";

/** Executable names whisper.cpp has shipped under, newest first. */
export function getWhisperBinaryNames(platform: NodeJS.Platform = process.platform) {
	return platform === "win32"
		? ["whisper-cli.exe", "whisper-cpp.exe", "whisper.exe", "main.exe"]
		: ["whisper-cli", "whisper-cpp", "whisper", "main"];
}

// Where whisper.cpp release archives and CMake builds put the CLI inside their folder.
const WHISPER_FOLDER_LAYOUTS = [
	[],
	["bin"],
	["bin", "Release"],
	["build", "bin"],
	["build", "bin", "Release"],
];

/**
 * Expands a user-supplied Whisper location into the files worth checking. The location
 * may be the executable itself or a whisper.cpp folder (release archive or build tree),
 * so the path is tried as-is first and then as a folder.
 */
export function getWhisperExecutableCandidatesFromPath(
	candidatePath?: string | null,
	platform: NodeJS.Platform = process.platform,
) {
	const trimmedPath = candidatePath?.trim();
	if (!trimmedPath) {
		return [];
	}

	const resolvedPath = path.resolve(trimmedPath);
	const candidates = [
		resolvedPath,
		...WHISPER_FOLDER_LAYOUTS.flatMap((segments) =>
			getWhisperBinaryNames(platform).map((binaryName) =>
				path.join(resolvedPath, ...segments, binaryName),
			),
		),
	];

	return [...new Set(candidates)];
}

/** Common manual install folders on Windows, where whisper.cpp has no installer. */
export function getCommonWhisperInstallFolders(platform: NodeJS.Platform = process.platform) {
	return platform === "win32" ? ["C:\\Tools\\whisper", "C:\\whisper"] : [];
}
