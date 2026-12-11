import { x25519 } from "@noble/curves/ed25519.js"

import { base64ToBytes, bytesToBase64 } from "./encoding"
import { decryptAEAD, encryptAEAD } from "./aead"
import { deriveKey } from "./kdf"
import type { DeviceIdentity } from "./identity"

export interface SealedKey {
	ephemeral_public_key: string
	nonce: string
	wrapped_key: string
}

export function sealKeyForDevice(
	key: Uint8Array,
	ecdhPublicKey: string,
	aad: string,
	info: string,
): SealedKey {
	const ephemeral = x25519.keygen()
	const shared = x25519.getSharedSecret(
		ephemeral.secretKey,
		base64ToBytes(ecdhPublicKey),
	)
	const wrapKey = deriveKey(shared, { info })
	const wrapped = encryptAEAD(wrapKey, key, aad)

	return {
		ephemeral_public_key: bytesToBase64(ephemeral.publicKey),
		nonce: wrapped.nonce,
		wrapped_key: wrapped.ciphertext,
	}
}

export function unsealKeyForDevice(
	identity: DeviceIdentity,
	sealed: SealedKey,
	aad: string,
	info: string,
): Uint8Array {
	const shared = x25519.getSharedSecret(
		base64ToBytes(identity.ecdh.secret_key),
		base64ToBytes(sealed.ephemeral_public_key),
	)
	const wrapKey = deriveKey(shared, { info })

	return decryptAEAD(
		wrapKey,
		{
			nonce: sealed.nonce,
			ciphertext: sealed.wrapped_key,
		},
		aad,
	)
}
