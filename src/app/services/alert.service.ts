import { Injectable } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AlertPopupComponent } from '../alert-popup/alert-popup.component';

@Injectable({
  providedIn: 'root'
})
export class AlertService {
  constructor(private modalService: NgbModal) {}

  showAlert(message: string, title: string = 'Alert'): Promise<void> {
    const modal = this.modalService.open(AlertPopupComponent, {
      centered: true,
      modalDialogClass: 'alert-modal-dialog',
      backdrop: 'static'
    });
    modal.componentInstance.message = message;
    modal.componentInstance.title = title;
    modal.componentInstance.type = 'alert';
    return modal.result.then(() => {}).catch(() => {});
  }

  showConfirm(
    message: string,
    title: string = 'Confirm',
    labels?: { confirm?: string; cancel?: string; icon?: string }
  ): Promise<boolean> {
    const modal = this.modalService.open(AlertPopupComponent, {
      centered: true,
      modalDialogClass: 'alert-modal-dialog',
      backdrop: 'static'
    });
    modal.componentInstance.message = message;
    modal.componentInstance.title = title;
    modal.componentInstance.type = 'confirm';
    if (labels?.confirm) modal.componentInstance.confirmLabel = labels.confirm;
    if (labels?.cancel) modal.componentInstance.cancelLabel = labels.cancel;
    if (labels?.icon !== undefined) modal.componentInstance.confirmIcon = labels.icon;
    return modal.result.then(() => true).catch(() => false);
  }
}
