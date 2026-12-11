import type { ChatParams, ChatType, ExtendedMessage } from "./types"

import logger from "@comty/shared/utils/logger"
import { decryptDirectMessage, decryptGroupMessage } from "@/crypto/runtime"

// decrypts e2e messages before they are cached or rendered
export async function decryptChatMessages(
	messages: ExtendedMessage[],
	type: ChatType,
	params?: ChatParams,
): Promise<ExtendedMessage[]> {
	if (!Array.isArray(messages) || messages.length === 0) {
		return messages
	}

	if (type !== "dm" && type !== "group") {
		return messages
	}

	return await Promise.all(
		messages.map(async (message) => {
			// a message with an e2e header is encrypted even if the encryption
			// column is missing (for example a partially migrated database)
			const isEncrypted =
				message?.encryption === "e2e" ||
				typeof message?.encryption_meta === "string"

			if (!message || !isEncrypted || message.decrypted === true) {
				return message
			}

			try {
				const result =
					type === "dm"
						? await decryptDirectMessage(message)
						: await decryptGroupMessage(message, {
								channel_id: (params as any)?.channel_id,
								group_id: (params as any)?.group_id,
							})

				if (!result.decrypted) {
					logger.warn("failed to decrypt message", {
						_id: message._id,
						sender_device_id: message.sender_device_id,
						error: result.error ?? "failed to decrypt message",
					})

					return {
						...message,
						encryption: "e2e",
						decrypted: false,
						decryption_error: result.error ?? "failed to decrypt message",
					}
				}

				return {
					...message,
					encryption: "e2e",
					message: result.text,
					attachments: result.attachments as any,
					sticker: result.sticker,
					decrypted: true,
					decryption_error: undefined,
					verified: result.verified === true,
				}
			} catch (error) {
				logger.error("failed to decrypt message", error)

				return {
					...message,
					decrypted: false,
					decryption_error: (error as Error).message,
				}
			}
		}),
	)
}
