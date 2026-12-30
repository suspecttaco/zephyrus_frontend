import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    type ElementRef,
    inject,
    Injector,
    signal,
    viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { ApiClient, type components } from "@app/core/api";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses } from "@app/shared/button/button.component";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { formatMoney } from "@app/shared/format/money";
import { ErrorStateComponent } from "@app/shared/states/error-state.component";
import { SkeletonComponent } from "@app/shared/states/skeleton.component";
import { firstValueFrom } from "rxjs";
import { DeleteAccountFormComponent } from "./delete-account-form.component";
import { DELETE_ACCOUNT_TEXTS } from "./delete-account-texts";

type Preview = components["schemas"]["AccountDeletionPreview"];
type Pending = Preview["pending"][number];

const CARD = "flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-5 sm:p-gutter-lg";
const HEADING = "font-title text-title-md text-on-surface";

function linesOf(household: Pending): string[] {
    const { netInCents, openSettlements, openLoans, openDebts } = household;
    const texts = DELETE_ACCOUNT_TEXTS;
    return [
        ...(netInCents < 0 ? [texts.owe(formatMoney(-netInCents))] : []),
        ...(netInCents > 0 ? [texts.owed(formatMoney(netInCents))] : []),
        ...(openSettlements > 0 ? [texts.settlements(openSettlements)] : []),
        ...(openLoans > 0 ? [texts.loans(openLoans)] : []),
        ...(openDebts > 0 ? [texts.debts(openDebts)] : []),
    ];
}

