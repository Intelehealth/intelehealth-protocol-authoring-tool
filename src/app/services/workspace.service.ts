import { Injectable } from '@angular/core';
import { IHealthData } from '../Interfaces/ihealth-data';
import { IMindMapData } from '../Interfaces/mindmap-interface';
import {
  WORKSPACE_VERSION,
  WorkspaceDraft,
  WorkspacePage,
} from '../Interfaces/workspace';
import { MindmapService } from './mindmap.service';

export const WORKSPACE_DRAFT_KEY = 'cpat.workspace.draft';

/**
 * Holds the pages (tabs) of the workspace. The editor keeps ONE jsMind instance;
 * the page that is not on screen is kept here as jsMind node_tree data, so
 * switching tabs is lossless and the copy/paste clipboard (a component field)
 * survives switching.
 */
@Injectable({
  providedIn: 'root',
})
export class WorkspaceService {
  pages: WorkspacePage[] = [];
  activeId = '';
  private untitledCount = 0;
  /** Set once the "restore unsaved workspace?" question has been asked, so it is not asked again until the page is reloaded. */
  draftPromptHandled = false;

  constructor(private _mindmapService: MindmapService) {}

  get active(): WorkspacePage | undefined {
    return this.pages.find((p) => p.id === this.activeId);
  }

  get hasPages(): boolean {
    return this.pages.length > 0;
  }

  // ---------- creating / loading ----------

  /** Replaces the workspace with pages built from protocol trees (file open). */
  loadFromHealthData(protocols: IHealthData[]): void {
    this.pages = protocols.map((p) =>
      this.createPage(this._mindmapService.getMindMapData(p))
    );
    if (this.pages.length === 0) {
      this.pages = [this.createPage(this.blankRoot())];
    }
    this.activeId = this.pages[0].id;
  }

  /** Appends pages built from uploaded protocols; existing pages are kept. Returns the first new page. */
  appendFromHealthData(protocols: IHealthData[]): WorkspacePage | undefined {
    const added = protocols.map((p) =>
      this.createPage(this._mindmapService.getMindMapData(p))
    );
    this.pages.push(...added);
    return added[0];
  }

  /** Replaces the workspace with a single page built from jsMind data. */
  loadSingle(mind: IMindMapData): void {
    this.pages = [this.createPage(mind)];
    this.activeId = this.pages[0].id;
  }

  /** Appends a new blank page and returns it (it is not activated). */
  newPage(): WorkspacePage {
    const page = this.createPage(this.blankRoot());
    this.pages.push(page);
    return page;
  }

  /**
   * Removes a page. If it was the active one, returns the page that should be
   * shown next; otherwise returns undefined. The last page cannot be removed.
   */
  closePage(id: string): WorkspacePage | undefined {
    if (this.pages.length <= 1) return undefined;
    const idx = this.pages.findIndex((p) => p.id === id);
    if (idx < 0) return undefined;
    const wasActive = this.activeId === id;
    this.pages.splice(idx, 1);
    if (wasActive) {
      const next = this.pages[Math.min(idx, this.pages.length - 1)];
      this.activeId = next.id;
      return next;
    }
    return undefined;
  }

  // ---------- syncing with the live jsMind instance ----------

  /** Copies the live map (and zoom) of the active page back into the workspace. */
  snapshotActive(mindMap: any): void {
    const page = this.active;
    if (!page || !mindMap) return;
    const data = mindMap.get_data('node_tree');
    if (!data?.data) return;
    page.mind = data.data;
    page.label = this.labelOf(page.mind, page.label);
    const zoom = mindMap.view?.actualZoom;
    if (typeof zoom === 'number') page.zoom = zoom;
  }

  /** The jsMind payload used to show a page. */
  toMindPayload(page: WorkspacePage): any {
    return {
      meta: { name: page.label || 'protocol' },
      format: 'node_tree',
      data: page.mind,
    };
  }

  // ---------- export ----------

  /** Active page as a protocol tree (single-protocol JSON / FHIR input). */
  toHealthData(page: WorkspacePage): IHealthData {
    return this._mindmapService.getHealthData(page.mind);
  }

  // ---------- draft (localStorage) ----------

  /** Returns false when the draft could not be stored (quota, private mode...). */
  saveDraft(): boolean {
    try {
      const draft: WorkspaceDraft = {
        version: WORKSPACE_VERSION,
        activeId: this.activeId,
        pages: this.pages,
      };
      localStorage.setItem(WORKSPACE_DRAFT_KEY, JSON.stringify(draft));
      return true;
    } catch (e) {
      return false;
    }
  }

  hasDraft(): boolean {
    return this.readDraft() !== null;
  }

  /** Replaces the workspace with the stored draft. Returns false if there is none. */
  restoreDraft(): boolean {
    const draft = this.readDraft();
    if (!draft) return false;
    this.pages = draft.pages;
    this.activeId = this.pages.some((p) => p.id === draft.activeId)
      ? draft.activeId
      : this.pages[0].id;
    return true;
  }

  clearDraft(): void {
    try {
      localStorage.removeItem(WORKSPACE_DRAFT_KEY);
    } catch (e) {}
  }

  private readDraft(): WorkspaceDraft | null {
    try {
      const raw = localStorage.getItem(WORKSPACE_DRAFT_KEY);
      if (!raw) return null;
      const draft = JSON.parse(raw) as WorkspaceDraft;
      if (
        !draft ||
        draft.version !== WORKSPACE_VERSION ||
        !Array.isArray(draft.pages) ||
        draft.pages.length === 0 ||
        !draft.pages.every((p) => p && p.id && p.mind)
      ) {
        return null;
      }
      return draft;
    } catch (e) {
      return null;
    }
  }

  // ---------- helpers ----------

  private createPage(mind: IMindMapData): WorkspacePage {
    return {
      id: this.newId('page'),
      mind,
      label: this.labelOf(mind),
    };
  }

  private blankRoot(): IMindMapData {
    return { id: this.newId('ID'), topic: 'New Protocol', children: [] };
  }

  /** Tab title: root topic without the HTML index badge. */
  labelOf(mind: IMindMapData, fallback?: string): string {
    let text = (mind?.topic ?? '').replace(/<[^>]*>/g, '').trim();
    if (mind?.index !== undefined && mind.index !== null) {
      const prefix = `${mind.index} `;
      if (text.startsWith(prefix)) text = text.slice(prefix.length).trim();
    }
    if (text) return text;
    return fallback || `Untitled ${++this.untitledCount}`;
  }

  private newId(prefix: string): string {
    return `${prefix}_${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  }
}
