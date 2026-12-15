import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterLink, RouterOutlet } from "@angular/router";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    TabsComponent,
    type TabOption,
} from "@app/shared";
import { filter, map } from "rxjs";
import { BalancesState, type BalancesView } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const TAB_MAIN = "balances";
const TAB_MINE = "mi-parte";
const TAB_PREFIX = "balances-tab";

function viewOf(url: string): BalancesView {
    return url.split(/[?#]/)[0].replace(/\/$/, "").endsWith(`/${TAB_MINE}`) ? "mine" : "main";
}

@Component({
    selector: "zx-balances-layout",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
        RouterOutlet,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="texts.subtitle">
            @if (ready()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="refresh"
                    [class]="secondaryClasses"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="refresh()"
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
            }
        </zx-page-header>

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (active.status() === "idle" || active.status() === "loading") {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="texts.noHouseTitle" [message]="texts.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
            </zx-empty-state>
        } @else {
            <p class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">{{ help() }}</p>
            <zx-tabs
                [idPrefix]="tabPrefix"
                [label]="texts.tabsLabel"
                [options]="tabOptions"
                [value]="tab()"
                (valueChange)="goTo($event)"
            />
            <div role="tabpanel" id="balances-panel" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
                <router-outlet />
            </div>
        }
    `,
})
export class BalancesLayoutComponent {
    private readonly router = inject(Router);
    private readonly document = inject(DOCUMENT);
    private readonly directory = inject(MemberDirectory);
    private readonly state = inject(BalancesState);
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects),
        ),
        { initialValue: this.router.url },
    );

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = BALANCE_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: TAB_MAIN, label: BALANCE_TEXTS.tabMain, controls: "balances-panel" },
        { value: TAB_MINE, label: BALANCE_TEXTS.tabMyShare, controls: "balances-panel" },
    ];
    protected readonly view = computed(() => viewOf(this.url()));
    protected readonly tab = computed(() => (this.view() === "mine" ? TAB_MINE : TAB_MAIN));
    protected readonly ready = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly busy = computed(() => this.state.busy(this.view()));
    protected readonly help = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.helpFallback : this.texts.help(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                    this.state.loadMembers();
                });
            }
        });
    }

    protected goTo(value: string): void {
        if (value === this.tab()) {
            return;
        }
        const inTabs = this.document.activeElement?.closest("[role='tablist']") != null;
        void this.router.navigate(value === TAB_MINE ? ["/balances", TAB_MINE] : ["/balances"]).then(() => {
            // El shell mueve el foco al contenido en cada navegación; quien cambia de pestaña con el teclado debe conservarlo.
            if (inTabs) {
                this.document.getElementById(`${TAB_PREFIX}-${value}`)?.focus({ preventScroll: true });
            }
        });
    }

    protected refresh(): void {
        this.state.reloadAll(this.view());
    }
}
