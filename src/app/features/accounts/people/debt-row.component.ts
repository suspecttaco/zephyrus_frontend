import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AvatarComponent,
    DatePipe,
    DebtDueLineComponent,
    formatMoney,
    MoneyPipe,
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
        DebtDueLineComponent,
        DebtStatusComponent,
        MoneyPipe,
        NgTemplateOutlet,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block min-w-0" },
    template: `
        @if (variant() === "card") {
            <a
                class="flex min-w-0 flex-col gap-gutter-md rounded-md border border-outline-variant bg-surface-container-low p-gutter-md transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
                [routerLink]="['/contactos/deudas', debt().id]"
                data-testid="debt-link"
            >
                <span class="flex min-w-0 max-w-2xl flex-1 flex-col gap-1">
                    <span
                        class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="debt-concept"
                        >{{ debt().concept }}</span
                    >
                    <span class="flex items-center gap-gutter-xs">
                        <zx-personal-debt-status [status]="debt().status" />
                    </span>
                    @if (progress().collected > 0) {
                        <span
                            class="mt-1 block h-2 w-full overflow-hidden rounded-full bg-surface-container"
                            data-testid="debt-progress"
                            role="progressbar"
                            aria-valuemin="0"
                            aria-valuemax="100"
                            [attr.aria-valuenow]="progress().fraction * 100"
                            [attr.aria-label]="texts.progress"
                        >
                            <span
                                class="zx-bar-fill block h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                                [style.width.%]="progress().fraction * 100"
                            ></span>
                        </span>
                    }
                    <span
                        class="font-label text-label-sm tabular-nums text-on-surface-variant [overflow-wrap:anywhere]"
                    >
                        @if (progress().collected > 0) {
                            <span data-testid="debt-collected">{{ collectedText() }}</span>
                            ·
                        }
                        <span data-testid="debt-origin">{{ origin() }}</span> ·
                        <span data-testid="debt-date">{{ debt().date | zxDate }}</span></span
                    >
                    @if (debt().status === "ACTIVE" && debt().dueDate !== null) {
                        <zx-debt-due-line
                            class="font-label text-label-sm text-on-surface-variant"
                            [dueDate]="debt().dueDate"
                            [open]="true"
                        />
                    }
                    @if (debt().status === "CANCELLED" && debt().cancelReason === "PURCHASE_CANCELLED") {
                        <span
                            class="font-label text-label-sm text-on-surface-variant"
                            data-testid="debt-purchase-cancelled"
                            >{{ texts.purchaseCancelled }}</span
                        >
                    }
                    @if (showDueNow()) {
                        <span class="font-label text-label-sm text-on-surface" data-testid="debt-due-now">{{
                            texts.dueNow(dueNowText())
                        }}</span>
                    }
                </span>
                <ng-container [ngTemplateOutlet]="amount" />
            </a>
        } @else {
            <a
                class="-mx-gutter-sm flex min-w-0 flex-col gap-gutter-md rounded px-gutter-sm py-gutter-md transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
                [routerLink]="['/contactos/deudas', debt().id]"
                data-testid="debt-link"
            >
                <span class="flex min-w-0 flex-1 items-start gap-gutter-md">
                    @if (showPerson()) {
                        <zx-avatar size="lg" tone="neutral" [name]="debt().contact.name" />
                    }
                    <span class="flex min-w-0 flex-1 flex-col gap-1">
                        <span
                            class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                            data-testid="debt-concept"
                            >{{ debt().concept }}</span
                        >
                        @if (showPerson()) {
                            <span
                                class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="debt-person"
                                >{{ debt().contact.name }}</span
                            >
                        }
                        <span class="flex flex-wrap items-center gap-gutter-xs">
                            <zx-personal-debt-status [status]="debt().status" />
                        </span>
                        @if (progress().collected > 0) {
                            <span
                                class="mt-1 block h-2 w-full overflow-hidden rounded-full bg-surface-container"
                                data-testid="debt-progress"
                                role="progressbar"
                                aria-valuemin="0"
                                aria-valuemax="100"
                                [attr.aria-valuenow]="progress().fraction * 100"
                                [attr.aria-label]="texts.progress"
                            >
                                <span
                                    class="zx-bar-fill block h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                                    [style.width.%]="progress().fraction * 100"
                                ></span>
                            </span>
                        }
                        <span
                            class="font-label text-label-sm tabular-nums text-on-surface-variant [overflow-wrap:anywhere]"
                        >
                            @if (progress().collected > 0) {
                                <span data-testid="debt-collected">{{ collectedText() }}</span>
                                ·
                            }
                            <span data-testid="debt-origin">{{ origin() }}</span> ·
                            <span data-testid="debt-date">{{ debt().date | zxDate }}</span></span
                        >
                        @if (debt().status === "ACTIVE" && debt().dueDate !== null) {
                            <zx-debt-due-line
                                class="font-label text-label-sm text-on-surface-variant"
                                [dueDate]="debt().dueDate"
                                [open]="true"
                            />
                        }
                        @if (debt().status === "CANCELLED" && debt().cancelReason === "PURCHASE_CANCELLED") {
                            <span
                                class="font-label text-label-sm text-on-surface-variant"
                                data-testid="debt-purchase-cancelled"
                                >{{ texts.purchaseCancelled }}</span
                            >
                        }
                        @if (showDueNow()) {
                            <span class="font-label text-label-sm text-on-surface" data-testid="debt-due-now">{{
                                texts.dueNow(dueNowText())
                            }}</span>
                        }
                    </span>
                </span>
                <ng-container [ngTemplateOutlet]="amount" />
            </a>
        }
        <ng-template #amount>
            <span
                class="font-mono text-title-md font-medium tabular-nums text-on-surface sm:shrink-0 sm:self-center"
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
        </ng-template>
    `,
})
export class DebtRowComponent {
    readonly debt = input.required<PersonalDebt>();
    readonly showPerson = input(true);
    // «card» es la tarjeta de «Deudas de este contacto»; la fila plana es la de las listas.
    readonly variant = input<"row" | "card">("row");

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
