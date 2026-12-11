import { describe, expect, it } from "vitest"

import {
	decryptIdentityBackup,
	deriveBackupKey,
	encryptIdentityBackup,
} from "./backup"
import { base64ToBytes, bytesToBase64 } from "./encoding"
import { createDeviceIdentity } from "./identity"

const PASSPHRASE = "correct horse battery staple"

describe("identity backup", () => {
	it("derives a stable key from the same passphrase and salt", async () => {
		const salt = new Uint8Array(16).fill(7)

		const first = await deriveBackupKey(PASSPHRASE, salt)
		const second = await deriveBackupKey(PASSPHRASE, salt)

		expect(bytesToBase64(first)).toBe(bytesToBase64(second))
		expect(first.length).toBe(32)
	})

	it("roundtrips a device identity", async () => {
		const identity = createDeviceIdentity("user-1")
		const record = await encryptIdentityBackup(identity, PASSPHRASE)

		const restored = await decryptIdentityBackup(
			{ ...record, user_id: "user-1" },
			PASSPHRASE,
		)

		expect(restored.device_id).toBe(identity.device_id)
		expect(restored.signing.public_key).toBe(identity.signing.public_key)
		expect(restored.signing.secret_key).toBe(identity.signing.secret_key)
		expect(restored.ecdh.secret_key).toBe(identity.ecdh.secret_key)
	})

	it("rejects a wrong passphrase", async () => {
		const identity = createDeviceIdentity("user-1")
		const record = await encryptIdentityBackup(identity, PASSPHRASE)

		await expect(
			decryptIdentityBackup({ ...record, user_id: "user-1" }, "wrong password"),
		).rejects.toThrow("failed to decrypt identity backup")
	})

	it("rejects a tampered ciphertext", async () => {
		const identity = createDeviceIdentity("user-1")
		const record = await encryptIdentityBackup(identity, PASSPHRASE)

		const bytes = base64ToBytes(record.ciphertext)
		bytes[0] ^= 1

		await expect(
			decryptIdentityBackup(
				{
					...record,
					user_id: "user-1",
					ciphertext: bytesToBase64(bytes),
				},
				PASSPHRASE,
			),
		).rejects.toThrow("failed to decrypt identity backup")
	})

	it("binds the backup to its user", async () => {
		const identity = createDeviceIdentity("user-1")
		const record = await encryptIdentityBackup(identity, PASSPHRASE)

		await expect(
			decryptIdentityBackup({ ...record, user_id: "user-2" }, PASSPHRASE),
		).rejects.toThrow("failed to decrypt identity backup")
	})
})
