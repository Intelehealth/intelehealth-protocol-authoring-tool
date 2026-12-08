import { IMindMapData } from './mindmap-interface';

/** Bump when the saved workspace/draft shape changes, so older files can be migrated. */
export const WORKSPACE_VERSION = 1;

/** One tab of the workspace: a single protocol mind map. */
export interface WorkspacePage {
  id: string;
  /** jsMind node_tree root of this page. Refreshed from the live map by WorkspaceService.snapshotActive(). */
  mind: IMindMapData;
  /** Tab title, derived from the root topic. */
  label: string;
  /** Last zoom level of this page (jsMind view.actualZoom). */
  zoom?: number;
}

/** What is stored in localStorage as the auto-saved draft. */
export interface WorkspaceDraft {
  version: number;
  activeId: string;
  pages: WorkspacePage[];
}
