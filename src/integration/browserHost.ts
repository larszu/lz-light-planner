// Default HostAdapter for the standalone browser app: File System Access API
// (with download fallback) for files, and the direct Anthropic call for AI.
import type { HostAdapter } from './hostAdapter';
import { saveBlobToFile, openTextFile, canPickSaveLocation } from '../utils/fileSave';
import { extractFixtureSpecs } from '../utils/aiExtract';

/** Desktop-Bruecke aus `electron/preload.cjs`: Oeffnen/Speichern mit Pfad im Hauptprozess (Projektmarker). */
interface FilesBridge {
  open(): Promise<{ name: string; text: string } | null>;
  save(json: string, suggestedName: string): Promise<{ name: string; projectNumber?: string } | null>;
}
const filesBridge = (): FilesBridge | undefined => (window as unknown as { lightPlannerFiles?: FilesBridge }).lightPlannerFiles;

export const browserHost: HostAdapter = {
  info: { name: 'Browser (standalone)', canPickLocation: canPickSaveLocation },

  async exportFile(blob, suggestedName, accept) {
    await saveBlobToFile(blob, suggestedName, accept);
  },

  async saveProjectFile(json, suggestedName) {
    const bridge = filesBridge();
    if (bridge) {
      const r = await bridge.save(json, suggestedName);
      return r?.projectNumber ? { projectNumber: r.projectNumber } : undefined;
    }
    await saveBlobToFile(new Blob([json], { type: 'application/json' }), suggestedName, { 'application/json': ['.json'] });
  },

  openProjectFile() {
    const bridge = filesBridge();
    if (bridge) return bridge.open();
    return openTextFile({ 'application/json': ['.json'] });
  },

  extractDatasheet(datasheet, opts) {
    return extractFixtureSpecs(datasheet, opts);
  },
};
