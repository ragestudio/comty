import { encryptAEAD, decryptAEADToText } from "./aead"
import {
	computeDeviceFingerprint,
	getDeviceFingerprint,
	signPayload,
	verifyPayloadSignature,
	type DeviceIdentity,
} from "./identity"
import { sealKeyForDevice, unsealKeyForDevice, type SealedKey } from "./sealed"
import { randomBytes } from "./random"

export const DM_SCHEME = "x25519-xchacha20poly1305"
export const DM_ENVELOPE_VERSION = 1
export const DM_WRAP_INFO = "comty:e2e:dm:wrap"

export interface DmAttachmentMeta {
	url: string
	hash?: string
	mime?: string
	size?: string
	// reserved for a future client side attachment encryption
	encrypted?: string
	digest?: string
}

export interface DmPlaintextPayload {
	text?: string
	attachments?: DmAttachmentMeta[]
	sticker?: string
}

export interface DmDeviceTarget {
	user_id: string
	device_id: string
	ecdh_public_key: string
}

export interface DmEncryptInput {
	identity: DeviceIdentity
	from_user_id: string
	to_user_id: string
	nonce: string
	targets: DmDeviceTarget[]
	payload: DmPlaintextPayload
}

export interface DmEncryptedMessage {
	message: string
	encryption: "e2e"
	encryption_scheme: string
	key_id: string
	sender_device_id: string
	encryption_meta: string
}

export interface DmDecryptResult {
	decrypted: boolean
	text?: string
	attachments?: DmAttachmentMeta[]
	sticker?: string
	verified?: boolean
	error?: string
}

interface DmWrappedKey extends SealedKey {
	user_id: string
	device_id: string
}

export interface DmHeader {
	v: number
	scheme: string
	from_user_id: string
	to_user_id: string
	nonce: string
	content_nonce: string
	sender_device_id: string
	sender_signing_public_key: string
	sender_ecdh_public_key: string
	sender_fingerprint: string
	keys: DmWrappedKey[]
	signature?: string
}

function pairKey(left: string, right: string): string {
	return [left, right].sort().join("-")
}

function conversationAad(
	from_user_id: string,
	to_user_id: string,
	nonce: string,
): string {
	return `${pairKey(from_user_id, to_user_id)}|${nonce}`
}

function buildSignaturePayload(header: DmHeader, ciphertext: string): string {
	const keys = header.keys
		.map((key) =>
			[
				key.user_id,
				key.device_id,
				key.ephemeral_public_key,
				key.nonce,
				key.wrapped_key,
			].join(":"),
		)
		.join("|")

	return [
		header.v,
		header.scheme,
		header.from_user_id,
		header.to_user_id,
		header.nonce,
		header.content_nonce,
		header.sender_device_id,
		header.sender_signing_public_key,
		header.sender_ecdh_public_key,
		header.sender_fingerprint,
		keys,
		ciphertext,
	].join("|")
}

function wrapContentKey(
	contentKey: Uint8Array,
	target: DmDeviceTarget,
	wrapAad: string,
): DmWrappedKey {
	return {
		user_id: target.user_id,
		device_id: target.device_id,
		...sealKeyForDevice(
			contentKey,
			target.ecdh_public_key,
			wrapAad,
			DM_WRAP_INFO,
		),
	}
}

export function encryptDm(input: DmEncryptInput): DmEncryptedMessage {
	const { identity, from_user_id, to_user_id, nonce, targets, payload } = input

	if (!identity?.user_id) {
		throw new Error("missing device identity")
	}

	if (!targets || targets.length === 0) {
		throw new Error("missing device targets")
	}

	const aad = conversationAad(from_user_id, to_user_id, nonce)
	const wrapAad = `${aad}|wrap`
	const contentKey = randomBytes(32)

	const plaintext = JSON.stringify({
		text: payload.text ?? "",
		// attachment bytes are not encrypted yet, only their metadata is hidden
		// inside the envelope so a future file cipher can add the key here
		attachments:
			payload.attachments && payload.attachments.length > 0
				? payload.attachments
				: undefined,
		sticker: payload.sticker ?? undefined,
	})

	const content = encryptAEAD(contentKey, plaintext, aad)

	const header: DmHeader = {
		v: DM_ENVELOPE_VERSION,
		scheme: DM_SCHEME,
		from_user_id,
		to_user_id,
		nonce,
		content_nonce: content.nonce,
		sender_device_id: identity.device_id,
		sender_signing_public_key: identity.signing.public_key,
		sender_ecdh_public_key: identity.ecdh.public_key,
		sender_fingerprint: getDeviceFingerprint(identity),
		keys: targets.map((target) => wrapContentKey(contentKey, target, wrapAad)),
	}

	header.signature = signPayload(
		identity,
		buildSignaturePayload(header, content.ciphertext),
	)

	return {
		message: content.ciphertext,
		encryption: "e2e",
		encryption_scheme: DM_SCHEME,
		key_id: pairKey(from_user_id, to_user_id),
		sender_device_id: identity.device_id,
		encryption_meta: JSON.stringify(header),
	}
}

