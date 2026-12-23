import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterLink, RouterOutlet, type Params } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { AlertComponent, SectionTabsComponent, type SectionTab, modalLink } from "@app/shared";
import { filter, map } from "rxjs";
import { canWritePeople } from "./people-model";
import { PeopleOverview } from "./people-overview.service";
import { PeopleSummaryComponent } from "./people-summary.component";
import { PEOPLE_TEXTS } from "./people-texts";

type Tab = "people" | "debts";

const TAB_PREFIX = "people-tab";
const PANEL_ID = "people-panel";
const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;

function tabOf(url: string): Tab {
    return url.split(/[?#]/)[0]?.replace(/\/$/, "").endsWith("/deudas") ? "debts" : "people";
}

@Component({
    selector: "zx-people-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, PeopleSummaryComponent, RouterLink, RouterOutlet, SectionTabsComponent],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                data-testid="people-opening"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                            data-testid="people-kicker"
                            >{{ texts.kicker }}</span
                        >
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface">{{ title() }}</h1>
                        <p
                            class="font-body text-body-md text-pretty text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="help"
                        >
                            {{ help() }}
                        </p>
                    </div>
                    <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm">
                        <button
                            type="button"
                            [class]="outlineClasses"
                            data-testid="refresh"
                            [attr.aria-busy]="busy() ? 'true' : null"
                            (click)="overview.refreshAll()"
                        >
                            <span
                                class="material-symbols-outlined text-[18px]"
                                [class.animate-spin]="busy()"
                                [class.motion-reduce:animate-none]="busy()"
                                aria-hidden="true"
                                >refresh</span
                            >
                            <span>{{ texts.refresh }}</span>
                        </button>
                        @if (canWrite() && tab() === "people") {
                            <a
                                [class]="primaryClasses"
                                [routerLink]="contactLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="add-person"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
                                <span>{{ texts.addPerson }}</span>
                            </a>
                        }
                        @if (canWrite() && tab() === "debts") {
                            <a
                                [class]="primaryClasses"
                                [routerLink]="debtLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="register-debt"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                <span>{{ texts.registerDebt }}</span>
                            </a>
                        }
                    </div>
                </div>
                @if (tab() === "people") {
                    <p
                        class="m-0 border-t border-outline-variant pt-gutter-sm font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="contacts-note"
                    >
                        {{ texts.contactsNote }}
                    </p>
                }
                <zx-section-tabs
                    shape="segmented"
                    [items]="tabs()"
                    [active]="tab()"
                    [ariaLabel]="texts.tabsLabel"
                    [idPrefix]="tabPrefix"
                    [panelId]="panelId"
                />
            </section>
            <div class="grid empty:hidden">
                @if (!canWrite()) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                                texts.readOnlyNote
                            }}</zx-alert>
                        </div>
                    </div>
                }
            </div>

            <zx-people-summary [state]="overview.summary.state()" (retry)="overview.load()" />
            <div role="tabpanel" [id]="panelId" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
                <router-outlet />
            </div>
        </div>
    `,
})
export class PeopleFrameComponent {
    protected readonly contactLink = modalLink("contacto", "nuevo");
    protected readonly debtLink = modalLink("deuda-personal", "nueva");
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects),
        ),
        { initialValue: this.router.url },
    );
    // Cada pestaña conserva sus propios parámetros al volver a ella.
    private readonly remembered = signal<Record<Tab, Params>>({ people: {}, debts: {} });

    protected readonly overview = inject(PeopleOverview);
    protected readonly texts = PEOPLE_TEXTS;
    protected readonly primaryClasses = PRIMARY;
    protected readonly outlineClasses = OUTLINE;
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly panelId = PANEL_ID;
    protected readonly tab = computed<Tab>(() => tabOf(this.url()));
    protected readonly tabs = computed<readonly SectionTab[]>(() => {
        const kept = this.remembered();
        return [
            { key: "people", label: PEOPLE_TEXTS.tabPeople, path: ["/contactos"], queryParams: kept.people },
            { key: "debts", label: PEOPLE_TEXTS.tabDebts, path: ["/contactos", "deudas"], queryParams: kept.debts },
        ];
    });
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly busy = computed(() => this.overview.summary.loading());
    protected readonly title = computed(() => (this.tab() === "people" ? PEOPLE_TEXTS.title : PEOPLE_TEXTS.debtsTitle));
    protected readonly help = computed(() => (this.tab() === "people" ? PEOPLE_TEXTS.help : PEOPLE_TEXTS.debtsHelp));

    constructor() {
        this.overview.load();
        effect(() => {
            const url = this.url();
            const tab = tabOf(url);
            const params = this.router.parseUrl(url).queryParams;
            untracked(() => {
                this.remembered.update((current) => ({ ...current, [tab]: params }));
            });
        });
    }
}
