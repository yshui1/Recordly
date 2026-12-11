import { describe, expect, it } from "vitest";
import {
	captionMatchesQuery,
	getCaptionCharactersPerSecond,
	getCaptionReadingSpeedLimit,
	isCaptionTooFast,
	planCaptionReplacements,
	planCjkSpaceCleanup,
	replaceInCaptionText,
} from "./captionProofing";

describe("caption proofing helpers", () => {
	it("counts visible characters per second, ignoring spaces", () => {
		expect(getCaptionCharactersPerSecond({ text: "Hi there", startMs: 0, endMs: 1000 })).toBe(
			7,
		);
		expect(getCaptionCharactersPerSecond({ text: "音乐节拍", startMs: 0, endMs: 2000 })).toBe(
			2,
		);
		expect(getCaptionCharactersPerSecond({ text: "Hi", startMs: 500, endMs: 500 })).toBe(0);
	});

	it("uses a lower reading-speed limit for CJK text", () => {
		expect(getCaptionReadingSpeedLimit("Hello world")).toBe(20);
		expect(getCaptionReadingSpeedLimit("Hello 大家好")).toBe(9);
		expect(isCaptionTooFast({ text: "今天给大家介绍一个工具", startMs: 0, endMs: 1000 })).toBe(
			true,
		);
		expect(isCaptionTooFast({ text: "Today I show a tool", startMs: 0, endMs: 1000 })).toBe(
			false,
		);
	});

	it("finds captions case-insensitively; an empty query matches all", () => {
		expect(captionMatchesQuery({ text: "DaVinci Resolve" }, "davinci")).toBe(true);
		expect(captionMatchesQuery({ text: "达芬奇小工具" }, "小工具")).toBe(true);
		expect(captionMatchesQuery({ text: "Hello" }, "")).toBe(true);
		// Spaces are searchable, so stray spaces can be found and replaced.
		expect(captionMatchesQuery({ text: "Hello" }, " ")).toBe(false);
		expect(captionMatchesQuery({ text: "哈 喽" }, " ")).toBe(true);
		expect(captionMatchesQuery({ text: "Hello" }, "bye")).toBe(false);
	});
});

describe("caption find and replace", () => {
	const cues = [
		{ id: "a", text: "达芬基调色小工具" },
		{ id: "b", text: "Dafung i Studio 付费版本" },
		{ id: "c", text: "达芬基它本身有这个自带的音乐打点" },
		{ id: "d", text: "达芬基" },
	];

	it("replaces every occurrence, literally, honouring match case", () => {
		expect(replaceInCaptionText("Studio studio", "studio", "Resolve")).toBe("Resolve Resolve");
		expect(replaceInCaptionText("Studio studio", "studio", "Resolve", true)).toBe(
			"Studio Resolve",
		);
		expect(replaceInCaptionText("a.b a+b", "a.b", "$&$1")).toBe("$&$1 a+b");
	});

	it("plans Replace all across captions and skips ones that would become empty", () => {
		expect(planCaptionReplacements(cues, "达芬基", "达芬奇")).toEqual([
			{ id: "a", text: "达芬奇调色小工具" },
			{ id: "c", text: "达芬奇它本身有这个自带的音乐打点" },
			{ id: "d", text: "达芬奇" },
		]);
		expect(planCaptionReplacements(cues, "达芬基", "")).toEqual([
			{ id: "a", text: "调色小工具" },
			{ id: "c", text: "它本身有这个自带的音乐打点" },
		]);
		expect(planCaptionReplacements(cues, "", "x")).toEqual([]);
	});

	it("matches the find box with or without case", () => {
		expect(captionMatchesQuery({ text: "Studio" }, "studio", true)).toBe(false);
		expect(captionMatchesQuery({ text: "a+b" }, "+")).toBe(true);
	});

	it("plans removal of spaces between CJK characters only", () => {
		expect(
			planCjkSpaceCleanup([
				{ id: "a", text: "哈 喽 大家好, 我是" },
				{ id: "b", text: "Hello world" },
				{ id: "c", text: "用的是 Davinci Studio 付费 版本" },
			]),
		).toEqual([
			{ id: "a", text: "哈喽大家好,我是" },
			{ id: "c", text: "用的是 Davinci Studio 付费版本" },
		]);
	});
});
