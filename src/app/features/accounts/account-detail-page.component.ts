import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    BadgeComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    DatePipe,
    ErrorStateComponent,
    MoneyPipe,
    PageHeaderComponent,
    SkeletonComponent,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { chargedDebt, isCredit, TYPE_ICONS, TYPE_LABELS, TYPE_TONES, type AccountSummary } from "./account-model";
import { AccountRemoval } from "./account-removal.service";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { isKnown, owedOf } from "./own-vs-owed";
import { InstallmentsListComponent } from "./installments-list.component";
import { MovementsSectionComponent } from "./movements/movements-section.component";

const WARNING_DAYS = 3;
const ICON_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-account-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        ButtonComponent,
        CardDirective,
        DatePipe,
        ErrorStateComponent,
        InstallmentsListComponent,
        MoneyPipe,
        MovementsSectionComponent,
        NgTemplateOutlet,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/cuentas">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (error() !== null) {
            @if (notFound()) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cuentas">{{ texts.backToList }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="error()" (retry)="load()" />
            }
        } @else if (summary(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-sm">
                <zx-badge [tone]="typeTone()" [icon]="typeIcon()">{{ typeLabel() }}</zx-badge>
                <zx-page-header [title]="data.name">
                    @if (canWrite()) {
                        <ng-container ngProjectAs="[zxPageActions]">
                            @if (credit() && charged() > 0) {
                                <a
                                    [class]="primaryClasses"
                                    [routerLink]="['/cortes', data.accountId, 'pagar']"
                                    [queryParams]="{ origen: 'cuenta' }"
                                    data-testid="pay-card"
                                >
                                    <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                        >payments</span
                                    >
                                    {{ texts.payCard }}
                                </a>
                            }
                            <a
                                [class]="secondaryClasses"
                                [routerLink]="['/cuentas', data.accountId, 'editar']"
                                [state]="{ from: 'detalle' }"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                                {{ texts.edit }}
                            </a>
                            <button zxButton type="button" variant="secondary" (click)="confirmRemove()">
                                <span class="material-symbols-outlined text-title-md text-error" aria-hidden="true"
                                    >delete</span
                                >
                                {{ texts.remove }}
                            </button>
                        </ng-container>
                    }
                </zx-page-header>
            </div>

            <section
                aria-labelledby="account-metrics"
                style="--zx-index: 1"
                class="zx-item-in grid grid-cols-1 items-stretch gap-gutter-md md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]"
            >
                <h2 id="account-metrics" class="sr-only">{{ texts.metricsRegion }}</h2>
                @if (credit()) {
                    <article zxCard class="flex h-full flex-col gap-gutter-sm">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargedDebt }}</span>
                        <p
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                            [zxValueFlash]="data.balanceInCents"
                            [zxValueFlashKey]="data.accountId + ':balance'"
                        >
                            {{ charged() | zxMoney }}
                        </p>
                    </article>
                    @if (data.balanceInFavorInCents > 0) {
                        <article zxCard class="flex h-full flex-col gap-gutter-sm">
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.balanceInFavor
                            }}</span>
                            <p class="font-headline text-headline-md tabular-nums text-success">
                                {{ data.balanceInFavorInCents | zxMoney }}
                            </p>
                        </article>
                    }
                    <article zxCard class="flex h-full flex-col gap-gutter-sm">
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.availableCredit
                        }}</span>
                        <p
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-success"
                            [zxValueFlash]="data.availableCreditInCents"
                            [zxValueFlashKey]="data.accountId + ':available'"
                        >
                            {{ data.availableCreditInCents | zxMoney }}
                        </p>
                        <span class="text-body-md text-on-surface-variant">{{
                            texts.totalLimit(data.creditLimitInCents | zxMoney)
                        }}</span>
                    </article>
                    <article zxCard class="flex h-full flex-col gap-gutter-sm">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.totalDebt }}</span>
                        <p
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                            [zxValueFlash]="data.totalDebtInCents"
                            [zxValueFlashKey]="data.accountId + ':debt'"
                        >
                            {{ data.totalDebtInCents | zxMoney }}
                        </p>
                        <span class="text-body-md text-on-surface-variant">{{
                            texts.includesInstallments(data.installmentDebtInCents | zxMoney)
                        }}</span>
                    </article>
                    @if (owed() > 0) {
                        <article
                            zxCard
                            class="zx-content-in flex h-full flex-col gap-gutter-sm"
                            data-testid="owed-card"
                        >
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.owedToMe }}</span>
                            <p
                                class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                                [zxValueFlash]="owed()"
                                [zxValueFlashKey]="data.accountId + ':owed'"
                            >
                                {{ owed() | zxMoney }}
                            </p>
                            <ng-container [ngTemplateOutlet]="debtsLink" />
                        </article>
                        @if (ownShare() !== null) {
                            <article
                                zxCard
                                class="zx-content-in flex h-full flex-col gap-gutter-sm"
                                data-testid="own-card"
                            >
                                <span class="font-label text-label-md text-on-surface-variant">{{
                                    texts.ownShare
                                }}</span>
                                <p
                                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                                    [zxValueFlash]="ownShare() ?? 0"
                                    [zxValueFlashKey]="data.accountId + ':own'"
                                >
                                    {{ ownShare() ?? 0 | zxMoney }}
                                </p>
                                <span class="text-body-md text-on-surface-variant">{{ texts.ownShareNote }}</span>
                            </article>
                        }
                    } @else if (owedKnown()) {
                        <p
                            class="zx-content-in col-span-full m-0 text-body-md text-on-surface-variant"
                            data-testid="nobody-owes"
                        >
                            {{ texts.nobodyOwes }}
                        </p>
                    }
                } @else {
                    <article zxCard class="flex h-full flex-col gap-gutter-sm">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.balance }}</span>
                        <p
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums"
                            [class]="data.balanceInCents < 0 ? 'text-error' : 'text-success'"
                            [zxValueFlash]="data.balanceInCents"
                            [zxValueFlashKey]="data.accountId + ':balance'"
                        >
                            {{ data.balanceInCents | zxMoney }}
                        </p>
                    </article>
                    @if (owed() > 0) {
                        <article
                            zxCard
                            class="zx-content-in flex h-full flex-col gap-gutter-sm"
                            data-testid="owed-card"
                        >
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.owedToMeAccount
                            }}</span>
                            <p
                                class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                                [zxValueFlash]="owed()"
                                [zxValueFlashKey]="data.accountId + ':owed'"
                            >
                                {{ owed() | zxMoney }}
                            </p>
                            <span class="text-body-md text-on-surface-variant">{{ texts.owedToMeAccountNote }}</span>
                            <ng-container [ngTemplateOutlet]="debtsLink" />
                        </article>
                    }
                }
            </section>
            <ng-template #debtsLink>
                <a
                    class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    routerLink="/personas/deudas"
                    [queryParams]="{ cuenta: data.accountId }"
                    data-testid="owed-debts-link"
                    >{{ texts.viewAccountDebts }}<span class="sr-only"> ({{ data.name }})</span></a
                >
            </ng-template>

            @if (credit() && data.nextCutOffDate; as cutOff) {
                <section
                    zxCard
                    style="--zx-index: 2"
                    class="zx-item-in flex flex-col gap-gutter-sm"
                    aria-labelledby="account-cutoff"
                >
                    <h2 id="account-cutoff" class="sr-only">{{ texts.cutOffRegion }}</h2>
                    <p class="flex flex-wrap items-center gap-gutter-sm text-body-md text-on-surface">
                        <span>{{ texts.nextCutOff(cutOff | zxDate: "short") }}</span>
                        @if (cutOffBadge(); as badge) {
                            <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                        }
                    </p>
                    @if (data.nextPaymentDueDate; as due) {
                        <p class="text-body-md text-on-surface">
                            {{ texts.paymentDeadline(due | zxDate: "short") }}
                        </p>
                    }
                    @if (data.currentPaymentDueDate; as pending) {
                        @if (data.daysUntilPaymentDue !== null) {
                            <p class="text-body-md text-on-surface">
                                {{ texts.pendingPayment(pending | zxDate: "short", data.daysUntilPaymentDue) }}
                            </p>
                        }
                    }
                    <a
                        class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [routerLink]="['/cortes', data.accountId]"
                        data-testid="view-cycle"
                        >{{ texts.viewCycle }}</a
                    >
                </section>
            }

            @if (credit()) {
                <section
                    zxCard
                    style="--zx-index: 3"
                    class="zx-item-in flex flex-col gap-gutter-md"
                    aria-labelledby="account-installments"
                >
                    <h2 id="account-installments" class="font-headline text-title-lg text-on-surface">
                        {{ texts.installmentsTitle }}
                    </h2>
                    <zx-installments-list
                        [items]="data.pendingInstallments"
                        [total]="data.nextInstallmentsTotalInCents"
                        [accountId]="data.accountId"
                        [canWrite]="canWrite()"
                    />
                </section>
            }

            <zx-movements-section
                style="--zx-index: 4"
                class="zx-item-in"
                [accountId]="data.accountId"
                [accountName]="data.name"
                [canWrite]="canWrite()"
                (changed)="refreshSummary()"
            />
        } @else {
            <zx-skeleton kind="card" [rows]="3" />
        }
    `,
})
export class AccountDetailPageComponent {
    private readonly api = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly removal = inject(AccountRemoval);
    private readonly router = inject(Router);
    private readonly accountId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private attempt = 0;

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly backClasses = ICON_LINK;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly notFound = computed(() => {
        const error = this.error();
        return error instanceof ApiError && error.status === 404;
    });
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly credit = computed(() => {
        const data = this.summary();
        return data !== null && isCredit(data.type);
    });
    protected readonly charged = computed(() => chargedDebt(this.summary()?.balanceInCents ?? 0));
    protected readonly owedKnown = computed(() => isKnown(this.summary()?.owedToMeInCents));
    protected readonly owed = computed(() => owedOf(this.summary()?.owedToMeInCents));
    protected readonly ownShare = computed(() => {
        const share = this.summary()?.ownShareInCents;
        return isKnown(share) ? share : null;
    });
    protected readonly typeLabel = computed(() => TYPE_LABELS[this.summary()?.type ?? "DEBIT"]);
    protected readonly typeIcon = computed(() => TYPE_ICONS[this.summary()?.type ?? "DEBIT"]);
    protected readonly typeTone = computed(() => TYPE_TONES[this.summary()?.type ?? "DEBIT"]);
    protected readonly cutOffBadge = computed<{ text: string; tone: BadgeTone; icon: string } | null>(() => {
        const days = this.summary()?.daysUntilCutOff;
        if (days === null || days === undefined) {
            return null;
        }
        const soon = days <= WARNING_DAYS;
        return {
            text: days === 0 ? ACCOUNT_TEXTS.cutOffToday : ACCOUNT_TEXTS.cutOffInDays(days),
            tone: soon ? "warning" : "neutral",
            icon: soon ? "schedule" : "event",
        };
    });

    constructor() {
        void this.load();
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.summary.set(null);
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }

    protected async refreshSummary(): Promise<void> {
        const current = ++this.attempt;
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
            }
        } catch {
            return;
        }
    }

    protected async confirmRemove(): Promise<void> {
        const data = this.summary();
        if (!data) {
            return;
        }
        const outcome = await this.removal.run({ id: data.accountId, name: data.name });
        if (outcome !== "kept") {
            await this.router.navigate(["/cuentas"], { replaceUrl: true });
        }
    }
}
