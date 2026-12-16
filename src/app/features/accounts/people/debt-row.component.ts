import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AvatarComponent,
    DatePipe,
    formatMoney,
    MoneyPipe,
    ProgressBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { DebtStatusComponent } from "./debt-status.component";
import { originShort, progressOf, type PersonalDebt } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

@Component({
    selector: "zx-personal-debt-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        DatePipe,
        DebtStatusComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <a
            class="flex min-h-11 flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
            [routerLink]="['/personas/deudas', debt().id]"
            data-testid="debt-link"
        >
            <span class="flex min-w-0 flex-1 items-start gap-gutter-md">
                @if (showPerson()) {
                    <zx-avatar size="sm" tone="neutral" [name]="debt().contact.name" />
                }
                <span class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                    <span
                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="debt-concept"
                        >{{ debt().concept }}</span
                    >
                    @if (showPerson()) {
                        <span
                            class="font-label text-label-lg text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debt-person"
                            >{{ debt().contact.name }}</span
                        >
                    }
                    <span class="flex flex-wrap items-center gap-gutter-xs">
                        <zx-personal-debt-status [status]="debt().status" />
                    </span>
                    @if (progress().collected > 0) {
                        <span class="flex flex-col gap-gutter-xs" data-testid="debt-progress">
                            <zx-progress-bar [label]="texts.progress" [value]="progress().fraction * 100" />
                            <span class="font-label text-label-md text-on-surface-variant">{{ collectedText() }}</span>
                        </span>
                    }
                    <span
                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="debt-origin"
                        >{{ origin() }}</span
                    >
                    <span class="font-label text-label-md text-on-surface-variant" data-testid="debt-date">{{
                        debt().date | zxDate
                    }}</span>
                    @if (debt().status === "CANCELLED" && debt().cancelReason === "PURCHASE_CANCELLED") {
                        <span
                            class="font-label text-label-md text-on-surface-variant"
                            data-testid="debt-purchase-cancelled"
                            >{{ texts.purchaseCancelled }}</span
                        >
                    }
                    @if (showDueNow()) {
                        <span class="font-label text-label-md text-on-surface" data-testid="debt-due-now">{{
                            texts.dueNow(dueNowText())
                        }}</span>
                    }
                </span>
            </span>
            <span
                class="font-mono text-mono-md tabular-nums text-on-surface sm:shrink-0 sm:text-right"
                [class.pl-12]="showPerson()"
                [class.sm:pl-0]="showPerson()"
                data-testid="debt-amount"
            >
                @switch (debt().status) {
                    @case ("ACTIVE") {
                        <span class="rounded-sm" data-testid="debt-pending" [zxValueFlash]="debt().remainingInCents">{{
                            debt().remainingInCents | zxMoney
                        }}</span>
                    }
                    @case ("CANCELLED") {
                        <span data-testid="debt-cancelled-label">{{ texts.cancelledLabel }}</span>
                    }
                    @default {
                        <span class="rounded-sm" [zxValueFlash]="debt().amountInCents">{{
                            debt().amountInCents | zxMoney
                        }}</span>
                    }
                }
            </span>
        </a>
    `,
})
export class DebtRowComponent {
    readonly debt = input.required<PersonalDebt>();
    readonly showPerson = input(true);

    protected readonly texts = PEOPLE_TEXTS.debts;
    protected readonly progress = computed(() => progressOf(this.debt()));
    protected readonly origin = computed(() => originShort(this.debt()));
    protected readonly collectedText = computed(() =>
        this.texts.collectedOf(formatMoney(this.progress().collected), formatMoney(this.progress().total)),
    );
    protected readonly showDueNow = computed(() => {
        const debt = this.debt();
        return debt.status === "ACTIVE" && debt.dueNowInCents !== debt.remainingInCents;
    });
    protected readonly dueNowText = computed(() => formatMoney(this.debt().dueNowInCents));
}
