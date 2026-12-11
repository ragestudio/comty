import type MessagingActions from "./index"
import type { DmChatParams } from "@/chat/types"
import type { EncryptionPolicy } from "@comty/shared/types/e2e"

import { CHAT_CONFIGS } from "@/chat/constants"
import { ExtendedMessage } from "@/chat/types"

import { adapter } from "@/adapter"
import { encryptDirectMessage, encryptGroupMessage } from "@/crypto/runtime"
import { isEncryptionEnabledForScope } from "@/crypto/flags"
import { randomId } from "@/crypto/random"
import logger from "@comty/shared/utils/logger"

export default async function (
	this: MessagingActions,
	{ message, attachments = [], sticker, reply_to_id }: any = {},
): Promise<boolean | null> {
	const { type, params } = this.getState()

	if (!adapter.sessionGetter) throw new Error("No session getter registered")
	const session = await adapter.sessionGetter()

	if (!type || !params) return false
	if (!message && attachments.length === 0 && !sticker) return null

	const config = CHAT_CONFIGS[type]
	const nonce = randomId(8)

	const encryptionPolicy: EncryptionPolicy =
		type === "dm" || type === "group"
			? ((params as any).encryption ?? "auto")
			: "disabled"

	const shouldEncrypt =
		(type === "dm" || type === "group") &&
		isEncryptionEnabledForScope({ policy: encryptionPolicy })

	const optimisticMessage: ExtendedMessage = {
		_id: `temp-${nonce}`,
		nonce: nonce,
		channel_id: type === "group" ? params.channel_id! : "",
		user_id: session.user_id,
		message: message,
		attachments: attachments,
		sticker: sticker,
		reply_to_id: reply_to_id,
		status: "sending",
		encryption: shouldEncrypt ? "e2e" : "none",
		decrypted: true,
		created_at: new Date() as any, // fallback for dates
	}

	this.state.actions.pushToTimeline([optimisticMessage], "bottom")
	this.state.actions.typing(false)

	const formattedAttachments = attachments.map((att: any) =>
		typeof att === "string" ? { url: att } : { url: att.url, hash: att.hash },
	)

	let wirePayload: Record<string, any> = {
		message,
		attachments: formattedAttachments,
		sticker,
	}

	if (shouldEncrypt) {
		try {
			if (!session.user_id) {
				throw new Error("missing session user")
			}

			if (type === "dm") {
				wirePayload = await encryptDirectMessage({
					from_user_id: session.user_id,
					to_user_id: (params as DmChatParams).to_user_id,
					nonce,
					payload: {
						text: message,
						attachments: formattedAttachments,
						sticker,
					},
				})
			} else {
				wirePayload = await encryptGroupMessage({
					channel_id: (params as any).channel_id,
					group_id: (params as any).group_id,
					from_user_id: session.user_id,
					nonce,
					payload: {
						text: message,
						attachments: formattedAttachments,
						sticker,
					},
				})
			}
		} catch (error) {
			logger.error("failed to encrypt message", error)

			if (encryptionPolicy === "required") {
				this.setState((state) => ({
					timeline: state.timeline.map((item) =>
						item.nonce === nonce ? { ...item, status: "error" } : item,
					),
				}))

				return false
			}

			// auto policy falls back to a plaintext message
		}
	}

	const data = config.params.send(params, {
		...wirePayload,
		nonce,
		reply_to_id,
	})

	try {
		if (!this.socket) {
			throw new Error("socket not available")
		}

		await this.socket.call(config.methods.send, data)

		return true
	} catch (err) {
		logger.error("failed to send message", err)

		this.setState((state) => ({
			timeline: state.timeline.map((msg) =>
				msg.nonce === nonce ? { ...msg, status: "error" } : msg,
			),
		}))

		return false
	}
}
