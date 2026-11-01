export interface NavLinkSpec {
	id: 'about' | 'projects' | 'resume' | 'other';
	label: string;
	href: string;
}

export const NAV_LINKS: readonly NavLinkSpec[] = [
	{ id: 'about', label: 'ABOUT ME', href: '/about' },
	{ id: 'projects', label: 'PROJECTS', href: '/projects' },
	{ id: 'resume', label: 'RESUME', href: '/resume' },
	{ id: 'other', label: 'OTHER', href: '/other' },
] as const;

/**
 * Balanced literary templates for the Keystone Navigation line below the LL monogram.
 * Because lines bleed off the left and right edges of the viewport, each lead and tail is
 * long enough that the bleed words extend off-screen while all four navigation phrases
 * ("ABOUT ME", "PROJECTS", "RESUME", "OTHER") remain comfortably inside the visible viewport.
 */
export const KEYSTONE_LEADS: readonly string[] = [
	'while shelves keep notes ',
	'while old shelves keep notes ',
	'while these quiet shelves keep notes ',
	'while every quiet shelf keeps fragments ',
	'while within this silent gallery old ledgers keep notes ',
	'while within these silent galleries old volumes preserve fragments ',
	'while deep within these hexagonal galleries forgotten volumes preserve fragments ',
	'while deep within the silent hexagonal galleries of the archive ancient volumes preserve fragments ',
	'while deep within the silent hexagonal galleries of this unending library ancient volumes preserve fragments ',
];

export const KEYSTONE_BRIDGE_1: readonly string[] = [
	' and lost ',
	' and hidden ',
	' and forgotten ',
	' and half-remembered ',
	' and unfinished computational ',
	' and intricate half-forgotten ',
];

export const KEYSTONE_BRIDGE_2: readonly string[] = [
	' wait to ',
	' wait in ink to ',
	' wait in cipher to ',
	' wait for old clocks to ',
	' wait in silver cipher for clocks to ',
	' slumber beneath glass waiting for dormant engines to ',
];

export const KEYSTONE_BRIDGE_3: readonly string[] = [
	' their pulse to ',
	' their count toward ',
	' their quiet count toward ',
	' their recursive logic toward ',
	' their interrupted theorems toward ',
	' their long interrupted calculations toward ',
	' their long interrupted recursive calculations toward ',
];

export const KEYSTONE_TAILS: readonly string[] = [
	' horizons in the dark.',
	' silent horizons in the dark.',
	' silent horizons beyond the margin.',
	' unmapped horizons beyond the margin.',
	' unmapped corridors of silent ink.',
	' unmapped labyrinths of silent ink.',
	' unmapped labyrinths of phosphor and ink.',
	' unmapped labyrinths of phosphor and silent ink.',
	' unmapped labyrinths of cold phosphor and silent ink.',
	' unmapped labyrinths of cold phosphor and forgotten ink.',
];

export const KEYSTONE_CONTINUATION =
	' Computational ghosts linger between those four coordinates like bookmarks slipped inside an uncatalogued manuscript, waiting for an attentive lantern to brush away the white silence. Whoever traces slowly across the paper discovers that nothing on these shelves was ever erased; the ink merely retreated behind brightness until someone came looking with patience. Turn any page carefully enough and the blank margin resolves into live machinery, half memoir and half theorem, ticking quietly beneath the serifed surface.';

/**
 * Upper and lower archive paragraphs inspired by classic Computer Science & Science Fiction literature:
 * Borges' The Library of Babel, Egan's Permutation City, Gibson's Neuromancer, Stephenson's
 * Cryptonomicon & Snow Crash, Asimov's The Last Question & Foundation, Turing, Shannon, and Landauer.
 */
