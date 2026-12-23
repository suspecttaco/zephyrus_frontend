import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AvatarComponent, BadgeComponent, MoneyPipe, ValueFlashDirective, modalLink } from "@app/shared";
import type { Contact, SummaryContact } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonActionsComponent, type PersonActed } from "./person-actions.component";

export type SummaryStatus = "pending" | "failed" | "ready";

const LINK =
    "inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:-my-1 md:min-h-6";

@Component({
    selector: "zx-person-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, MoneyPipe, PersonActionsComponent, RouterLink, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        <article class="flex flex-col gap-gutter-md py-gutter-md sm:flex-row sm:items-center sm:justify-between">
            <a
                class="group flex min-w-0 items-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                [routerLink]="['/contactos', contact().id]"
                data-testid="person-link"
            >
                <zx-avatar size="lg" tone="neutral" [name]="contact().name" />
                <span class="flex min-w-0 flex-col">
                    <span
                        class="font-label text-title-md text-on-surface transition duration-state-change group-hover:text-primary [overflow-wrap:anywhere]"
                        data-testid="person-name"
                        >{{ contact().name }}</span
                    >
                    @if (contact().email; as email) {
                        <span
                            class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="person-email"
                            >{{ email }}</span
                        >
                    }
                    @if (contact().archived) {
                        <zx-badge class="mt-1" icon="inventory_2" [compact]="true" data-testid="archived-badge">{{
                            texts.archivedBadge
                        }}</zx-badge>
                    }
                </span>
            </a>
            <div class="flex shrink-0 flex-col gap-gutter-xs sm:items-end">
                @if (summary() === "ready") {
                    @if (entry(); as owed) {
                        <span class="flex flex-col sm:items-end" data-testid="person-owed">
                            <span class="font-label text-label-sm text-on-surface-variant">{{ texts.receivable }}</span>
                            <span
                                class="w-fit rounded-sm font-mono text-title-md font-medium tabular-nums text-on-surface"
                                data-testid="person-amount"
                                [zxValueFlash]="owed.remainingInCents"
                                >{{ owed.remainingInCents | zxMoney }}</span
                            >
                            <span class="font-label text-label-sm tabular-nums text-on-surface-variant">{{
                                texts.debtsCount(owed.count)
                            }}</span>
                        </span>
                    } @else {
                        <zx-badge tone="success" icon="check_circle" [compact]="true" data-testid="person-up-to-date">{{
                            texts.upToDate
                        }}</zx-badge>
                    }
                }
                <span class="flex items-center gap-gutter-md">
                    <a
                        [class]="linkClasses"
                        [routerLink]="['/contactos', contact().id]"
                        [attr.aria-label]="texts.viewDebtsOf(contact().name)"
                        data-testid="view-person"
                        >{{ texts.viewDebts }}</a
                    >
                    @if (canWrite()) {
                        @if (contact().archived) {
                            <zx-person-actions
                                [contact]="contact()"
                                [restoreOnly]="true"
                                (acted)="acted.emit($event)"
                            />
                        } @else {
                            <a
                                [class]="linkClasses"
                                [routerLink]="debtLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                [attr.aria-label]="texts.registerDebtFor(contact().name)"
                                data-testid="register-debt-person"
                                >{{ registerLabel }}</a
                            >
                        }
                    }
                </span>
            </div>
        </article>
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
    protected readonly debtLink = computed(() => modalLink("deuda-personal", "nueva", { persona: this.contact().id }));
}
