import type SyncActions from "./index"

import ChatsService from "comty.js/endpoints/chats"
import { decryptChatMessages } from "@/chat/crypto"
import logger from "@comty/shared/utils/logger"

export default async function (this: SyncActions): Promise<void> {
	if (!this.adapter) return

	const { type, params } = this.getState()

	if (!type || !params) return
	if (type !== "group") return

	const chatId = params.channel_id!
	const generation = this.state.initGeneration

	const syncState = await this.adapter.getSyncState(chatId)

	if (generation !== this.state.initGeneration) return

	const lastId = syncState?.last_message_id
	const lastSyncAt = syncState?.last_synced_at || 0

	try {
		const { logs, newMessages, updatedMessages, users } =
			await ChatsService.channels.sync(params.group_id!, params.channel_id!, {
				last_synced_at: lastSyncAt,
				last_message_id: lastId,
			})

		if (generation !== this.state.initGeneration) return

		for (const log of logs) {
			if (log.type === "message:deleted") {
				await this.adapter.deleteMessage(log.target_id)

				this.setState((state) => ({
					timeline: state.timeline.filter((m) => m._id !== log.target_id),
				}))
			}
		}

		if (updatedMessages?.length > 0) {
			const decryptedUpdated = await decryptChatMessages(
				updatedMessages,
				type,
				params,
			)

			if (generation !== this.state.initGeneration) return

			await this.adapter.cacheMessages(decryptedUpdated, params)
			this.state.actions.pushToTimeline(decryptedUpdated, "bottom")
		}

		if (newMessages?.length > 0) {
			if (users) await this.cache.cacheUsers(users)

			const decryptedNew = await decryptChatMessages(newMessages, type, params)

			if (generation !== this.state.initGeneration) return

			await this.adapter.cacheMessages(decryptedNew, params)
			this.state.actions.pushToTimeline(decryptedNew, "bottom")

			const newest = decryptedNew.sort((a: any, b: any) =>
				b._id.localeCompare(a._id),
			)[0]

			await this.adapter.updateSyncState({
				chat_id: chatId,
				last_message_id: newest._id,
				last_synced_at: Date.now(),
			})
		} else {
			await this.adapter.updateSyncState({
				chat_id: chatId,
				last_synced_at: Date.now(),
			})
		}
	} catch (err) {
		logger.error("Sync failed", err)
	}
}
