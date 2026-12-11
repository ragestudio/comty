export const E2E_ENVELOPE_VERSION = 1

export const E2E_SCHEME_X25519_XCHACHA20 = "x25519-xchacha20poly1305"

export type EncryptionScheme =
	typeof E2E_SCHEME_X25519_XCHACHA20 | (string & {})

// stored next to the message to know if the payload is opaque or plaintext
export type MessageEncryptionMode = "none" | "e2e"

// room level policy, decides if e2e is optional, required or disabled
export type EncryptionPolicy = "disabled" | "auto" | "required"

export interface EncryptionEnvelope {
	scheme: EncryptionScheme
	version: number
	key_id: string
	sender_device_id: string
	// base64 json with ratchet state, nonces and file keys
	header: string
	// base64 aead output
	ciphertext: string
}

export interface MessageEncryptionMeta {
	scheme: EncryptionScheme
	version: number
	key_id: string
	sender_device_id: string
	header: string
}

export interface DeviceKeyBundle {
	user_id: string
	device_id: string
	signing_public_key: string
	ecdh_public_key: string
	signed_prekey?: string
	signed_prekey_signature?: string
	fingerprint?: string
}

export const E2E_BACKUP_VERSION = 1

export const E2E_BACKUP_KDF_ARGON2ID = "argon2id"

// opaque backup of the device identity, encrypted client side with the user password
export interface E2EBackupRecord {
	user_id?: string
	version: number
	kdf: string
	// base64 salt used by the kdf
	salt: string
	// base64 aead nonce
	nonce: string
	// base64 aead ciphertext of the serialized identity
	ciphertext: string
	updated_at?: Date | string
}

export interface EncryptedAttachmentMeta {
	url: string
	hash?: string
	encrypted?: string
	mime?: string
	size?: string
	digest?: string
}
