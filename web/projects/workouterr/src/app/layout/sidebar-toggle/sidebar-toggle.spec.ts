import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { RadTooltipHarness } from '@rrzadca/radinf-ui/tooltip/testing';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../shared/icons';
import { SidebarToggle } from './sidebar-toggle';
import { SidebarState } from './sidebar-state';

describe('SidebarToggle', () => {
  beforeEach(() => {
    localStorage.clear();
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

  let tooltipText: () => Promise<string | undefined>;

  // Both buttons are rendered (the orientation shows one through CSS, which jsdom doesn't apply). Returns the
  // landscape one, the first.
  async function render() {
    const fixture = TestBed.createComponent(SidebarToggle);
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    // The tooltip repeats the button's label, so it adds no description to read: show it and read its panel.
    tooltipText = async () => {
      const tooltip = await loader.getHarness(RadTooltipHarness);
      await tooltip.show();
      const text = document.querySelector('rad-tooltip-panel')?.textContent?.trim();
      await tooltip.hide();
      return text;
    };
    return {
      toggle: await loader.getHarness(RadButtonHarness),
      menu: await loader.getHarness(RadButtonHarness.with({ ariaLabel: 'Open menu' })),
    };
  }

  it('narrows the sidebar and widens it again, keeping the choice on this device', async () => {
    const { toggle } = await render();
    expect(await toggle.getAriaLabel()).toBe('Narrow sidebar');
    expect(await toggle.getIcon()).toBe('panel-left-close');
    expect(await tooltipText()).toBe('Narrow sidebar');

    await toggle.click();

    expect(TestBed.inject(SidebarState).narrow()).toBe(true);
    expect(await toggle.getAriaLabel()).toBe('Widen sidebar');
    expect(await toggle.getIcon()).toBe('panel-left-open');
    expect(await tooltipText()).toBe('Widen sidebar');
    expect(localStorage.getItem('workouterr.sidebar')).toBe('narrow');

    await toggle.click();

    expect(TestBed.inject(SidebarState).narrow()).toBe(false);
    expect(localStorage.getItem('workouterr.sidebar')).toBeNull();
  });

  it('starts narrow when this device kept the narrow sidebar', async () => {
    localStorage.setItem('workouterr.sidebar', 'narrow');

    const { toggle } = await render();

    expect(TestBed.inject(SidebarState).narrow()).toBe(true);
    expect(await toggle.getAriaLabel()).toBe('Widen sidebar');
  });

  it('opens the sidebar panel with the menu button, in portrait', async () => {
    const { menu } = await render();
    expect(await menu.getIcon()).toBe('menu');

    await menu.click();

    expect(TestBed.inject(SidebarState).drawerOpen()).toBe(true);
  });
});
