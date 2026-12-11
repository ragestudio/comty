import {
	computeDeviceFingerprint,
	getDeviceFingerprint,
	signPayload,
	verifyPayloadSignature,
	type DeviceIdentity,
} from "./identity"
import { decryptAEADToText, encryptAEAD } from "./aead"
import { randomBytes } from "./random"
import { sealKeyForDevice, unsealKeyForDevice, type SealedKey } from "./sealed"
import type { DmDecryptResult, DmPlaintextPayload } from "./dm"

export const GROUP_SCHEME = "x25519-xchacha20poly1305"
export const GROUP_ENVELOPE_VERSION = 1
export const GROUP_WRAP_INFO = "comty:e2e:group:wrap"

export interface GroupDeviceTarget {
	user_id: string
	device_id: string
	ecdh_public_key: string
}

export interface GroupEncryptedMessage {
	message: string
	encryption: "e2e"
	encryption_scheme: string
	key_id: string
	sender_device_id: string
	encryption_meta: string
}

export interface GroupHeader {
	v: number
	scheme: string
	channel_id: string
	epoch: number
	from_user_id: string
	nonce: string
	content_nonce: string
	sender_device_id: string
	sender_signing_public_key: string
	sender_ecdh_public_key: string
	sender_fingerprint: string
	signature?: string
}

export function createChannelKey(): Uint8Array {
	return randomBytes(32)
}

export function channelKeyEnvelopeAad(
	channel_id: string,
	epoch: number,
	user_id: string,
	device_id: string,
): string {
	return `${channel_id}|${epoch}|${user_id}|${device_id}`
}

export function sealChannelKeyForDevice(
	channelKey: Uint8Array,
	channel_id: string,
	epoch: number,
	target: GroupDeviceTarget,
): SealedKey {
	return sealKeyForDevice(
		channelKey,
		target.ecdh_public_key,
		channelKeyEnvelopeAad(channel_id, epoch, target.user_id, target.device_id),
		GROUP_WRAP_INFO,
	)
}

export function unsealChannelKeyForDevice(
	identity: DeviceIdentity,
	channel_id: string,
	epoch: number,
	sealed: SealedKey,
): Uint8Array {
	if (!identity.user_id) {
		throw new Error("missing device identity user")
	}

	return unsealKeyForDevice(
		identity,
		sealed,
		channelKeyEnvelopeAad(
			channel_id,
			epoch,
			identity.user_id,
			identity.device_id,
		),
		GROUP_WRAP_INFO,
	)
}

function groupAad(channel_id: string, epoch: number, nonce: string): string {
	return `group|${channel_id}|${epoch}|${nonce}`
}

function buildSignaturePayload(
	header: GroupHeader,
	ciphertext: string,
): string {
	return [
		header.v,
		header.scheme,
		header.channel_id,
		header.epoch,
		header.from_user_id,
		header.nonce,
		header.content_nonce,
		header.sender_device_id,
		header.sender_signing_public_key,
		header.sender_ecdh_public_key,
		header.sender_fingerprint,
		ciphertext,
	].join("|")
}

export interface GroupEncryptInput {
	identity: DeviceIdentity
	channel_id: string
	epoch: number
	channel_key: Uint8Array
	from_user_id: string
	nonce: string
	payload: DmPlaintextPayload
}

export function encryptGroup(input: GroupEncryptInput): GroupEncryptedMessage {
	const {
		identity,
		channel_id,
		epoch,
		channel_key,
		from_user_id,
		nonce,
		payload,
	} = input

	if (!identity?.user_id) {
		throw new Error("missing device identity")
	}

	const aad = groupAad(channel_id, epoch, nonce)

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

	const content = encryptAEAD(channel_key, plaintext, aad)

	const header: GroupHeader = {
		v: GROUP_ENVELOPE_VERSION,
		scheme: GROUP_SCHEME,
		channel_id,
		epoch,
		from_user_id,
		nonce,
		content_nonce: content.nonce,
		sender_device_id: identity.device_id,
		sender_signing_public_key: identity.signing.public_key,
		sender_ecdh_public_key: identity.ecdh.public_key,
		sender_fingerprint: getDeviceFingerprint(identity),
	}

	header.signature = signPayload(
		identity,
		buildSignaturePayload(header, content.ciphertext),
	)

	return {
		message: content.ciphertext,
		encryption: "e2e",
		encryption_scheme: GROUP_SCHEME,
		key_id: String(epoch),
		sender_device_id: identity.device_id,
		encryption_meta: JSON.stringify(header),
	}
}

function parseHeader(value: string): GroupHeader {
	const header = JSON.parse(value) as GroupHeader

	if (
		!header ||
		header.v !== GROUP_ENVELOPE_VERSION ||
		header.scheme !== GROUP_SCHEME ||
		typeof header.channel_id !== "string" ||
		typeof header.epoch !== "number" ||
		typeof header.from_user_id !== "string" ||
		typeof header.nonce !== "string" ||
		typeof header.content_nonce !== "string"
	) {
		throw new Error("invalid group header")
	}

	return header
}

export interface GroupDecryptInput {
	identity: DeviceIdentity
	channel_id: string
	epoch: number
	channel_key: Uint8Array
	message: {
		message?: string
		encryption?: string
		encryption_meta?: string
		sender_device_id?: string
	}
	expectedFromUserId?: string
}

export function decryptGroup(input: GroupDecryptInput): DmDecryptResult {
	const { identity, channel_id, epoch, channel_key, message } = input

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

	let header: GroupHeader

	try {
		header = parseHeader(message.encryption_meta)
	} catch (error) {
		return {
			decrypted: false,
			error: (error as Error).message,
		}
	}

	if (header.channel_id !== channel_id || header.epoch !== epoch) {
		return {
			decrypted: false,
			error: "envelope does not match the channel or epoch",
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

	try {
		const plaintext = decryptAEADToText(
			channel_key,
			{
				nonce: header.content_nonce,
				ciphertext: message.message,
			},
			groupAad(channel_id, epoch, header.nonce),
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
		return {
			decrypted: false,
			error: (error as Error).message,
		}
	}
}
