import type { AnimationCallbackEvent } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    Injector,
    afterNextRender,
    computed,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { AuthService } from "@app/core/auth";
import { AlertComponent, buttonClasses, ErrorStateComponent, leaveItem, modalLink, onModalOutcome } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountCardComponent } from "./account-card.component";
import { AccountRemoval } from "./account-removal.service";
import { AccountSectionHeaderComponent } from "./account-section-header.component";
import { AccountSummaryStripComponent } from "./account-summary-strip.component";
import {
    accountTotals,
    chargedDebt,
    dueBadge,
    groupAccounts,
    sectionFigure,
    type Account,
    type AccountType,
    type DueBadge,
} from "./account-model";
import { AccountsApi } from "./accounts-api.service";
import { AccountsSkeletonComponent } from "./accounts-skeleton.component";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { CutoffsApi } from "./cutoffs/cutoffs-api.service";
import type { CardCutoff } from "./cutoffs/cutoff-model";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-accounts-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountCardComponent,
        AccountSectionHeaderComponent,
        AccountSummaryStripComponent,
        AlertComponent,
        ErrorStateComponent,
        AccountsSkeletonComponent,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el max-w-6xl que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg md:gap-gutter-xl">
            <section [class]="introClasses()" aria-labelledby="accounts-title">
                <div class="flex flex-col gap-gutter-md lg:flex-row lg:items-end lg:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        @if (accounts(); as list) {
                            @if (list.length > 0) {
                                <p
                                    class="m-0 font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                                    data-testid="accounts-kicker"
                                >
                                    {{ texts.listKicker(list.length) }}
                                </p>
                            }
                        }
                        <h1
                            id="accounts-title"
                            class="font-headline text-headline-md text-on-surface text-balance md:text-headline-lg [overflow-wrap:anywhere]"
                        >
                            {{ texts.listTitle }}
                        </h1>
                        <p class="m-0 text-body-md text-on-surface-variant text-pretty">{{ texts.listSubtitle }}</p>
                    </div>
                    @if (canWrite()) {
                        <zx-create-link
                            [link]="newLink"
                            [linkClass]="newClasses"
                            [blockedBy]="accountsLimit.blockedBy()"
                            testId="new-account"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            {{ texts.newAccount }}
                        </zx-create-link>
                    }
                </div>
                @if (accounts(); as list) {
                    @if (list.length > 0) {
                        <zx-account-summary-strip [totals]="totals()" />
                    }
                } @else if (error() === null) {
                    <div
                        class="flex flex-col gap-gutter-sm md:grid md:grid-cols-3 md:gap-gutter-md md:border-t md:border-outline-variant md:pt-gutter-md"
                        aria-hidden="true"
                        data-testid="accounts-strip-skeleton"
                    >
                        @for (item of strip; track item) {
                            <div class="zx-skeleton-block h-[76px] rounded-md bg-surface-container-high"></div>
                        }
                    </div>
                }
            </section>

            <zx-limit-notice [usage]="accountsLimit" />

            <section aria-labelledby="accounts-list-heading" class="flex flex-col gap-gutter-lg">
                <p #heading id="accounts-list-heading" tabindex="-1" class="sr-only focus:outline-none">
                    {{ texts.listRegion }}
                </p>
                @if (error() !== null) {
                    <zx-error-state [error]="error()" (retry)="load()" />
                } @else if (accounts(); as list) {
                    @if (list.length === 0) {
                        <section
                            aria-labelledby="accounts-empty-title"
                            class="zx-content-in mx-auto flex w-full max-w-lg flex-col items-center gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg text-center sm:p-gutter-xl"
                            data-testid="accounts-empty"
                        >
                            <span
                                class="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                                aria-hidden="true"
                            >
                                <span class="material-symbols-outlined text-title-lg">credit_card</span>
                            </span>
                            <div class="flex flex-col gap-gutter-xs">
                                <h2
                                    id="accounts-empty-title"
                                    class="font-headline text-headline-md text-on-surface text-balance"
                                >
                                    {{ texts.emptyTitle }}
                                </h2>
                                <p class="m-0 text-body-md text-on-surface-variant text-pretty">
                                    {{ canWrite() ? texts.emptyMessage : texts.emptyReaderMessage }}
                                </p>
                            </div>
                            @if (canWrite()) {
                                <zx-create-link
                                    [link]="newLink"
                                    [linkClass]="newClasses"
                                    [blockedBy]="accountsLimit.blockedBy()"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    {{ texts.newAccount }}
                                </zx-create-link>
                            }
                        </section>
                    } @else {
                        @if (dueUnavailable()) {
                            <zx-alert variant="info" icon="info" data-testid="due-unavailable">{{
                                texts.dueUnavailable
                            }}</zx-alert>
                        }
                        <div class="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-2">
                            @for (group of groups(); track group.type) {
                                <section
                                    class="zx-content-in flex flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface"
                                    [class]="
                                        group.type === 'CREDIT'
                                            ? 'lg:col-span-2 md:mb-gutter-sm'
                                            : group.wide
                                              ? 'lg:col-span-2'
                                              : ''
                                    "
                                    [attr.aria-labelledby]="headingId(group.type)"
                                    [attr.data-testid]="'type-section-' + group.type"
                                    (animate.leave)="leaveCard($event)"
                                >
                                    <zx-account-section-header
                                        [type]="group.type"
                                        [count]="group.accounts.length"
                                        [figure]="group.figure"
                                        [headingId]="headingId(group.type)"
                                    />
                                    <div class="flex flex-1 flex-col divide-y divide-outline-variant">
                                        @for (account of group.accounts; track account.id; let index = $index) {
                                            <zx-account-card
                                                class="zx-item-in"
                                                [style.--zx-index]="stagger(group.offset + index)"
                                                (animate.leave)="leaveCard($event)"
                                                [account]="account"
                                                [canWrite]="canWrite()"
                                                [due]="dues().get(account.id) ?? null"
                                                (remove)="confirmRemove($event)"
                                            />
                                        }
                                    </div>
                                    @if (group.type === "CASH" && canWrite()) {
                                        <div
                                            class="flex items-center justify-between gap-gutter-sm border-t border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm md:px-gutter-lg md:py-gutter-md"
                                        >
                                            <span class="font-body text-body-md text-on-surface-variant"
                                                ><span class="md:hidden">{{ texts.addCashPromptShort }}</span
                                                ><span class="max-md:hidden">{{ texts.addCashPrompt }}</span></span
                                            >
                                            <zx-create-link
                                                [link]="cashLink"
                                                linkClass="inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline whitespace-nowrap md:text-label-md md:no-underline md:hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                [blockedBy]="accountsLimit.blockedBy()"
                                                testId="add-cash"
                                                >{{ texts.addCash }}</zx-create-link
                                            >
                                        </div>
                                    }
                                </section>
                            }
                        </div>
                    }
                } @else {
                    <zx-accounts-skeleton />
                }
            </section>
        </div>
    `,
})
export class AccountsPageComponent {
    private readonly api = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly cutoffsApi = inject(CutoffsApi);
    private readonly removal = inject(AccountRemoval);
    private readonly injector = inject(Injector);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly newClasses = `${buttonClasses("primary")} shrink-0 self-start lg:self-auto`;
    protected readonly newLink = modalLink("cuenta", "nueva");
    protected readonly cashLink = modalLink("cuenta", "nueva", { tipo: "CASH" });
    protected readonly accounts = signal<Account[] | null>(null);
    protected readonly cutoffs = signal<ReadonlyMap<string, CardCutoff> | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly totals = computed(() => accountTotals(this.accounts() ?? []));
    protected readonly strip = [1, 2, 3];
    protected readonly introClasses = computed(() =>
        (this.accounts()?.length ?? 0) > 0 || (this.accounts() === null && this.error() === null)
            ? "flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-lg md:p-gutter-xl"
            : "flex flex-col gap-gutter-md",
    );
    protected readonly dueUnavailable = computed(
        () => this.cutoffs() === null && (this.accounts() ?? []).some((account) => account.type === "CREDIT"),
    );
    protected readonly groups = computed(() => {
        const list = this.accounts() ?? [];
        const cutoffs = this.cutoffs();
        const grouped =
            cutoffs === null
                ? groupAccounts(
                      list.map((account) => ({ ...account, debtInCents: chargedDebt(account.balanceInCents) })),
                  )
                : groupAccounts(list, cutoffs);
        const plain = grouped.filter((group) => group.type !== "CREDIT").length;
        let offset = 0;
        return grouped.map((group) => {
            const view = {
                ...group,
                figure: sectionFigure(group),
                wide: group.type === "CREDIT" || plain === 1,
                offset,
            };
            offset += group.accounts.length;
            return view;
        });
    });
    protected readonly dues = computed(() => {
        const cutoffs = this.cutoffs();
        const map = new Map<string, DueBadge | null>();
        for (const account of this.accounts() ?? []) {
            const badge =
                account.type === "CREDIT"
                    ? dueBadge(cutoffs?.get(account.id), chargedDebt(account.balanceInCents))
                    : null;
            map.set(account.id, badge);
        }
        return map;
    });

    private attempt = 0;

    protected readonly accountsLimit = limitUsage({
        resources: ["accounts"],
        enabled: () => this.canWrite(),
    });

    constructor() {
        void this.load();
        onModalOutcome(["account-saved", "card-paid"], (event) => {
            void this.reload(event.id);
        });
        onModalOutcome(
            [
                "movement-saved",
                "movement-removed",
                "purchase-created",
                "purchase-updated",
                "recurring-confirmed",
                "personal-debt-saved",
            ],
            () => {
                void this.refreshBalances();
            },
        );
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected headingId(type: AccountType): string {
        return `accounts-type-${type.toLowerCase()}`;
    }

    protected leaveCard(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.accounts.set(null);
        this.cutoffs.set(null);
        await this.fetch(current);
    }

    // Tras guardar en el modal la lista no vuelve al esqueleto: se actualiza en su sitio y la cuenta guardada recibe el foco.
    private async reload(focusId: string): Promise<void> {
        const current = ++this.attempt;
        if (await this.fetch(current, true)) {
            afterNextRender(
                () => {
                    this.host.nativeElement.querySelector<HTMLElement>(`#zx-account-${focusId}`)?.focus();
                },
                { injector: this.injector },
            );
        }
    }

    // Los saldos cambian con el movimiento: se actualizan en su sitio, sin esqueleto ni cambio de foco.
    private async refreshBalances(): Promise<void> {
        await this.fetch(++this.attempt, true);
    }

    private async fetch(current: number, keepOnError = false): Promise<boolean> {
        try {
            const [list, cutoffs] = await Promise.all([
                firstValueFrom(this.api.list()),
                firstValueFrom(this.cutoffsApi.list()).catch(() => null),
            ]);
            if (current !== this.attempt) {
                return false;
            }
            this.cutoffs.set(cutoffs === null ? null : new Map(cutoffs.map((cutoff) => [cutoff.accountId, cutoff])));
            this.accounts.set(list);
            return true;
        } catch (error) {
            if (current === this.attempt && !keepOnError) {
                this.error.set(error);
            }
            return false;
        }
    }

    protected async confirmRemove(account: Account): Promise<void> {
        const outcome = await this.removal.run(account);
        if (outcome !== "kept") {
            this.drop(account.id);
        }
    }

    private drop(id: string): void {
        this.accounts.update((list) => list?.filter((account) => account.id !== id) ?? null);
        queueMicrotask(() => {
            this.heading().nativeElement.focus();
        });
    }
}
