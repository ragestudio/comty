import type MessagingActions from "."
import type { Message } from "@comty/shared/types/spaces/message"

export default async function (
	this: MessagingActions,
	channelId: string,
	messageId: string,
) {
	return {} as Message
}
