import type { ProjectDoc } from '../types/project';
import { normalizeProject } from './defaults';
import { downloadBlob, sanitizeFilename } from './download';

export function saveProjectFile(doc: ProjectDoc): void {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${sanitizeFilename(doc.name)}.neon3d.json`);
}

export async function readProjectFile(file: File): Promise<ProjectDoc> {
  const text = await file.text();
  const parsed = JSON.parse(text) as unknown;
  return normalizeProject(parsed);
}
