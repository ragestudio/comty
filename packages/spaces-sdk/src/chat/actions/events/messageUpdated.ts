import type EventsActions from "./index"

import { decryptChatMessages } from "@/chat/crypto"
import logger from "@comty/shared/utils/logger"

export default async function (this: EventsActions, data: any): Promise<void> {
	const { type, params } = this.getState()

	if (!type || !params) return

	const [decrypted] = await decryptChatMessages([data], type, params)
	const message = decrypted ?? data

	if (this.adapter && message?._id) {
		this.adapter.storeMessage(message, this.state.params).catch(logger.error)
	}

	this.setState((state) => ({
		timeline: state.timeline.map((msg) =>
			msg._id === message._id ? { ...msg, ...message } : msg,
		),
		pendingMessages: state.pendingMessages.map((msg) =>
			msg._id === message._id ? { ...msg, ...message } : msg,
		),
	}))
}
