import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
import { PageLayout } from './page-layout';

@Component({
  imports: [PageLayout],
  template: `
    <app-page-layout [wrapsOnPhone]="wrapsOnPhone()" [scrolls]="scrolls()">
      <ng-container pageBar>
        <h1>Title</h1>
        @if (hasButton()) {
          <button>Add</button>
        }
      </ng-container>
      <p>Content</p>
    </app-page-layout>
  `,
})
class PageWithLayout {
  readonly wrapsOnPhone = signal(false);
  readonly scrolls = signal(true);
  readonly hasButton = signal(false);
}

describe('PageLayout', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRadIcons(appIcons)],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(PageWithLayout);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const [bar, box] = element.querySelector('app-page-layout')!.children;
    return { fixture, page: fixture.componentInstance, bar, box };
  }

  it('puts the sidebar’s button and the page’s title in the bar, and the rest in the box that scrolls', async () => {
    const { fixture, page, bar, box } = await render();

    expect([...bar.children].map(({ tagName }) => tagName)).toEqual(['APP-SIDEBAR-TOGGLE', 'H1']);
    expect([...box.children].map(({ tagName }) => tagName)).toEqual(['P']);
    expect(box.classList).toContain('overflow-y-auto');

    // What comes later, once the page has loaded, goes in the bar too.
    page.hasButton.set(true);
    await fixture.whenStable();
    expect(bar.lastElementChild?.tagName).toBe('BUTTON');
  });

  it('leaves the scrolling to a page whose parts scroll on their own', async () => {
    const { fixture, page, box } = await render();

    page.scrolls.set(false);
    await fixture.whenStable();

    expect(box.classList).not.toContain('overflow-y-auto');
    expect(box.classList).toContain('flex-col');
  });

  it('wraps the bar on a phone only for a page that asks', async () => {
    const { fixture, page, bar } = await render();
    expect(bar.classList).not.toContain('phone:flex-wrap');

    page.wrapsOnPhone.set(true);
    await fixture.whenStable();
    expect(bar.classList).toContain('phone:flex-wrap');
  });
});
