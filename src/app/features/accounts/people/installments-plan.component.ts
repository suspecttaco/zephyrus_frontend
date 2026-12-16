import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CardDirective, MoneyPipe } from "@app/shared";
import type { PersonalDebt } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

@Component({
    selector: "zx-debt-installments",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="installments-heading">
            <h2 id="installments-heading" class="font-headline text-title-lg text-on-surface">
                {{ texts.installmentsTitle }}
            </h2>
            <table class="w-full border-collapse text-left" data-testid="installments-table">
                <caption class="sr-only">
                    {{
                        texts.installmentsRegion
                    }}
                </caption>
                <thead class="max-sm:sr-only">
                    <tr class="border-b border-outline-variant font-label text-label-md text-on-surface-variant">
                        <th scope="col" class="py-gutter-sm pr-gutter-sm font-normal">{{ texts.installmentNumber }}</th>
                        <th scope="col" class="py-gutter-sm pr-gutter-sm font-normal">{{ texts.installmentAmount }}</th>
                        <th scope="col" class="py-gutter-sm pr-gutter-sm font-normal">
                            {{ texts.installmentCollected }}
                        </th>
                        <th scope="col" class="py-gutter-sm font-normal">{{ texts.installmentState }}</th>
                    </tr>
                </thead>
                <tbody>
                    @for (item of installments(); track item.number) {
                        <tr
                            class="zx-item-in block border-b border-outline-variant py-gutter-sm last:border-b-0 sm:table-row"
                            data-testid="installment-row"
                        >
                            <th
                                scope="row"
                                class="block py-gutter-xs pr-gutter-sm font-title text-title-md font-normal text-on-surface sm:table-cell sm:py-gutter-sm"
                            >
                                <span class="sm:hidden">{{ texts.installmentNumber }} </span>{{ item.number }}
                            </th>
                            <td
                                class="block py-gutter-xs pr-gutter-sm font-mono text-mono-md tabular-nums sm:table-cell sm:py-gutter-sm"
                            >
                                <span class="font-label text-label-md text-on-surface-variant sm:hidden"
                                    >{{ texts.installmentAmount }} </span>{{ item.amountInCents | zxMoney }}
                            </td>
                            <td
                                class="block py-gutter-xs pr-gutter-sm font-mono text-mono-md tabular-nums sm:table-cell sm:py-gutter-sm"
                            >
                                <span class="font-label text-label-md text-on-surface-variant sm:hidden"
                                    >{{ texts.installmentCollected }} </span>{{ item.collectedInCents | zxMoney }}
                            </td>
                            <td class="block py-gutter-xs sm:table-cell sm:py-gutter-sm">
                                <span
                                    class="inline-flex items-center gap-gutter-xs font-label text-label-lg"
                                    [class]="item.due ? 'text-on-surface' : 'text-on-surface-variant'"
                                    data-testid="installment-state"
                                >
                                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{
                                        item.due ? "event_available" : "schedule"
                                    }}</span>
                                    {{ item.due ? texts.due : texts.notDue }}
                                </span>
                            </td>
                        </tr>
                    }
                </tbody>
            </table>
        </section>
    `,
})
export class InstallmentsPlanComponent {
    readonly installments = input.required<NonNullable<PersonalDebt["installments"]>>();

    protected readonly texts = PEOPLE_TEXTS.debt;
}
