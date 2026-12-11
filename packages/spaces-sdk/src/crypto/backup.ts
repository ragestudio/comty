import { argon2idAsync } from "@noble/hashes/argon2.js"

import {
	E2E_BACKUP_KDF_ARGON2ID,
	E2E_BACKUP_VERSION,
	type E2EBackupRecord,
} from "@comty/shared/types/e2e"

import { decryptAEAD, encryptAEAD } from "./aead"
import { AEAD_KEY_BYTES } from "./constants"
import {
	base64ToBytes,
	bytesToBase64,
	bytesToUtf8,
	utf8ToBytes,
} from "./encoding"
import { isDeviceIdentity, type DeviceIdentity } from "./identity"
import { randomBytes } from "./random"

export const BACKUP_SALT_BYTES = 16

export const BACKUP_AAD_PREFIX = "comty:e2e:backup"

// argon2id parameters tuned for a short but costly derivation on mobile
const ARGON2_OPTIONS = {
	t: 3,
	m: 19456,
	p: 1,
	dkLen: AEAD_KEY_BYTES,
	maxmem: 64 * 1024 * 1024,
	// yield to the event loop every 50ms so the ui never freezes
	asyncTick: 50,
}

function backupAad(user_id?: string): string {
	return `${BACKUP_AAD_PREFIX}:${E2E_BACKUP_VERSION}:${user_id ?? ""}`
}

export async function deriveBackupKey(
	passphrase: string,
	salt: Uint8Array | string,
): Promise<Uint8Array> {
	if (typeof passphrase !== "string" || passphrase.length === 0) {
		throw new Error("missing backup passphrase")
	}

	const saltBytes = typeof salt === "string" ? base64ToBytes(salt) : salt

	if (saltBytes.length < 8) {
		throw new Error("invalid backup salt")
	}

	return argon2idAsync(utf8ToBytes(passphrase), saltBytes, ARGON2_OPTIONS)
}

export type EncryptedIdentityBackup = Omit<
	E2EBackupRecord,
	"user_id" | "updated_at"
>

export async function encryptIdentityBackup(
	identity: DeviceIdentity,
	passphrase: string,
): Promise<EncryptedIdentityBackup> {
	const salt = randomBytes(BACKUP_SALT_BYTES)
	const key = await deriveBackupKey(passphrase, salt)
	const payload = encryptAEAD(
		key,
		JSON.stringify(identity),
		backupAad(identity.user_id),
	)

	return {
		version: E2E_BACKUP_VERSION,
		kdf: E2E_BACKUP_KDF_ARGON2ID,
		salt: bytesToBase64(salt),
		nonce: payload.nonce,
		ciphertext: payload.ciphertext,
	}
}

export async function decryptIdentityBackup(
	record: E2EBackupRecord | null | undefined,
	passphrase: string,
): Promise<DeviceIdentity> {
	if (!record || typeof record.ciphertext !== "string") {
		throw new Error("invalid identity backup")
	}

	if (record.version !== E2E_BACKUP_VERSION) {
		throw new Error("unsupported identity backup version")
	}

	if (record.kdf !== E2E_BACKUP_KDF_ARGON2ID) {
		throw new Error("unsupported identity backup kdf")
	}

	if (typeof record.salt !== "string" || record.salt.length === 0) {
		throw new Error("invalid identity backup salt")
	}

	const key = await deriveBackupKey(passphrase, record.salt)

	let parsed: unknown

	try {
		const plaintext = bytesToUtf8(
			decryptAEAD(
				key,
				{
					nonce: record.nonce,
					ciphertext: record.ciphertext,
				},
				backupAad(record.user_id),
			),
		)

		parsed = JSON.parse(plaintext)
	} catch {
		throw new Error("failed to decrypt identity backup")
	}

	if (!isDeviceIdentity(parsed)) {
		throw new Error("invalid identity backup payload")
	}

	return parsed
}
