import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MagnifyingGlass, X } from "@/components/ui/icons";
import { Input, TextArea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useScopedT } from "@/contexts/I18nContext";
import { cn } from "@/lib/utils";
import {
	captionMatchesQuery,
	getCaptionCharactersPerSecond,
	getCaptionReadingSpeedLimit,
	planCaptionReplacements,
	planCjkSpaceCleanup,
} from "./captionProofing";
import type { CaptionCue } from "./types";

interface CaptionProofListProps {
	cues: CaptionCue[];
	selectedCaptionId: string | null;
	currentTimeMs: number;
	onSelectCaption: (id: string) => void;
	onBeginCaptionEdit: (id: string) => void;
	onCaptionTextEdit: (id: string, text: string) => void;
	/** Applies many text edits as one change, so one undo reverts a Replace all. */
	onCaptionTextsEdit: (edits: Array<{ id: string; text: string }>) => void;
}

function formatTimecode(ms: number): string {
	const safeMs = Math.max(0, Math.round(ms));
	const minutes = Math.floor(safeMs / 60_000);
	const seconds = Math.floor((safeMs % 60_000) / 1_000);
	const millis = safeMs % 1_000;
	return `${minutes}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

interface CaptionProofRowProps {
	cue: CaptionCue;
	number: number;
	selected: boolean;
	playing: boolean;
	onSelect: (id: string) => void;
	onBeginEdit: (id: string) => void;
	onTextEdit: (id: string, text: string) => void;
}

function CaptionProofRow({
	cue,
	number,
	selected,
	playing,
	onSelect,
	onBeginEdit,
	onTextEdit,
}: CaptionProofRowProps) {
	const t = useScopedT("settings");
	const rowRef = useRef<HTMLDivElement>(null);
	const [draftText, setDraftText] = useState(cue.text);
	// Escape reverts the draft, but the blur it triggers would otherwise commit the stale draft.
	const cancelNextCommitRef = useRef(false);

	useEffect(() => setDraftText(cue.text), [cue.text]);

	useEffect(() => {
		if (selected) rowRef.current?.scrollIntoView({ block: "nearest" });
	}, [selected]);

	const commitText = () => {
		if (cancelNextCommitRef.current) {
			cancelNextCommitRef.current = false;
			setDraftText(cue.text);
			return;
		}
		const normalized = draftText.trim();
		if (normalized && normalized !== cue.text) onTextEdit(cue.id, normalized);
		else setDraftText(cue.text);
	};

	const cps = getCaptionCharactersPerSecond({ ...cue, text: draftText });
	const tooFast = cps > getCaptionReadingSpeedLimit(draftText);

	return (
		<div
			ref={rowRef}
			data-caption-proof-row={cue.id}
			className={cn(
				"flex flex-col gap-1 border-l-2 px-2 py-1.5",
				selected ? "bg-foreground/[0.07]" : "hover:bg-foreground/[0.03]",
				playing ? "border-accent" : "border-transparent",
			)}
		>
			<button
				type="button"
				onClick={() => onSelect(cue.id)}
				className="flex items-center gap-2 text-left text-[11px] tabular-nums text-muted-foreground"
				aria-label={t("captions.list.goTo", "Go to caption {{number}}", { number })}
			>
				<span className="w-6 shrink-0 font-medium text-foreground/70">{number}</span>
				<span className="min-w-0 flex-1 truncate">
					{formatTimecode(cue.startMs)} → {formatTimecode(cue.endMs)}
				</span>
				<span
					className={cn("shrink-0", tooFast && "font-semibold text-amber-500")}
					title={t("captions.list.cpsHint", "Characters per second")}
				>
					{Math.round(cps)} {t("captions.list.cps", "CPS")}
				</span>
			</button>
			<TextArea
				aria-label={t("captions.list.textLabel", "Caption {{number}} text", { number })}
				value={draftText}
				rows={1}
				onFocus={() => {
					if (!selected) onSelect(cue.id);
					onBeginEdit(cue.id);
				}}
				onChange={(event) => setDraftText(event.target.value)}
				onBlur={commitText}
				onKeyDown={(event) => {
					if (event.key === "Enter" && !event.shiftKey) {
						event.preventDefault();
						event.currentTarget.blur();
					}
					if (event.key === "Escape") {
						cancelNextCommitRef.current = true;
						setDraftText(cue.text);
						event.currentTarget.blur();
					}
				}}
				// Grows with its text so long captions are never cut off while proofreading.
				className="w-full resize-none px-2 py-1 text-sm [field-sizing:content]"
			/>
		</div>
	);
}

/** Every caption in one scrollable list, for proofreading and correcting text in place. */
export default function CaptionProofList({
	cues,
	selectedCaptionId,
	currentTimeMs,
	onSelectCaption,
	onBeginCaptionEdit,
	onCaptionTextEdit,
	onCaptionTextsEdit,
}: CaptionProofListProps) {
	const t = useScopedT("settings");
	const [query, setQuery] = useState("");
	const findInputRef = useRef<HTMLInputElement>(null);
	const [replacement, setReplacement] = useState("");
	const [matchCase, setMatchCase] = useState(false);
	const [replaceOpen, setReplaceOpen] = useState(false);
	const numbered = cues.map((cue, index) => ({ cue, number: index + 1 }));
	const visible = numbered.filter(({ cue }) => captionMatchesQuery(cue, query, matchCase));
	const hasQuery = query.length > 0;
	const cjkSpaceEdits = planCjkSpaceCleanup(cues);

	const reportReplaced = (count: number) => {
		if (count === 0) toast.info(t("captions.list.nothingReplaced", "Nothing to replace."));
		else
			toast.success(
				t("captions.list.replacedCount", "Updated {{count}} captions", { count }),
			);
	};

	// Replaces in the selected caption when it matches, else in the next match after it,
	// then moves the selection on to the following match, like a find bar.
	const replaceNext = () => {
		if (!hasQuery || visible.length === 0) return;
		const selectedIndex = cues.findIndex((cue) => cue.id === selectedCaptionId);
		const selected = selectedIndex >= 0 ? cues[selectedIndex] : null;
		const target =
			selected && captionMatchesQuery(selected, query, matchCase)
				? selected
				: (visible.find(({ number }) => number - 1 > selectedIndex) ?? visible[0]).cue;
		const [edit] = planCaptionReplacements([target], query, replacement, matchCase);
		if (!edit) {
			reportReplaced(0);
			return;
		}
		onCaptionTextEdit(edit.id, edit.text);
		const targetIndex = cues.findIndex((cue) => cue.id === target.id);
		const next =
			visible.find(({ cue, number }) => number - 1 > targetIndex && cue.id !== target.id) ??
			visible.find(({ cue }) => cue.id !== target.id);
		if (next) onSelectCaption(next.cue.id);
	};

	const replaceAll = () => {
		if (!hasQuery) return;
		const edits = planCaptionReplacements(cues, query, replacement, matchCase);
		onCaptionTextsEdit(edits);
		reportReplaced(edits.length);
	};

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
					{t("captions.list.title", "All captions")}
				</span>
				<span className="text-[11px] tabular-nums text-muted-foreground">
					{hasQuery
						? t("captions.list.matchCount", "{{shown}} of {{total}}", {
								shown: visible.length,
								total: cues.length,
							})
						: cues.length}
				</span>
			</div>
			<div className="flex items-center gap-1">
				<div className="relative flex min-w-0 flex-1 items-center">
					<MagnifyingGlass
						className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground"
						aria-hidden="true"
					/>
					<Input
						ref={findInputRef}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Escape" && query) {
								event.preventDefault();
								setQuery("");
							}
						}}
						placeholder={t("captions.list.find", "Find in captions")}
						aria-label={t("captions.list.find", "Find in captions")}
						className="w-full py-1 pl-7 pr-7 text-xs"
					/>
					{query && (
						<button
							type="button"
							onClick={() => {
								setQuery("");
								findInputRef.current?.focus();
							}}
							aria-label={t("captions.list.clearFind", "Clear search")}
							title={t("captions.list.clearFind", "Clear search")}
							className="absolute right-1 flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
						>
							<X className="size-3.5" aria-hidden="true" />
						</button>
					)}
				</div>
				<Button
					type="button"
					variant={matchCase ? "secondary" : "ghost"}
					aria-pressed={matchCase}
					title={t("captions.list.matchCase", "Match case")}
					aria-label={t("captions.list.matchCase", "Match case")}
					onClick={() => setMatchCase((value) => !value)}
					className="h-7 w-8 shrink-0 px-0 text-[11px] font-semibold"
				>
					Aa
				</Button>
				<Button
					type="button"
					variant={replaceOpen ? "secondary" : "ghost"}
					aria-expanded={replaceOpen}
					onClick={() => setReplaceOpen((value) => !value)}
					className="h-7 shrink-0 px-2 text-xs"
				>
					{t("captions.list.replace", "Replace")}
				</Button>
			</div>
			{replaceOpen && (
				<div className="flex flex-col gap-1.5">
					<Input
						value={replacement}
						onChange={(event) => setReplacement(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") replaceNext();
						}}
						placeholder={t("captions.list.replaceWith", "Replace with")}
						aria-label={t("captions.list.replaceWith", "Replace with")}
						className="w-full px-2 py-1 text-xs"
					/>
					<div className="grid grid-cols-2 gap-1.5">
						<Button
							type="button"
							variant="ghost"
							disabled={!hasQuery || visible.length === 0}
							onClick={replaceNext}
							className="h-7 text-xs"
						>
							{t("captions.list.replace", "Replace")}
						</Button>
						<Button
							type="button"
							variant="secondary"
							disabled={!hasQuery || visible.length === 0}
							onClick={replaceAll}
							className="h-7 text-xs"
						>
							{t("captions.list.replaceAll", "Replace all")}
						</Button>
					</div>
					{cjkSpaceEdits.length > 0 && (
						<Button
							type="button"
							variant="ghost"
							onClick={() => {
								onCaptionTextsEdit(cjkSpaceEdits);
								reportReplaced(cjkSpaceEdits.length);
							}}
							className="h-auto min-h-7 whitespace-normal px-2 py-1 text-left text-xs"
						>
							{t(
								"captions.list.removeCjkSpaces",
								"Remove spaces between Chinese/Japanese characters ({{count}})",
								{ count: cjkSpaceEdits.length },
							)}
						</Button>
					)}
				</div>
			)}
			<div className="max-h-[55vh] overflow-y-auto rounded-lg border border-border/60">
				{visible.length === 0 ? (
					<p className="px-2.5 py-4 text-center text-xs text-muted-foreground">
						{t("captions.list.noMatches", "No captions match.")}
					</p>
				) : (
					<div className="divide-y divide-border/40">
						{visible.map(({ cue, number }) => (
							<CaptionProofRow
								key={cue.id}
								cue={cue}
								number={number}
								selected={cue.id === selectedCaptionId}
								playing={currentTimeMs >= cue.startMs && currentTimeMs < cue.endMs}
								onSelect={onSelectCaption}
								onBeginEdit={onBeginCaptionEdit}
								onTextEdit={onCaptionTextEdit}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
