import { x25519 } from "@noble/curves/ed25519.js"
import { hkdf } from "@noble/hashes/hkdf.js"
import { sha256 } from "@noble/hashes/sha2.js"

import {
	DEFAULT_KDF_INFO,
	DEFAULT_KDF_LENGTH,
	X25519_KEY_BYTES,
} from "./constants"
import { assertLength, utf8ToBytes } from "./encoding"

export interface DeriveKeyOptions {
	salt?: Uint8Array
	info?: Uint8Array | string
	length?: number
}

function resolveInfo(info?: Uint8Array | string): Uint8Array {
	if (typeof info === "string") return utf8ToBytes(info)
	if (info instanceof Uint8Array) return info

	return utf8ToBytes(DEFAULT_KDF_INFO)
}

export function deriveKey(
	inputKeyMaterial: Uint8Array,
	options: DeriveKeyOptions = {},
): Uint8Array {
	const salt = options.salt ?? new Uint8Array(0)
	const info = resolveInfo(options.info)
	const length = options.length ?? DEFAULT_KDF_LENGTH

	return hkdf(sha256, inputKeyMaterial, salt, info, length)
}

export function deriveSharedKey(
	privateKey: Uint8Array,
	peerPublicKey: Uint8Array,
	options: DeriveKeyOptions = {},
): Uint8Array {
	assertLength(privateKey, X25519_KEY_BYTES, "private key")
	assertLength(peerPublicKey, X25519_KEY_BYTES, "peer public key")

	const shared = x25519.getSharedSecret(privateKey, peerPublicKey)

	return deriveKey(shared, options)
}
