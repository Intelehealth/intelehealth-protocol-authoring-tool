import { Component, OnInit, Input, ViewChild } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ModaldialogComponent } from '../modaldialog/modaldialog.component';
import { IMindMapData } from '../Interfaces/mindmap-interface';

@Component({
  selector: 'app-modaledithealthdata',
  templateUrl: './modaledithealthdata.component.html',
  styleUrls: ['./modaledithealthdata.component.css'],
})
export class ModaledithealthdataComponent implements OnInit {
  @Input() public healthdata: IMindMapData = {
    topic: ''
  };
  @Input() public ancestorPath: string[] = [];
  @Input() public childTopics: string[] = [];
  @Input() public siblingTopics: string[] = [];
  @Input() public parentLanguage: string = '';
  @Input() public childLanguages: string[] = [];
  @ViewChild(ModaldialogComponent) private dialog?: ModaldialogComponent;
  constructor(public modal: NgbActiveModal) {}

  ngOnInit(): void {}
  /** Bring the popup back if it is minimized. */
  restore(): void {
    if (this.dialog?.minimized) this.dialog.toggleMinimize();
  }
  editData(hdata: IMindMapData) {
    this.modal.close(hdata);
  }
}
