import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterLink, RouterOutlet } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { AlertComponent, buttonClasses, PageHeaderComponent, TabsComponent, type TabOption } from "@app/shared";
import { filter, map } from "rxjs";
import { canWritePeople } from "./people-model";
import { PeopleOverview } from "./people-overview.service";
import { PeopleSummaryComponent } from "./people-summary.component";
import { PEOPLE_TEXTS } from "./people-texts";

type Tab = "people" | "debts";

const TAB_PREFIX = "people-tab";

function tabOf(url: string): Tab {
    return url.split(/[?#]/)[0]?.replace(/\/$/, "").endsWith("/deudas") ? "debts" : "people";
}

@Component({
    selector: "zx-people-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, PageHeaderComponent, PeopleSummaryComponent, RouterLink, RouterOutlet, TabsComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="help()">
            <button
                zxPageActions
                type="button"
                data-testid="refresh"
                [class]="secondaryClasses"
                [attr.aria-busy]="busy() ? 'true' : null"
                (click)="overview.refreshAll()"
            >
                <span
                    class="material-symbols-outlined text-title-md"
                    [class.animate-spin]="busy()"
                    [class.motion-reduce:animate-none]="busy()"
                    aria-hidden="true"
                    >refresh</span
                >
                {{ texts.refresh }}
            </button>
            @if (canWrite() && tab() === "people") {
                <a zxPageActions [class]="primaryClasses" routerLink="/personas/nueva" data-testid="add-person">{{
                    texts.addPerson
                }}</a>
            }
            @if (canWrite() && tab() === "debts") {
                <a
                    zxPageActions
                    [class]="primaryClasses"
                    routerLink="/personas/deudas/nueva"
                    data-testid="register-debt"
                    >{{ texts.registerDebt }}</a
                >
            }
        </zx-page-header>

        @if (tab() === "people") {
            <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="contacts-note">
                {{ texts.contactsNote }}
            </p>
        }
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

        <zx-tabs
            [idPrefix]="tabPrefix"
            [label]="texts.tabsLabel"
            [options]="tabOptions"
            [value]="tab()"
            (valueChange)="goTo($event)"
        />
        <zx-people-summary [state]="overview.summary.state()" (retry)="overview.load()" />
        <div role="tabpanel" id="people-panel" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
            <router-outlet />
        </div>
    `,
})
export class PeopleFrameComponent {
    private readonly router = inject(Router);
    private readonly document = inject(DOCUMENT);
    private readonly auth = inject(AuthService);
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects),
        ),
        { initialValue: this.router.url },
    );
    // Cada pestaña conserva sus propios parámetros al volver a ella.
    private readonly remembered: Record<Tab, Record<string, string>> = { people: {}, debts: {} };

    protected readonly overview = inject(PeopleOverview);
    protected readonly texts = PEOPLE_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "people", label: PEOPLE_TEXTS.tabPeople, controls: "people-panel" },
        { value: "debts", label: PEOPLE_TEXTS.tabDebts, controls: "people-panel" },
    ];
    protected readonly tab = computed<Tab>(() => tabOf(this.url()));
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly busy = computed(() => this.overview.summary.loading());
    protected readonly title = computed(() => (this.tab() === "people" ? PEOPLE_TEXTS.title : PEOPLE_TEXTS.debtsTitle));
    protected readonly help = computed(() => (this.tab() === "people" ? PEOPLE_TEXTS.help : PEOPLE_TEXTS.debtsHelp));

    constructor() {
        this.overview.load();
    }

    protected goTo(value: string): void {
        const next: Tab = value === "debts" ? "debts" : "people";
        if (next === this.tab()) {
            return;
        }
        this.remembered[this.tab()] = this.router.parseUrl(this.url()).queryParams;
        const inTabs = this.document.activeElement?.closest("[role='tablist']") != null;
        void this.router
            .navigate(next === "debts" ? ["/personas", "deudas"] : ["/personas"], {
                queryParams: this.remembered[next],
                replaceUrl: true,
            })
            .then(() => {
                // El shell mueve el foco al contenido en cada navegación; quien cambia de pestaña con el teclado debe conservarlo.
                if (inTabs) {
                    this.document.getElementById(`${TAB_PREFIX}-${next}`)?.focus({ preventScroll: true });
                }
            });
    }
}
