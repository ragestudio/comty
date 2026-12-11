import type EventsActions from "./index"

import { decryptChatMessages } from "@/chat/crypto"
import logger from "@comty/shared/utils/logger"

export default async function (this: EventsActions, data: any): Promise<void> {
	if (!this.adapter) return

	const { type, params } = this.getState()
	if (!type || !params) return

	const chatId = type === "group" ? params.channel_id! : params.to_user_id!
	const [decrypted] = await decryptChatMessages([data], type, params)
	const message = decrypted ?? data

	if (data.user) {
		this.cache.cacheUsers([data.user]).catch(logger.error)
	}

	this.adapter.storeMessage(message, params).catch(logger.error)
	this.adapter
		.updateSyncState({ chat_id: chatId, last_message_id: message._id })
		.catch(logger.error)

	if (this.state.pausedUpdates) {
		this.setState((state) => {
			const index = state.pendingMessages.findIndex(
				(item) =>
					item._id === message._id ||
					(message.nonce && item.nonce === message.nonce),
			)

			if (index === -1) {
				return { pendingMessages: [...state.pendingMessages, message] }
			}

			const pendingMessages = [...state.pendingMessages]

			pendingMessages[index] = {
				...pendingMessages[index],
				...message,
			}

			return { pendingMessages }
		})

		return
	}

	this.getState().actions.pushToTimeline([message], "bottom")
}
