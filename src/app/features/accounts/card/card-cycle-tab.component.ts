import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { buttonClasses, EmptyStateComponent, ErrorStateComponent, modalLink } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { type StatementCycleView } from "../cutoffs/cutoff-model";
import { clampPage, type CycleParams } from "../cutoffs/cutoff-params";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import { CUTOFF_TEXTS } from "../cutoffs/cutoffs-texts";
import { MovementActions } from "../movements/movement-actions.service";
import type { Movement } from "../movements/movement-model";
import { CardCycleProjectedComponent } from "./card-cycle-projected.component";
import { CardCycleMovementsComponent } from "./card-cycle-movements.component";
import { CardCycleSkeletonComponent } from "./card-cycle-skeleton.component";
import { CardCycleSummaryComponent } from "./card-cycle-summary.component";

const PAGE_SIZE = 20;

type Focus = "title" | "movements" | null;

function isCycleDateError(error: unknown): boolean {
    return error instanceof ApiError && error.status === 400 && error.details.some((d) => d.field === "cutOffDate");
}

@Component({
    selector: "zx-card-cycle-tab",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardCycleMovementsComponent,
        CardCycleProjectedComponent,
        CardCycleSkeletonComponent,
        CardCycleSummaryComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        @if (cutOffDay() === null) {
            <zx-empty-state icon="event_busy" [title]="texts.noCutOffTitle" [message]="texts.noCutOffMessage">
                @if (canWrite()) {
                    <a
                        [class]="primaryClasses"
                        [routerLink]="editLink()"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        >{{ texts.configureCutOff }}</a
                    >
                }
            </zx-empty-state>
        } @else if (error() !== null) {
            @if (dateRejected()) {
                <zx-empty-state
                    icon="event_busy"
                    [title]="texts.cycleUnavailableTitle"
                    [message]="texts.cycleUnavailableMessage"
                >
                    <button type="button" [class]="primaryClasses" (click)="goToCurrent()">
                        {{ texts.currentCycle }}
                    </button>
                </zx-empty-state>
            } @else if (errorStatus() === 404) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cuentas">{{ accountTexts.backToList }}</a>
                </zx-error-state>
            } @else if (errorStatus() === 409) {
                <zx-error-state
                    icon="error"
                    [title]="texts.cycleErrorTitle"
                    [message]="texts.cycleTooLarge"
                    [retryable]="false"
                />
            } @else {
                <zx-error-state [error]="error()" [title]="texts.cycleErrorTitle" (retry)="retry()" />
            }
        } @else if (cycle(); as view) {
            <div
                class="flex flex-col gap-gutter-lg transition-opacity duration-base"
                [class.opacity-60]="loading()"
                [attr.aria-busy]="loading() ? 'true' : null"
            >
                <zx-card-cycle-summary [view]="view" (navigate)="navigateCycle($event)" />
                <zx-card-cycle-projected [items]="view.projected" />
                <zx-card-cycle-movements
                    [data]="view.data"
                    [accountId]="view.accountId"
                    [canWrite]="canWrite()"
                    [page]="view.page"
                    [totalPages]="view.totalPages"
                    [total]="view.total"
                    [busy]="loading()"
                    [contentKey]="view.cycle.cutOffDate + ':' + view.page"
                    (pageChange)="goToPage($event)"
                    (removeRequested)="remove($event)"
                />
            </div>
        } @else {
            <zx-card-cycle-skeleton />
        }
    `,
})
export class CardCycleTabComponent {
    private readonly api = inject(CutoffsApi);
    private readonly actions = inject(MovementActions);
    private readonly summaryRef = viewChild(CardCycleSummaryComponent);
    private readonly movementsRef = viewChild(CardCycleMovementsComponent);
    private attempt = 0;
    private focusOnArrival: Focus = null;

    readonly accountId = input.required<string>();
    readonly cutOffDay = input<number | null>(null);
    readonly canWrite = input(false);
    readonly params = input.required<CycleParams>();
    readonly reloadToken = input(0);
    readonly paramsChange = output<CycleParams>();
    readonly paramsReplace = output<CycleParams>();
    readonly changed = output();

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly accountTexts = ACCOUNT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly cycle = signal<StatementCycleView | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    private readonly reloads = signal(0);

    protected readonly editLink = computed(() => modalLink("cuenta", this.accountId(), "editar"));
    protected readonly errorStatus = computed(() => {
        const error = this.error();
        return error instanceof ApiError ? error.status : 0;
    });
    protected readonly dateRejected = computed(() => isCycleDateError(this.error()));

    constructor() {
        effect(() => {
            const id = this.accountId();
            const { cutOff, page } = this.params();
            const enabled = this.cutOffDay() !== null;
            this.reloads();
            this.reloadToken();
            if (enabled) {
                untracked(() => void this.load(id, cutOff, page));
            }
        });
    }

    protected navigateCycle(cutOffDate: string | null): void {
        this.focusOnArrival = "title";
        this.paramsChange.emit({ ...this.params(), cutOff: cutOffDate ?? "", page: 1 });
    }

    protected goToCurrent(): void {
        this.navigateCycle(null);
    }

    protected goToPage(page: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = "movements";
        this.paramsChange.emit({ ...this.params(), page });
    }

    protected retry(): void {
        this.error.set(null);
        this.cycle.set(null);
        this.reloads.update((value) => value + 1);
    }

    protected async remove(movement: Movement): Promise<void> {
        if ((await this.actions.remove(movement)) === "deleted") {
            this.reloads.update((value) => value + 1);
            this.changed.emit();
        }
    }

    private async load(id: string, cutOff: string, page: number): Promise<void> {
        const current = ++this.attempt;
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(this.api.cycle(id, { cutOffDate: cutOff, page, limit: PAGE_SIZE }));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                this.paramsReplace.emit({ ...this.params(), page: target });
                return;
            }
            this.cycle.set(data);
            this.loading.set(false);
            this.arrive();
        } catch (error) {
            if (current === this.attempt) {
                this.cycle.set(null);
                this.error.set(error);
                this.loading.set(false);
                this.focusOnArrival = null;
            }
        }
    }

    private arrive(): void {
        const target = this.focusOnArrival;
        this.focusOnArrival = null;
        if (target === "title") {
            this.summaryRef()?.focusTitle();
        } else if (target === "movements") {
            this.movementsRef()?.focusHeading();
        }
    }
}
