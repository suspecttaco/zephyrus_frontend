import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { isUuid } from "@app/core/groups";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    BadgeComponent,
    Block,
    buttonClasses,
    CardDirective,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    MoneyPipe,
    PageHeaderComponent,
    PaginationComponent,
    SkeletonComponent,
    ValueFlashDirective,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import { PeopleApi } from "./people-api.service";
import { canWritePeople, summaryEntry, type Contact, type DebtSummary, type PersonalDebtPage } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonActionsComponent, type PersonActed } from "./person-actions.component";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TEXT_LINK =
    "inline-flex min-h-11 items-center font-label text-label-lg text-primary underline focus-visible:outline-none " +
    "focus-visible:ring-2 focus-visible:ring-primary";
const MAX_STAGGER = 8;

@Component({
    selector: "zx-person-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        DebtRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        PageHeaderComponent,
        PaginationComponent,
        PersonActionsComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/personas">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.back }}
        </a>

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/personas">{{ texts.goToPeople }}</a>
            </zx-error-state>
        } @else if (person.state().status === "error") {
            <zx-error-state [error]="person.state().error" (retry)="loadPerson()" />
        } @else if (person.state().data; as contact) {
            <div class="zx-item-in flex flex-col gap-gutter-sm">
                <zx-page-header [title]="contact.name" />
                @if (contact.email; as email) {
                    <p
                        class="m-0 font-label text-label-lg text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="person-email"
                    >
                        {{ email }}
                    </p>
                }
                @if (contact.archived) {
                    <zx-badge icon="inventory_2" data-testid="archived-badge">{{ listTexts.archivedBadge }}</zx-badge>
                }
                @if (canWrite()) {
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm"
                        role="group"
                        [attr.aria-label]="texts.actions"
                    >
                        @if (!contact.archived) {
                            <a
                                [class]="primaryClasses"
                                routerLink="/personas/deudas/nueva"
                                [queryParams]="{ persona: contact.id }"
                                data-testid="register-debt"
                                >{{ registerLabel }}</a
                            >
                            <a
                                [class]="secondaryClasses"
                                [routerLink]="['/personas', contact.id, 'editar']"
                                data-testid="edit-person"
                                >{{ texts.edit }}</a
                            >
                        }
                    </div>
                    <zx-person-actions
                        [contact]="contact"
                        [entry]="entry()"
                        [totalDebts]="totalDebts()"
                        (acted)="onActed($event)"
                    />
                }
            </div>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 1"
                aria-labelledby="owes-heading"
                [attr.aria-busy]="summary.state().status === 'loading'"
            >
                <h2 id="owes-heading" class="font-headline text-title-lg text-on-surface">{{ texts.owesTitle }}</h2>
                @if (summary.state().status === "error") {
                    <zx-error-state
                        [compact]="true"
                        [error]="summary.state().error"
                        [message]="texts.summaryFailed"
                        (retry)="loadSummary()"
                    />
                } @else if (summary.state().data) {
                    @if (entry(); as owed) {
                        <div class="zx-content-in flex flex-col gap-gutter-md">
                            <span
                                class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                                data-testid="owes-total"
                                [zxValueFlash]="owed.remainingInCents"
                                >{{ owed.remainingInCents | zxMoney }}</span
                            >
                            @if (owed.dueNowInCents !== owed.remainingInCents) {
                                <span class="font-label text-label-lg text-on-surface" data-testid="owes-due-now">{{
                                    summaryTexts.dueNow(money(owed.dueNowInCents))
                                }}</span>
                            }
                            <span class="font-label text-label-md text-on-surface-variant" data-testid="owes-count">{{
                                summaryTexts.openDebts(owed.count)
                            }}</span>
                            <div class="flex flex-col gap-gutter-xs">
                                <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.byAccount }}</h3>
                                <ul class="m-0 flex list-none flex-col p-0" data-testid="by-account">
                                    @for (account of owed.byAccount; track account.accountId) {
                                        <li class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                            <a
                                                [class]="textLink + ' min-w-0 [overflow-wrap:anywhere]'"
                                                [routerLink]="['/cuentas', account.accountId]"
                                                >{{ account.accountName }}</a
                                            >
                                            <span class="font-mono text-mono-md tabular-nums">{{
                                                account.remainingInCents | zxMoney
                                            }}</span>
                                        </li>
                                    }
                                </ul>
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.concepts }}</h3>
                                <ul class="m-0 flex list-none flex-col p-0" data-testid="concepts">
                                    @for (item of owed.concepts; track item.debtId) {
                                        <li class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                            <a
                                                [class]="textLink + ' min-w-0 [overflow-wrap:anywhere]'"
                                                [routerLink]="['/personas/deudas', item.debtId]"
                                                >{{ item.concept }}</a
                                            >
                                            <span class="font-mono text-mono-md tabular-nums">{{
                                                item.remainingInCents | zxMoney
                                            }}</span>
                                        </li>
                                    }
                                </ul>
                                @if (owed.conceptsTruncated) {
                                    <p
                                        class="m-0 font-label text-label-md text-on-surface-variant"
                                        data-testid="concepts-truncated"
                                    >
                                        {{ texts.conceptsTruncated }}
                                    </p>
                                }
                            </div>
                        </div>
                    } @else {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="owes-nothing">
                            {{ texts.owesNothing }}
                        </p>
                    }
                } @else {
                    <zx-skeleton kind="card" [rows]="2" />
                }
            </section>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 2"
                aria-labelledby="person-debts-heading"
                [attr.aria-busy]="debts.state().status === 'loading'"
            >
                <h2 id="person-debts-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.debtsTitle }}
                </h2>
                @if (debts.state().status === "error") {
                    <zx-error-state
                        [compact]="true"
                        [error]="debts.state().error"
                        [message]="texts.debtsFailed"
                        (retry)="loadDebts()"
                    />
                } @else if (debts.state().data; as list) {
                    @if (list.data.length === 0) {
                        <zx-empty-state
                            icon="request_quote"
                            [title]="texts.debtsEmptyTitle"
                            [message]="texts.debtsEmptyMessage"
                        />
                    } @else {
                        <ul
                            class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                            [attr.aria-label]="texts.debtsRegion"
                        >
                            @for (item of list.data; track item.id; let index = $index) {
                                <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                    <zx-personal-debt-row [debt]="item" [showPerson]="false" />
                                </li>
                            }
                        </ul>
                        @if (list.totalPages > 1) {
                            <zx-pagination
                                [page]="list.page"
                                [totalPages]="list.totalPages"
                                [label]="texts.debtsPagination"
                                (pageChange)="goToPage($event)"
                            />
                        }
                    }
                } @else {
                    <zx-skeleton kind="list" [rows]="3" />
                }
            </section>
        }
    `,
})
export class PersonDetailPageComponent {
    private readonly api = inject(PeopleApi);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly personId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private page = 1;

    protected readonly texts = PEOPLE_TEXTS.detail;
    protected readonly listTexts = PEOPLE_TEXTS.list;
    protected readonly summaryTexts = PEOPLE_TEXTS.summary;
    protected readonly registerLabel = PEOPLE_TEXTS.registerDebt;
    protected readonly backClasses = BACK_LINK;
    protected readonly textLink = TEXT_LINK;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly invalidId = !isUuid(this.personId);
    protected readonly person = new Block<Contact>();
    protected readonly summary = new Block<DebtSummary>();
    protected readonly debts = new Block<PersonalDebtPage>();
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly missing = computed(() => {
        const error = this.person.state().error;
        return this.invalidId || (error instanceof ApiError && error.status === 404);
    });
    protected readonly entry = computed(() => summaryEntry(this.summary.state().data, this.personId));
    // «Eliminar» solo se decide con la lista de deudas ya cargada: mientras carga o falla no se ofrece.
    protected readonly totalDebts = computed(() => {
        const state = this.debts.state();
        return state.status === "ready" ? (state.data?.total ?? null) : null;
    });

    constructor() {
        if (!this.invalidId) {
            this.loadAll();
            liveRefresh({
                kinds: ["installment"],
                scope: () => LIVE_ANY,
                reload: () => {
                    this.refreshSilently();
                },
            });
        }
    }

    protected loadAll(): void {
        this.loadPerson();
        this.loadSummary();
        this.loadDebts();
    }

    protected loadPerson(): void {
        this.person.load(this.api.contact(this.personId));
    }

    protected loadSummary(): void {
        this.summary.load(this.api.summary());
    }

    protected loadDebts(): void {
        this.debts.load(this.api.debts({ contactId: this.personId, page: this.page }));
    }

    protected goToPage(page: number): void {
        this.page = page;
        this.loadDebts();
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected onActed(kind: PersonActed): void {
        if (kind === "deleted") {
            void this.router.navigate(["/personas"]);
            return;
        }
        this.loadAll();
    }

    private refreshSilently(): void {
        if (this.summary.state().status === "ready") {
            this.summary.refresh(this.api.summary());
        }
        if (this.debts.state().status === "ready") {
            this.debts.refresh(this.api.debts({ contactId: this.personId, page: this.page }));
        }
    }
}
