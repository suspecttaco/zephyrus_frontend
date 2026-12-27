import { HttpClient } from "@angular/common/http";
import { computed, inject, Injectable, signal } from "@angular/core";
import { API_BASE_URL, toApiError, type ApiError } from "@app/core/api";
import type { paths } from "@app/core/api/generated/schema";
import { AuthService } from "@app/core/auth";
import { firstValueFrom } from "rxjs";
import { EmailCooldowns, RESEND_SECONDS, type EmailCooldown } from "../email-cooldown.service";

type ChangeCodeBody = paths["/auth/change-code"]["post"]["requestBody"]["content"]["application/json"];
export type CodePurpose = ChangeCodeBody["purpose"];
export type CodeRequestOutcome = "sent" | "not_required" | "limited" | "busy" | ApiError;

interface CodeStep {
    readonly sent: boolean;
    // El servidor pidió un código que la pantalla no había ofrecido.
    readonly demanded: boolean;
}

// Se provee en cada formulario: el paso no sobrevive a la vista; la espera sí.
@Injectable()
export class EmailCodeRequest {
    private readonly http = inject(HttpClient);
    private readonly url = `${inject(API_BASE_URL)}/auth/change-code`;
    private readonly auth = inject(AuthService);
    private readonly cooldowns = inject(EmailCooldowns);

    private readonly pending = signal(false);
    private readonly step = signal<CodeStep | null>(null);

    readonly sending = this.pending.asReadonly();
    readonly active = computed(() => this.step() !== null);
    readonly sent = computed(() => this.step()?.sent === true);
    readonly demanded = computed(() => this.step()?.demanded === true);
    readonly resendError = signal<string | null>(null);
    readonly announcement = signal("");

    cooldown(purpose: CodePurpose): EmailCooldown {
        return this.cooldowns.get(`code-${purpose}`, this.auth.user()?.id ?? null);
    }

    limited(purpose: CodePurpose): boolean {
        const wait = this.cooldown(purpose);
        return wait.active() && wait.kind() === "limited";
    }

    open(step: Partial<CodeStep> = {}): void {
        this.step.set({ sent: false, demanded: false, ...step });
    }

    close(): void {
        this.step.set(null);
        this.resendError.set(null);
        this.announcement.set("");
    }

    finish(purpose: CodePurpose): void {
        this.cooldown(purpose).clear();
        this.close();
    }

    // Un envío reciente sigue valiendo: no se pide otro.
    async advance(purpose: CodePurpose, currentPassword: string | null): Promise<CodeRequestOutcome> {
        const wait = this.cooldown(purpose);
        return wait.active() && wait.kind() === "sent" ? "sent" : this.request(purpose, currentPassword);
    }

    async request(purpose: CodePurpose, currentPassword: string | null): Promise<CodeRequestOutcome> {
        if (this.pending()) {
            return "busy";
        }
        this.pending.set(true);
        const wait = this.cooldown(purpose);
        const body: ChangeCodeBody = { purpose, ...(currentPassword === null ? {} : { currentPassword }) };
        try {
            const response = await firstValueFrom(this.http.post(this.url, body, { observe: "response" }));
            if (response.status === 204) {
                return "not_required";
            }
            wait.start(RESEND_SECONDS, "sent");
            return "sent";
        } catch (caught) {
            const error = toApiError(caught);
            if (error.status !== 429) {
                return error;
            }
            wait.start(error.retryAfterSeconds ?? RESEND_SECONDS, "limited");
            return "limited";
        } finally {
            this.pending.set(false);
        }
    }
}
