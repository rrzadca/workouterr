import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadTooltip } from '@rrzadca/radinf-ui/tooltip';
import { SidebarState } from './sidebar-state';

// The button in front of each page's title: in landscape it narrows the shell's sidebar to icons and widens it again;
// in portrait, where the sidebar is hidden, it is the menu button that slides the sidebar in.
@Component({
  imports: [RadButton, RadTooltip, TranslocoDirective],
  selector: 'app-sidebar-toggle',
  templateUrl: './sidebar-toggle.html',
})
export class SidebarToggle {
  protected readonly sidebar = inject(SidebarState);
}
