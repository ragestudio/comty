import { describe, expect, it } from "vitest"
import { ed25519 } from "@noble/curves/ed25519.js"

import { buildDeviceRegistrationPayload } from "../../../../shared/utils/e2e"
import { computeDeviceFingerprint, verifySignature } from "./signature"

function toBase64(value: Uint8Array): string {
	return Buffer.from(value).toString("base64")
}

describe("keys signature", () => {
	it("verifies the device registration payload", () => {
		const keys = ed25519.keygen()
		const signing_public_key = toBase64(keys.publicKey)

		const payload = buildDeviceRegistrationPayload({
			user_id: "user-1",
			device_id: "device-1",
			signing_public_key,
			ecdh_public_key: "ecdh",
			supported_schemes: ["x25519-xchacha20poly1305"],
		})

		const signature = toBase64(
			ed25519.sign(new TextEncoder().encode(payload), keys.secretKey),
		)

		expect(verifySignature(payload, signature, signing_public_key)).toBe(true)
		expect(verifySignature(`${payload}x`, signature, signing_public_key)).toBe(
			false,
		)
	})

	it("computes a stable fingerprint", () => {
		expect(computeDeviceFingerprint("a", "b")).toHaveLength(64)
		expect(computeDeviceFingerprint("a", "b")).toBe(
			computeDeviceFingerprint("a", "b"),
		)
	})
})
