import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AvatarComponent, BadgeComponent, MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { Contact, SummaryContact } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonActionsComponent, type PersonActed } from "./person-actions.component";

export type SummaryStatus = "pending" | "failed" | "ready";

const LINK =
    "inline-flex min-h-11 items-center gap-gutter-xs rounded px-gutter-sm font-label text-label-lg text-primary underline " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-person-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, MoneyPipe, PersonActionsComponent, RouterLink, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-sm py-gutter-md sm:flex-row sm:items-center sm:justify-between" },
    template: `
        <span class="flex min-w-0 flex-1 items-start gap-gutter-md">
            <zx-avatar [name]="contact().name" tone="neutral" />
            <span class="flex min-w-0 flex-col gap-gutter-xs">
                <span
                    class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="person-name"
                    >{{ contact().name }}</span
                >
                @if (contact().email; as email) {
                    <span
                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="person-email"
                        >{{ email }}</span
                    >
                }
                @if (contact().archived) {
                    <zx-badge icon="inventory_2" data-testid="archived-badge">{{ texts.archivedBadge }}</zx-badge>
                }
            </span>
        </span>
        <span class="flex flex-col gap-gutter-xs sm:items-end">
            @if (summary() === "ready") {
                @if (entry(); as owed) {
                    <span class="flex flex-col gap-gutter-xs sm:items-end" data-testid="person-owed">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.receivable }}</span>
                        <span
                            class="w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                            data-testid="person-amount"
                            [zxValueFlash]="owed.remainingInCents"
                            >{{ owed.remainingInCents | zxMoney }}</span
                        >
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.debtsCount(owed.count)
                        }}</span>
                    </span>
                } @else {
                    <zx-badge tone="success" icon="check_circle" data-testid="person-up-to-date">{{
                        texts.upToDate
                    }}</zx-badge>
                }
            }
            <span class="flex flex-wrap items-center gap-gutter-xs">
                <a
                    [class]="linkClasses"
                    [routerLink]="['/personas', contact().id]"
                    [attr.aria-label]="texts.viewDebtsOf(contact().name)"
                    data-testid="view-person"
                    >{{ texts.viewDebts }}</a
                >
                @if (canWrite()) {
                    @if (contact().archived) {
                        <zx-person-actions [contact]="contact()" [restoreOnly]="true" (acted)="acted.emit($event)" />
                    } @else {
                        <a
                            [class]="linkClasses"
                            routerLink="/personas/deudas/nueva"
                            [queryParams]="{ persona: contact().id }"
                            [attr.aria-label]="texts.registerDebtFor(contact().name)"
                            data-testid="register-debt-person"
                            >{{ registerLabel }}</a
                        >
                    }
                }
            </span>
        </span>
    `,
})
export class PersonRowComponent {
    readonly contact = input.required<Contact>();
    readonly entry = input<SummaryContact | null>(null);
    readonly summary = input<SummaryStatus>("pending");
    readonly canWrite = input(false);
    readonly acted = output<PersonActed>();

    protected readonly texts = PEOPLE_TEXTS.list;
    protected readonly linkClasses = LINK;
    protected readonly registerLabel = PEOPLE_TEXTS.registerDebt;
}
