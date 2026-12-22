import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterLink, RouterOutlet } from "@angular/router";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { BackToGroupComponent } from "../groups/back-to-group.component";
import { GroupPanelLink } from "../groups/group-panel-link.service";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    HeaderContext,
    SectionTabsComponent,
    type SectionTab,
} from "@app/shared";
import { filter, map } from "rxjs";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import { BalancesState, type BalancesView } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const TAB_MAIN = "balances";
const TAB_MINE = "mi-parte";
const TAB_PREFIX = "balances-tab";
const PANEL_ID = "balances-panel";

function viewOf(url: string): BalancesView {
    return url.split(/[?#]/)[0].replace(/\/$/, "").endsWith(`/${TAB_MINE}`) ? "mine" : "main";
}

@Component({
    selector: "zx-balances-layout",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BackToGroupComponent,
        BalancesSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        RouterOutlet,
        SectionTabsComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-back-to-group />
            @if (active.status() === "idle" || active.status() === "loading") {
                <zx-balances-skeleton kind="opening" />
            } @else {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-xl"
                    data-testid="balances-opening"
                >
                    <div class="flex flex-col gap-gutter-md md:flex-row md:items-center md:justify-between">
                        <div class="flex min-w-0 flex-col gap-gutter-xs">
                            <span
                                class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="balances-kicker"
                                >{{ kicker() }}</span
                            >
                            <h1 class="font-headline text-headline-lg text-balance text-on-surface max-md:sr-only">
                                {{ texts.title }}
                            </h1>
                            <h2
                                class="font-headline text-display-lg-mobile text-balance text-on-surface md:hidden"
                                aria-hidden="true"
                            >
                                {{ texts.title }}
                            </h2>
                            <p
                                class="font-body text-body-md text-pretty text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="help"
                            >
                                {{ texts.subtitle }} {{ help() }}
                            </p>
                        </div>
                        @if (ready()) {
                            <button
                                type="button"
                                class="inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs self-start whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden md:self-center"
                                data-testid="refresh"
                                [attr.aria-busy]="busy() ? 'true' : null"
                                (click)="refresh()"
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
                        }
                    </div>
                    @if (active.activeId() !== null) {
                        <zx-section-tabs
                            [items]="tabs"
                            [active]="tab()"
                            [ariaLabel]="texts.tabsLabel"
                            [idPrefix]="tabPrefix"
                            [panelId]="panelId"
                        />
                    }
                </section>

                @if (active.status() === "error") {
                    <zx-error-state (retry)="active.refresh()" />
                } @else if (active.activeId() === null) {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.noHouseTitle"
                        [message]="texts.noHouseMessage"
                    >
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
                    </zx-empty-state>
                } @else {
                    <div role="tabpanel" [id]="panelId" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
                        <router-outlet />
                    </div>
                }
            }
        </div>
    `,
})
export class BalancesLayoutComponent {
    private readonly router = inject(Router);
    private readonly directory = inject(MemberDirectory);
    private readonly state = inject(BalancesState);
    private readonly headerContext = inject(HeaderContext);
    private readonly panel = inject(GroupPanelLink);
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
    protected readonly panelId = PANEL_ID;
    protected readonly tabs: readonly SectionTab[] = [
        { key: TAB_MAIN, label: BALANCE_TEXTS.tabMain, path: "/balances" },
        { key: TAB_MINE, label: BALANCE_TEXTS.tabMyShare, path: "/balances/mi-parte" },
    ];
    protected readonly view = computed(() => viewOf(this.url()));
    protected readonly tab = computed(() => (this.view() === "mine" ? TAB_MINE : TAB_MAIN));
    protected readonly ready = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly busy = computed(() => this.state.busy(this.view()));
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.kickerFallback : this.texts.kicker(name);
    });
    protected readonly help = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.helpFallback : this.texts.help(name);
    });

    constructor() {
        effect((onCleanup) => {
            const ready = this.ready();
            onCleanup(
                this.headerContext.connect({
                    title: BALANCE_TEXTS.shellTitle,
                    backLabel: BALANCE_TEXTS.backToHome,
                    backLink: this.panel.url(),
                    ...(ready
                        ? {
                              action: {
                                  label: BALANCE_TEXTS.refresh,
                                  icon: "refresh",
                                  run: () => {
                                      this.refresh();
                                  },
                              },
                          }
                        : {}),
                }),
            );
        });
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

    protected refresh(): void {
        this.state.reloadAll(this.view());
    }
}
