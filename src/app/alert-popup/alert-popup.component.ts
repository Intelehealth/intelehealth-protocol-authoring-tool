import { Component, Input } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';

@Component({
  selector: 'app-alert-popup',
  templateUrl: './alert-popup.component.html',
  styleUrls: ['./alert-popup.component.css']
})
export class AlertPopupComponent {
  @Input() message: string = '';
  @Input() title: string = 'Alert';
  @Input() type: 'alert' | 'confirm' = 'alert';
  // Confirm buttons default to the delete wording used by the existing callers.
  @Input() confirmLabel: string = 'Yes, Delete';
  @Input() confirmIcon: string = 'bi-trash';
  @Input() cancelLabel: string = 'Cancel';

  constructor(public modal: NgbActiveModal) {}
}
