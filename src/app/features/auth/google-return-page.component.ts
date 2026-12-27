import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, type Params } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { GoogleSignIn, type GoogleFlow } from "@app/core/auth/google-sign-in";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { focusTitleOnChange } from "@app/shared/link-page/link-page";
import { ButtonComponent, ToastService } from "@app/shared";
import { GOOGLE_RETURN_TEXTS, googleErrorCode } from "./google-texts";

@Component({
    selector: "zx-google-return-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, LinkPageComponent],
    template: `
        <zx-link-page>
            @if (state() === "failed") {
                <div class="zx-content-in flex flex-col gap-gutter-md">
                    <h1 id="link-title" tabindex="-1" class="font-headline text-headline-md focus:outline-none">
                        {{ texts.failedTitle }}
                    </h1>
                    <p class="text-body-md text-on-surface-variant" role="alert">{{ texts.failedBody }}</p>
                    <button zxButton type="button" (click)="enter()">{{ texts.retry }}</button>
                </div>
            } @else {
                <div class="zx-content-in flex items-center justify-center gap-gutter-sm" role="status">
                    <span
                        class="material-symbols-outlined animate-spin text-primary motion-reduce:animate-none"
                        aria-hidden="true"
                        >progress_activity</span
                    >
                    <h1 id="link-title" tabindex="-1" class="font-headline text-headline-md focus:outline-none">
                        {{ texts.entering }}
                    </h1>
                </div>
            }
        </zx-link-page>
    `,
})
export class GoogleReturnPageComponent {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly google = inject(GoogleSignIn);
    private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
    private readonly flow: GoogleFlow = this.google.read();

    protected readonly texts = GOOGLE_RETURN_TEXTS;
    protected readonly state = signal<"entering" | "failed">("entering");

    constructor() {
        focusTitleOnChange(this.state);
        const error = this.params.get("error");
        if (error !== null) {
            void this.reject(error);
        } else if (this.params.get("resultado") === "ok") {
            void this.enter();
        } else {
            void this.leave(["/acceso"]);
        }
    }

    protected async enter(): Promise<void> {
        this.state.set("entering");
        await this.auth.ready;
        if (this.auth.isAuthenticated()) {
            await this.leave(["/"]);
            return;
        }
        const result = await this.auth.completeExternalSignIn(this.flow.remember);
        if (result === "failed") {
            this.state.set("failed");
            return;
        }
        if (result === "denied") {
            await this.backToAccess("sin_sesion", this.flow.modo);
            return;
        }
        this.google.clear();
        if (this.params.get("nuevo") === "1") {
            this.toasts.show({ variant: "success", message: GOOGLE_RETURN_TEXTS.created });
        }
        await this.router.navigateByUrl(this.flow.retorno ?? "/", { replaceUrl: true });
    }

    private async reject(raw: string): Promise<void> {
        await this.auth.ready;
        if (this.auth.isAuthenticated()) {
            await this.leave(["/perfil"], { google: "sesion_no_valida" });
            return;
        }
        const code = googleErrorCode(raw);
        const needsPassword = code === "cuenta_existente" || code === "cuenta_ya_vinculada";
        await this.backToAccess(code, needsPassword ? "login" : this.flow.modo);
    }

    private backToAccess(code: string, mode: GoogleFlow["modo"]): Promise<void> {
        return this.leave(["/acceso"], {
            modo: mode === "register" ? "registro" : null,
            retorno: this.flow.retorno,
            aviso: `google-${code}`,
        });
    }

    private async leave(commands: string[], queryParams: Params = {}): Promise<void> {
        this.google.clear();
        await this.router.navigate(commands, { queryParams, replaceUrl: true });
    }
}
