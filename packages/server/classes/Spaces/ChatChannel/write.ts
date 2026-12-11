import type ChatChannel from "../ChatChannel"

import MessageModel from "@db/channel_messages"

export default async function (this: ChatChannel, user: any, payload: any) {
	if (!user) {
		throw new OperationError(400, "Missing user object")
	}

	if (this.authz) {
		this.authz.require(
			"WRITE_CHANNELS",
			"You are not allowed to write in this channel",
		)
	}

	this.validateMessagePayload(payload)

	const _id = this.snowflake.nextId().toString()
	const created_at = new Date()

	const batch = this.scylla.batch()

	const isEncrypted = payload.encryption === "e2e"

	let message = MessageModel.obj({
		_id: _id,
		channel_id: this.channel._id.toString(),
		user_id: user._id.toString(),
		message: payload.message && String(payload.message),
		attachments: isEncrypted ? undefined : (payload.attachments as any[]),
		reply_to_id: payload.reply_to_id,
		nonce: payload.nonce,
		created_at: created_at,
		sticker: isEncrypted ? undefined : payload.sticker,
		encryption: isEncrypted ? "e2e" : "none",
		encryption_scheme: isEncrypted ? payload.encryption_scheme : undefined,
		key_id: isEncrypted ? payload.key_id : undefined,
		sender_device_id: isEncrypted ? payload.sender_device_id : undefined,
		encryption_meta: isEncrypted ? payload.encryption_meta : undefined,
	})

	MessageModel.batch.insert(batch, message.toRaw())

	if (typeof this.onWrite === "function") {
		try {
			await this.onWrite(user, message, batch)
		} catch (error) {
			console.error(error)
			throw new OperationError(500, "Failed to execute onWrite hook")
		}
	}

	await batch.execute()

	const obj = {
		...message.toRaw(),
		user: user,
	}

	// send to channel
	this.sendEventToChannelTopic("channel:message", obj)

	return obj
}
