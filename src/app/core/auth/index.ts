export {
    AuthService,
    type AuthStatus,
    type EndReason,
    type ExternalSignInResult,
    type RestorePhase,
    type SessionUser,
    type UnauthorizedResolution,
} from "./auth.service";
export { AuthChannel } from "./auth-channel";
export { HINT_KEY, HINT_STORAGE, LIVE_COOKIE, SessionHint, type SessionMode } from "./session-hint";
export { TokenRenewer, type RenewOutcome } from "./token-renewer";
export { authGuard, anonymousGuard } from "./auth.guards";
export { authInterceptor } from "./auth.interceptor";
export { safeReturnUrl } from "./return-url";
export { ROLE_LABELS, ROLE_ORDER, type GlobalRole } from "./roles";
export { SESSION_LIFECYCLE, type SessionLifecycle } from "./session-lifecycle";
