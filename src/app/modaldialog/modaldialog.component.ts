import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
} from '@angular/core';
import { EventEmitter } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

interface Point {
  x: number;
  y: number;
}

interface Rect extends Point {
  w: number;
  h: number;
}

interface Layout {
  win: Rect;
  chip: Point;
}

const STORAGE_KEY = 'cpat.floatingDialog.layout';
const MIN_W = 420;
const MIN_H = 240;
const CHIP_W = 300;
/** How much of the title bar must stay reachable inside the viewport. */
const KEEP_VISIBLE = 80;

@Component({
  selector: 'app-modaldialog',
  templateUrl: './modaldialog.component.html',
  styleUrls: ['./modaldialog.component.css'],
})
export class ModaldialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() public title: string = '';
  /**
   * Window mode: the dialog gets a desktop-window look (title bar with
   * minimize / close), can be dragged and resized, and the
   * workspace behind it stays interactive.
   * The host must open the modal with windowClass 'floating-modal'.
   */
  @Input() public floating: boolean = false;

  /**
   * Fired when the window starts moving, resizing or (un)minimizing, so the
   * content can close popups that live outside the window (tooltips, native
   * select / datalist lists) instead of leaving them behind.
   */
  @Output() layoutChanging = new EventEmitter<void>();

  minimized = false;
  dragging = false;

  private win: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private chip?: Point;
  private resizeObserver?: ResizeObserver;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private resizeNotified = false;
  private dragStart?: {
    pointerX: number;
    pointerY: number;
    origin: Point;
    pointerId: number;
    header: HTMLElement;
  };

  constructor(public modal: NgbActiveModal, private host: ElementRef<HTMLElement>) {}

  ngOnInit(): void {}

  ngAfterViewInit(): void {
    if (!this.floating) return;
    const dialog = this.dialogEl;
    if (!dialog) return;

    this.win = this.initialRect();
    const saved = this.loadLayout();
    if (saved) {
      this.win = saved.win;
      this.chip = saved.chip;
    }
    this.apply();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onNativeResize());
      this.resizeObserver.observe(dialog);
    }
  }

  ngOnDestroy(): void {
    this.stopDrag();
    this.resizeObserver?.disconnect();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveLayout();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (!this.floating) return;
    this.win = this.clampRect(this.win);
    if (this.chip) this.chip = this.clampPoint(this.chip, CHIP_W);
    this.apply();
  }

  private get dialogEl(): HTMLElement | null {
    return this.host.nativeElement.closest('.modal-dialog');
  }

  /** Bottom edge of the top toolbar (the editor's .app-header), so the window never covers it. */
  private get topInset(): number {
    const nav = document.querySelector('.navbar.app-header');
    return nav ? Math.round(nav.getBoundingClientRect().bottom) : 0;
  }

  // ---- window controls -------------------------------------------------

  toggleMinimize(): void {
    this.stopDrag();
    this.layoutChanging.emit();
    this.minimized = !this.minimized;
    this.apply();
  }

  // ---- dragging --------------------------------------------------------

  onDragStart(event: PointerEvent): void {
    if (!this.floating || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    const header = event.currentTarget as HTMLElement;
    header.setPointerCapture(event.pointerId);
    this.dragStart = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      origin: this.minimized ? { ...this.chipPoint() } : { x: this.win.x, y: this.win.y },
      pointerId: event.pointerId,
      header,
    };
    this.dragging = true;
    this.layoutChanging.emit();
    header.addEventListener('pointermove', this.onDragMove);
    header.addEventListener('pointerup', this.onDragEnd);
    header.addEventListener('pointercancel', this.onDragEnd);
    event.preventDefault();
  }

  private onDragMove = (event: PointerEvent): void => {
    const s = this.dragStart;
    if (!s) return;
    const next = {
      x: s.origin.x + event.clientX - s.pointerX,
      y: s.origin.y + event.clientY - s.pointerY,
    };
    if (this.minimized) {
      this.chip = this.clampPoint(next, CHIP_W);
    } else {
      const c = this.clampPoint(next, this.win.w);
      this.win = { ...this.win, x: c.x, y: c.y };
    }
    this.apply();
  };

  private onDragEnd = (): void => {
    this.stopDrag();
    this.scheduleSave();
  };

  private stopDrag(): void {
    const s = this.dragStart;
    if (!s) return;
    s.header.removeEventListener('pointermove', this.onDragMove);
    s.header.removeEventListener('pointerup', this.onDragEnd);
    s.header.removeEventListener('pointercancel', this.onDragEnd);
    if (s.header.hasPointerCapture(s.pointerId)) {
      s.header.releasePointerCapture(s.pointerId);
    }
    this.dragStart = undefined;
    this.dragging = false;
  }

  // ---- layout ----------------------------------------------------------

  private onNativeResize(): void {
    // Only the user's own corner-drag resize counts, not our programmatic changes.
    if (this.minimized) return;
    const dialog = this.dialogEl;
    if (!dialog) return;
    const w = Math.round(dialog.offsetWidth);
    const h = Math.round(dialog.offsetHeight);
    if (w === this.win.w && h === this.win.h) return;
    if (!this.resizeNotified) {
      this.resizeNotified = true;
      this.layoutChanging.emit();
    }
    this.win = { ...this.win, w, h };
    this.scheduleSave();
  }

  private initialRect(): Rect {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const top = this.topInset;
    // Compact by default; the user can still drag the corner to enlarge it.
    const w = Math.min(760, vw - 32);
    const h = Math.min(Math.round(vh * 0.7), vh - top - 24);
    return this.clampRect({
      x: Math.round((vw - w) / 2),
      y: top + 12,
      w: Math.max(MIN_W, w),
      h: Math.max(MIN_H, h),
    });
  }

  private chipPoint(): Point {
    if (!this.chip) {
      this.chip = { x: 16, y: window.innerHeight - 60 };
    }
    return this.chip;
  }

  private clampPoint(p: Point, width: number): Point {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return {
      x: Math.round(Math.min(Math.max(p.x, KEEP_VISIBLE - width), vw - KEEP_VISIBLE)),
      y: Math.round(Math.min(Math.max(p.y, 0), vh - 40)),
    };
  }

  private clampRect(r: Rect): Rect {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(Math.max(r.w, MIN_W), Math.max(MIN_W, vw));
    const h = Math.min(Math.max(r.h, MIN_H), Math.max(MIN_H, vh));
    const p = this.clampPoint(r, w);
    return { x: p.x, y: p.y, w, h };
  }

  private apply(): void {
    const el = this.dialogEl;
    if (!el) return;
    el.classList.toggle('floating-minimized', this.minimized);
    const s = el.style;
    s.position = 'fixed';
    s.margin = '0';
    s.maxWidth = 'none';
    if (this.minimized) {
      const c = this.clampPoint(this.chipPoint(), CHIP_W);
      s.left = `${c.x}px`;
      s.top = `${c.y}px`;
      s.width = `${CHIP_W}px`;
      s.height = 'auto';
    } else {
      s.left = `${this.win.x}px`;
      s.top = `${this.win.y}px`;
      s.width = `${this.win.w}px`;
      s.height = `${this.win.h}px`;
    }
  }

  // ---- persistence (best effort: storage can be blocked) -----------------

  private loadLayout(): Layout | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw);
      const num = (n: unknown) => typeof n === 'number' && isFinite(n);
      if (![v?.win?.x, v?.win?.y, v?.win?.w, v?.win?.h].every(num)) return null;
      const chip = num(v?.chip?.x) && num(v?.chip?.y) ? { x: v.chip.x, y: v.chip.y } : undefined;
      return {
        win: this.clampRect(v.win),
        chip: chip ? this.clampPoint(chip, CHIP_W) : undefined,
      } as Layout;
    } catch {
      return null;
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.resizeNotified = false;
      this.saveLayout();
    }, 300);
  }

  private saveLayout(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ win: this.win, chip: this.chip }));
    } catch {
      /* storage unavailable: layout just isn't remembered */
    }
  }
}
