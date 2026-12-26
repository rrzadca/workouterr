import { Component, input } from '@angular/core';
import { SidebarToggle } from '../sidebar-toggle/sidebar-toggle';

// The frame of every page in the shell (task 97): the top bar, with the sidebar's button in front of what the page puts in
// it, and under it the box that scrolls. The shell's footer stays below both. A page's template is this component, with the
// bar's title and buttons in `<ng-container pageBar>` and the page's content beside it. The box belongs to the page, so
// every page opens at its top.
@Component({
  host: { class: 'flex h-full flex-col' },
  imports: [SidebarToggle],
  selector: 'app-page-layout',
  templateUrl: './page-layout.html',
})
export class PageLayout {
  // For a bar with more than a phone's width has room for: there it wraps, onto as many rows as it needs.
  readonly wrapsOnPhone = input(false);
  // False for a page with parts that scroll on their own (History): the content is then a column of the box's height.
  readonly scrolls = input(true);
}
