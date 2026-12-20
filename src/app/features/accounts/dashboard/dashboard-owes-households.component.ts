import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { DIVIDED_LIST, TEXT_LINK } from "./dashboard-styles";
import type { HouseholdMonthRow } from "./owes-month";

@Component({
    selector: "zx-dashboard-owes-households",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (rows().length > 0) {
            <ul role="list" [class]="list" data-testid="owes-households">
                @for (house of rows(); track house.groupId; let i = $index) {
                    <li
                        class="zx-item-in flex items-center justify-between gap-gutter-sm py-gutter-sm md:py-2.5"
                        [style.--zx-index]="stagger(i)"
                    >
                        <div class="flex min-w-0 flex-col">
                            <span
                                class="break-words font-title text-title-md text-on-surface md:text-sm md:font-medium"
                                >{{ house.name }}</span
                            >
                            <a
                                [class]="link"
                                routerLink="/deudas"
                                [queryParams]="{ hogar: house.groupId }"
                                [attr.aria-label]="texts.viewDebtsOf(house.name)"
                                data-testid="house-debts-link"
                                >{{ texts.houseViewDebts }}</a
                            >
                        </div>
                        <span
                            class="w-fit shrink-0 rounded-sm text-right font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm md:font-normal"
                            [zxValueFlash]="house.amountInCents"
                            [zxValueFlashKey]="'owes:household:' + house.groupId"
                            data-testid="owes-household-amount"
                            >{{ house.amountInCents | zxMoney }}</span
                        >
                    </li>
                }
            </ul>
        }
    `,
})
export class DashboardOwesHouseholdsComponent {
    readonly rows = input.required<readonly HouseholdMonthRow[]>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
