import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChildren,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    leavePane,
    type SelectOption,
    modalLink,
    MovementsPagerComponent,
    SelectShellComponent,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import { DebtsListState } from "./debts-list-state.service";
import { canWritePeople } from "./people-model";
import { PeopleDebtsSkeletonComponent } from "./people-debts-skeleton.component";
import { PeopleOverview } from "./people-overview.service";
import {
    clampPage,
    parseDebtListParams,
    serializeDebtListParams,
    type DebtListParams,
    type DebtStateParam,
} from "./people-params";
import { PEOPLE_TEXTS } from "./people-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;
const CHIP =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10";
const CHIP_ACTIVE = "bg-primary-container text-on-primary-container";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";

@Component({
    selector: "zx-debts-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        SelectShellComponent,
        AlertComponent,
        DebtRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        PeopleDebtsSkeletonComponent,
        CreateLinkComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.listTitle"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                <h2 id="debts-list-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.listTitle }}
                </h2>
                <div
                    class="flex flex-wrap items-center gap-gutter-xs"
                    role="group"
                    [attr.aria-label]="texts.stateLabel"
                >
                    @for (option of stateOptions; track option.value) {
                        <button
                            #chip
                            type="button"
                            [class]="chipClasses(option.value)"
                            [attr.aria-pressed]="option.value === params().state ? 'true' : 'false'"
                            [attr.data-testid]="'state-' + option.value"
                            (click)="changeState(option.value)"
                            (keydown)="onChipKey($event, option.value)"
                        >
                            {{ option.label }}
                        </button>
                    }
                </div>
            </div>
            <div class="flex flex-col gap-1">
                <label for="debts-contact-filter" class="font-label text-label-md text-on-surface">{{
                    texts.personLabel
                }}</label>
                <zx-select-shell
                    ><select
                        id="debts-contact-filter"
                        class="min-h-11 w-full appearance-none pr-10 rounded border border-outline-variant bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        data-testid="contact-filter"
                        (change)="changePerson($any($event.target).value)"
                    >
                        @for (option of personOptions(); track option.value) {
                            <option [value]="option.value" [selected]="option.value === (params().personId ?? '')">
                                {{ option.label }}
                            </option>
                        }
                    </select></zx-select-shell
                >
            </div>
            <div class="grid empty:hidden">
                @if (params().accountId !== null) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <div
                                role="group"
                                class="flex w-fit max-w-full items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface-container-low py-gutter-xs pl-gutter-md pr-gutter-xs"
                                [attr.aria-label]="texts.accountFilterRegion"
                                data-testid="account-filter"
                            >
                                <span class="min-w-0 break-words font-label text-label-lg text-on-surface">{{
                                    accountChip()
                                }}</span>
                                <button
                                    type="button"
                                    class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors duration-state-change hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    data-testid="remove-account-filter"
                                    (click)="removeAccountFilter()"
                                >
                                    <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                        >close</span
                                    >
                                    <span class="sr-only">{{ texts.removeAccountFilter }}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                }
            </div>
            <div class="grid empty:hidden" aria-live="polite">
                @if (goneNotice()) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert variant="warning" data-testid="person-gone">{{ texts.personGone }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            @if (state.list.state().status === "error" && !personGone()) {
                <zx-error-state
                    [compact]="true"
                    [error]="state.list.state().error"
                    [message]="texts.failed"
                    (retry)="state.load(params())"
                />
            } @else if (state.list.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (filtered()) {
                        <p
                            class="m-0 py-gutter-lg text-center font-body text-body-md text-on-surface-variant"
                            data-testid="debts-empty"
                        >
                            {{ emptyText() }}
                        </p>
                    } @else {
                        <zx-empty-state icon="request_quote" [title]="texts.emptyTitle" [message]="texts.emptyMessage">
                            @if (canWrite()) {
                                <zx-create-link
                                    [link]="debtLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="debtsLimit.blockedBy()"
                                    testId="empty-register-debt"
                                    >{{ registerLabel }}</zx-create-link
                                >
                            }
                        </zx-empty-state>
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.region"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" data-testid="debt-item">
                                <zx-personal-debt-row [debt]="item" />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <div class="flex justify-end" data-testid="debts-pager">
                            <zx-movements-pager
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                (pageChange)="goToPage($event)"
                            />
                        </div>
                    }
                }
            } @else if (!personGone()) {
                <zx-people-debts-skeleton kind="rows" />
            }
        </section>
    `,
})
export class DebtsListPageComponent {
    protected readonly debtLink = modalLink("deuda-personal", "nueva");
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly overview = inject(PeopleOverview);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private seenRefreshes = this.overview.refreshes();
    private loadedPerson: string | null | undefined;
    private loadedAccount: string | null | undefined;

    protected readonly state = inject(DebtsListState);
    protected readonly texts = PEOPLE_TEXTS.debts;
    protected readonly registerLabel = PEOPLE_TEXTS.registerDebt;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly stateOptions: readonly { value: DebtStateParam; label: string }[] = (
        Object.keys(PEOPLE_TEXTS.debts.states) as DebtStateParam[]
    ).map((value) => ({ value, label: PEOPLE_TEXTS.debts.states[value] }));
    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");
    protected readonly params = computed(() => parseDebtListParams(this.query()));
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly filtered = computed(
        () => this.params().state !== "activas" || this.params().personId !== null || this.params().accountId !== null,
    );
    protected readonly accountChip = computed(() => {
        const id = this.params().accountId;
        const name = this.state.accounts.state().data?.find((account) => account.id === id)?.name;
        return name === undefined ? PEOPLE_TEXTS.debts.accountFilterUnknown : PEOPLE_TEXTS.debts.accountFilter(name);
    });
    protected readonly emptyText = computed(() =>
        this.params().accountId !== null && this.params().state === "activas"
            ? PEOPLE_TEXTS.debts.emptyAccount
            : PEOPLE_TEXTS.debts.emptyFiltered,
    );
    protected readonly personGone = computed(() => {
        const list = this.state.list.state();
        return (
            list.status === "error" &&
            list.error instanceof ApiError &&
            list.error.status === 404 &&
            this.params().personId !== null
        );
    });
    protected readonly goneNotice = signal(false);
    protected readonly personOptions = computed<SelectOption[]>(() => [
        { value: "", label: PEOPLE_TEXTS.debts.allPeople },
        ...(this.state.people.state().data ?? []).map((person) => ({ value: person.id, label: person.name })),
    ]);

    protected readonly debtsLimit = limitUsage({
        noticeId: "limit-notice-personal-debts",
        resources: ["personal_debts"],
        enabled: () => this.canWrite(),
    });

    constructor() {
        effect(() => {
            const params = this.params();
            untracked(() => {
                if (this.loadedPerson === undefined || this.loadedPerson !== params.personId) {
                    this.loadedPerson = params.personId;
                    this.state.loadPeople(params.personId);
                }
                if (params.accountId !== null && this.loadedAccount !== params.accountId) {
                    this.state.loadAccounts();
                }
                this.loadedAccount = params.accountId;
                this.state.load(params);
            });
        });
        effect(() => {
            const count = this.overview.refreshes();
            if (count !== this.seenRefreshes) {
                this.seenRefreshes = count;
                untracked(() => {
                    this.state.reload();
                });
            }
        });
        effect(() => {
            const page = this.state.list.state();
            const params = this.params();
            if (page.status !== "ready" || page.data === null) {
                return;
            }
            const target = clampPage(params.page, page.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
        // Una persona que el servidor ya no conoce deja de ser un filtro: se quita de la URL y el aviso se queda.
        effect(() => {
            if (this.personGone()) {
                const params = this.params();
                untracked(() => {
                    this.goneNotice.set(true);
                    void this.navigate({ ...params, personId: null, page: 1 }, true);
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected changeState(value: string): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), state: value as DebtStateParam, page: 1 });
    }

    protected changePerson(value: string): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), personId: value === "" ? null : value, page: 1 });
    }

    protected chipClasses(value: DebtStateParam): string {
        return `${CHIP} ${value === this.params().state ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    // Las flechas solo mueven el foco; Enter o Espacio eligen.
    protected onChipKey(event: KeyboardEvent, current: DebtStateParam): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.stateOptions.length;
        const index = this.stateOptions.findIndex((option) => option.value === current);
        this.chips()[(index + step + count) % count]?.nativeElement.focus();
    }

    protected removeAccountFilter(): void {
        this.goneNotice.set(false);
        void this.navigate({ ...this.params(), accountId: null, page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: DebtListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeDebtListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
