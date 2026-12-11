import type { DmAttachmentMeta } from "./dm"

export interface AttachmentCipherInput {
	data: Uint8Array
	meta: DmAttachmentMeta
}

export interface AttachmentCipherOutput {
	data: Uint8Array
	meta: DmAttachmentMeta
	// key material that must travel inside the encrypted message header
	key?: Uint8Array
}

export interface AttachmentCipher {
	scheme: string
	encrypt(input: AttachmentCipherInput): Promise<AttachmentCipherOutput>
	decrypt(
		input: AttachmentCipherInput & { key?: Uint8Array },
	): Promise<Uint8Array>
}

// default no encryption, keeps the upload flow unchanged until it is implemented
export const passthroughAttachmentCipher: AttachmentCipher = {
	scheme: "none",
	async encrypt(input) {
		return {
			data: input.data,
			meta: input.meta,
		}
	},
	async decrypt(input) {
		return input.data
	},
}

let activeCipher: AttachmentCipher = passthroughAttachmentCipher

export function registerAttachmentCipher(cipher: AttachmentCipher): void {
	if (!cipher || typeof cipher.scheme !== "string") {
		throw new Error("attachment cipher must define a scheme")
	}

	activeCipher = cipher
}

export function getAttachmentCipher(): AttachmentCipher {
	return activeCipher
}

export function resetAttachmentCipher(): void {
	activeCipher = passthroughAttachmentCipher
}
