import { createHash } from "node:crypto"
import { ed25519 } from "@noble/curves/ed25519.js"

function fromBase64(value: string): Uint8Array {
	return new Uint8Array(Buffer.from(value, "base64"))
}

export function computeDeviceFingerprint(
	signingPublicKey: string,
	ecdhPublicKey: string,
): string {
	return createHash("sha256")
		.update(`${signingPublicKey}:${ecdhPublicKey}`)
		.digest("hex")
}

export function verifySignature(
	payload: string | Uint8Array,
	signature: string,
	publicKey: string,
): boolean {
	try {
		const message =
			typeof payload === "string"
				? new TextEncoder().encode(payload)
				: payload

		return ed25519.verify(
			fromBase64(signature),
			message,
			fromBase64(publicKey),
		)
	} catch {
		return false
	}
}
