// The serializable lighting document — everything that defines a lighting plan
// except the host-level metadata. This is the unit a host (Cable-Planner)
// embeds in its own project file and round-trips. Pure data + (de)serialize.
import type { ProjectData } from '../core';
import { sourceText, type Translate } from '../core/text';

export type LightingDocument = Omit<ProjectData, 'meta'>;

export function serializeLightingDocument(doc: LightingDocument): string {
  return JSON.stringify(doc);
}

export function parseLightingDocument(json: string, t: Translate = sourceText): LightingDocument {
  const d = JSON.parse(json);
  if (!d || !Array.isArray(d.fixtures)) throw new Error(t('file.lighting.invalid', 'Not valid light plan data.'));
  return d as LightingDocument;
}
