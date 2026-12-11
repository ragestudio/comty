import type ChatChannel from "../ChatChannel"

import MessageModel, {
	schema as ChannelMessagesSchema,
} from "@db/channel_messages"
import ChannelLogModel from "@db/channel_log"

export default async function (
	this: ChatChannel,
	user: any,
	message_id: string,
	update = {} as typeof ChannelMessagesSchema.fields,
) {
	if (!user) {
		throw new OperationError(400, "Missing user object")
	}

	if (!message_id) {
		throw new OperationError(400, "Missing message_id")
	}

	// find the message
	const message = await MessageModel.findOne({
		channel_id: this.channel._id.toString(),
		_id: message_id,
	})

	if (!message) {
		throw new OperationError(404, "Message not found")
	}

	// validate the payload
	const updateFields = update as Record<string, any>
	const isEncrypted = (message as any).encryption === "e2e"

	if (isEncrypted && updateFields.encryption !== "e2e") {
		throw new OperationError(
			400,
			"Encrypted messages must be updated with a new envelope",
		)
	}

	this.validateMessagePayload(
		isEncrypted ? updateFields : { ...updateFields, encryption: "none" },
	)

	if (typeof updateFields.message === "string") {
		message.message = String(updateFields.message)
	}

	if (isEncrypted) {
		;(message as any).encryption_scheme = updateFields.encryption_scheme
		;(message as any).key_id = updateFields.key_id
		;(message as any).sender_device_id = updateFields.sender_device_id
		;(message as any).encryption_meta = updateFields.encryption_meta
	} else if (Array.isArray(updateFields.attachments)) {
		message.attachments = updateFields.attachments
	}

	message.updated_at = new Date()

	const batch = this.scylla.batch()
	await message.save()

	ChannelLogModel.batch.insert(batch, {
		channel_id: this.channel._id.toString(),
		log_id: this.snowflake.nextId().toString(),
		type: "message:updated",
		target_id: message._id,
		actor_id: user._id.toString(),
		timestamp: new Date(),
	})

	await batch.execute()

	const data = message.toRaw()

	this.sendEventToChannelTopic("channel:message:updated", data)

	return data
}
