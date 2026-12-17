import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { SessionResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { appIcons } from '../../../core/icons';
import type { SessionConflictChoice, SessionConflictDialogData } from './session-conflict-dialog';
import { SessionConflictPrompt } from '../services/session-conflict-prompt';

@Component({ template: '' })
class EmptyPage {}

function session(loggedSets: number, finishedAt: string | null = null): SessionResponse {
  return {
    id: '3b000000-0000-4000-8000-000000000001',
    version: 2,
    startedAt: '2026-11-28T17:00:00.000Z',
    timeZone: 'Europe/Warsaw',
    finishedAt,
    routineId: '7a1c2b3d-0000-4000-8000-000000000001',
    routineName: 'Push day',
    planName: null,
    planEntryId: null,
    exercises: [
      {
        id: '3b000000-0000-4000-8000-0000000000e1',
        exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
        exerciseName: 'Bench press',
        kind: 'ROUTINE',
        routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e1',
        targetWeight: 40,
        targetReps: 10,
        targetTimeSeconds: null,
        mark: 'KEEP',
        note: null,
        sets: [0, 1, 2].map((index) => ({
          id: `3b000000-0000-4000-8000-00000000005${index}`,
          weight: 40,
          reps: 10,
          timeSeconds: null,
          loggedAt: index < loggedSets ? `2026-11-28T17:0${index + 1}:00.000Z` : null,
        })),
      },
    ],
  };
}

describe('SessionConflictDialog', () => {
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

  // Asks through the prompt; resolves with the open dialog, its buttons' texts and the answer to come.
  async function ask(data: SessionConflictDialogData) {
    const fixture = TestBed.createComponent(EmptyPage);
    const answer = TestBed.inject(SessionConflictPrompt).ask(data);
    await fixture.whenStable();
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    const dialog = await documentLoader.getHarness(RadDialogHarness);
    const buttons = await dialog.getAllHarnesses(RadButtonHarness);
    const texts = await Promise.all(buttons.map((button) => button.getText()));
    const choose = async (text: string): Promise<SessionConflictChoice> => {
      await buttons[texts.indexOf(text)].click();
      return answer;
    };
    return { fixture, documentLoader, dialog, texts, choose };
  }

  it("shows both versions and keeps this device's or loads the other", async () => {
    const { dialog, texts, choose } = await ask({ kind: 'changedElsewhere', mine: session(2), other: session(1) });

    expect(await dialog.getRole()).toBe('alertdialog');
    expect(await dialog.getTitleText()).toBe('The session changed on another device');
    const text = await dialog.getText();
    expect(text).toContain('This device');
    expect(text).toContain('2 of 3 sets logged');
    expect(text).toContain('1 of 3 sets logged');
    expect(texts).toEqual(['Load the other', "Keep this device's"]);
    expect(await choose("Keep this device's")).toBe('keepMine');
  });

  it('offers a new session when the other device finished it', async () => {
    const { dialog, texts, choose } = await ask({
      kind: 'changedElsewhere',
      mine: session(2),
      other: session(1, '2026-11-28T18:00:00.000Z'),
    });

    expect(await dialog.getTitleText()).toBe('The session was finished on another device');
    expect(texts).toEqual(['Keep the finished one', 'Keep as a new session']);
    expect(await choose('Keep the finished one')).toBe('takeOther');
  });

  it('asks before discarding the sets of a session discarded elsewhere', async () => {
    const { dialog, texts, choose } = await ask({ kind: 'discardedElsewhere', mine: session(2), other: null });

    expect(await dialog.getText()).toContain('Discarded');
    expect(texts).toEqual(['Discard it here too', 'Keep as a new session']);
    expect(await choose('Keep as a new session')).toBe('keepMine');
  });

  it('offers to finish the other session in progress only when it has a logged set', async () => {
    const withSets = await ask({ kind: 'anotherInProgress', mine: session(1), other: session(2) });
    expect(withSets.texts).toEqual(['Discard this one', 'Discard the other', 'Finish the other']);
    expect(await withSets.choose('Finish the other')).toBe('finishOther');

    const empty = await ask({ kind: 'anotherInProgress', mine: session(1), other: session(0) });
    expect(empty.texts).toEqual(['Discard this one', 'Discard the other']);
    expect(await empty.choose('Discard the other')).toBe('keepMine');
  });

  it('stays open on Escape: it closes only with a choice', async () => {
    const { documentLoader, dialog } = await ask({ kind: 'discardedElsewhere', mine: session(2), other: null });

    await dialog.close();

    expect(await documentLoader.getAllHarnesses(RadDialogHarness)).toHaveLength(1);
  });
});
