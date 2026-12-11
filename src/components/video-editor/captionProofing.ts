import { removeSpacesBetweenCjk } from "@/shared/captionSpacing";
import type { CaptionCue } from "./types";

// Kana, CJK ideographs and Hangul: each character carries far more than a Latin letter.
const CJK_PATTERN = /[぀-ヿ㐀-鿿가-힯豈-﫿]/u;

/** Characters per second, counting visible characters only, as subtitle tools do. */
export function getCaptionCharactersPerSecond(cue: Pick<CaptionCue, "text" | "startMs" | "endMs">) {
	const durationSeconds = (cue.endMs - cue.startMs) / 1000;
	if (durationSeconds <= 0) return 0;
	const characters = [...cue.text.replace(/\s+/gu, "")].length;
	return characters / durationSeconds;
}

/**
 * Reading-speed limit for a caption. CJK characters carry a whole word each, so
 * common guidelines allow far fewer of them per second than Latin letters.
 */
export function getCaptionReadingSpeedLimit(text: string) {
	return CJK_PATTERN.test(text) ? 9 : 20;
}

export function isCaptionTooFast(cue: Pick<CaptionCue, "text" | "startMs" | "endMs">) {
	return getCaptionCharactersPerSecond(cue) > getCaptionReadingSpeedLimit(cue.text);
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/gu, (character) => `\\${character}`);
}

function findPattern(query: string, matchCase: boolean) {
	return new RegExp(escapeRegExp(query), matchCase ? "gu" : "giu");
}

/** Matches caption text; an empty query matches everything. Case-insensitive unless asked. */
export function captionMatchesQuery(
	cue: Pick<CaptionCue, "text">,
	query: string,
	matchCase = false,
) {
	if (!query) return true;
	return findPattern(query, matchCase).test(cue.text);
}

/** Replaces every occurrence of `query` in one caption's text. */
export function replaceInCaptionText(
	text: string,
	query: string,
	replacement: string,
	matchCase = false,
) {
	if (!query) return text;
	// A replacer function keeps "$" sequences in the replacement literal.
	return text.replace(findPattern(query, matchCase), () => replacement);
}

/** The text edits that Replace All makes; captions that would become empty are skipped. */
export function planCaptionReplacements(
	cues: Array<Pick<CaptionCue, "id" | "text">>,
	query: string,
	replacement: string,
	matchCase = false,
) {
	const edits: Array<{ id: string; text: string }> = [];
	for (const cue of cues) {
		const text = replaceInCaptionText(cue.text, query, replacement, matchCase);
		if (text !== cue.text && text.trim()) edits.push({ id: cue.id, text });
	}
	return edits;
}

/** Edits that remove spaces between CJK characters, for captions made before that was fixed. */
export function planCjkSpaceCleanup(cues: Array<Pick<CaptionCue, "id" | "text">>) {
	const edits: Array<{ id: string; text: string }> = [];
	for (const cue of cues) {
		const text = removeSpacesBetweenCjk(cue.text);
		if (text !== cue.text) edits.push({ id: cue.id, text });
	}
	return edits;
}
