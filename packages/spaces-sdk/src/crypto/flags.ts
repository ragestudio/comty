import type { EncryptionPolicy } from "@comty/shared/types/e2e"

let runtimeEnabled: boolean | undefined

export interface E2EConfig {
	enabled?: boolean
}

// allow apps to force the flag after reading their own env or config
export function configureE2E(config: E2EConfig): void {
	if (typeof config.enabled === "boolean") {
		runtimeEnabled = config.enabled
	}
}

function readEnvFlag(): boolean | undefined {
	const env = (globalThis as Record<string, any>)?.process?.env

	if (!env) return undefined

	const value = env.E2E_ENABLED ?? env.VITE_E2E_ENABLED

	if (typeof value !== "string") return undefined

	return value === "true" || value === "1"
}

export function isE2EGloballyEnabled(): boolean {
	if (typeof runtimeEnabled === "boolean") return runtimeEnabled

	return readEnvFlag() ?? false
}

export interface EncryptionScope {
	enabled?: boolean
	policy?: EncryptionPolicy
}

export function isEncryptionEnabledForScope(scope?: EncryptionScope): boolean {
	if (!scope) return isE2EGloballyEnabled()
	if (scope.enabled === false) return false
	if (scope.policy === "disabled") return false
	if (scope.policy === "required") return true

	return isE2EGloballyEnabled()
}

export function resetE2EConfig(): void {
	runtimeEnabled = undefined
}
