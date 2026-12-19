import { HttpStatusCode, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import {
  GetPlanRotationResponse,
  ListPlansResponse,
  ListRoutinesResponse,
  type PlanResponse,
  type RoutineResponse,
} from '@workouterr/api-client';
import { isStatus, requestErrorKind } from '../../core/api/request-error';
import { LanguageService } from '../../core/i18n/language';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { formatDaysAgo } from '../../core/utils/format';
import { ActivePlanService } from './active-plan';
import { PlanEditorDialog, type PlanEditorDialogData } from './plan-editor-dialog/plan-editor-dialog';
import { rotationSteps } from './rotation-chips/rotation-chips';

type PlanView = 'active' | 'archived';

// The training plans (project scope, Training plans; docs/design/screens/PlansScreen.jsx): the list beside the chosen
// plan's rotation, with the routine it would suggest next and the last session done with it, and the button that makes
// it the active plan (or clears it). "Edit" and "New plan" open the editor in a dialog. The page loads every routine,
// archived ones included, so each entry has a name.
@Component({
  imports: [
    SidebarToggle,
    RadBadge,
    RadButton,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadIcon,
    RadSpinner,
    TranslocoDirective,
  ],
  selector: 'app-plans',
  templateUrl: './plans.html',
})
export class Plans {
  private readonly dialog = inject(RadDialog);
  private readonly toast = inject(RadToast);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly activePlans = inject(ActivePlanService);

  protected readonly views: readonly PlanView[] = ['active', 'archived'];

  protected readonly view = signal<PlanView>('active');
  // The plan picked in the list; until then (or once it leaves the list) the active plan, else the first.
  private readonly pickedId = signal<string | null>(null);
  // Setting or clearing the active plan, while its request is on its way, and the key of its failure.
  protected readonly activePlanChanging = signal(false);
  protected readonly activePlanChangeError = signal<string | null>(null);

  protected readonly plans = httpResource(
    () => ({ url: '/api/plans', params: { archived: this.view() === 'archived' } }),
    { parse: ListPlansResponse.parse },
  );
  private readonly activeRoutines = httpResource(() => ({ url: '/api/routines', params: { archived: false } }), {
    parse: ListRoutinesResponse.parse,
  });
  private readonly archivedRoutines = httpResource(() => ({ url: '/api/routines', params: { archived: true } }), {
    parse: ListRoutinesResponse.parse,
  });
  // Every routine by ID, once both lists have arrived.
  private readonly routines = computed(() => {
    if (!this.activeRoutines.hasValue() || !this.archivedRoutines.hasValue()) {
      return null;
    }
    return new Map<string, RoutineResponse>(
      [...this.activeRoutines.value(), ...this.archivedRoutines.value()].map((routine) => [routine.id, routine]),
    );
  });
  protected readonly selected = computed(() => {
    const plans = this.plans.hasValue() ? this.plans.value() : [];
    return (
      plans.find((plan) => plan.id === this.pickedId()) ?? plans.find((plan) => plan.isActive) ?? plans.at(0) ?? null
    );
  });
  // Only the ID: the list's plans are replaced on every change (setting the active one too), which mustn't ask for the
  // rotation again.
  private readonly selectedId = computed(() => this.selected()?.id ?? null);
  protected readonly rotation = httpResource(
    () => {
      const id = this.selectedId();
      return id ? `/api/plans/${id}/rotation` : undefined;
    },
    { parse: GetPlanRotationResponse.parse },
  );
  // Whether a plan is active, for the hint under the list (the archive view can't tell).
  protected readonly hasActivePlan = computed(
    () => this.activePlans.activePlan.hasValue() && !!this.activePlans.activePlan.value(),
  );
  protected readonly loaded = computed(() => this.plans.hasValue() && this.routines() !== null);
  protected readonly failed = computed(
    () => !!(this.plans.error() || this.activeRoutines.error() || this.archivedRoutines.error()),
  );
  // The chosen plan's rotation as tiles, the next one marked; and the last session done with it.
  protected readonly rotationView = computed(() => {
    const plan = this.selected();
    if (!plan || !this.rotation.hasValue() || this.rotation.value().planId !== plan.id) {
      return null;
    }
    const rotation = this.rotation.value();
    const last = rotation.lastSession;
    return {
      steps: rotationSteps(plan.entries, (routineId) => this.routineName(routineId)),
      nextEntryId: rotation.nextEntryId,
      last: last
        ? {
            routineName: last.routineName,
            date: new Intl.DateTimeFormat(this.languages.language(), {
              dateStyle: 'medium',
              timeZone: last.timeZone,
            }).format(new Date(last.startedAt)),
            ago: formatDaysAgo(last.startedAt, last.timeZone, new Date(), this.languages.language()),
          }
        : null,
    };
  });

  // The radio group's value is untyped; only the two views are offered.
  protected showView(view: unknown) {
    if (view === 'active' || view === 'archived') {
      this.view.set(view);
      this.pickedId.set(null);
    }
  }

  protected pick(plan: PlanResponse) {
    this.pickedId.set(plan.id);
    this.activePlanChangeError.set(null);
  }

  protected retry() {
    for (const resource of [this.plans, this.activeRoutines, this.archivedRoutines]) {
      if (resource.error()) {
        resource.reload();
      }
    }
  }

  protected routineName(routineId: string): string {
    return this.routines()?.get(routineId)?.name ?? this.transloco.translate('plans.unknownRoutine');
  }

  // "Push → Pull → Legs" under a plan's name in the list.
  protected sequence(plan: PlanResponse) {
    return plan.entries.map((entry) => this.routineName(entry.routineId)).join(' → ');
  }

  // Makes the plan the active one, or with null clears the active plan; the list follows (one active at a time).
  protected async setActive(plan: PlanResponse | null) {
    this.activePlanChanging.set(true);
    this.activePlanChangeError.set(null);
    try {
      await this.activePlans.setActive(plan?.id ?? null);
      this.plans.update((plans) =>
        (plans ?? []).map((candidate) => ({ ...candidate, isActive: candidate.id === plan?.id })),
      );
      this.toast.show(this.transloco.translate(plan ? 'plans.activated' : 'plans.cleared'), {
        variant: plan ? 'success' : 'neutral',
      });
    } catch (error) {
      if (isStatus(error, HttpStatusCode.Conflict)) {
        // The plan was archived, or another plan was made active at the same moment (another device): the list and the
        // active plan load again, to show which.
        this.activePlanChangeError.set('plans.activePlanConflict');
        this.plans.reload();
        this.activePlans.reload();
      } else {
        const kind = requestErrorKind(error);
        this.activePlanChangeError.set(kind ? `plans.${kind}` : null);
      }
    } finally {
      this.activePlanChanging.set(false);
    }
  }

  // The editor for the given plan, or for a new one when it is null.
  protected openEditor(plan: PlanResponse | null) {
    const routines = this.routines();
    if (!routines) {
      return;
    }
    this.dialog
      .open<PlanResponse, PlanEditorDialogData>(PlanEditorDialog, { data: { plan, routines }, size: 'lg' })
      .closed.subscribe((changed) => {
        if (changed) {
          this.onChanged(changed);
        }
      });
  }

  // The API's answer to a save, archive or restore. It stays in the list (by name, like the API's order) while it
  // belongs to this view, and is shown; archived from the active list, or restored from the archive, it leaves. The
  // active plan reloads, since an edit or archive can change it.
  private onChanged(changed: PlanResponse) {
    const belongsHere = changed.isArchived === (this.view() === 'archived');
    this.plans.update((plans) => {
      const others = (plans ?? []).filter((plan) => plan.id !== changed.id);
      return belongsHere ? [...others, changed].sort(byName) : others;
    });
    if (belongsHere) {
      this.pickedId.set(changed.id);
    }
    // Same plan, new entries: the rotation's request is the same, so it is asked again here.
    this.rotation.reload();
    this.activePlans.reload();
  }
}

function byName(first: PlanResponse, second: PlanResponse) {
  return first.name.localeCompare(second.name);
}
