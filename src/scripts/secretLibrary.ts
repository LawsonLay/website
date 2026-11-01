import {
	layoutNextLine,
	prepareWithSegments,
	type LayoutCursor,
	type PreparedTextWithSegments,
} from '@chenglou/pretext';
import {
	layoutNextRichInlineLineRange,
	materializeRichInlineLineRange,
	measureRichInlineStats,
	prepareRichInline,
	type RichInlineCursor,
	type RichInlineItem,
} from '@chenglou/pretext/rich-inline';
import {
	KEYSTONE_BRIDGE_1,
	KEYSTONE_BRIDGE_2,
	KEYSTONE_BRIDGE_3,
	KEYSTONE_CONTINUATION,
	KEYSTONE_LEADS,
	KEYSTONE_TAILS,
	LOWER_ARCHIVE_PARAGRAPHS,
	NAV_LINKS,
	UPPER_ARCHIVE_PARAGRAPHS,
	type NavLinkSpec,
} from './libraryCorpus';
import { createGameOfLifeEngine } from './gameOfLife';

interface WordToken {
	id: number;
	text: string;
	x: number;
	y: number;
	w: number;
	h: number;
	baselineY: number;
	alpha: number;
	hoverMix: number;
	linkId: NavLinkSpec['id'] | null;
	href: string | null;
}

interface ColumnSpan {
	x: number;
	w: number;
}

const SPATIAL_CELL_SIZE = 64;

