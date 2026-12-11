import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: { fromWebContents: () => null }, dialog: {} }));
vi.mock("../../appSettingsStore", () => ({
	readAppSetting: () => null,
	writeAppSetting: () => true,
}));

import { segmentCuesIntoPhrases } from "./segment";
import {
	FASTER_WHISPER_PYTHON_ENV,
	getFasterWhisperPythonCandidates,
	parseFasterWhisperSegments,
	parseFasterWhisperStdout,
} from "./fasterWhisper";

describe("parseFasterWhisperSegments", () => {
	it("turns segments into cues with word timings and spacing", () => {
		const cues = parseFasterWhisperSegments([
			{
				start: 0.5,
				end: 1.6,
				text: " Hello world.",
				words: [
					{ word: " Hello", start: 0.5, end: 0.9 },
					{ word: " world.", start: 0.9, end: 1.6 },
				],
			},
			{ start: 2, end: 3, text: " Bye.", words: [{ word: " Bye.", start: 2, end: 2.4 }] },
		]);
		expect(cues).toEqual([
			{
				id: "caption-1",
				startMs: 500,
				endMs: 1600,
				text: "Hello world.",
				words: [
					{ text: "Hello", startMs: 500, endMs: 900 },
					{ text: "world.", startMs: 900, endMs: 1600, leadingSpace: true },
				],
			},
			{
				id: "caption-2",
				startMs: 2000,
				endMs: 2400,
				text: "Bye.",
				words: [{ text: "Bye.", startMs: 2000, endMs: 2400 }],
			},
		]);
	});

	it("keeps segment text when word timings are missing and drops empty segments", () => {
		expect(
			parseFasterWhisperSegments([
				{ start: 1, end: 2, text: " Untimed.", words: [] },
				{ start: 3, end: 4, text: "  ", words: [] },
				{ start: "bad", end: 5, text: "Broken" },
			]),
		).toEqual([{ id: "caption-1", startMs: 1000, endMs: 2000, text: "Untimed." }]);
	});
});

describe("faster-whisper CJK output", () => {
	it("keeps words written without spaces joined through phrase segmentation", () => {
		const cues = parseFasterWhisperSegments([
			{
				start: 0.8,
				end: 2.6,
				text: "哈喽大家好,我是",
				words: [
					{ word: "哈", start: 0.8, end: 1.0 },
					{ word: "喽", start: 1.0, end: 1.2 },
					{ word: "大家好,", start: 1.2, end: 1.9 },
					{ word: "我是", start: 1.9, end: 2.6 },
				],
			},
		]);
		expect(cues[0].text).toBe("哈喽大家好,我是");
		const phrases = segmentCuesIntoPhrases(cues, []);
		expect(phrases.map((cue) => cue.text).join("")).toBe("哈喽大家好,我是");
	});
});

describe("CJK phrase segmentation", () => {
	it("does not insert spaces between CJK words without spacing flags or across cues", () => {
		// whisper.cpp style: words carry no leadingSpace flag, and speech spans two cues.
		const phrases = segmentCuesIntoPhrases(
			[
				{
					id: "1",
					startMs: 0,
					endMs: 1200,
					text: "",
					words: [
						{ text: "今天", startMs: 0, endMs: 400 },
						{ text: "给", startMs: 400, endMs: 600 },
						{ text: "大家", startMs: 600, endMs: 1200 },
					],
				},
				{
					id: "2",
					startMs: 1250,
					endMs: 2000,
					text: "",
					words: [
						{ text: "介绍", startMs: 1250, endMs: 1600 },
						{ text: "Resolve", startMs: 1600, endMs: 2000, leadingSpace: true },
					],
				},
			],
			[],
		);
		expect(phrases.map((cue) => cue.text).join("|")).toBe("今天给大家介绍 Resolve");
	});
});

describe("parseFasterWhisperStdout", () => {
	it("reads the last JSON line after library log output", () => {
		const stdout = 'loading model\n{"device":"cuda","segments":[]}\n';
		expect(parseFasterWhisperStdout(stdout)).toEqual({ device: "cuda", segments: [] });
	});

	it("fails clearly without a transcript", () => {
		expect(() => parseFasterWhisperStdout("Traceback...")).toThrow("did not return");
	});
});

describe("getFasterWhisperPythonCandidates", () => {
	it("prefers the environment override, then the platform launchers", () => {
		expect(
			getFasterWhisperPythonCandidates(
				{ [FASTER_WHISPER_PYTHON_ENV]: " C:\\Python313\\python.exe " },
				"win32",
			),
		).toEqual([
			{ command: "C:\\Python313\\python.exe", args: [] },
			{ command: "python", args: [] },
			{ command: "py", args: ["-3"] },
		]);
		expect(getFasterWhisperPythonCandidates({}, "linux")).toEqual([
			{ command: "python3", args: [] },
			{ command: "python", args: [] },
		]);
	});
});
