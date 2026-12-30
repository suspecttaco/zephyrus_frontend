import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { modalLink } from "@app/shared";
import { MOVEMENT_TEXTS } from "./movements-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const PRIMARY =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-md py-gutter-sm font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const SECONDARY =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md py-gutter-sm font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const REPORTS_PILL =
    "inline-flex min-h-9 items-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-sm font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden";

@Component({
    selector: "zx-movements-opening",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, CreateLinkComponent],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
            aria-labelledby="movements-title"
        >
            <div class="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-end">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <span
                        class="font-label text-label-md uppercase tracking-wider text-on-surface-variant tabular-nums"
                        data-testid="movements-kicker"
                        >{{ kicker() }}</span
                    >
                    <h1
                        id="movements-title"
                        class="font-headline text-headline-lg text-on-surface text-balance max-md:sr-only"
                    >
                        {{ texts.unifiedTitle }}
                    </h1>
                    <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                        {{ texts.unifiedSubtitle }}
                    </p>
                </div>
                <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm max-md:contents">
                    <a [class]="reportsPill" routerLink="/reportes" data-testid="view-my-reports">
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">bar_chart</span>
                        {{ texts.viewReports }}
                    </a>
                    @if (canWrite()) {
                        @if (tab() === "movimientos") {
                            <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm max-md:hidden">
                                <a
                                    [class]="primary"
                                    [routerLink]="registerLink"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="register-movement"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    {{ texts.register }}
                                </a>
                                <a
                                    [class]="secondary"
                                    [routerLink]="transferLink"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="transfer-movement"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                        >swap_horiz</span
                                    >
                                    {{ texts.transfer }}
                                </a>
                            </div>
                        } @else {
                            <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm">
                                <zx-create-link
                                    [link]="purchaseLink"
                                    [linkClass]="primary + ' max-md:w-full max-md:justify-center'"
                                    [blockedBy]="purchasesLimit.blockedBy()"
                                    testId="new-purchase"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    {{ texts.newInstallmentPurchase }}
                                </zx-create-link>
                            </div>
                        }
                    }
                </div>
            </div>
            <ng-content />
        </section>
    `,
})
export class MovementsOpeningComponent {
    readonly kicker = input.required<string>();
    readonly tab = input<"movimientos" | "plazos">("movimientos");
    readonly canWrite = input(false);

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly primary = PRIMARY;
    protected readonly secondary = SECONDARY;
    protected readonly reportsPill = REPORTS_PILL;
    protected readonly registerLink = modalLink("movimiento", "nuevo");
    protected readonly transferLink = modalLink("movimiento", "nuevo", { tipo: "TRANSFERENCIA" });
    protected readonly purchaseLink = modalLink("compras", "nueva");
    protected readonly purchasesLimit = limitUsage({
        noticeId: "limit-notice-purchases",
        resources: ["installment_purchases"],
        enabled: () => this.canWrite() && this.tab() === "plazos",
    });
}
