//import ChatChannel from "@shared-classes/Spaces/ChatChannel"
import GroupChannels from "@shared-classes/Spaces/GroupChannels"
import ChannelMessagesModel from "@db/channel_messages"

export interface GroupSystemEvent {
	type: string
	user_id?: string
	[key: string]: any
}

export default async function (
	group_id: string,
	event: string | GroupSystemEvent,
) {
	const channels = await GroupChannels.getAllByGroup({
		_id: group_id,
	} as any)
	const generalChannel = channels.find((ch: any) => ch.kind === "chat")

	if (!generalChannel) return

	const isLegacy = typeof event === "string"

	const _id = global.snowflake.nextId().toString()
	const msg = ChannelMessagesModel.obj({
		_id: _id,
		channel_id: generalChannel._id,
		user_id: "0",
		message: isLegacy ? event : "",
		// structured event so the client can localize it without free text
		system_event: isLegacy ? undefined : JSON.stringify(event),
		flags: ["system"],
		encryption: "none",
		created_at: new Date(),
	})

	await msg.save()

	if (global.websockets) {
		global.websockets.senders.toTopic(
			`chats:channel:${generalChannel._id}`,
			"channel:message",
			msg.toRaw(),
		)
	}
}
