import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';

import { JsmindComponent } from './jsmind.component';
import { WorkspaceService, WORKSPACE_DRAFT_KEY } from '../services/workspace.service';
import { AlertService } from '../services/alert.service';

describe('JsmindComponent', () => {
  let component: JsmindComponent;
  let fixture: ComponentFixture<JsmindComponent>;

  // A map large enough to need scrolling in both directions.
  const bigProtocol = () => {
    let n = 0;
    const make = (depth: number, text: string): any => ({
      id: 'n' + n++,
      text,
      options:
        depth > 0
          ? Array.from({ length: 3 }, (_, i) => make(depth - 1, `${text}.${i} some question text`))
          : [],
    });
    return make(4, 'Root');
  };

  const settle = () => new Promise((r) => setTimeout(r, 50));

  beforeEach(async () => {
    localStorage.removeItem(WORKSPACE_DRAFT_KEY);
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, NgbModule],
      declarations: [JsmindComponent],
    }).compileComponents();

    TestBed.inject(WorkspaceService).loadFromHealthData([bigProtocol()]);
    fixture = TestBed.createComponent(JsmindComponent);
    component = fixture.componentInstance;
    component.isNew = false; // use the pages loaded above instead of the starter map
    // The layout checks need the component attached to the real document.
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    localStorage.removeItem(WORKSPACE_DRAFT_KEY);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows a single Download JSON button and hides the Field Guide button', () => {
    const host: HTMLElement = fixture.nativeElement;
    const labels = Array.from(host.querySelectorAll('nav button')).map((b) =>
      (b.textContent ?? '').trim()
    );
    expect(labels.filter((l) => l.includes('JSON'))).toEqual(['Download JSON']);
    expect(host.querySelector('#btnFieldGuide')).toBeNull();

    // Even with several pages the button stays the same.
    component.addPage();
    fixture.detectChanges();
    const again = Array.from(host.querySelectorAll('nav button')).map((b) =>
      (b.textContent ?? '').trim()
    );
    expect(again.filter((l) => l.includes('JSON'))).toEqual(['Download JSON']);
  });

  it('opens the Add popup as a floating window under the selected node and restores it instead of opening a second one', async () => {
    const mm = component.mindMap;
    mm.select_node(mm.get_root().id);
    component.addShow();
    fixture.detectChanges();
    await settle();

    const win = document.querySelector('ngb-modal-window') as HTMLElement;
    expect(win).toBeTruthy();
    expect(win.classList.contains('floating-modal')).toBeTrue();
    expect(document.querySelector('ngb-modal-backdrop')).toBeNull();
    expect(document.querySelectorAll('ngb-modal-window').length).toBe(1);

    component.addShow(); // already open: must not open another window
    fixture.detectChanges();
    expect(document.querySelectorAll('ngb-modal-window').length).toBe(1);

    // Saving adds the node under the node the popup was opened for, even if the selection moved.
    const before = Object.keys(mm.mind.nodes).length;
    const firstChild = mm.get_root().children[0];
    mm.select_node(firstChild.id);
    const popup: any = (component as any).floatingModal;
    popup.close({ id: 'added-1', topic: 'Added from popup' });
    await settle();
    expect(Object.keys(mm.mind.nodes).length).toBe(before + 1);
    expect(mm.get_node('added-1').parent.id).toBe(mm.get_root().id);
  });

  it('fills the window below the header, so the map panel is the only scroll area', () => {
    const host: HTMLElement = fixture.nativeElement;
    const header = host.querySelector('nav') as HTMLElement;
    const container = host.querySelector('#jsmind_container') as HTMLElement;
    const hostRect = host.getBoundingClientRect();

    expect(Math.round(hostRect.height)).toBe(window.innerHeight);
    expect(Math.round(container.getBoundingClientRect().top)).toBe(
      Math.round(header.getBoundingClientRect().bottom)
    );
    expect(Math.round(container.getBoundingClientRect().bottom)).toBe(Math.round(hostRect.bottom));
  });

  it('lets the map panel scroll to every node in both directions', () => {
    const panel = fixture.nativeElement.querySelector('.jsmind-inner') as HTMLElement;
    expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    expect(panel.scrollWidth).toBeGreaterThan(panel.clientWidth);

    const nodes = () =>
      Array.from(panel.querySelectorAll('jmnode')).map((n) => n.getBoundingClientRect());
    const box = panel.getBoundingClientRect();

    panel.scrollTo(0, 0);
    expect(Math.min(...nodes().map((r) => r.left))).toBeGreaterThanOrEqual(box.left);
    expect(Math.min(...nodes().map((r) => r.top))).toBeGreaterThanOrEqual(box.top);

    panel.scrollTo(panel.scrollWidth, panel.scrollHeight);
    expect(Math.max(...nodes().map((r) => r.right))).toBeLessThanOrEqual(box.right);
    expect(Math.max(...nodes().map((r) => r.bottom))).toBeLessThanOrEqual(box.bottom);
  });

  it('keeps the top-left of the map reachable when zoomed in', async () => {
    const panel = fixture.nativeElement.querySelector('.jsmind-inner') as HTMLElement;
    const view = component.mindMap.view;
    view.setZoom(2);
    await settle();

    panel.scrollTo(0, 0);
    const box = panel.getBoundingClientRect();
    const rects = Array.from(panel.querySelectorAll('jmnode')).map((n) => n.getBoundingClientRect());
    expect(Math.min(...rects.map((r) => r.left))).toBeGreaterThanOrEqual(box.left);
    expect(Math.min(...rects.map((r) => r.top))).toBeGreaterThanOrEqual(box.top);
  });
});

describe('JsmindComponent draft restore prompt', () => {
  const draft = () => ({
    version: 1,
    activeId: 'p1',
    pages: [{ id: 'p1', label: 'Saved', mind: { id: 'r', topic: 'Saved', children: [] } }],
  });

  let confirmSpy: jasmine.Spy;

  const open = async () => {
    const fixture = TestBed.createComponent(JsmindComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 50));
    const el: HTMLElement = fixture.nativeElement;
    return { fixture, el };
  };

  beforeEach(async () => {
    localStorage.setItem(WORKSPACE_DRAFT_KEY, JSON.stringify(draft()));
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, NgbModule],
      declarations: [JsmindComponent],
    }).compileComponents();
    confirmSpy = spyOn(TestBed.inject(AlertService), 'showConfirm');
  });

  afterEach(() => {
    document.querySelectorAll('app-jsmind').forEach((e) => e.remove());
    localStorage.removeItem(WORKSPACE_DRAFT_KEY);
  });

  it('discards the draft on "Start new" and does not ask again', async () => {
    confirmSpy.and.returnValue(Promise.resolve(false));
    const first = await open();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WORKSPACE_DRAFT_KEY)).toBeNull();
    first.el.remove();

    await open(); // e.g. Create New Mindmap again, or a reload
    expect(confirmSpy).toHaveBeenCalledTimes(1);
  });

  it('asks only once per page load even if the draft is kept', async () => {
    confirmSpy.and.returnValue(Promise.resolve(true));
    const first = await open();
    expect(first.fixture.componentInstance.workspace.active?.label).toBe('Saved');
    first.el.remove();

    await open();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
  });
});
