// What the wheels feel: grip, drag, dust and noise of each kind of ground.
import { roadAt, coverAt, deckAt, FOREST, WET, WATER, FIELD } from './land.js';

// grip: share of dry asphalt; pull: engine force that gets through; drag: brake force from soft ground;
// dust: puffs per metre; rough: bumps; hiss, tone: loudness and pitch of the rolling sound
export const SURFACES = {
  asphalt: { grip: 1, pull: 1, drag: 0, dust: 0, rough: 0, hiss: 0.5, tone: 900 },
  gravel: { grip: 0.66, pull: 0.92, drag: 0.6, dust: 0.75, color: 0xb9aa94, rough: 0.5, hiss: 1, tone: 2300 },
  track: { grip: 0.6, pull: 0.82, drag: 1.6, dust: 0.4, color: 0xa3927a, rough: 0.9, hiss: 0.9, tone: 1500 },
  grass: { grip: 0.52, pull: 0.72, drag: 3, dust: 0, rough: 1.1, hiss: 0.55, tone: 600 },
  field: { grip: 0.48, pull: 0.62, drag: 5, dust: 0.25, color: 0xa89566, rough: 1.5, hiss: 0.75, tone: 480 },
  forest: { grip: 0.5, pull: 0.66, drag: 4, dust: 0, rough: 1.5, hiss: 0.6, tone: 420 },
  mud: { grip: 0.36, pull: 0.45, drag: 9, dust: 0, rough: 0.9, hiss: 0.6, tone: 300 } };

export function surfaceKind(x, z) {
  const r = roadAt(x, z); if (r.edge < 0.35 || deckAt(x, z) !== null) return r.road?.paved && r.edge < 0.1 ? 'asphalt' : r.road?.kind.middle || r.road?.kind.trail ? 'track' : 'gravel';
  const c = coverAt(x, z); return c === FOREST ? 'forest' : c === WET || c === WATER ? 'mud' : c >= FIELD ? 'field' : 'grass';
}
