import { Injectable, signal } from '@angular/core';

// This device's sidebar width. Not on the account: it depends on the screen.
const sidebarStorageKey = 'workouterr.sidebar';

// The shell's sidebar, shared by the shell (which draws it) and the button in each page's toolbar. In landscape it
// sits beside the page, full width or narrow (icons only, kept in `localStorage`, so a reload finds it); in portrait
// it is a panel that slides in over the page while `drawerOpen`.
@Injectable({ providedIn: 'root' })
export class SidebarState {
  private readonly narrowSidebar = signal(readNarrowSidebar());
  private readonly drawerOpened = signal(false);
  readonly narrow = this.narrowSidebar.asReadonly();
  readonly drawerOpen = this.drawerOpened.asReadonly();

  toggleWidth() {
    const narrow = !this.narrowSidebar();
    this.narrowSidebar.set(narrow);
    try {
      if (narrow) {
        localStorage.setItem(sidebarStorageKey, 'narrow');
      } else {
        localStorage.removeItem(sidebarStorageKey);
      }
    } catch {
      // Blocked storage: the width still applies, until the next load.
    }
  }

  openDrawer() {
    this.drawerOpened.set(true);
  }

  closeDrawer() {
    this.drawerOpened.set(false);
  }
}

function readNarrowSidebar(): boolean {
  try {
    return localStorage.getItem(sidebarStorageKey) === 'narrow';
  } catch {
    // Storage can be blocked (private mode, settings): the sidebar starts wide.
    return false;
  }
}
