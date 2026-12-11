// Chinese and Japanese are written without spaces between words. Speech engines and
// the caption pipeline split text into words and rejoin them with spaces, which is
// right for Latin scripts and Korean but wrong between two CJK characters.

// Han ideographs, kana, CJK symbols and punctuation, and fullwidth forms. Hangul is
// deliberately absent: Korean separates words with spaces.
const SPACELESS_CHARACTER = /[⺀-⿟　-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿＀-｠￠-￦]/u;
const EDGE_PUNCTUATION = /[\p{P}\p{S}]/u;

function lastMeaningfulCharacter(text: string) {
	const characters = [...text.trimEnd()];
	for (let index = characters.length - 1; index >= 0; index--) {
		if (
			!EDGE_PUNCTUATION.test(characters[index]) ||
			SPACELESS_CHARACTER.test(characters[index])
		)
			return characters[index];
	}
	return characters[characters.length - 1] ?? "";
}

function firstMeaningfulCharacter(text: string) {
	const characters = [...text.trimStart()];
	for (const character of characters) {
		if (!EDGE_PUNCTUATION.test(character) || SPACELESS_CHARACTER.test(character))
			return character;
	}
	return characters[0] ?? "";
}

/**
 * Whether two adjacent words are joined without a space. True only when both sides
 * are CJK, looking past ASCII punctuation such as the comma in "大家好," + "我是".
 * Mixed text like "Hello" + "大家好" keeps its space.
 */
export function isSpacelessBoundary(previousText: string, nextText: string) {
	return (
		SPACELESS_CHARACTER.test(lastMeaningfulCharacter(previousText)) &&
		SPACELESS_CHARACTER.test(firstMeaningfulCharacter(nextText))
	);
}

/** Applies the CJK rule to a word's spacing flag: never a space between CJK words. */
export function resolveLeadingSpace(
	previousText: string | null | undefined,
	text: string,
	leadingSpace: boolean,
) {
	return leadingSpace && !(previousText && isSpacelessBoundary(previousText, text));
}

/** Removes whitespace that sits between two CJK characters, leaving other spaces alone. */
export function removeSpacesBetweenCjk(text: string) {
	const parts = text.split(/(\s+)/u);
	let result = "";
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		const isGap = index % 2 === 1;
		if (
			isGap &&
			!part.includes("\n") &&
			isSpacelessBoundary(parts[index - 1] ?? "", parts[index + 1] ?? "")
		)
			continue;
		result += part;
	}
	return result;
}
