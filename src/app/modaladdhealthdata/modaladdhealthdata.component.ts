import { Component, OnInit, Input, ViewChild } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ModaldialogComponent } from '../modaldialog/modaldialog.component';
import { IMindMapData } from '../Interfaces/mindmap-interface';

@Component({
  selector: 'app-modaladdhealthdata',
  templateUrl: './modaladdhealthdata.component.html',
  styleUrls: ['./modaladdhealthdata.component.css'],
})
export class ModaladdhealthdataComponent implements OnInit {
  @Input() public ancestorPath: string[] = [];
  @Input() public siblingTopics: string[] = [];
  @Input() public parentLanguage: string = '';
  @ViewChild(ModaldialogComponent) private dialog?: ModaldialogComponent;
  constructor(public modal: NgbActiveModal) {}

  ngOnInit(): void {}
  /** Bring the popup back if it is minimized. */
  restore(): void {
    if (this.dialog?.minimized) this.dialog.toggleMinimize();
  }
  saveData(hdata: IMindMapData) {
    this.modal.close(hdata);
  }
}
