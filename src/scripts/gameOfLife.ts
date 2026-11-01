// Canonical Conway's Game of Life patterns (coords as [dx, dy])
const PATTERN_GLIDER_SE: readonly [number, number][] = [
	[1, 0],
	[2, 1],
	[0, 2],
	[1, 2],
	[2, 2],
];
const PATTERN_GLIDER_SW: readonly [number, number][] = [
	[1, 0],
	[0, 1],
	[0, 2],
	[1, 2],
	[2, 2],
];
const PATTERN_GLIDER_NE: readonly [number, number][] = [
	[0, 0],
	[1, 0],
	[2, 0],
	[2, 1],
	[1, 2],
];
const PATTERN_GLIDER_NW: readonly [number, number][] = [
	[0, 0],
	[1, 0],
	[2, 0],
	[0, 1],
	[1, 2],
];
const PATTERN_LWSS_E: readonly [number, number][] = [
	[1, 0],
	[4, 0],
	[0, 1],
	[0, 2],
	[4, 2],
	[0, 3],
	[1, 3],
	[2, 3],
	[3, 3],
];
const PATTERN_LWSS_W: readonly [number, number][] = [
	[0, 0],
	[3, 0],
	[4, 1],
	[0, 2],
	[4, 2],
	[1, 3],
	[2, 3],
	[3, 3],
	[4, 3],
];
const PATTERN_R_PENTOMINO: readonly [number, number][] = [
	[1, 0],
	[2, 0],
	[0, 1],
	[1, 1],
	[1, 2],
];
const PATTERN_ACORN: readonly [number, number][] = [
	[1, 0],
	[3, 1],
	[0, 2],
	[1, 2],
	[4, 2],
	[5, 2],
	[6, 2],
];
const PATTERN_DIEHARD: readonly [number, number][] = [
	[6, 0],
	[0, 1],
	[1, 1],
	[1, 2],
	[5, 2],
	[6, 2],
	[7, 2],
];
const PATTERN_PENTADECATHLON: readonly [number, number][] = [
	[1, 0],
	[1, 1],
	[0, 2],
	[2, 2],
	[1, 3],
	[1, 4],
	[1, 5],
	[1, 6],
	[0, 7],
	[2, 7],
	[1, 8],
	[1, 9],
];

const SEED_SPACESHIPS = [
	PATTERN_GLIDER_SE,
	PATTERN_GLIDER_SW,
	PATTERN_GLIDER_NE,
	PATTERN_GLIDER_NW,
	PATTERN_LWSS_E,
	PATTERN_LWSS_W,
] as const;

export interface GameOfLifeEngine {
	resize(vw: number, vh: number, dpr: number, forceReseed: boolean): void;
	startLoop(): void;
}

