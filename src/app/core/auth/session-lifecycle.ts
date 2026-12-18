import { InjectionToken } from "@angular/core";
import type { SessionUser } from "./auth.service";

export interface SessionLifecycle {
    onStart(user: SessionUser): Promise<void>;
    onEnd(): void;
}

export const SESSION_LIFECYCLE = new InjectionToken<readonly SessionLifecycle[]>("SESSION_LIFECYCLE");
