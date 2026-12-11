import { describe, expect, it } from "vitest";
import { isSpacelessBoundary, removeSpacesBetweenCjk, resolveLeadingSpace } from "./captionSpacing";

describe("CJK caption spacing", () => {
	it("joins CJK words without spaces, looking past punctuation", () => {
		expect(isSpacelessBoundary("哈", "喽")).toBe(true);
		expect(isSpacelessBoundary("大家好,", "我是")).toBe(true);
		expect(isSpacelessBoundary("こんにちは。", "世界")).toBe(true);
		expect(isSpacelessBoundary("工具", "“DaVinci”")).toBe(false);
	});

	it("keeps spaces for Latin, mixed text and Korean", () => {
		expect(isSpacelessBoundary("Hello", "world")).toBe(false);
		expect(isSpacelessBoundary("Hello", "大家好")).toBe(false);
		expect(isSpacelessBoundary("Studio", "付费")).toBe(false);
		expect(isSpacelessBoundary("안녕하세요", "여러분")).toBe(false);
	});

	it("only ever removes a space, never adds one", () => {
		expect(resolveLeadingSpace("哈", "喽", true)).toBe(false);
		expect(resolveLeadingSpace("Hello", "world", true)).toBe(true);
		expect(resolveLeadingSpace("Hello", "world", false)).toBe(false);
		expect(resolveLeadingSpace(null, "哈", true)).toBe(true);
	});

	it("cleans spaced-out CJK text from older captions", () => {
		expect(removeSpacesBetweenCjk("哈 喽 大家好, 我是 食草男 今天 给 大家")).toBe(
			"哈喽大家好,我是食草男今天给大家",
		);
		expect(removeSpacesBetweenCjk("用的是 D af ung i Studio 付费 版本")).toBe(
			"用的是 D af ung i Studio 付费版本",
		);
		expect(removeSpacesBetweenCjk("Hello 大家好 world")).toBe("Hello 大家好 world");
		expect(removeSpacesBetweenCjk("第一行\n第二行")).toBe("第一行\n第二行");
	});
});
