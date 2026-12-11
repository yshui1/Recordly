import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	getCommonWhisperInstallFolders,
	getWhisperBinaryNames,
	getWhisperExecutableCandidatesFromPath,
} from "./whisperExecutable";

describe("getWhisperExecutableCandidatesFromPath", () => {
	it("returns nothing for an empty location", () => {
		expect(getWhisperExecutableCandidatesFromPath(undefined)).toEqual([]);
		expect(getWhisperExecutableCandidatesFromPath("   ")).toEqual([]);
	});

	it("tries the path itself first, then whisper.cpp folder layouts", () => {
		const root = path.resolve("/opt/whisper.cpp");
		const candidates = getWhisperExecutableCandidatesFromPath(" /opt/whisper.cpp ", "linux");
		expect(candidates[0]).toBe(root);
		expect(candidates).toContain(path.join(root, "whisper-cli"));
		expect(candidates).toContain(path.join(root, "build", "bin", "whisper-cli"));
		expect(candidates).toContain(path.join(root, "build", "bin", "Release", "whisper-cpp"));
		expect(new Set(candidates).size).toBe(candidates.length);
	});

	it("uses Windows executable names, including whisper-cpp.exe", () => {
		const names = getWhisperBinaryNames("win32");
		expect(names[0]).toBe("whisper-cli.exe");
		expect(names).toContain("whisper-cpp.exe");
		const candidates = getWhisperExecutableCandidatesFromPath("/tools/whisper", "win32");
		expect(candidates).toContain(
			path.join(path.resolve("/tools/whisper"), "bin", "Release", "whisper-cli.exe"),
		);
	});

	it("only suggests common install folders on Windows", () => {
		expect(getCommonWhisperInstallFolders("win32")).toEqual([
			"C:\\Tools\\whisper",
			"C:\\whisper",
		]);
		expect(getCommonWhisperInstallFolders("darwin")).toEqual([]);
	});
});
