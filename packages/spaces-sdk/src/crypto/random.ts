import { randomBytes as nobleRandomBytes } from "@noble/ciphers/utils.js"

export function randomBytes(length: number): Uint8Array {
	if (!Number.isInteger(length) || length <= 0) {
		throw new Error("random length must be a positive integer")
	}

	return nobleRandomBytes(length)
}

export function randomId(length = 16): string {
	return Array.from(randomBytes(length))
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("")
}