export function initSecretLibrary(): void {
	const golCanvas = document.getElementById('gol-canvas') as HTMLCanvasElement | null;
	const textCanvas = document.getElementById('text-canvas') as HTMLCanvasElement | null;
	const logoEl = document.getElementById('ll-logo') as HTMLElement | null;
	const navEl = document.getElementById('secret-nav') as HTMLElement | null;

	if (!golCanvas || !textCanvas || !logoEl || !navEl) return;

	const lifeEngine = createGameOfLifeEngine(golCanvas);
	const textCtx = textCanvas.getContext('2d');
	if (!lifeEngine || !textCtx) return;

	const linkAnchors = new Map<NavLinkSpec['id'], HTMLAnchorElement>();
	for (const spec of NAV_LINKS) {
		const anchor = navEl.querySelector<HTMLAnchorElement>(`a[data-link-id="${spec.id}"]`);
		if (anchor) linkAnchors.set(spec.id, anchor);
	}

	// Viewport & typography state
	let vw = window.innerWidth;
	let vh = window.innerHeight;
	let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
	let fontSize = 17;
	let lineHeight = 25;
	let fontStr = '17px "Times New Roman", Times, serif';
	let revealRadius = 82;
	let bleedX = 58;
	let bleedY = 12;

	// Pretext & word measurement caches (keyed by fontStr so resizes reuse prepared handles)
	let cachedFontStr = '';
	let upperStreamPrepared: PreparedTextWithSegments | null = null;
	let lowerStreamPrepared: PreparedTextWithSegments | null = null;
	const wordWidthCache = new Map<string, number>();
	let standardSpaceWidth = 4.25;

	// Continuous unbroken prose streams (no paragraph gaps or empty half-lines)
	const upperStreamSource = `${UPPER_ARCHIVE_PARAGRAPHS.join(' ')} ${UPPER_ARCHIVE_PARAGRAPHS.join(' ')}`;
	const lowerStreamTailText = `${KEYSTONE_CONTINUATION.trim()} ${LOWER_ARCHIVE_PARAGRAPHS.join(' ')} ${LOWER_ARCHIVE_PARAGRAPHS.join(' ')}`;

	// Laid out words & 2D spatial hash grid
	let words: WordToken[] = [];
	const linkWords = new Map<NavLinkSpec['id'], WordToken>();
	let gridCols = 1;
	let gridRows = 1;
	let spatialOffsetX = 64;
	let spatialOffsetY = 32;
	let spatialBuckets: WordToken[][] = [];
	const activeWords = new Set<WordToken>();

	// Dirty rectangle tracking on textCanvas for ultra-fast partial clears
	let prevDirtyMinX = 0;
	let prevDirtyMinY = 0;
	let prevDirtyMaxX = 0;
	let prevDirtyMaxY = 0;
	let hasPrevDirty = false;

	// Pointer, touch, and focus interaction state
	let pointerX = -9999;
	let pointerY = -9999;
	let pointerActive = false;
	let isTouchMode = false;
	let hoveredLinkId: NavLinkSpec['id'] | null = null;
	let focusedLinkId: NavLinkSpec['id'] | null = null;

	let touchStartX = 0;
	let touchStartY = 0;
	let touchDragged = false;
	let linkWasVisibleOnTouchStart = false;

	let textRafId = 0;
	let lastFrameTime = performance.now();

	// =========================================================================
	// 1. PRETEXT CONTINUOUS FULL-BLEED WALL LAYOUT ENGINE
	// =========================================================================
	function measureWordWidth(word: string): number {
		let cached = wordWidthCache.get(word);
		if (cached === undefined) {
			cached = textCtx!.measureText(word).width;
			wordWidthCache.set(word, cached);
		}
		return cached;
	}

	function ensurePreparedCorpus(nextFontStr: string): void {
		if (cachedFontStr === nextFontStr && upperStreamPrepared && lowerStreamPrepared) return;
		cachedFontStr = nextFontStr;
		wordWidthCache.clear();

		textCtx!.font = nextFontStr;
		standardSpaceWidth = textCtx!.measureText(' ').width;

		upperStreamPrepared = prepareWithSegments(upperStreamSource, nextFontStr);
		lowerStreamPrepared = prepareWithSegments(lowerStreamTailText, nextFontStr);
	}

	function buildKeystoneRichItems(
		lead: string,
		b1: string,
		b2: string,
		b3: string,
		tail: string,
		appendLowerStream: boolean,
	): { items: RichInlineItem[]; itemToLink: Map<number, NavLinkSpec> } {
		const itemToLink = new Map<number, NavLinkSpec>();
		const items: RichInlineItem[] = [{ text: lead, font: fontStr }];

		const pushLink = (spec: NavLinkSpec) => {
			itemToLink.set(items.length, spec);
			items.push({ text: spec.label, font: fontStr, break: 'never' });
		};

		pushLink(NAV_LINKS[0]); // "about me" (atomic unit via break: 'never')
		items.push({ text: b1, font: fontStr });
		pushLink(NAV_LINKS[1]); // "projects"
		items.push({ text: b2, font: fontStr });
		pushLink(NAV_LINKS[2]); // "resume"
		items.push({ text: b3, font: fontStr });
		pushLink(NAV_LINKS[3]); // "other"
		items.push({
			text: appendLowerStream ? `${tail} ${lowerStreamTailText}` : tail,
			font: fontStr,
		});

		return { items, itemToLink };
	}

	function selectDesktopKeystoneItems(targetLineWidth: number): {
		items: RichInlineItem[];
		itemToLink: Map<number, NavLinkSpec>;
	} {
		let bestItems: { items: RichInlineItem[]; itemToLink: Map<number, NavLinkSpec> } | null = null;
		let bestSlack = Number.POSITIVE_INFINITY;

		const maxLevel = KEYSTONE_BRIDGE_1.length;
		for (let lvl = 0; lvl < maxLevel; lvl++) {
			const leadIndices = [
				Math.min(lvl, KEYSTONE_LEADS.length - 1),
				Math.min(lvl + 1, KEYSTONE_LEADS.length - 1),
				Math.min(lvl + 2, KEYSTONE_LEADS.length - 1),
			];
			const b1 = KEYSTONE_BRIDGE_1[lvl];
			const b2 = KEYSTONE_BRIDGE_2[lvl];
			const b3 = KEYSTONE_BRIDGE_3[Math.min(lvl, KEYSTONE_BRIDGE_3.length - 1)];

			for (const lIdx of leadIndices) {
				const lead = KEYSTONE_LEADS[lIdx];
				for (const tail of KEYSTONE_TAILS) {
					const candidate = buildKeystoneRichItems(lead, b1, b2, b3, tail, false);
					const prepared = prepareRichInline(candidate.items);
					const stats = measureRichInlineStats(prepared, targetLineWidth);
					if (stats.lineCount === 1) {
						const slack = targetLineWidth - stats.maxLineWidth;
						if (slack >= 0 && slack < bestSlack) {
							bestSlack = slack;
							bestItems = candidate;
						}
					}
				}
			}
		}

		if (!bestItems) {
			bestItems = buildKeystoneRichItems(
				KEYSTONE_LEADS[0],
				KEYSTONE_BRIDGE_1[0],
				KEYSTONE_BRIDGE_2[0],
				KEYSTONE_BRIDGE_3[0],
				KEYSTONE_TAILS[0],
				false,
			);
		}
		return bestItems;
	}

	function selectMobileKeystoneItems(
		colX: number,
		fullBleedWidth: number,
	): { items: RichInlineItem[]; itemToLink: Map<number, NavLinkSpec> } {
		// Pick a lead offset so that even while surrounding prose bleeds off [-bleedX, vw + bleedX],
		// all 4 special navigation links ("about me", "projects", "resume", "other") stay well inside [12, vw - 12].
		const safeMargin = 12;
		for (let lIdx = 0; lIdx < KEYSTONE_LEADS.length; lIdx++) {
			for (let bIdx = 0; bIdx < 3; bIdx++) {
				const candidate = buildKeystoneRichItems(
					KEYSTONE_LEADS[lIdx],
					KEYSTONE_BRIDGE_1[bIdx],
					KEYSTONE_BRIDGE_2[bIdx],
					KEYSTONE_BRIDGE_3[bIdx],
					KEYSTONE_TAILS[1],
					false,
				);
				const prep = prepareRichInline(candidate.items);
				let cur: RichInlineCursor | undefined = undefined;
				let allInside = true;
				let seenLinks = 0;

				while (true) {
					const range = layoutNextRichInlineLineRange(prep, fullBleedWidth, cur);
					if (!range) break;
					const line = materializeRichInlineLineRange(prep, range);
					const nextR = layoutNextRichInlineLineRange(prep, fullBleedWidth, range.end);
					const isLast = nextR === null;

					const lineToks: { width: number; isLink: boolean }[] = [];
					for (const frag of line.fragments) {
						const isLink = candidate.itemToLink.has(frag.itemIndex);
						if (isLink) {
							lineToks.push({ width: measureWordWidth(frag.text), isLink: true });
						} else {
							for (const p of frag.text.trim().split(/\s+/).filter(Boolean)) {
								lineToks.push({ width: measureWordWidth(p), isLink: false });
							}
						}
					}

					let sumW = 0;
					for (const t of lineToks) sumW += t.width;
					let gap = standardSpaceWidth;
					if (!isLast && lineToks.length > 1) {
						const cGap = (fullBleedWidth - sumW) / (lineToks.length - 1);
						if (cGap >= standardSpaceWidth * 0.72 && cGap <= standardSpaceWidth * 2.4) {
							gap = cGap;
						}
					}

					let x = colX;
					for (const t of lineToks) {
						if (t.isLink) {
							seenLinks++;
							if (x < safeMargin || x + t.width > vw - safeMargin) {
								allInside = false;
							}
						}
						x += t.width + gap;
					}
					cur = range.end;
				}

				if (allInside && seenLinks === 4) {
					return buildKeystoneRichItems(
						KEYSTONE_LEADS[lIdx],
						KEYSTONE_BRIDGE_1[bIdx],
						KEYSTONE_BRIDGE_2[bIdx],
						KEYSTONE_BRIDGE_3[bIdx],
						KEYSTONE_TAILS[1],
						true,
					);
				}
			}
		}

		return buildKeystoneRichItems(
			KEYSTONE_LEADS[1],
			KEYSTONE_BRIDGE_1[1],
			KEYSTONE_BRIDGE_2[1],
			KEYSTONE_BRIDGE_3[1],
			KEYSTONE_TAILS[1],
			true,
		);
	}

	function pushLineTokens(
		tokens: { text: string; width: number; linkSpec: NavLinkSpec | null }[],
		colX: number,
		colWidth: number,
		rowTopY: number,
		justify: boolean,
		maxGapMultiplier: number,
		nextWordIdRef: { value: number },
	): void {
		if (tokens.length === 0) return;

		let sumWidths = 0;
		for (const t of tokens) sumWidths += t.width;

		let gap = standardSpaceWidth;
		if (justify && tokens.length > 1) {
			const candidateGap = (colWidth - sumWidths) / (tokens.length - 1);
			if (
				candidateGap >= standardSpaceWidth * 0.68 &&
				candidateGap <= standardSpaceWidth * maxGapMultiplier
			) {
				gap = candidateGap;
			}
		}

		const baselineY = rowTopY + Math.round(fontSize * 0.82);
		const boxTopY = Math.round(baselineY - fontSize * 0.84);
		const boxHeight = Math.round(fontSize * 1.12);

		let curX = colX;
		for (const t of tokens) {
			const tokenObj: WordToken = {
				id: nextWordIdRef.value++,
				text: t.text,
				x: curX,
				y: boxTopY,
				w: t.width,
				h: boxHeight,
				baselineY,
				alpha: 0,
				hoverMix: 0,
				linkId: t.linkSpec ? t.linkSpec.id : null,
				href: t.linkSpec ? t.linkSpec.href : null,
			};
			words.push(tokenObj);
			if (t.linkSpec) {
				linkWords.set(t.linkSpec.id, tokenObj);
			}
			curX += t.width + gap;
		}
	}

	function layoutAllText(): void {
		const isDesktop = vw >= 768;
		fontSize = isDesktop ? (vw >= 1400 ? 18 : 17) : vw < 390 ? 14 : 15;
		lineHeight = isDesktop ? (vw >= 1400 ? 26 : 24) : vw < 390 ? 21 : 22;
		fontStr = `${fontSize}px "Times New Roman", Times, serif`;
		revealRadius = isDesktop
			? Math.round(Math.min(96, Math.max(76, vw * 0.058)))
			: 92;

		textCtx!.font = fontStr;
		ensurePreparedCorpus(fontStr);

		// Bleed past the left, right, top, and bottom edges of the viewport so it feels
		// like peering through a window cut into the middle of an infinite manuscript.
		bleedX = isDesktop ? 58 : 30;
		bleedY = Math.round(lineHeight * 0.48);

		const colX = -bleedX;
		const fullBleedWidth = vw + bleedX * 2;
		const startY = -bleedY;
		const totalRows = Math.max(8, Math.ceil((vh + bleedY + lineHeight * 0.65) / lineHeight));
		const maxGapMultiplier = isDesktop ? 3.2 : 2.5;

		// Measure the tight .ll-glyphs box so text never goes behind LL, yet hugs closely around it.
		const glyphsEl = logoEl!.querySelector<HTMLElement>('.ll-glyphs') ?? logoEl!;
		const glyphsRect = glyphsEl.getBoundingClientRect();
		const padLogoX = isDesktop ? 10 : 8;
		const padLogoTop = isDesktop ? 3 : 2;
		const padLogoBottom = isDesktop ? 4 : 3;
		const cutout = {
			left: glyphsRect.left - padLogoX,
			right: glyphsRect.right + padLogoX,
			top: glyphsRect.top - padLogoTop,
			bottom: glyphsRect.bottom + padLogoBottom,
		};

		function getColumnsForRow(rowIdx: number): ColumnSpan[] {
			const rowTop = startY + rowIdx * lineHeight;
			const baselineY = rowTop + Math.round(fontSize * 0.82);
			const inkTop = Math.round(baselineY - fontSize * 0.78);
			const inkBottom = Math.round(baselineY + fontSize * 0.22);

			if (inkBottom <= cutout.top || inkTop >= cutout.bottom) {
				return [{ x: colX, w: fullBleedWidth }];
			}

			const cols: ColumnSpan[] = [];
			const leftW = Math.floor(cutout.left - colX);
			const rightX = Math.ceil(cutout.right);
			const rightW = Math.floor(vw + bleedX - rightX);
			const minColWidth = 55;
			if (leftW >= minColWidth) cols.push({ x: colX, w: leftW });
			if (rightW >= minColWidth) cols.push({ x: rightX, w: rightW });
			return cols;
		}

		// Find the first full-width row cleanly below the tight LL cutout
		let firstRowBelowCutout = 2;
		for (let r = 0; r < totalRows; r++) {
			const rowTop = startY + r * lineHeight;
			const baselineY = rowTop + Math.round(fontSize * 0.82);
			const inkTop = Math.round(baselineY - fontSize * 0.78);
			if (inkTop >= cutout.bottom) {
				firstRowBelowCutout = r;
				break;
			}
		}

		// Leave 1 full-width prose row hugging closely underneath LL, then place the Keystone Navigation row
		let keystoneRow = firstRowBelowCutout + 1;
		keystoneRow = Math.min(totalRows - (isDesktop ? 3 : 6), Math.max(2, keystoneRow));

		words = [];
		linkWords.clear();
		activeWords.clear();
		const nextWordIdRef = { value: 0 };

		// ---------------------------------------------------------------------
		// PHASE A: Continuous unbroken upper prose stream (rows 0 .. keystoneRow - 1),
		// wrapping closely around the LL monogram without going behind it
		// ---------------------------------------------------------------------
		let upperCursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 };
		for (let r = 0; r < keystoneRow; r++) {
			const rowTop = startY + r * lineHeight;
			const cols = getColumnsForRow(r);

			for (let cIdx = 0; cIdx < cols.length; cIdx++) {
				const col = cols[cIdx];
				let line = layoutNextLine(upperStreamPrepared!, col.w, upperCursor);
				if (!line) {
					upperCursor = { segmentIndex: 0, graphemeIndex: 0 };
					line = layoutNextLine(upperStreamPrepared!, col.w, upperCursor);
					if (!line) continue;
				}
				upperCursor = line.end;

				const rawWords = line.text.trim().split(/\s+/).filter(Boolean);
				if (r === keystoneRow - 1 && cIdx === cols.length - 1 && rawWords.length > 0) {
					// Seamlessly bridge into "while ..." at the start of keystoneRow with a comma
					const last = rawWords[rawWords.length - 1].replace(/[.,;:!?—-]+$/, '');
					rawWords[rawWords.length - 1] = `${last},`;
				}

				const tokens = rawWords.map((w) => ({
					text: w,
					width: measureWordWidth(w),
					linkSpec: null,
				}));
				pushLineTokens(tokens, col.x, col.w, rowTop, true, maxGapMultiplier, nextWordIdRef);
			}
		}

		// ---------------------------------------------------------------------
		// PHASE B & C: Keystone Navigation row + continuous lower prose stream
		// ---------------------------------------------------------------------
		let currentRow = keystoneRow;

		if (isDesktop) {
			const { items, itemToLink } = selectDesktopKeystoneItems(fullBleedWidth);
			const richPrepared = prepareRichInline(items);
			let richCursor: RichInlineCursor | undefined = undefined;

			while (currentRow < totalRows) {
				const range = layoutNextRichInlineLineRange(richPrepared, fullBleedWidth, richCursor);
				if (!range) break;

				const richLine = materializeRichInlineLineRange(richPrepared, range);
				const tokens: { text: string; width: number; linkSpec: NavLinkSpec | null }[] = [];

				for (const frag of richLine.fragments) {
					const linkSpec = itemToLink.get(frag.itemIndex) ?? null;
					if (linkSpec) {
						tokens.push({
							text: frag.text,
							width: measureWordWidth(frag.text),
							linkSpec,
						});
					} else {
						for (const p of frag.text.trim().split(/\s+/).filter(Boolean)) {
							tokens.push({ text: p, width: measureWordWidth(p), linkSpec: null });
						}
					}
				}

				pushLineTokens(
					tokens,
					colX,
					fullBleedWidth,
					startY + currentRow * lineHeight,
					true,
					3.4,
					nextWordIdRef,
				);

				richCursor = range.end;
				currentRow++;
			}

			// Immediately continue unbroken justified prose to and past the bottom edge
			let lowerCursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 };
			while (currentRow < totalRows) {
				let line = layoutNextLine(lowerStreamPrepared!, fullBleedWidth, lowerCursor);
				if (!line) {
					lowerCursor = { segmentIndex: 0, graphemeIndex: 0 };
					line = layoutNextLine(lowerStreamPrepared!, fullBleedWidth, lowerCursor);
					if (!line) break;
				}
				lowerCursor = line.end;
				const rawWords = line.text.trim().split(/\s+/).filter(Boolean);
				const tokens = rawWords.map((w) => ({
					text: w,
					width: measureWordWidth(w),
					linkSpec: null,
				}));
				pushLineTokens(
					tokens,
					colX,
					fullBleedWidth,
					startY + currentRow * lineHeight,
					true,
					maxGapMultiplier,
					nextWordIdRef,
				);
				currentRow++;
			}
		} else {
			// Mobile: single continuous Pretext rich-inline stream wrapping naturally across lines
			const mobileStream = selectMobileKeystoneItems(colX, fullBleedWidth);
			const richPrepared = prepareRichInline(mobileStream.items);
			let richCursor: RichInlineCursor | undefined = undefined;

			while (currentRow < totalRows) {
				const range = layoutNextRichInlineLineRange(richPrepared, fullBleedWidth, richCursor);
				if (!range) break;

				const richLine = materializeRichInlineLineRange(richPrepared, range);
				const tokens: { text: string; width: number; linkSpec: NavLinkSpec | null }[] = [];

				for (const frag of richLine.fragments) {
					const linkSpec = mobileStream.itemToLink.get(frag.itemIndex) ?? null;
					if (linkSpec) {
						tokens.push({
							text: frag.text,
							width: measureWordWidth(frag.text),
							linkSpec,
						});
					} else {
						for (const p of frag.text.trim().split(/\s+/).filter(Boolean)) {
							tokens.push({ text: p, width: measureWordWidth(p), linkSpec: null });
						}
					}
				}

				pushLineTokens(
					tokens,
					colX,
					fullBleedWidth,
					startY + currentRow * lineHeight,
					true,
					maxGapMultiplier,
					nextWordIdRef,
				);

				richCursor = range.end;
				currentRow++;
			}
		}

		// Build 2D spatial hash grid (offset by bleedX/bleedY so negative overflow coords index cleanly)
		spatialOffsetX = bleedX + 32;
		spatialOffsetY = bleedY + 32;
		const totalSpanW = vw + spatialOffsetX * 2;
		const totalSpanH = vh + spatialOffsetY * 2;
		gridCols = Math.max(1, Math.ceil(totalSpanW / SPATIAL_CELL_SIZE));
		gridRows = Math.max(1, Math.ceil(totalSpanH / SPATIAL_CELL_SIZE));
		spatialBuckets = Array.from({ length: gridCols * gridRows }, () => []);

		for (const word of words) {
			const minC = Math.max(0, Math.floor((word.x + spatialOffsetX) / SPATIAL_CELL_SIZE));
			const maxC = Math.min(
				gridCols - 1,
				Math.floor((word.x + word.w + spatialOffsetX) / SPATIAL_CELL_SIZE),
			);
			const minR = Math.max(0, Math.floor((word.y + spatialOffsetY) / SPATIAL_CELL_SIZE));
			const maxR = Math.min(
				gridRows - 1,
				Math.floor((word.y + word.h + spatialOffsetY) / SPATIAL_CELL_SIZE),
			);
			for (let r = minR; r <= maxR; r++) {
				const rowBase = r * gridCols;
				for (let c = minC; c <= maxC; c++) {
					spatialBuckets[rowBase + c].push(word);
				}
			}
		}

		// Sync accessible semantic <a> link hitboxes with Pretext's exact coordinates
		const hitPadX = 4;
		const hitPadY = 2;
		for (const spec of NAV_LINKS) {
			const anchor = linkAnchors.get(spec.id);
			const word = linkWords.get(spec.id);
			if (!anchor) continue;
			if (!word) {
				anchor.style.display = 'none';
				continue;
			}
			anchor.style.display = 'block';
			anchor.style.left = `${Math.round(word.x - hitPadX)}px`;
			anchor.style.top = `${Math.round(word.y - hitPadY)}px`;
			anchor.style.width = `${Math.round(word.w + hitPadX * 2)}px`;
			anchor.style.height = `${Math.round(word.h + hitPadY * 2)}px`;
		}

		textCtx!.clearRect(0, 0, vw, vh);
		hasPrevDirty = false;
		scheduleTextRender();
	}

	// =========================================================================
	// 3. WHOLE-WORD RADIUS REVEAL & BLOCKY HIGHLIGHT RENDERER
	// =========================================================================
	function hitTestLinkAt(x: number, y: number): NavLinkSpec['id'] | null {
		const pad = isTouchMode ? 8 : 5;
		for (const [id, word] of linkWords.entries()) {
			if (
				x >= word.x - pad &&
				x <= word.x + word.w + pad &&
				y >= word.y - pad &&
				y <= word.y + word.h + pad
			) {
				return id;
			}
		}
		return null;
	}

	function scheduleTextRender(): void {
		if (textRafId !== 0) return;
		lastFrameTime = performance.now();
		textRafId = requestAnimationFrame(renderTextFrame);
	}

	function renderTextFrame(now: number): void {
		textRafId = 0;
		if (!textCtx) return;

		const dt = Math.min(64, Math.max(4, now - lastFrameTime));
		lastFrameTime = now;
		const fadeStep = 1 - Math.exp(-dt / 55);
		const hoverStep = 1 - Math.exp(-dt / 75);

		if (pointerActive) {
			const r = revealRadius;
			const minC = Math.max(
				0,
				Math.floor((pointerX - r + spatialOffsetX) / SPATIAL_CELL_SIZE),
			);
			const maxC = Math.min(
				gridCols - 1,
				Math.floor((pointerX + r + spatialOffsetX) / SPATIAL_CELL_SIZE),
			);
			const minR = Math.max(
				0,
				Math.floor((pointerY - r + spatialOffsetY) / SPATIAL_CELL_SIZE),
			);
			const maxR = Math.min(
				gridRows - 1,
				Math.floor((pointerY + r + spatialOffsetY) / SPATIAL_CELL_SIZE),
			);

			for (let row = minR; row <= maxR; row++) {
				const rowBase = row * gridCols;
				for (let col = minC; col <= maxC; col++) {
					const bucket = spatialBuckets[rowBase + col];
					for (let i = 0; i < bucket.length; i++) {
						const w = bucket[i];
						const dx =
							pointerX < w.x ? w.x - pointerX : pointerX > w.x + w.w ? pointerX - (w.x + w.w) : 0;
						const dy =
							pointerY < w.y ? w.y - pointerY : pointerY > w.y + w.h ? pointerY - (w.y + w.h) : 0;
						if (dx * dx + dy * dy <= r * r) {
							activeWords.add(w);
						}
					}
				}
			}
		}

		if (focusedLinkId) {
			const fw = linkWords.get(focusedLinkId);
			if (fw) activeWords.add(fw);
		}

		if (hasPrevDirty) {
			textCtx.clearRect(
				prevDirtyMinX,
				prevDirtyMinY,
				prevDirtyMaxX - prevDirtyMinX,
				prevDirtyMaxY - prevDirtyMinY,
			);
			hasPrevDirty = false;
		}

		let dirtyMinX = vw;
		let dirtyMinY = vh;
		let dirtyMaxX = 0;
		let dirtyMaxY = 0;
		let stillAnimating = false;

		textCtx.font = fontStr;
		textCtx.textBaseline = 'alphabetic';

		const rSq = revealRadius * revealRadius;
		const hlPadX = 3;

		// Two-pass draw over activeWords so word text never gets clipped by a neighbor's highlight box:
		// Pass 1 updates state & draws crisp rectangular background highlights; Pass 2 draws serif text.
		const wordsToDraw: WordToken[] = [];

		for (const w of activeWords) {
			let inRadius = false;
			if (pointerActive) {
				const dx =
					pointerX < w.x ? w.x - pointerX : pointerX > w.x + w.w ? pointerX - (w.x + w.w) : 0;
				const dy =
					pointerY < w.y ? w.y - pointerY : pointerY > w.y + w.h ? pointerY - (w.y + w.h) : 0;
				inRadius = dx * dx + dy * dy <= rSq;
			}
			if (focusedLinkId && w.linkId === focusedLinkId) {
				inRadius = true;
			}

			const targetAlpha = inRadius ? 1 : 0;
			w.alpha += (targetAlpha - w.alpha) * fadeStep;
			if (Math.abs(targetAlpha - w.alpha) > 0.008) {
				stillAnimating = true;
			} else {
				w.alpha = targetAlpha;
			}

			const isLinkHighlighted =
				w.linkId !== null && (w.linkId === hoveredLinkId || w.linkId === focusedLinkId);
			const targetHover = isLinkHighlighted ? 1 : 0;
			w.hoverMix += (targetHover - w.hoverMix) * hoverStep;
			if (Math.abs(targetHover - w.hoverMix) > 0.008) {
				stillAnimating = true;
			} else {
				w.hoverMix = targetHover;
			}

			if (w.alpha <= 0.005) {
				w.alpha = 0;
				w.hoverMix = 0;
				activeWords.delete(w);
				continue;
			}

			wordsToDraw.push(w);

			const bx = Math.floor(w.x - hlPadX);
			const bw = Math.ceil(w.w + hlPadX * 2);
			const by = w.y;
			const bh = w.h;

			const pad = 4;
			if (bx - pad < dirtyMinX) dirtyMinX = Math.max(0, bx - pad);
			if (by - pad < dirtyMinY) dirtyMinY = Math.max(0, by - pad);
			if (bx + bw + pad > dirtyMaxX) dirtyMaxX = Math.min(vw, bx + bw + pad);
			if (by + bh + pad > dirtyMaxY) dirtyMaxY = Math.min(vh, by + bh + pad);
		}

		// Pass 1: Blocky white background highlight behind each whole word (masks Game of Life blocks)
		textCtx.fillStyle = '#ffffff';
		for (let i = 0; i < wordsToDraw.length; i++) {
			const w = wordsToDraw[i];
			textCtx.globalAlpha = w.alpha;
			const bx = Math.round(w.x - hlPadX);
			const bw = Math.round(w.w + hlPadX * 2);
			textCtx.fillRect(bx, w.y, bw, w.h);
		}

		// Pass 2: Crisp Times New Roman word glyphs (#737373 grey, darkening to #000000 black on link hover)
		for (let i = 0; i < wordsToDraw.length; i++) {
			const w = wordsToDraw[i];
			textCtx.globalAlpha = w.alpha;
			if (w.hoverMix > 0.005) {
				const fgShade = Math.round(115 * (1 - w.hoverMix)); // 115 (#737373) -> 0 (#000000)
				textCtx.fillStyle = `rgb(${fgShade}, ${fgShade}, ${fgShade})`;
			} else {
				textCtx.fillStyle = '#737373';
			}
			textCtx.fillText(w.text, w.x, w.baselineY);
		}

		textCtx.globalAlpha = 1;

		if (dirtyMaxX > dirtyMinX && dirtyMaxY > dirtyMinY) {
			prevDirtyMinX = dirtyMinX;
			prevDirtyMinY = dirtyMinY;
			prevDirtyMaxX = dirtyMaxX;
			prevDirtyMaxY = dirtyMaxY;
			hasPrevDirty = true;
		}

		if (stillAnimating) {
			textRafId = requestAnimationFrame(renderTextFrame);
		}
	}

	// =========================================================================
	// 4. RESIZE, POINTER, TOUCH & KEYBOARD EVENT WIRING
	// =========================================================================
	function resizeCanvasesAndLayout(reseedLife: boolean): void {
		vw = window.innerWidth;
		vh = window.innerHeight;
		dpr = Math.min(window.devicePixelRatio || 1, 2.5);

		textCanvas!.width = Math.round(vw * dpr);
		textCanvas!.height = Math.round(vh * dpr);
		textCanvas!.style.width = `${vw}px`;
		textCanvas!.style.height = `${vh}px`;
		textCtx!.setTransform(dpr, 0, 0, dpr, 0, 0);

		lifeEngine!.resize(vw, vh, dpr, reseedLife);
		layoutAllText();
	}

	function updatePointer(x: number, y: number, active: boolean): void {
		pointerX = x;
		pointerY = y;
		pointerActive = active;
		hoveredLinkId = active ? hitTestLinkAt(x, y) : null;
		document.body.style.cursor = hoveredLinkId ? 'pointer' : 'default';
		scheduleTextRender();
	}

	window.addEventListener(
		'pointerdown',
		(e: PointerEvent) => {
			if (e.pointerType === 'touch') {
				isTouchMode = true;
				touchStartX = e.clientX;
				touchStartY = e.clientY;
				touchDragged = false;
				const hitId = hitTestLinkAt(e.clientX, e.clientY);
				const hitWord = hitId ? linkWords.get(hitId) : undefined;
				linkWasVisibleOnTouchStart = Boolean(hitWord && hitWord.alpha > 0.35);
				updatePointer(e.clientX, e.clientY, true);
			} else {
				isTouchMode = false;
				updatePointer(e.clientX, e.clientY, true);
			}
		},
		{ passive: true },
	);

	window.addEventListener(
		'pointermove',
		(e: PointerEvent) => {
			if (e.pointerType === 'touch') {
				isTouchMode = true;
				if (Math.hypot(e.clientX - touchStartX, e.clientY - touchStartY) > 10) {
					touchDragged = true;
				}
				updatePointer(e.clientX, e.clientY, true);
			} else {
				isTouchMode = false;
				updatePointer(e.clientX, e.clientY, true);
			}
		},
		{ passive: true },
	);

	window.addEventListener(
		'pointerup',
		(e: PointerEvent) => {
			if (e.pointerType === 'touch') {
				hoveredLinkId = hitTestLinkAt(e.clientX, e.clientY);
				scheduleTextRender();
			}
		},
		{ passive: true },
	);

	document.documentElement.addEventListener('pointerleave', (e: PointerEvent) => {
		if (e.pointerType !== 'touch') {
			updatePointer(-9999, -9999, false);
		}
	});

	for (const [id, anchor] of linkAnchors.entries()) {
		anchor.addEventListener('click', (e: MouseEvent) => {
			if (isTouchMode) {
				if (touchDragged || !linkWasVisibleOnTouchStart) {
					e.preventDefault();
					const word = linkWords.get(id);
					if (word) {
						updatePointer(word.x + word.w / 2, word.y + word.h / 2, true);
					}
					return;
				}
			}
		});

		anchor.addEventListener('focus', () => {
			focusedLinkId = id;
			const word = linkWords.get(id);
			if (word) {
				pointerX = word.x + word.w / 2;
				pointerY = word.y + word.h / 2;
				pointerActive = true;
			}
			scheduleTextRender();
		});

		anchor.addEventListener('blur', () => {
			if (focusedLinkId === id) {
				focusedLinkId = null;
				scheduleTextRender();
			}
		});
	}

	let resizeTimer = 0;
	window.addEventListener('resize', () => {
		window.clearTimeout(resizeTimer);
		resizeTimer = window.setTimeout(() => {
			resizeCanvasesAndLayout(false);
		}, 60);
	});

	resizeCanvasesAndLayout(true);
	if (document.fonts && document.fonts.ready) {
		document.fonts.ready.then(() => {
			cachedFontStr = '';
			layoutAllText();
		});
	}
	lifeEngine.startLoop();
}