export function createGameOfLifeEngine(
	golCanvas: HTMLCanvasElement,
	stepMs = 115,
): GameOfLifeEngine | null {
	const golCtx = golCanvas.getContext('2d', { alpha: false });
	if (!golCtx) return null;

	let vw = window.innerWidth;
	let vh = window.innerHeight;
	let lifeCols = 0;
	let lifeRows = 0;
	let lifePitch = 13;
	let lifeCellSize = 12;
	let lifeGrid = new Uint8Array(0);
	let lifeNext = new Uint8Array(0);
	let lifePrev = new Uint8Array(0);
	let lifeTickCount = 0;
	let lastLifeStepTime = 0;
	let loopStarted = false;

	function stampPattern(
		pattern: readonly [number, number][],
		originCol: number,
		originRow: number,
		clearRadius = 5,
	): void {
		if (lifeCols <= 0 || lifeRows <= 0) return;
		for (let dy = -clearRadius; dy <= clearRadius + 4; dy++) {
			const r = (originRow + dy + lifeRows) % lifeRows;
			const rowOffset = r * lifeCols;
			for (let dx = -clearRadius; dx <= clearRadius + 6; dx++) {
				const c = (originCol + dx + lifeCols) % lifeCols;
				lifeGrid[rowOffset + c] = 0;
			}
		}
		for (const [dx, dy] of pattern) {
			const c = (originCol + dx + lifeCols) % lifeCols;
			const r = (originRow + dy + lifeRows) % lifeRows;
			lifeGrid[r * lifeCols + c] = 1;
		}
	}

	function draw(): void {
		if (!golCtx) return;
		golCtx.fillStyle = '#ffffff';
		golCtx.fillRect(0, 0, vw, vh);

		// Greyish-black moving blocks — distinctly lighter than primary #090909 ink
		golCtx.fillStyle = '#585858';
		const cols = lifeCols;
		const rows = lifeRows;
		const pitch = lifePitch;
		const size = lifeCellSize;

		for (let r = 0; r < rows; r++) {
			const rowOffset = r * cols;
			const py = r * pitch;
			for (let c = 0; c < cols; c++) {
				if (lifeGrid[rowOffset + c] === 1) {
					golCtx.fillRect(c * pitch, py, size, size);
				}
			}
		}
	}

	function seed(): void {
		lifePitch = vw < 768 ? 11 : 13;
		lifeCellSize = lifePitch - 1;
		lifeCols = Math.max(16, Math.ceil(vw / lifePitch));
		lifeRows = Math.max(16, Math.ceil(vh / lifePitch));
		const total = lifeCols * lifeRows;

		lifeGrid = new Uint8Array(total);
		lifeNext = new Uint8Array(total);
		lifePrev = new Uint8Array(total);
		lifeTickCount = 0;

		stampPattern(PATTERN_ACORN, Math.floor(lifeCols * 0.17), Math.floor(lifeRows * 0.22), 4);
		stampPattern(PATTERN_R_PENTOMINO, Math.floor(lifeCols * 0.8), Math.floor(lifeRows * 0.74), 4);
		stampPattern(PATTERN_DIEHARD, Math.floor(lifeCols * 0.78), Math.floor(lifeRows * 0.2), 4);
		stampPattern(
			PATTERN_PENTADECATHLON,
			Math.floor(lifeCols * 0.16),
			Math.floor(lifeRows * 0.74),
			4,
		);

		const gliderCount = vw < 768 ? 5 : 9;
		for (let i = 0; i < gliderCount; i++) {
			const pat = SEED_SPACESHIPS[i % SEED_SPACESHIPS.length];
			const angle = (i / gliderCount) * Math.PI * 2 + 0.4;
			const rad = 0.29 + (i % 3) * 0.07;
			const col = Math.floor((0.5 + Math.cos(angle) * rad) * lifeCols);
			const row = Math.floor((0.48 + Math.sin(angle) * rad) * lifeRows);
			stampPattern(pat, col, row, 2);
		}

		draw();
	}

	function step(): void {
		const cols = lifeCols;
		const rows = lifeRows;
		if (cols === 0 || rows === 0) return;

		let liveCount = 0;
		let nonBlinkerChanges = 0;

		for (let r = 0; r < rows; r++) {
			const rAbove = ((r - 1 + rows) % rows) * cols;
			const rCurr = r * cols;
			const rBelow = ((r + 1) % rows) * cols;

			for (let c = 0; c < cols; c++) {
				const cLeft = (c - 1 + cols) % cols;
				const cRight = (c + 1) % cols;

				const neighbors =
					lifeGrid[rAbove + cLeft] +
					lifeGrid[rAbove + c] +
					lifeGrid[rAbove + cRight] +
					lifeGrid[rCurr + cLeft] +
					lifeGrid[rCurr + cRight] +
					lifeGrid[rBelow + cLeft] +
					lifeGrid[rBelow + c] +
					lifeGrid[rBelow + cRight];

				const idx = rCurr + c;
				const alive = lifeGrid[idx];
				const nextAlive = neighbors === 3 || (alive === 1 && neighbors === 2) ? 1 : 0;
				lifeNext[idx] = nextAlive;
				liveCount += nextAlive;
				if (nextAlive !== lifePrev[idx]) {
					nonBlinkerChanges++;
				}
			}
		}

		const recycled = lifePrev;
		lifePrev = lifeGrid;
		lifeGrid = lifeNext;
		lifeNext = recycled;
		lifeTickCount++;

		const total = cols * rows;
		const liveRatio = liveCount / total;
		if (
			(nonBlinkerChanges < 10 && liveRatio < 0.06) ||
			(lifeTickCount % 55 === 0 && liveRatio < 0.04)
		) {
			const angle = (lifeTickCount * 2.39996) % (Math.PI * 2);
			const rad = 0.28 + ((lifeTickCount * 0.13) % 0.17);
			const targetCol = Math.floor((0.5 + Math.cos(angle) * rad) * cols);
			const targetRow = Math.floor((0.48 + Math.sin(angle) * rad) * rows);

			if (lifeTickCount % 165 === 0 && liveRatio < 0.03) {
				const methuselah = lifeTickCount % 330 === 0 ? PATTERN_ACORN : PATTERN_R_PENTOMINO;
				stampPattern(methuselah, targetCol, targetRow, 4);
			} else {
				const ship = SEED_SPACESHIPS[lifeTickCount % SEED_SPACESHIPS.length];
				stampPattern(ship, targetCol, targetRow, 2);
			}
		}

		draw();
	}

	function resize(nextVw: number, nextVh: number, dpr: number, forceReseed: boolean): void {
		vw = nextVw;
		vh = nextVh;
		golCanvas.width = Math.round(vw * dpr);
		golCanvas.height = Math.round(vh * dpr);
		golCanvas.style.width = `${vw}px`;
		golCanvas.style.height = `${vh}px`;
		golCtx!.setTransform(dpr, 0, 0, dpr, 0, 0);

		const pitch = vw < 768 ? 11 : 13;
		const neededCols = Math.max(16, Math.ceil(vw / pitch));
		const neededRows = Math.max(16, Math.ceil(vh / pitch));
		if (forceReseed || neededCols !== lifeCols || neededRows !== lifeRows) {
			seed();
		} else {
			draw();
		}
	}

	function loop(now: number): void {
		if (!document.hidden && now - lastLifeStepTime >= stepMs) {
			lastLifeStepTime = now;
			step();
		}
		requestAnimationFrame(loop);
	}

	function startLoop(): void {
		if (loopStarted) return;
		loopStarted = true;
		lastLifeStepTime = performance.now();
		requestAnimationFrame(loop);
	}

	return { resize, startLoop };
}

export function initAmbientGameOfLife(canvasId = 'gol-canvas'): void {
	const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
	if (!canvas) return;
	const engine = createGameOfLifeEngine(canvas);
	if (!engine) return;

	const syncSize = (forceReseed: boolean) => {
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		engine.resize(vw, vh, dpr, forceReseed);
	};

	let resizeTimer = 0;
	window.addEventListener('resize', () => {
		window.clearTimeout(resizeTimer);
		resizeTimer = window.setTimeout(() => syncSize(false), 75);
	});

	syncSize(true);
	engine.startLoop();
}
