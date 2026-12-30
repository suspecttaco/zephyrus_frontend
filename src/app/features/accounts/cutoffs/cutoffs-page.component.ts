import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    NOW,
    onModalOutcome,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { PaymentsTabsComponent } from "../payments-tabs.component";
import { buildCutoffRows, type CardCutoff } from "./cutoff-model";
import { CutoffCardComponent } from "./cutoff-card.component";
import { CutoffsSkeletonComponent } from "./cutoffs-skeleton.component";
import { CutoffsApi } from "./cutoffs-api.service";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cutoffs-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CutoffCardComponent,
        CutoffsSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaymentsTabsComponent,
        RouterLink,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el max-w-6xl que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <section
                class="flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
            >
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-md uppercase tracking-wider text-on-surface-variant">{{
                        texts.kicker
                    }}</span>
                    <h1 class="font-headline text-headline-lg text-on-surface text-balance">{{ texts.title }}</h1>
                    <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">{{ texts.subtitle }}</p>
                </div>
                <zx-payments-tabs active="cortes" />
            </section>

            <div id="payments-panel" role="tabpanel" aria-labelledby="payments-tab-cortes">
                @if (error() !== null) {
                    <zx-error-state [error]="error()" (retry)="load()" />
                } @else if (cutoffs() === null) {
                    <zx-cutoffs-skeleton />
                } @else if (isEmpty()) {
                    <zx-empty-state
                        class="zx-content-in"
                        icon="credit_card"
                        [title]="texts.emptyTitle"
                        [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                    >
                        @if (canWrite()) {
                            <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
                        }
                    </zx-empty-state>
                } @else {
                    <section class="zx-content-in flex flex-col gap-gutter-md" aria-labelledby="cutoff-timeline-title">
                        <h2 id="cutoff-timeline-title" class="font-headline text-headline-md text-on-surface">
                            {{ texts.timelineTitle }}
                        </h2>
                        @if (rows().length === 0) {
                            <p
                                class="m-0 rounded-lg border border-outline-variant bg-surface p-gutter-lg text-body-md text-on-surface-variant"
                            >
                                {{ texts.noCutNone }}
                            </p>
                        } @else {
                            <ol
                                role="list"
                                class="m-0 flex list-none flex-col gap-gutter-md p-0"
                                [attr.aria-label]="texts.timelineRegion"
                            >
                                @for (row of rows(); track row.id; let i = $index) {
                                    <li class="zx-item-in" [style.--zx-index]="stagger(i)">
                                        <zx-cutoff-card [row]="row" [canWrite]="canWrite()" />
                                    </li>
                                }
                            </ol>
                        }
                    </section>
                }
            </div>
        </div>
    `,
})
export class CutoffsPageComponent {
    private readonly api = inject(CutoffsApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private attempt = 0;

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly cutoffs = signal<readonly CardCutoff[] | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly accountsFailed = signal(false);

    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly rows = computed(() =>
        buildCutoffRows(this.cutoffs() ?? [], todayCivil(this.now(), this.timeZone)),
    );
    protected readonly isEmpty = computed(() => {
        if (this.accountsFailed()) {
            return false;
        }
        const cutoffs = this.cutoffs() ?? [];
        const accounts = this.accounts();
        const hasCard =
            cutoffs.some((cutoff) => isCredit(cutoff.type)) || (accounts ?? []).some((a) => isCredit(a.type));
        return !hasCard;
    });

    constructor() {
        void this.load();
        onModalOutcome(
            [
                "card-paid",
                "purchase-created",
                "purchase-updated",
                "movement-saved",
                "movement-removed",
                "recurring-confirmed",
                "personal-debt-saved",
            ],
            () => {
                void this.reload();
            },
        );
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.accountsFailed.set(false);
        this.cutoffs.set(null);
        this.accounts.set(null);
        const [cutoffs, accounts] = await Promise.allSettled([
            firstValueFrom(this.api.list()),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (cutoffs.status === "rejected") {
            this.error.set(cutoffs.reason);
            return;
        }
        this.cutoffs.set(cutoffs.value);
        if (accounts.status === "fulfilled") {
            this.accounts.set(accounts.value);
        } else {
            this.accountsFailed.set(true);
        }
    }

    // Tras pagar en el modal la lista se actualiza en su sitio, sin volver al esqueleto.
    private async reload(): Promise<void> {
        const current = ++this.attempt;
        const [cutoffs, accounts] = await Promise.allSettled([
            firstValueFrom(this.api.list()),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt || cutoffs.status === "rejected") {
            return;
        }
        this.cutoffs.set(cutoffs.value);
        if (accounts.status === "fulfilled") {
            this.accounts.set(accounts.value);
        }
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
