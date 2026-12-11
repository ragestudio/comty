import { ed25519, x25519 } from "@noble/curves/ed25519.js"
import { sha256 } from "@noble/hashes/sha2.js"

import type { DeviceKeyBundle } from "@comty/shared/types/e2e"
import { buildDeviceRegistrationPayload } from "@comty/shared/utils/e2e"

import { DEVICE_ID_BYTES } from "./constants"
import {
	base64ToBytes,
	bytesToBase64,
	bytesToHex,
	isPlainObject,
	utf8ToBytes,
} from "./encoding"
import { deriveSharedKey, type DeriveKeyOptions } from "./kdf"
import { randomBytes } from "./random"

export interface DeviceIdentity {
	user_id?: string
	device_id: string
	created_at: number
	signing: {
		public_key: string
		secret_key: string
	}
	ecdh: {
		public_key: string
		secret_key: string
	}
}

export function generateDeviceId(): string {
	return bytesToHex(randomBytes(DEVICE_ID_BYTES))
}

export function createDeviceIdentity(user_id?: string): DeviceIdentity {
	const signing = ed25519.keygen()
	const ecdh = x25519.keygen()

	return {
		user_id,
		device_id: generateDeviceId(),
		created_at: Date.now(),
		signing: {
			public_key: bytesToBase64(signing.publicKey),
			secret_key: bytesToBase64(signing.secretKey),
		},
		ecdh: {
			public_key: bytesToBase64(ecdh.publicKey),
			secret_key: bytesToBase64(ecdh.secretKey),
		},
	}
}

export function computeDeviceFingerprint(
	signingPublicKey: string,
	ecdhPublicKey: string,
): string {
	return bytesToHex(sha256(utf8ToBytes(`${signingPublicKey}:${ecdhPublicKey}`)))
}

export function getDeviceFingerprint(identity: DeviceIdentity): string {
	return computeDeviceFingerprint(
		identity.signing.public_key,
		identity.ecdh.public_key,
	)
}

export function getDeviceBundle(identity: DeviceIdentity): DeviceKeyBundle {
	return {
		user_id: identity.user_id ?? "",
		device_id: identity.device_id,
		signing_public_key: identity.signing.public_key,
		ecdh_public_key: identity.ecdh.public_key,
		fingerprint: getDeviceFingerprint(identity),
	}
}

export function signPayload(
	identity: DeviceIdentity,
	payload: string | Uint8Array,
): string {
	const message = typeof payload === "string" ? utf8ToBytes(payload) : payload
	const secretKey = base64ToBytes(identity.signing.secret_key)
	const signature = ed25519.sign(message, secretKey)

	return bytesToBase64(signature)
}

export function verifyPayloadSignature(
	publicKey: string,
	payload: string | Uint8Array,
	signature: string,
): boolean {
	try {
		const message = typeof payload === "string" ? utf8ToBytes(payload) : payload

		return ed25519.verify(
			base64ToBytes(signature),
			message,
			base64ToBytes(publicKey),
		)
	} catch {
		return false
	}
}

// signs the canonical registration payload accepted by the keys service
export interface DeviceRegistrationOptions {
	signed_prekey?: string
	supported_schemes?: string[]
}

export function signDeviceRegistration(
	identity: DeviceIdentity,
	options: DeviceRegistrationOptions = {},
): string {
	return signPayload(
		identity,
		buildDeviceRegistrationPayload({
			user_id: identity.user_id ?? "",
			device_id: identity.device_id,
			signing_public_key: identity.signing.public_key,
			ecdh_public_key: identity.ecdh.public_key,
			signed_prekey: options.signed_prekey,
			supported_schemes: options.supported_schemes,
		}),
	)
}

export function deriveDeviceSharedKey(
	identity: DeviceIdentity,
	peerEcdhPublicKey: string,
	options?: DeriveKeyOptions,
): Uint8Array {
	return deriveSharedKey(
		base64ToBytes(identity.ecdh.secret_key),
		base64ToBytes(peerEcdhPublicKey),
		options,
	)
}

// stable short value used to verify a peer identity out of band
export function computeSafetyNumber(
	leftPublicKey: string,
	rightPublicKey: string,
): string {
	const sorted = [leftPublicKey, rightPublicKey].sort()

	return bytesToHex(sha256(utf8ToBytes(sorted.join(":")))).slice(0, 60)
}

export function serializeDeviceIdentity(identity: DeviceIdentity): string {
	return JSON.stringify(identity)
}

export function isDeviceIdentity(value: unknown): value is DeviceIdentity {
	if (!isPlainObject(value)) return false
	if (typeof value.device_id !== "string") return false
	if (typeof value.created_at !== "number") return false
	if (!isPlainObject(value.signing) || !isPlainObject(value.ecdh)) return false

	return (
		typeof value.signing.public_key === "string" &&
		typeof value.signing.secret_key === "string" &&
		typeof value.ecdh.public_key === "string" &&
		typeof value.ecdh.secret_key === "string"
	)
}

export function parseDeviceIdentity(value: string): DeviceIdentity {
	const parsed = JSON.parse(value)

	if (!isDeviceIdentity(parsed)) {
		throw new Error("invalid device identity")
	}

	return parsed
}
