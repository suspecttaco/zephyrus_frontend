import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-own-owed-legend",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <ul class="m-0 flex list-none flex-wrap gap-x-gutter-md gap-y-gutter-xs p-0">
            <li class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                <span class="h-2.5 w-4 shrink-0 rounded-full bg-primary" aria-hidden="true"></span>
                {{ texts.cardOwnShare }}
                <span
                    class="zx-content-in w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                    [attr.data-testid]="ownTestId()"
                    [zxValueFlash]="own()"
                    [zxValueFlashKey]="ownKey()"
                >
                    {{ own() | zxMoney }}
                </span>
            </li>
            <li class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                <span
                    class="zx-owed-stripes h-2.5 w-4 shrink-0 rounded-full bg-surface-container"
                    aria-hidden="true"
                ></span>
                {{ texts.cardOwed }}
                <span
                    class="zx-content-in w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                    [attr.data-testid]="owedTestId()"
                    [zxValueFlash]="owed()"
                    [zxValueFlashKey]="owedKey()"
                >
                    {{ owed() | zxMoney }}
                </span>
            </li>
        </ul>
    `,
})
export class OwnOwedLegendComponent {
    readonly own = input.required<number>();
    readonly owed = input.required<number>();
    readonly ownTestId = input.required<string>();
    readonly owedTestId = input.required<string>();
    readonly ownKey = input.required<string>();
    readonly owedKey = input.required<string>();

    protected readonly texts = DASHBOARD_TEXTS;
}
