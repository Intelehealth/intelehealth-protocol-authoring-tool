import { Component, OnInit } from '@angular/core';
import { FileService } from '../services/file.service';
import { MindmapService } from '../services/mindmap.service';
import { Router } from '@angular/router';
import { WorkspaceService } from '../services/workspace.service';
import { AlertService } from '../services/alert.service';

@Component({
  selector: 'app-startuppage',
  templateUrl: './startuppage.component.html',
  styleUrls: ['./startuppage.component.css'],
})
export class StartuppageComponent implements OnInit {
  file?: any;
  constructor(
    private _fileService: FileService,
    private dataService: MindmapService,
    private _router: Router,
    private _workspaceService: WorkspaceService,
    private _alertService: AlertService
  ) {}

  ngOnInit(): void {}
  handleFileInput(event: Event) {
    const input = event.target as HTMLInputElement;
    this.file = input.files?.item(0);
    if (!this.file) return;
    this._fileService
      .readFile(this.file)
      .then(() => {
        // One page for a legacy single-protocol file, several for a workspace file.
        this._workspaceService.loadFromHealthData(this._fileService.getPages());
        this._router.navigateByUrl('jsmind', { state: { isNew: false } });
      })
      .catch(() =>
        this._alertService.showAlert(
          'This file could not be opened. Please choose a valid protocol JSON file.'
        )
      );
    input.value = ''; // allow choosing the same file again
  }
}
