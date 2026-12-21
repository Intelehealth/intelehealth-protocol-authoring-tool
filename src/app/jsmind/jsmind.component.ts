import { Component, OnInit, AfterViewInit, OnDestroy, HostListener } from '@angular/core';
import { IHealthData } from '../Interfaces/ihealth-data';
import { IMindMapData } from '../Interfaces/mindmap-interface';
import { MindmapService } from '../services/mindmap.service';
import { Result, Ok, Err } from '@sniptt/monads';
import { NgbActiveModal, NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { ModaldialogComponent } from '../modaldialog/modaldialog.component';
import { ModaladdhealthdataComponent } from '../modaladdhealthdata/modaladdhealthdata.component';
import { ModaledithealthdataComponent } from '../modaledithealthdata/modaledithealthdata.component';
import { FieldGuideComponent } from '../field-guide/field-guide.component';
import { FileService } from '../services/file.service';
import { FhirService } from '../services/fhir.service';
import { AlertService } from '../services/alert.service';
import { Router } from '@angular/router';import { take } from 'rxjs/operators';
import { WorkspaceService } from '../services/workspace.service';
import { WorkspacePage } from '../Interfaces/workspace';
declare var jsMind: any;
const options = {
  container: 'jsmind_container',
  editable: true,
  mode: 'full',
  format: 'node_tree',
  support_html: true, // Does it support HTML elements in the node?
  view: {
    engine: 'canvas', // engine for drawing lines between nodes in the mindmap
    hmargin: 100, // Minimum horizontal distance of the mindmap from the outer frame of the container
    vmargin: 50, // Minimum vertical distance of the mindmap from the outer frame of the container
    line_width: 1, // thickness of the mindmap line
    line_color: '#555', // Thought mindmap line color
    draggable: true, // Drag the mind map with your mouse, when it's larger that the container
    hide_scrollbars_when_draggable: false, // Hide container scrollbars, when mind map is larger than container and draggable option is true.
  },
  layout: {
    hspace: 100, // horizontal spacing between nodes
    vspace: 25, // vertical spacing between nodes
    pspace: 10, // Horizontal spacing between node and connection line (to place node expander)
  },
  shortcut: {
    enable: true, // whether to enable shortcut
    handles: {
      enable_mousedown_handle: true,
      enable_click_handle: true,
      enable_dblclick_handle: true,
      enable_mousewheel_handle: true,
    },
    mapping: {
      // shortcut key mapping
      addchild: 45, // <Insert>
      addbrother: 13, // <Enter>
      editnode: 113, // <F2>
      delnode: 46, // <Delete>
      left: 37, // <Left>
      up: 38, // <Up>
      right: 39, // <Right>
      down: 40, // <Down>
    },
  },
};
@Component({
  selector: 'app-jsmind',
  templateUrl: './jsmind.component.html',
  styleUrls: ['./jsmind.component.css'],
})
export class JsmindComponent implements OnInit, AfterViewInit, OnDestroy {
  isNew: boolean = true;
  file?: any;
  mindMap: any;
  /** The open floating Add / Edit node popup, if any (only one at a time). */
  private floatingModal?: NgbModalRef;
  /** The Field Guide toolbar button is hidden for now; set to true to show it again. */
  showFieldGuide = false;
  title = 'Mindmap-SPA';
  isShown: boolean = false;
  clipboard: IMindMapData | null = null;
  private ready: Promise<void> = Promise.resolve();
  private autosaveTimer?: ReturnType<typeof setTimeout>;
  private draftWarningShown = false;
  private draftDirty = false;
  private mapShown = false;
  @HostListener('window:beforeunload', ['$event']) unloadHandler(event: Event) {
    this.flushAutosave();
    event.returnValue = false; // triggers the browser's native "leave page?" dialog
  }
  constructor(
    private dataService: MindmapService,
    private _modalService: NgbModal,
    private _fileService: FileService,
    private _fhirService: FhirService,
    private _alertService: AlertService,
    private _router: Router,
    public workspace: WorkspaceService
  ) {
    let show = this._router.getCurrentNavigation()?.extras.state;
    if (show) {
      this.isNew = show.isNew;
    }
  }

  ngOnInit() {
    this.mindMap = new jsMind(options);
    // Auto-save the workspace draft whenever the map is edited.
    this.mindMap.add_event_listener((type: number) => {
      if (type === jsMind.event_type.edit) this.scheduleAutosave();
      if (type === jsMind.event_type.resize) this.syncZoomOrigin();
    });
    // Pages are set up before the first render; only the jsMind canvas needs the view.
    this.ready = this.initWorkspace();
  }
  ngAfterViewInit() {
    this.ready.then(() => this.showActivePage());
  }
  ngOnDestroy() {
    this.flushAutosave();
  }

  /** Decides which pages the editor starts with: opened file, restored draft or a new map. */
  private async initWorkspace(): Promise<void> {
    if (!this.isNew && this.workspace.hasPages) {
      return; // StartuppageComponent already loaded the opened file
    }
    // Ask at most once per page load, and only while a draft is still stored.
    if (!this.workspace.draftPromptHandled && this.workspace.hasDraft()) {
      this.workspace.draftPromptHandled = true;
      const restore = await this._alertService.showConfirm(
        'An unsaved workspace from your last session was found. Restore it, or start new? Starting new discards the saved draft.',
        'Restore Workspace',
        { confirm: 'Restore', cancel: 'Start new', icon: 'bi-arrow-counterclockwise' }
      );
      if (restore && this.workspace.restoreDraft()) {
        return;
      }
      // "Start new": the old draft is gone, so the prompt does not come back.
      this.workspace.clearDraft();
    }
    let root: IMindMapData = { topic: '' };
    this.dataService.$data.pipe(take(1)).subscribe((d) => (root = d));
    this.workspace.loadSingle(JSON.parse(JSON.stringify(root)));
  }

  /**
   * jsMind zooms with CSS transform: scale(), which by default grows around the
   * centre of the map. Zoomed in, the top and left halves then spill into
   * negative scroll space and can never be scrolled to. Growing from the
   * top-left corner instead keeps every node inside the scrollable area.
   * Zoomed out, the default centre origin is kept, since it leaves less blank space.
   */
  private syncZoomOrigin() {
    const view = this.mindMap?.view;
    if (!view?.e_panel) return;
    const origin = view.actualZoom > 1 ? '0 0' : '';
    for (const child of Array.from(view.e_panel.children) as HTMLElement[]) {
      child.style.transformOrigin = origin;
    }
  }

  private showActivePage() {
    const page = this.workspace.active;
    if (!page) return;
    this.mindMap.show(this.workspace.toMindPayload(page));
    this.mapShown = true;
    this.mindMap.view.setZoom(page.zoom ?? 1);
  }

  // ---------- tabs (pages) ----------

  /** Tab actions are blocked while a floating node popup is open, so edits can't land in the wrong page. */
  private blockedByEditPopup(): boolean {
    if (this.floatingModal) {
      this._alertService.showAlert(
        'Please save or close the node popup (Add / Edit) before switching pages.'
      );
      return true;
    }
    return false;
  }

  selectPage(page: WorkspacePage) {
    if (page.id === this.workspace.activeId || this.blockedByEditPopup()) return;
    this.workspace.snapshotActive(this.mindMap);
    this.workspace.activeId = page.id;
    this.showActivePage();
    this.scheduleAutosave();
  }

  addPage() {
    if (this.blockedByEditPopup()) return;
    this.workspace.snapshotActive(this.mindMap);
    const page = this.workspace.newPage();
    this.workspace.activeId = page.id;
    this.showActivePage();
    this.scheduleAutosave();
  }

  async closePage(page: WorkspacePage, event: Event) {
    event.stopPropagation();
    if (this.workspace.pages.length <= 1 || this.blockedByEditPopup()) return;
    const confirmed = await this._alertService.showConfirm(
      `Close page "${page.label}"? Changes to this page that were not downloaded will be lost.`,
      'Close Page',
      { confirm: 'Close page', icon: 'bi-x-lg' }
    );
    if (!confirmed) return;
    this.workspace.snapshotActive(this.mindMap);
    const next = this.workspace.closePage(page.id);
    if (next) this.showActivePage();
    this.scheduleAutosave();
  }

  trackPage(_: number, page: WorkspacePage) {
    return page.id;
  }

  /**
   * Same upload as the landing page, but the file's protocol(s) are added as new
   * protocol tabs; the pages and progress already in the workspace are kept.
   */
  async uploadIntoNewPage(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = ''; // allow choosing the same file again
    if (!file || this.blockedByEditPopup()) return;
    try {
      await this._fileService.readFile(file);
      this.workspace.snapshotActive(this.mindMap);
      const first = this.workspace.appendFromHealthData(
        this._fileService.getPages()
      );
      if (first) {
        this.workspace.activeId = first.id;
        this.showActivePage();
        this.scheduleAutosave();
      }
    } catch (e) {
      this._alertService.showAlert(
        'This file could not be opened. Please choose a valid protocol JSON file.'
      );
    }
  }

  // ---------- draft autosave ----------

  private scheduleAutosave() {
    this.draftDirty = true;
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => this.flushAutosave(), 800);
  }

  /** Writes the draft now, but only if something changed since the last write. */
  private flushAutosave() {
    clearTimeout(this.autosaveTimer);
    if (!this.draftDirty || !this.mapShown || !this.workspace.hasPages) return;
    this.draftDirty = false;
    this.workspace.snapshotActive(this.mindMap);
    if (!this.workspace.saveDraft() && !this.draftWarningShown) {
      this.draftWarningShown = true;
      this._alertService.showAlert(
        'Your changes could not be auto-saved in this browser. Please use Download JSON to save your work.'
      );
    }
  }
  saveData(hdata: IHealthData) {
    let mmData = this.dataService.getMindMapData(hdata);
    let isAdd = this.addNode(mmData);
    if (isAdd.isErr()) {
      this._alertService.showAlert(isAdd.unwrapErr());
    } else {
      hdata = { text: '' };
      this.isShown = false;
    }
  }
  private ancestorPath(node: any): string[] {
    const path: string[] = [];
    for (let n = node?.parent; n; n = n.parent) {
      path.unshift(n.topic);
    }
    return path;
  }

  private childTopics(node: any): string[] {
    return (node?.children ?? []).map((c: any) => c.topic);
  }

  private parentLanguage(node: any): string {
    return node?.parent?.data?.language ?? '';
  }

  private childLanguages(node: any): string[] {
    return (node?.children ?? [])
      .map((c: any) => c.data?.language)
      .filter((v: any) => !!v);
  }

  private siblingTopics(node: any): string[] {
    return (node?.parent?.children ?? [])
      .filter((c: any) => c.id !== node.id)
      .map((c: any) => c.topic);
  }

  addShow() {
    let selectedNode = this.mindMap.get_selected_node();
    if (!selectedNode) {
      this._alertService.showAlert('Please Select Node');
      return;
    }

    if (selectedNode.data?.having_nested_question === false) {
      this._alertService.showAlert('Cannot add a nested question: the parent node has "Having Nested Question" set to false.');
      return;
    }

    // Only one floating node popup (add or edit) at a time: bring the existing one back.
    if (this.floatingModal) {
      this.floatingModal.componentInstance.restore();
      return;
    }

    // Floating popup: no backdrop so the mind map stays usable, and no
    // Esc-to-close so a stray key press can't discard unsaved input.
    let modal = this._modalService.open(ModaladdhealthdataComponent, {
      backdrop: false,
      keyboard: false,
      size: 'xl',
      windowClass: 'floating-modal',
    });
    this.floatingModal = modal;
    const clearFloatingModal = () => (this.floatingModal = undefined);
    modal.result.then(clearFloatingModal, clearFloatingModal);

    modal.componentInstance.ancestorPath = [
      ...this.ancestorPath(selectedNode),
      selectedNode.topic,
    ];
    modal.componentInstance.siblingTopics = this.childTopics(selectedNode);
    modal.componentInstance.parentLanguage = selectedNode.data?.language ?? '';
    modal.result.then((res: IMindMapData) => {
      this.floatingModal = undefined;
      if (res) {
        // The user may have selected another node (or removed this one)
        // while the popup was open, so always add under the node it was opened for.
        if (!this.mindMap.get_node(selectedNode.id)) {
          this._alertService.showAlert('The parent node no longer exists, so the new node was not added.');
          return;
        }
        let isAdd = this.addNode(res, selectedNode);
        if (isAdd.isErr()) {
          this._alertService.showAlert(isAdd.unwrapErr());
        }
      }
    }, () => {});
  }
  editNodeData() {
    let selectedNode = this.mindMap.get_selected_node();
    console.log(selectedNode);
    if (!selectedNode) {
      this._alertService.showAlert('Please Select Node');
      return;
    }

    // Only one floating node popup (add or edit) at a time: bring the existing one back.
    if (this.floatingModal) {
      this.floatingModal.componentInstance.restore();
      return;
    }

    const originalHavingNestedQuestion = selectedNode.data?.having_nested_question;

    // Floating popup: no backdrop so the mind map stays usable, and no
    // Esc-to-close so a stray key press can't discard unsaved edits.
    let modal = this._modalService.open(ModaledithealthdataComponent, {
      backdrop: false,
      keyboard: false,
      size: 'xl',
      windowClass: 'floating-modal',
    });
    this.floatingModal = modal;
    const clearFloatingModal = () => (this.floatingModal = undefined);
    modal.result.then(clearFloatingModal, clearFloatingModal);

    const strippedTopic = selectedNode.topic.replace(/<[^>]*>/g, '').trim();
    const nodeIndex = selectedNode.data?.index;
    const plainTopic = (nodeIndex !== undefined && nodeIndex !== null)
      ? (strippedTopic.startsWith(`${nodeIndex} `) ? strippedTopic.slice(`${nodeIndex} `.length) : strippedTopic)
      : strippedTopic;
    modal.componentInstance.healthdata = {...selectedNode.data, topic: plainTopic};
    modal.componentInstance.ancestorPath = this.ancestorPath(selectedNode);
    modal.componentInstance.childTopics = this.childTopics(selectedNode);
    modal.componentInstance.siblingTopics = this.siblingTopics(selectedNode);
    modal.componentInstance.parentLanguage = this.parentLanguage(selectedNode);
    modal.componentInstance.childLanguages = this.childLanguages(selectedNode);
    modal.result.then(async (res: IMindMapData) => {
      this.floatingModal = undefined;
      if (res) {
        // The user may have selected another node (or removed this one)
        // while the popup was open, so always save to the node it was opened for.
        if (!this.mindMap.get_node(selectedNode.id)) {
          this._alertService.showAlert('The node being edited no longer exists, so the changes were not saved.');
          return;
        }
        if (
          originalHavingNestedQuestion !== false &&
          res.having_nested_question === false &&
          selectedNode.children && selectedNode.children.length > 0
        ) {
          const confirmed = await this._alertService.showConfirm(
            'This node has child questions. Setting "Having Nested Question" to false will remove all child nodes. Do you want to proceed?',
            'Remove Child Nodes'
          );
          if (!confirmed) {
            res.having_nested_question = originalHavingNestedQuestion;
          } else {
            const childrenToRemove = [...selectedNode.children];
            for (const child of childrenToRemove) {
              this.mindMap.remove_node(child);
            }
          }
        }
        let isEdit = this.editNode(res, selectedNode);
        if (isEdit.isErr()) {
          this._alertService.showAlert(isEdit.unwrapErr());
        }
      }
    });
  }
  getDisplayTopic(mmData: IMindMapData): string {
    return (mmData.index !== undefined && mmData.index !== null)
      ? `<span class="node-index-badge">${mmData.index}</span> ${mmData.topic}`
      : mmData.topic;
  }
  addNode(mmData: IMindMapData, node?: any): Result<string, string> {
    let selectedNode = node ?? this.mindMap.get_selected_node();
    if (!selectedNode) return Err('Please Select Node');
    this.mindMap.add_node(selectedNode, mmData.id, this.getDisplayTopic(mmData), this.getMindmapAdditionalData(mmData));
    return Ok('Node Added');
  }
  editNode(mmData: IMindMapData, node?: any): Result<string, string> {
    let selectedNode = node ?? this.mindMap.get_selected_node();
    if (!selectedNode) return Err('Please Select Node');
    this.mindMap.update_node(selectedNode.id, this.getDisplayTopic(mmData));
    selectedNode.data = this.getMindmapAdditionalData(mmData);
    return Ok('Node Edited');
  }

  async deleteNode() {
    let selectedNode = this.mindMap.get_selected_node();
    if (!selectedNode) {
      this._alertService.showAlert('Please Select Node to delete');
      return;
    }
    if (selectedNode.isroot) {
      this._alertService.showAlert('Parent Node cannot be deleted');
      return;
    }
    let answer = await this._alertService.showConfirm(
      'Are you sure you want to delete node?',
      'Confirm Delete'
    );
    if (answer) {
      this.mindMap.remove_node(selectedNode);
    }
  }
  /** Downloads the active page only, as a single-protocol JSON file. */
  getJsonData() {
    this.workspace.snapshotActive(this.mindMap);
    const page = this.workspace.active;
    if (!page) return;
    this._fileService.writeToFile(
      this.workspace.toHealthData(page),
      jsMind.util.file,
      page.label
    );
    // With several pages the draft still holds the others, so keep it.
    if (this.workspace.pages.length <= 1) this.workspace.clearDraft();
  }
  /** FHIR is generated for the active page only. */
  getFhirData() {
    this.workspace.snapshotActive(this.mindMap);
    const page = this.workspace.active;
    if (!page) return;
    var protocol_data = this._fileService.getFileData(this.workspace.toHealthData(page));
    this._fhirService.writeToFile(protocol_data, jsMind.util.file, page.label);
  }
  handleFileInput(event: Event) {
    this.file = (event.target as HTMLInputElement).files?.item(0);
    this.readFile(this.file);
  }
  async readFile(file: File) {
    await this._fileService.readFile(file);
    this.workspace.loadFromHealthData(this._fileService.getPages());
    this.showActivePage();
  }
  zoomin() {
    this.mindMap.view.zoomIn();
  }
  zoomout() {
    this.mindMap.view.zoomOut();
  }
  expandNode() {
    this.mindMap.expand_all();
  }
  collapseNode() {
    this.mindMap.collapse_all();
  }

  openFieldGuide() {
    this._modalService.open(FieldGuideComponent, {
      size: 'xl',
      scrollable: true,
    });
  }

  async copyNode() {
    const selectedNode = this.mindMap.get_selected_node();
    if (!selectedNode) {
      await this._alertService.showAlert('Please select a node to copy');
      return;
    }
    this.clipboard = this.cloneSubtree(selectedNode);
    this._alertService.showAlert(
      'Node copied! Select a parent node (on this page or another page tab) and click Paste.'
    );
  }

  private cloneSubtree(node: any): IMindMapData {
    const strippedTopic = node.topic.replace(/<[^>]*>/g, '').trim();
    const nodeIndex = node.data?.index;
    const plainTopic = (nodeIndex !== undefined && nodeIndex !== null)
      ? (strippedTopic.startsWith(`${nodeIndex} `) ? strippedTopic.slice(`${nodeIndex} `.length) : strippedTopic)
      : strippedTopic;
    return {
      ...node.data,
      topic: plainTopic,
      children: (node.children || []).map((child: any) => this.cloneSubtree(child))
    };
  }

  async pasteNode() {
    if (!this.clipboard) {
      await this._alertService.showAlert('Nothing to paste. Copy a node first.');
      return;
    }
    const selectedNode = this.mindMap.get_selected_node();
    if (!selectedNode) {
      await this._alertService.showAlert('Please select a node to paste under');
      return;
    }
    if (selectedNode.data?.having_nested_question === false) {
      await this._alertService.showAlert('Cannot paste a nested question: the selected node has "Having Nested Question" set to false.');
      return;
    }
    this.pasteSubtree(this.clipboard, selectedNode);
  }

  private pasteSubtree(data: IMindMapData, parentNode: any) {
    const newId = Math.random().toString();
    this.mindMap.add_node(parentNode, newId, this.getDisplayTopic(data), this.getMindmapAdditionalData(data));
    const newNode = this.mindMap.get_node(newId);
    if (data.children && data.children.length > 0) {
      for (const child of data.children) {
        this.pasteSubtree(child, newNode);
      }
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent) {
    const tag = (event.target as HTMLElement).tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (event.ctrlKey && event.key === 'c') { event.preventDefault(); this.copyNode(); }
    if (event.ctrlKey && event.key === 'v') { event.preventDefault(); this.pasteNode(); }
  }

  getMindmapAdditionalData(mmData:IMindMapData){
    let node_data: any = {...mmData};
    delete node_data.id;
    delete node_data.topic;
    return node_data;
  }
}
