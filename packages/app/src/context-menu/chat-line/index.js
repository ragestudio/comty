import copyToClipboard from "@utils/copyToClipboard"
import ChatsModel from "@endpoints/chats"
import { ChatStore } from "@comty/spaces-sdk/chat"

export default {
	"chat-line": (items, parent, element, control) => {
		parent = parent.closest("[data-message-id]")

		const messageId = parent.dataset.messageId
		const messageUserId = parent.dataset.messageUserId

		if (!messageId) {
			return items
		}

		items.push({
			label: "Reply",
			icon: "ReplyAll",
			action: () => {
				control.close()

				const channelElement = parent.closest("[data-channel-id]")
				if (!channelElement) return

				const messageTextElement = parent.querySelector(
					"[data-message-content]",
				)
				const messageText =
					messageTextElement?.dataset?.messageText?.trim() ||
					messageTextElement?.textContent?.trim() ||
					""

				const userName = parent.dataset.messageUserName?.trim() || ""

				const event = new CustomEvent("chat:reply", {
					bubbles: true,
					detail: {
						messageId,
						messageUserId,
						messageText,
						userName,
					},
				})

				channelElement.dispatchEvent(event)
			},
		})

		items.push({
			type: "separator",
		})

		items.push({
			label: "Copy ID",
			icon: "Copy",
			action: () => {
				copyToClipboard(messageId)
				control.close()
			},
		})

		// check if can copy message text
		const messageContentElement = parent.querySelector("[data-message-content]")

		if (messageContentElement) {
			const messageContentText =
				messageContentElement.dataset?.messageText ||
				messageContentElement.textContent

			items.push({
				label: "Copy message",
				icon: "Copy",
				action: (clickedItem, ctx) => {
					copyToClipboard(messageContentText)
					ctx.close()
				},
			})
		}

		// check if can copy user id
		if (messageUserId) {
			const channelElement = parent.closest("[data-channel-id]")

			if (!channelElement) {
				return
			}

			const channelId = channelElement.dataset.channelId
			const groupId = channelElement.dataset.groupId
			const channelType = channelElement.dataset.type

			console.debug("[context-menu](chat-line)", {
				channelId,
				groupId,
				channelType,
				messageUserId,
				messageId,
			})

			// push copy id
			items.push({
				label: "Copy user ID",
				icon: "Copy",
				action: () => {
					copyToClipboard(messageUserId)
					control.close()
				},
			})

			// check if user id is self
			if (messageUserId === app.userData._id) {
				items.push({
					type: "separator",
				})

				items.push({
					label: "Edit message",
					icon: "SquarePen",
					disabled: true,
				})

				items.push({
					label: "Delete message",
					icon: "Trash",
					danger: true,
					action: async () => {
						control.close()

						switch (channelType) {
							case "dm": {
								await ChatsModel.dm.messages.delete(channelId, messageId)
								break
							}
							case "group": {
								await ChatsModel.channels.messages.delete(
									groupId,
									channelId,
									messageId,
								)
							}
						}
					},
				})
			}

			items.push({
				label: "Copy message JSON",
				icon: "Code",
				action: async () => {
					try {
						const { actions } = ChatStore.getState()
						console.log(
							{ channelId, messageId },
							await actions.getById(channelId, messageId),
						)
					} catch (err) {
						app.message.error("Failed to get message")
						console.error(err)
					} finally {
						control.close()
					}
				},
			})
		}

		return items
	},
}
