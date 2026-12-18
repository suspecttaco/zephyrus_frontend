export {
    BACKOFF_MS,
    IDLE_MS,
    MAX_ATTEMPTS,
    PING_STORAGE,
    PROBE_TIMEOUT_MS,
    RECOVERED_MS,
    WAKE_TIMEOUT_MS,
    classifyFailure,
    parseHealth,
    type ConnectionOutcome,
    type DatabaseState,
    type FailureClass,
} from "./connection-model";
export { ConnectionMonitor, type ConnectionPhase } from "./connection-monitor.service";
export { CONNECTION_PROBE, connectionInterceptor } from "./connection.interceptor";
export { CONNECTION_TEXTS } from "./connection-texts";
export { IdlePing, PING_STORE } from "./idle-ping.service";
