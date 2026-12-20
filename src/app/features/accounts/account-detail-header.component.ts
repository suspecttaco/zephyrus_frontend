import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BadgeComponent, buttonClasses, DatePipe, modalLink, type BadgeTone } from "@app/shared";
import { chargedDebt, isCredit, TYPE_ICONS, TYPE_LABELS, TYPE_TONES, type AccountSummary } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const WARNING_DAYS = 3;
const ICON_ACTION =
    "inline-flex h-11 w-11 items-center justify-center rounded transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

interface DaysBadge {
    text: string;
    tone: BadgeTone;
    icon: string;
}

@Component({
    selector: "zx-account-detail-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, NgTemplateOutlet, RouterLink],
    host: { class: "block" },
    template: `
        <header class="flex flex-col gap-gutter-md sm:flex-row sm:items-start sm:justify-between">
            <div class="flex min-w-0 flex-col gap-gutter-sm">
                <div class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs">
                    <h1
                        class="font-headline text-headline-md lg:text-headline-lg text-on-surface text-balance [overflow-wrap:anywhere]"
                    >
                        {{ data().name }}
                    </h1>
                    <zx-badge [tone]="typeTone()" [icon]="typeIcon()">{{ typeLabel() }}</zx-badge>
                </div>
                @if (credit() && data().nextCutOffDate; as cutOff) {
                    <div class="zx-content-in flex flex-col gap-gutter-xs" data-testid="cutoff-lines">
                        <p class="flex flex-wrap items-center gap-gutter-sm text-body-md text-on-surface">
                            <span>{{ texts.nextCutOff(cutOff | zxDate: "short") }}</span>
                            @if (cutOffBadge(); as badge) {
                                <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                            }
                        </p>
                        @if (data().nextPaymentDueDate; as due) {
                            <p class="text-body-md text-on-surface">
                                {{ texts.paymentDeadline(due | zxDate: "short") }}
                            </p>
                        }
                        @if (data().currentPaymentDueDate; as pending) {
                            @if (data().daysUntilPaymentDue; as days) {
                                <ng-container
                                    [ngTemplateOutlet]="pendingLine"
                                    [ngTemplateOutletContext]="{ $implicit: pending, days }"
                                />
                            } @else if (data().daysUntilPaymentDue === 0) {
                                <ng-container
                                    [ngTemplateOutlet]="pendingLine"
                                    [ngTemplateOutletContext]="{ $implicit: pending, days: 0 }"
                                />
                            }
                        }
                        <a
                            class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [routerLink]="['/cortes', data().accountId]"
                            data-testid="view-cycle"
                            >{{ texts.viewCycle }}</a
                        >
                    </div>
                }
            </div>
            @if (canWrite()) {
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <a
                        [class]="primaryClasses"
                        routerLink="/movimientos/nuevo"
                        [queryParams]="{ cuenta: data().accountId }"
                        data-testid="register-movement"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                        {{ texts.registerMovement }}
                    </a>
                    @if (credit() && charged() > 0) {
                        <a
                            [class]="secondaryClasses"
                            [routerLink]="['/cortes', data().accountId, 'pagar']"
                            [queryParams]="{ origen: 'cuenta' }"
                            data-testid="pay-card"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">payments</span>
                            {{ texts.payCard }}
                        </a>
                    }
                    <a
                        [class]="editClasses"
                        [routerLink]="editLink()"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        [attr.aria-label]="texts.editAccount(data().name)"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                    </a>
                    <button
                        type="button"
                        [class]="removeClasses"
                        [attr.aria-label]="texts.deleteAccount(data().name)"
                        (click)="remove.emit()"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                    </button>
                </div>
            }
        </header>
        <ng-template #pendingLine let-date let-days="days">
            @if (days <= warningDays) {
                <zx-badge class="w-fit" tone="warning" icon="notifications_active">{{
                    texts.pendingPayment(date | zxDate: "short", days)
                }}</zx-badge>
            } @else {
                <p class="text-body-md text-on-surface">{{ texts.pendingPayment(date | zxDate: "short", days) }}</p>
            }
        </ng-template>
    `,
})
export class AccountDetailHeaderComponent {
    readonly data = input.required<AccountSummary>();
    readonly canWrite = input(false);
    readonly remove = output();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly warningDays = WARNING_DAYS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly editClasses = `${ICON_ACTION} text-on-surface-variant hover:bg-surface-container-low`;
    protected readonly removeClasses = `${ICON_ACTION} text-error hover:bg-error-container`;
    protected readonly editLink = computed(() => modalLink("cuenta", this.data().accountId, "editar"));
    protected readonly credit = computed(() => isCredit(this.data().type));
    protected readonly charged = computed(() => chargedDebt(this.data().balanceInCents));
    protected readonly typeLabel = computed(() => TYPE_LABELS[this.data().type]);
    protected readonly typeIcon = computed(() => TYPE_ICONS[this.data().type]);
    protected readonly typeTone = computed(() => TYPE_TONES[this.data().type]);
    protected readonly cutOffBadge = computed<DaysBadge | null>(() => {
        const days = this.data().daysUntilCutOff;
        if (days === null) {
            return null;
        }
        const soon = days <= WARNING_DAYS;
        return {
            text: days === 0 ? ACCOUNT_TEXTS.cutOffToday : ACCOUNT_TEXTS.cutOffInDays(days),
            tone: soon ? "warning" : "neutral",
            icon: soon ? "schedule" : "event",
        };
    });
}
