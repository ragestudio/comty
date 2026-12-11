import type { EncryptionEnvelope } from "@comty/shared/types/e2e"

import { CRYPTO_ENVELOPE_VERSION } from "./constants"
import {
	base64ToBytes,
	bytesToBase64,
	bytesToUtf8,
	isPlainObject,
	utf8ToBytes,
} from "./encoding"

export interface CreateEnvelopeInput {
	scheme: string
	key_id: string
	sender_device_id: string
	header: Record<string, unknown> | string
	ciphertext: string | Uint8Array
	version?: number
}

export function encodeEnvelopeHeader(header: Record<string, unknown>): string {
	return bytesToBase64(utf8ToBytes(JSON.stringify(header)))
}

export function decodeEnvelopeHeader<T = Record<string, unknown>>(
	envelope: EncryptionEnvelope,
): T {
	return JSON.parse(bytesToUtf8(base64ToBytes(envelope.header))) as T
}

export function createEnvelope(input: CreateEnvelopeInput): EncryptionEnvelope {
	const header =
		typeof input.header === "string"
			? input.header
			: encodeEnvelopeHeader(input.header)

	const ciphertext =
		typeof input.ciphertext === "string"
			? input.ciphertext
			: bytesToBase64(input.ciphertext)

	return {
		scheme: input.scheme,
		version: input.version ?? CRYPTO_ENVELOPE_VERSION,
		key_id: input.key_id,
		sender_device_id: input.sender_device_id,
		header,
		ciphertext,
	}
}

export function isEncryptionEnvelope(
	value: unknown,
): value is EncryptionEnvelope {
	if (!isPlainObject(value)) return false

	return (
		typeof value.scheme === "string" &&
		typeof value.version === "number" &&
		typeof value.key_id === "string" &&
		typeof value.sender_device_id === "string" &&
		typeof value.header === "string" &&
		typeof value.ciphertext === "string"
	)
}

export function assertEncryptionEnvelope(
	value: unknown,
): asserts value is EncryptionEnvelope {
	if (!isEncryptionEnvelope(value)) {
		throw new Error("invalid encryption envelope")
	}
}

export function serializeEnvelope(envelope: EncryptionEnvelope): string {
	return JSON.stringify(envelope)
}

export function parseEnvelope(value: string): EncryptionEnvelope {
	const parsed = JSON.parse(value)

	assertEncryptionEnvelope(parsed)

	return parsed
}
