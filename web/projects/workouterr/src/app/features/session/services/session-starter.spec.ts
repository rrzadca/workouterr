import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import type { ActivePlanResponse, SessionResponse, SessionStartResponse } from '@workouterr/api-client';
import { of } from 'rxjs';
import { ActivePlanService } from '../../plans/active-plan';
import { LiveSession } from './live-session';
import { startSession } from './session-changes';
import type { SessionInProgressChoice } from '../session-in-progress-dialog/session-in-progress-dialog';
import { SessionStarter } from './session-starter';

const pushDayId = '7a1c2b3d-0000-4000-8000-000000000001';
const pushDayStart: SessionStartResponse = {
  routineId: pushDayId,
  routineName: 'Push day',
  entries: [
    {
      routineEntryId: '7a1c2b3d-0000-4000-8000-0000000000e1',
      exerciseId: '1d0c7a52-0b8e-4a55-9b3e-5b1f8f0a1a01',
      exerciseName: 'Bench press',
      metrics: 'WEIGHT_REPS',
      sets: 3,
      restSeconds: 120,
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      previous: null,
    },
  ],
};
const planId = '5b2e8c4d-0000-4000-8000-000000000001';
const pushDayPlanEntryId = '5b2e8c4d-0000-4000-8000-0000000000e1';
const activePlan: ActivePlanResponse = {
  plan: {
    id: planId,
    name: 'Push / pull',
    description: null,
    entries: [{ id: pushDayPlanEntryId, routineId: pushDayId }],
    isActive: true,
    isArchived: false,
  },
  rotation: {
    planId,
    nextEntryId: pushDayPlanEntryId,
    choices: [{ routineId: pushDayId, planEntryId: pushDayPlanEntryId }],
    lastSession: null,
  },
};

describe('SessionStarter', () => {
  // The starter with a session in progress (or none) and the answer its question gets.
  function setUp({
    inProgress = false,
    answer,
    plan = null,
  }: { inProgress?: boolean; answer?: SessionInProgressChoice; plan?: ActivePlanResponse | null } = {}) {
    const session = inProgress
      ? startSession(pushDayStart, new Date().toISOString(), 'Europe/Warsaw', { planEntryId: null })
      : null;
    const liveSession = {
      session: signal<SessionResponse | null>(session),
      load: vi.fn().mockResolvedValue(undefined),
      discard: vi.fn().mockResolvedValue(true),
      begin: vi.fn().mockResolvedValue(true),
    };
    const dialog = { open: vi.fn(() => ({ closed: of(answer) })) };
    const router = { navigate: vi.fn().mockResolvedValue(true) };
    const activePlans = { fetch: vi.fn().mockResolvedValue(plan) };
    TestBed.configureTestingModule({
      providers: [
        SessionStarter,
        { provide: LiveSession, useValue: liveSession },
        { provide: RadDialog, useValue: dialog },
        { provide: Router, useValue: router },
        { provide: ActivePlanService, useValue: activePlans },
      ],
    });
    return { starter: TestBed.inject(SessionStarter), liveSession, dialog, router, activePlans };
  }

  it('starts the routine and opens its session, asking nothing without one in progress', async () => {
    const { starter, liveSession, dialog, router } = setUp();

    const starting = starter.start(pushDayId);
    expect(starter.starting()).toBe(pushDayId);
    await starting;

    expect(dialog.open).not.toHaveBeenCalled();
    expect(liveSession.begin).toHaveBeenCalledExactlyOnceWith(pushDayId, null);
    expect(router.navigate).toHaveBeenCalledWith(['/session']);
    expect(starter.starting()).toBeNull();
  });

  it('asks first with a session in progress, naming it; closed without an answer, nothing happens', async () => {
    const { starter, liveSession, dialog, router } = setUp({ inProgress: true });

    await starter.start(pushDayId);

    expect(dialog.open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: { routineName: 'Push day', logged: 0, total: 3 } }),
    );
    expect(liveSession.discard).not.toHaveBeenCalled();
    expect(liveSession.begin).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('goes back to the session in progress, starting nothing', async () => {
    const { starter, liveSession, router } = setUp({ inProgress: true, answer: 'resume' });

    await starter.start(pushDayId);

    expect(router.navigate).toHaveBeenCalledWith(['/session']);
    expect(liveSession.begin).not.toHaveBeenCalled();
  });

  it('discards the session in progress, then starts the routine', async () => {
    const { starter, liveSession } = setUp({ inProgress: true, answer: 'discard' });

    await starter.start(pushDayId);

    expect(liveSession.discard).toHaveBeenCalledBefore(liveSession.begin);
    expect(liveSession.begin).toHaveBeenCalled();
  });

  it('keeps a session changed on another device since, and says so', async () => {
    const { starter, liveSession, router } = setUp({ inProgress: true, answer: 'discard' });
    liveSession.discard.mockResolvedValue(false);

    await starter.start(pushDayId);

    expect(starter.inProgressNotice()).toBe('changedElsewhere');
    expect(liveSession.begin).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('says a session was started on another device meanwhile', async () => {
    const { starter, liveSession, router } = setUp();
    liveSession.begin.mockResolvedValue(false);

    await starter.start(pushDayId);

    expect(starter.inProgressNotice()).toBe('startedElsewhere');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('says why a start failed, and can start again', async () => {
    const { starter, liveSession } = setUp();
    liveSession.begin.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));

    await starter.start(pushDayId);
    expect(starter.startError()).toBe('serverError');

    await starter.start(pushDayId);
    expect(starter.startError()).toBeNull();
  });

  it("starts the plan's routine with the entry the rotation gives it, asked for at the start", async () => {
    const { starter, liveSession, activePlans } = setUp({ plan: activePlan });

    await starter.start(pushDayId);

    expect(activePlans.fetch).toHaveBeenCalledOnce();
    expect(liveSession.begin).toHaveBeenCalledExactlyOnceWith(pushDayId, pushDayPlanEntryId);
  });

  it('starts a routine outside the active plan with no plan entry', async () => {
    const { starter, liveSession } = setUp({ plan: activePlan });
    const otherRoutineId = '7a1c2b3d-0000-4000-8000-000000000002';

    await starter.start(otherRoutineId);

    expect(liveSession.begin).toHaveBeenCalledExactlyOnceWith(otherRoutineId, null);
  });

  it('starts nothing when the active plan cannot be asked for: the plan entry would be unknown', async () => {
    const { starter, liveSession, activePlans, router } = setUp();
    activePlans.fetch.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await starter.start(pushDayId);

    expect(starter.startError()).toBe('unreachable');
    expect(liveSession.begin).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(starter.starting()).toBeNull();
  });
});
