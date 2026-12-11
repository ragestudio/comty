import { xchacha20poly1305 } from "@noble/ciphers/chacha.js"

import { AEAD_KEY_BYTES, AEAD_NONCE_BYTES } from "./constants"
import {
	assertLength,
	base64ToBytes,
	bytesToBase64,
	bytesToUtf8,
	utf8ToBytes,
} from "./encoding"
import { randomBytes } from "./random"

export interface EncryptedPayload {
	nonce: string
	ciphertext: string
}

type AadInput = Uint8Array | string | undefined

function resolveAad(aad?: AadInput): Uint8Array {
	if (typeof aad === "string") return utf8ToBytes(aad)
	if (aad instanceof Uint8Array) return aad

	return new Uint8Array(0)
}

export function encryptAEAD(
	key: Uint8Array,
	plaintext: Uint8Array | string,
	aad?: AadInput,
): EncryptedPayload {
	assertLength(key, AEAD_KEY_BYTES, "key")

	const nonce = randomBytes(AEAD_NONCE_BYTES)
	const data = typeof plaintext === "string" ? utf8ToBytes(plaintext) : plaintext
	const cipher = xchacha20poly1305(key, nonce, resolveAad(aad))
	const ciphertext = cipher.encrypt(data)

	return {
		nonce: bytesToBase64(nonce),
		ciphertext: bytesToBase64(ciphertext),
	}
}

export function decryptAEAD(
	key: Uint8Array,
	payload: EncryptedPayload,
	aad?: AadInput,
): Uint8Array {
	assertLength(key, AEAD_KEY_BYTES, "key")

	const nonce = base64ToBytes(payload.nonce)
	const ciphertext = base64ToBytes(payload.ciphertext)

	assertLength(nonce, AEAD_NONCE_BYTES, "nonce")

	const cipher = xchacha20poly1305(key, nonce, resolveAad(aad))

	return cipher.decrypt(ciphertext)
}

export function decryptAEADToText(
	key: Uint8Array,
	payload: EncryptedPayload,
	aad?: AadInput,
): string {
	return bytesToUtf8(decryptAEAD(key, payload, aad))
}

export function encryptTextAEAD(
	key: Uint8Array,
	plaintext: string,
	aad?: AadInput,
): EncryptedPayload {
	return encryptAEAD(key, plaintext, aad)
}