function parseHeader(value: string): DmHeader {
	const header = JSON.parse(value) as DmHeader

	if (
		!header ||
		header.v !== DM_ENVELOPE_VERSION ||
		header.scheme !== DM_SCHEME ||
		!Array.isArray(header.keys) ||
		typeof header.from_user_id !== "string" ||
		typeof header.to_user_id !== "string" ||
		typeof header.nonce !== "string" ||
		typeof header.content_nonce !== "string"
	) {
		throw new Error("invalid dm header")
	}

	return header
}

export interface DmDecryptInput {
	identity: DeviceIdentity
	message: {
		message?: string
		encryption?: string
		encryption_meta?: string
		sender_device_id?: string
	}
	expectedFromUserId?: string
	currentUserId?: string
}

export function decryptDm(input: DmDecryptInput): DmDecryptResult {
	const { identity, message } = input

	if (message?.encryption !== "e2e") {
		return {
			decrypted: false,
			error: "message is not encrypted",
		}
	}

	if (typeof message.message !== "string" || !message.encryption_meta) {
		return {
			decrypted: false,
			error: "missing encrypted payload",
		}
	}

	let header: DmHeader

	try {
		header = parseHeader(message.encryption_meta)
	} catch (error) {
		return {
			decrypted: false,
			error: (error as Error).message,
		}
	}

	if (
		typeof input.expectedFromUserId === "string" &&
		header.from_user_id !== input.expectedFromUserId
	) {
		return {
			decrypted: false,
			error: "sender does not match the envelope",
		}
	}

	if (
		typeof input.currentUserId === "string" &&
		header.from_user_id !== input.currentUserId &&
		header.to_user_id !== input.currentUserId
	) {
		return {
			decrypted: false,
			error: "current user does not belong to this envelope",
		}
	}

	const ownKey = header.keys.find(
		(candidate) => candidate.device_id === identity.device_id,
	)

	// also try any wrapped key for the same user, a cloned device identity may
	// carry the same key pair under a different device id
	const userKeys = header.keys.filter(
		(candidate) =>
			candidate !== ownKey && candidate.user_id === identity.user_id,
	)

	const candidates = ownKey ? [ownKey, ...userKeys] : userKeys

	if (candidates.length === 0) {
		return {
			decrypted: false,
			error: "no key for this device",
		}
	}

	const aad = conversationAad(
		header.from_user_id,
		header.to_user_id,
		header.nonce,
	)
	const wrapAad = `${aad}|wrap`

	let lastError = "no key for this device"

	for (const key of candidates) {
		try {
			const contentKey = unsealKeyForDevice(
				identity,
				key,
				wrapAad,
				DM_WRAP_INFO,
			)

			const plaintext = decryptAEADToText(
				contentKey,
				{
					nonce: header.content_nonce,
					ciphertext: message.message,
				},
				aad,
			)

			const payload = JSON.parse(plaintext) as DmPlaintextPayload

			const verified =
				computeDeviceFingerprint(
					header.sender_signing_public_key,
					header.sender_ecdh_public_key,
				) === header.sender_fingerprint &&
				typeof header.signature === "string" &&
				verifyPayloadSignature(
					header.sender_signing_public_key,
					buildSignaturePayload(header, message.message),
					header.signature,
				)

			return {
				decrypted: true,
				text: payload.text,
				attachments: payload.attachments,
				sticker: payload.sticker,
				verified,
			}
		} catch (error) {
			lastError = (error as Error).message
		}
	}

	return {
		decrypted: false,
		error: lastError,
	}
}
