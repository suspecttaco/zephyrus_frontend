import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { DatePipe, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { CARD_TEXTS } from "./card-texts";
import type { StatementView } from "./card-model";

const WARNING_DAYS = 3;

@Component({
    selector: "zx-card-statement",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (statement(); as data) {
            <section
                class="zx-content-in flex flex-col gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                [attr.aria-label]="texts.statementRegion"
                data-testid="statement"
            >
                <div class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs">
                    @if (data.cutOffDate; as cutOff) {
                        <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                            texts.statementClosed(cutOff | zxDate: "medium")
                        }}</span>
                    }
                    @if (data.dueDate; as due) {
                        <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                            texts.statementDue(due | zxDate: "medium")
                        }}</span>
                        @if (dueBadge(); as badge) {
                            <span
                                class="inline-flex items-center rounded-full px-gutter-sm py-0.5 font-label text-label-sm tabular-nums"
                                [class]="badge.classes"
                                data-testid="statement-due"
                                >{{ badge.text }}</span
                            >
                        }
                    }
                </div>
                <dl class="m-0 grid grid-cols-2 gap-gutter-sm md:grid-cols-4">
                    <div class="flex flex-col gap-gutter-xs" data-testid="statement-balance">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.statementBalance }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                            [zxValueFlash]="data.balanceInCents"
                            [zxValueFlashKey]="accountId() + ':statement-balance'"
                        >
                            {{ data.balanceInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs" data-testid="statement-paid">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.statementPaid }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                            [zxValueFlash]="data.paidInCents"
                            [zxValueFlashKey]="accountId() + ':statement-paid'"
                        >
                            {{ data.paidInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs" data-testid="statement-payable">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.statementPayable }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                            [class]="data.owes ? 'text-error' : 'text-on-surface'"
                            [zxValueFlash]="data.payableInCents"
                            [zxValueFlashKey]="accountId() + ':statement-payable'"
                        >
                            {{ data.payableInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs" data-testid="statement-unbilled">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.statementUnbilled }}</dt>
                        <dd
                            class="m-0 w-fit rounded-sm font-mono text-mono-md text-on-surface tabular-nums"
                            [zxValueFlash]="data.unbilledInCents"
                            [zxValueFlashKey]="accountId() + ':statement-unbilled'"
                        >
                            {{ data.unbilledInCents | zxMoney }}
                        </dd>
                    </div>
                </dl>
            </section>
        }
    `,
})
export class CardStatementComponent {
    readonly statement = input.required<StatementView | null>();
    readonly accountId = input.required<string>();

    protected readonly texts = CARD_TEXTS;
    protected readonly dueBadge = computed(() => {
        const days = this.statement()?.days;
        if (days === null || days === undefined) {
            return null;
        }
        if (days < 0) {
            return { text: ACCOUNT_TEXTS.overdueBadge(-days), classes: "bg-error-container text-on-error-container" };
        }
        return {
            text: ACCOUNT_TEXTS.paymentDueBadge(days),
            classes:
                days <= WARNING_DAYS
                    ? "bg-warning-container text-on-warning-container"
                    : "bg-surface-container text-on-surface-variant",
        };
    });
}
