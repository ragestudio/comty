import type { EncryptionEnvelope } from "@comty/shared/types/e2e"

export interface EncryptMessageInput {
	plaintext: string
	key_id: string
	sender_device_id: string
	header?: Record<string, unknown>
	context?: Record<string, unknown>
}

export interface DecryptMessageContext {
	key_id: string
	context?: Record<string, unknown>
}

export interface DecryptedMessage {
	plaintext: string
	header?: Record<string, unknown>
	context?: Record<string, unknown>
}

export interface CryptoProvider {
	scheme: string
	encryptMessage(input: EncryptMessageInput): Promise<EncryptionEnvelope>
	decryptMessage(
		envelope: EncryptionEnvelope,
		context: DecryptMessageContext,
	): Promise<DecryptedMessage>
}

const providers = new Map<string, CryptoProvider>()

export function registerCryptoProvider(provider: CryptoProvider): void {
	if (!provider || typeof provider.scheme !== "string") {
		throw new Error("crypto provider must define a scheme")
	}

	providers.set(provider.scheme, provider)
}

export function unregisterCryptoProvider(scheme: string): boolean {
	return providers.delete(scheme)
}

export function getCryptoProvider(scheme: string): CryptoProvider | undefined {
	return providers.get(scheme)
}

export function hasCryptoProvider(scheme: string): boolean {
	return providers.has(scheme)
}

export function listCryptoProviders(): string[] {
	return Array.from(providers.keys())
}
