import { TestBed } from '@angular/core/testing';
import { FileService } from './file.service';
import { WorkspaceService, WORKSPACE_DRAFT_KEY } from './workspace.service';

describe('WorkspaceService', () => {
  let workspace: WorkspaceService;
  let files: FileService;

  const protocol = (text: string) => ({
    id: 'ID_' + text,
    text,
    options: [{ id: 'ID_child_' + text, text: 'Child of ' + text, options: [] }],
  });

  beforeEach(() => {
    localStorage.removeItem(WORKSPACE_DRAFT_KEY);
    TestBed.configureTestingModule({});
    workspace = TestBed.inject(WorkspaceService);
    files = TestBed.inject(FileService);
  });

  afterEach(() => localStorage.removeItem(WORKSPACE_DRAFT_KEY));

  it('wraps a legacy single-protocol file into a one-page workspace', () => {
    const pages = files.parseFileContent(protocol('Fever'));
    workspace.loadFromHealthData(pages);
    expect(workspace.pages.length).toBe(1);
    expect(workspace.active?.label).toBe('Fever');
  });

  it('reads a workspace file with several pages', () => {
    const pages = files.parseFileContent({
      version: 1,
      pages: [protocol('Fever'), protocol('Cough')],
    });
    workspace.loadFromHealthData(pages);
    expect(workspace.pages.map((p) => p.label)).toEqual(['Fever', 'Cough']);
    expect(workspace.active?.label).toBe('Fever');
  });

  it('round-trips a single page through the downloaded protocol file', () => {
    workspace.loadFromHealthData([protocol('Fever'), protocol('Cough')]);
    let saved = '';
    // Download JSON saves the open page only.
    files.writeToFile(workspace.toHealthData(workspace.pages[1]), { save: (s: string) => (saved = s) }, 'x');
    const reopened = files.parseFileContent(JSON.parse(saved));
    expect(reopened.length).toBe(1);
    expect(reopened[0].text).toBe('Cough');
    expect(reopened[0].options?.[0].text).toBe('Child of Cough');
  });

  it('adds a page and closes pages but never the last one', () => {
    workspace.loadFromHealthData([protocol('Fever')]);
    const added = workspace.newPage();
    expect(workspace.pages.length).toBe(2);
    workspace.activeId = added.id;
    const next = workspace.closePage(added.id);
    expect(next?.label).toBe('Fever');
    expect(workspace.activeId).toBe(next!.id);
    expect(workspace.closePage(workspace.pages[0].id)).toBeUndefined();
    expect(workspace.pages.length).toBe(1);
  });

  it('stores and restores the draft', () => {
    workspace.loadFromHealthData([protocol('Fever'), protocol('Cough')]);
    workspace.activeId = workspace.pages[1].id;
    expect(workspace.saveDraft()).toBeTrue();
    workspace.pages = [];
    expect(workspace.hasDraft()).toBeTrue();
    expect(workspace.restoreDraft()).toBeTrue();
    expect(workspace.pages.length).toBe(2);
    expect(workspace.active?.label).toBe('Cough');
  });

  it('ignores a corrupt draft', () => {
    localStorage.setItem(WORKSPACE_DRAFT_KEY, '{not json');
    expect(workspace.hasDraft()).toBeFalse();
    expect(workspace.restoreDraft()).toBeFalse();
  });
});
