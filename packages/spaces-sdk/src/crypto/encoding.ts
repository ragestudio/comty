// cross platform byte helpers, buffer for node, btoa for web and hermes
const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export function utf8ToBytes(value: string): Uint8Array {
	return textEncoder.encode(value)
}

export function bytesToUtf8(value: Uint8Array): string {
	return textDecoder.decode(value)
}

export function bytesToBase64(value: Uint8Array): string {
	if (typeof Buffer !== "undefined") {
		return Buffer.from(value).toString("base64")
	}

	let binary = ""
	const chunkSize = 0x8000

	for (let index = 0; index < value.length; index += chunkSize) {
		binary += String.fromCharCode(...value.subarray(index, index + chunkSize))
	}

	return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array {
	if (typeof Buffer !== "undefined") {
		return new Uint8Array(Buffer.from(value, "base64"))
	}

	const binary = atob(value)
	const bytes = new Uint8Array(binary.length)

	for (let index = 0; index < binary.length; index++) {
		bytes[index] = binary.charCodeAt(index)
	}

	return bytes
}

export function bytesToHex(value: Uint8Array): string {
	let output = ""

	for (const byte of value) {
		output += byte.toString(16).padStart(2, "0")
	}

	return output
}

export function hexToBytes(value: string): Uint8Array {
	if (value.length % 2 !== 0) {
		throw new Error("invalid hex string")
	}

	const bytes = new Uint8Array(value.length / 2)

	for (let index = 0; index < bytes.length; index++) {
		bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
	}

	return bytes
}

export function concatBytes(...values: Uint8Array[]): Uint8Array {
	const total = values.reduce((size, value) => size + value.length, 0)
	const output = new Uint8Array(total)

	let offset = 0

	for (const value of values) {
		output.set(value, offset)
		offset += value.length
	}

	return output
}

export function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
	if (left.length !== right.length) return false

	let diff = 0

	for (let index = 0; index < left.length; index++) {
		diff |= left[index] ^ right[index]
	}

	return diff === 0
}

export function assertBytes(value: unknown, name: string): Uint8Array {
	if (!(value instanceof Uint8Array)) {
		throw new Error(`${name} must be a uint8array`)
	}

	return value
}

export function assertLength(value: Uint8Array, length: number, name: string) {
	if (value.length !== length) {
		throw new Error(`${name} must be ${length} bytes`)
	}
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