@Component({
    selector: "zx-delete-account-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, DeleteAccountFormComponent, ErrorStateComponent, RouterLink, SkeletonComponent],
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[53rem] flex-col gap-5 sm:gap-gutter-lg">
            <a
                class="-mb-2 inline-flex min-h-11 items-center gap-gutter-xs self-start rounded font-label text-label-lg text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                routerLink="/perfil"
                queryParamsHandling="preserve"
            >
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                <span>{{ texts.back }}</span>
            </a>
            <h1 class="font-headline text-headline-lg text-balance text-on-surface">{{ texts.title }}</h1>
            <zx-alert variant="warning">{{ texts.warning }}</zx-alert>

            <section [class]="card" aria-labelledby="delete-erased-title">
                <h2 id="delete-erased-title" [class]="heading">{{ texts.erasedTitle }}</h2>
                <ul class="m-0 flex list-disc flex-col gap-gutter-xs pl-5 text-body-md text-on-surface">
                    <li>{{ identity() }}</li>
                    @for (item of texts.erased; track item) {
                        <li>{{ item }}</li>
                    }
                </ul>
            </section>
            <section [class]="card" aria-labelledby="delete-kept-title">
                <h2 id="delete-kept-title" [class]="heading">{{ texts.keptTitle }}</h2>
                <ul class="m-0 flex list-disc flex-col gap-gutter-xs pl-5 text-body-md text-on-surface">
                    @for (item of texts.kept; track item) {
                        <li>{{ item }}</li>
                    }
                </ul>
            </section>

            @if (preview(); as data) {
                <section [class]="'zx-content-in ' + card" aria-labelledby="delete-pending-title">
                    <h2 id="delete-pending-title" [class]="heading">{{ texts.pendingTitle }}</h2>
                    @if (households().length === 0) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="nothing-pending">
                            {{ texts.nothingPending }}
                        </p>
                    } @else {
                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (household of households(); track household.id; let index = $index) {
                                <li
                                    class="zx-item-in flex min-w-0 flex-col gap-gutter-xs py-gutter-sm"
                                    data-testid="pending-household"
                                    [style.--zx-index]="index"
                                >
                                    <h3 class="m-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">
                                        {{ household.name }}
                                    </h3>
                                    <ul
                                        class="m-0 flex list-none flex-col gap-gutter-xs p-0 text-body-md tabular-nums text-on-surface-variant"
                                    >
                                        @for (line of household.lines; track line) {
                                            <li>{{ line }}</li>
                                        }
                                    </ul>
                                </li>
                            }
                        </ul>
                        <p class="m-0 font-label text-label-md text-on-surface-variant">{{ texts.pendingFoot }}</p>
                    }
                </section>
            }

            <div class="empty:hidden" aria-live="polite">
                @if (preview() && blocked()) {
                    <section [class]="'zx-content-in ' + card" aria-labelledby="delete-blocked-title">
                        <h2 #blockedTitle id="delete-blocked-title" tabindex="-1" [class]="heading">
                            {{ texts.blockedTitle }}
                        </h2>
                        @if (systemBlocked()) {
                            <div class="flex flex-col gap-gutter-sm" data-testid="system-blocker">
                                <p class="m-0 text-body-md text-on-surface">{{ texts.systemBlocker }}</p>
                                <a [class]="linkButton" routerLink="/administracion/usuarios">{{ texts.goToUsers }}</a>
                            </div>
                        }
                        @if (orphaned().length > 0) {
                            <div class="flex flex-col gap-gutter-sm" data-testid="group-blocker">
                                <p class="m-0 text-body-md text-on-surface">{{ texts.groupBlocker }}</p>
                                <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0">
                                    @for (group of orphaned(); track group.id) {
                                        <li>
                                            <a
                                                [class]="linkButton + ' [overflow-wrap:anywhere]'"
                                                [routerLink]="['/grupo', group.id, 'ajustes']"
                                                >{{ texts.manageMembers(group.name) }}</a
                                            >
                                        </li>
                                    }
                                </ul>
                            </div>
                        }
                    </section>
                }
            </div>

            @if (preview(); as data) {
                @if (!blocked()) {
                    @if (methods(); as access) {
                        <zx-delete-account-form
                            [codeRequired]="data.codeRequired"
                            [methods]="access"
                            [recheck]="recheck"
                        />
                    } @else if (methodsError()) {
                        <zx-error-state [error]="methodsError()" [retryable]="true" (retry)="loadMethods()" />
                    } @else {
                        <zx-skeleton [rows]="2" [label]="account.methodsLoading" />
                    }
                }
            } @else if (error() !== null) {
                <zx-error-state [error]="error()" [retryable]="true" (retry)="load()" />
            } @else {
                <zx-skeleton [rows]="3" [label]="texts.loading" />
            }
        </div>
    `,
})
export class DeleteAccountPageComponent {
    private readonly api = inject(ApiClient);
    private readonly injector = inject(Injector);
    private readonly blockedTitle = viewChild<ElementRef<HTMLElement>>("blockedTitle");

    private readonly store = inject(AuthMethodsStore);
    protected readonly methods = this.store.methods;
    protected readonly methodsError = this.store.error;
    // Mientras no se sabe cómo entra la cuenta se muestra el texto de siempre.
    protected readonly identity = computed(() => {
        const methods = this.methods();
        return DELETE_ACCOUNT_TEXTS.erasedIdentity(methods?.hasPassword !== false, !!methods?.google);
    });
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly texts = DELETE_ACCOUNT_TEXTS;
    protected readonly card = CARD;
    protected readonly heading = HEADING;
    protected readonly linkButton = `${buttonClasses("secondary")} w-full sm:w-auto sm:self-start`;
    protected readonly preview = signal<Preview | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly households = computed(() =>
        (this.preview()?.pending ?? [])
            .map((household) => ({ id: household.groupId, name: household.name, lines: linesOf(household) }))
            .filter((household) => household.lines.length > 0),
    );
    protected readonly blocked = computed(() => (this.preview()?.blockers.length ?? 0) > 0);
    protected readonly systemBlocked = computed(
        () => this.preview()?.blockers.some((blocker) => blocker.reason === "last_system_admin") === true,
    );
    protected readonly orphaned = computed(() =>
        (this.preview()?.blockers ?? [])
            .filter((blocker) => blocker.reason === "last_group_admin")
            .flatMap((blocker) => blocker.groups),
    );

    constructor() {
        void this.load();
        this.loadMethods();
    }

    protected loadMethods(): void {
        void this.store.load();
    }

    protected async load(): Promise<void> {
        this.error.set(null);
        try {
            this.preview.set(await this.fetch());
        } catch (error) {
            this.error.set(error);
        }
    }

    // Tras un 409 el formulario sigue en pantalla mientras se consulta: si la consulta falla, no se pierde.
    protected readonly recheck = async (): Promise<boolean> => {
        try {
            this.preview.set(await this.fetch());
        } catch {
            return false;
        }
        if (!this.blocked()) {
            return false;
        }
        afterNextRender(
            () => {
                this.blockedTitle()?.nativeElement.focus();
            },
            { injector: this.injector },
        );
        return true;
    };

    private fetch(): Promise<Preview> {
        return firstValueFrom(this.api.get("/auth/account-deletion"));
    }
}