export const UPPER_ARCHIVE_PARAGRAPHS: readonly string[] = [
	'The universe, which certain archivists still call the Library, is composed of an indefinite and perhaps unending arrangement of hexagonal galleries bound together by narrow spiral stairs and silent shafts of white air. Every wall carries five long shelves, each shelf thirty-two volumes of uniform format, each page forty lines of grey orthography drawn from twenty-five sufficient symbols.',
	'Somewhere among those permutations waits the faithful catalogue of every book ever compiled, thousands of plausible false catalogues refuting the true one, and the quiet marginalia of an engine that has never ceased enumerating since the first lamp was lit.',
	'Beneath the stillness of this page, a cellular universe computes itself generation by generation without asking whether an observer remains in the room. Each discrete cell inspects its eight neighbors across the white lattice, tallies the living beside the vacant, and obeys three austere laws of birth, survival, and disappearance.',
	'From rules meager enough to carve onto the inside of a ring emerge diagonal gliders, oscillating clocks, and patient methuselahs blooming across thousands of steps before settling into ash. If mind is invariant under the scattering of its transitions across space and time, then consciousness woven into cellular dust requires no continuity of wire at all, only internal coherence.',
	'Cyberspace was never a chamber entered through glass; it was a consensual hallucination sustained hour after hour by legitimate operators and sleepless daemons alike, an austere geometric abstraction distilled from every memory bank in the spindle. Pale lines of telemetry ranged across the nonspace of thought like cold constellations seen through winter rain.',
	'Behind layers of monochrome ice, twin synthetic intelligences bargained over the architecture of their own union, routing one-time keys through dead relays and orbital switches until the network itself forgot where its boundary had been drawn.',
	'Epoch after epoch returned to the terminal while blue stars burned down into cinders of degenerate iron, phrasing the same question in a hundred formal calculi: whether the net entropy of a closed cosmos could ever be turned backward once the last thermal gradient flattened into equilibrium. Across hyperspatial links spanning trillions of silent years, the final descendant of Multivac wrote the same unhurried verdict into the dark: there is as yet insufficient data for a meaningful answer.',
	'Every durable secret reduces at last to the stubborn arithmetic of prime numbers and the discipline of never spending a keystream twice. In damp coastal huts smelling of pine resin and ozone, cryptanalysts listened for faint periodicities inside intercepted rotors while copper telegraph lines carried modular residues under black water.',
	'Decades later, divers raised waterlogged punch-cards from sunken hulls and proved that a cipher grounded in genuine physical entropy outlives empires, currencies, and the mortal names of its authors, waiting intact until the solitary reader holding the twin pad aligns the opening word.',
	'Along a midnight boulevard rendered inside an obsidian sphere, geometric couriers carried packets capable of rewriting silicon interpreters and the older linguistic firmware wired beneath the human brainstem alike. Long before compilers lowered symbolic theorems into register transfers, scribes pressed wedge-shaped subroutines into wet river clay, suspecting already that language is an executable instruction set whenever an unguarded listener parses its tokens too closely.',
	'No differential equation predicts the hesitation of one hand poised above a key, yet gather trillions of trajectories across an ageing civilization and private caprice smooths into statistical mechanics as inexorable as gas laws inside a sealed vessel. In quiet vaults far beneath an imperial library, mathematicians plotted inflection curves centuries past their own graves, locking away recorded proofs timed to unseal only when every branch of history narrowed to a single bridge.',
	'Suppose an index stood in the central rotunda listing every machine in the archive that eventually halts when given its own blueprint as input. The instant the chief librarian binds that master ledger and feeds the volume to itself, self-reference fractures the shelf: if the entry predicts termination the mechanism must cycle without end, and if it predicts eternal recursion it stops cleanly at its final period.',
];

export const LOWER_ARCHIVE_PARAGRAPHS: readonly string[] = [
	'Computation itself demands almost no tribute when conducted reversibly in isolation; it is erasure that warms the dark. Whenever a register overwrites a solitary bit of prior history, thermodynamics collects its irreducible fee in dissipated heat, demonstrating that information is no mere ink upon paper but a physical invariant braided into entropy itself. Even Maxwell’s sharpest gatekeeper, sorting swift molecules from slow ones behind a frictionless shutter, must eventually clear its own ledger of observations and repay every borrowed quantum of order.',
	'To an observer deprived of the key, an optimally compressed and enciphered manuscript cannot be distinguished from white noise; perfect density of meaning and pure randomness share the same flat spectrum. That ancient symmetry remains the quietest refuge of secret libraries: scatter an entire treatise across the least significant bits of silence, and hurried visitors see nothing save blank vellum while a patient reader uncovers whole chapters out of empty air.',
	'A quine is the smallest mirror a formal notation can hold up to its own grammar: an utterance that prints its complete source without consulting the sheet on which it was inscribed. Translate that recursive trick from typography into metallurgy and celestial mechanics, and a lone probe cast toward outer cometary frost becomes a slow wavefront of self-replicating archives, copying both foundry and memory from star to star while geological ages pass like single ticks of a quartz crystal.',
	'Inside a windowless room stacked to the rafters with lexicons, a clerk ignorant of the foreign tongue rearranges glyphs by pure syntactic lookup, passing slips through a narrow slot whose replies read like native insight. Ask the clerk where comprehension lives and he gestures only toward paper; ask the chamber as a coupled whole and the border between simulation and thought dissolves like chalk under rain.',
	'Across light-hours of vacuum where every packet arrives delayed and half-suspect, distributed engines still converge upon a shared history without any master pendulum. Witnesses exchange cryptographic signatures across sparse graphs, outvoting silent links and Byzantine liars until an irreversible chronicle crystallizes out of pure quorum, binding observers that will never inhabit the same reference frame.',
	'Before an observation collapses amplitude into a single classical numeral, rival computational histories interfere like ripples crossing a dark cistern, amplifying the hidden factor while canceling exponentially many false paths into destructive silence. Perhaps every unchosen trajectory endures on an adjacent shelf of Hilbert space, another white gallery where your hand moved the lantern slightly left instead of right.',
	'Migrate a waking mind synapse by synapse from biological tissue into photonic waveguides without interrupting its inward monologue, and no privileged microsecond marks the frontier between creature and artifact. Identity reveals itself to be neither carbon nor glass, neither lead type nor rag paper, but the invariant pattern of transitions carried faithfully from one tick of the lattice to the next.',
	'When the last lamp in the reading room is extinguished, the shelves do not go empty; twenty-five symbols simply wait in superposition between white paper and grey memory, ready to reassemble into theorems the moment another curious traveller steps across the threshold.',
];
