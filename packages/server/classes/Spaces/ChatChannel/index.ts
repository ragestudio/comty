import type { Worker as SnowflakeWorker } from "@shared-classes/Snowflake"
import type ScyllaClientType from "@ragestudio/scylla-odm"
import type { RTEClient } from "linebridge"

import { Doc, InferDoc } from "@ragestudio/scylla-odm/types"
import { Batch } from "@ragestudio/scylla-odm"

import readMethod from "./read"
import writeMethod from "./write"
import updateMethod from "./update"
import deleteMethod from "./delete"

import type { AuthorizationContext } from "../Gatekeeper"

import ChannelMessagesModel from "@db/channel_messages"
import { E2E_SCHEME_X25519_XCHACHA20 } from "@comty/shared/types/e2e"

export type onWriteCallbackType = (
	user: RTEClient,
	message: Doc<InferDoc<typeof ChannelMessagesModel.schema>>,
	batch: Batch,
) => Promise<void>
export type onReadCallbackType = (
	user: RTEClient,
	messages: Doc<InferDoc<typeof ChannelMessagesModel.schema>>[],
	users: any[],
	batch?: Batch,
) => Promise<void>
export type onDeleteCallbackType = (
	user: RTEClient,
	message: Doc<InferDoc<typeof ChannelMessagesModel.schema>>,
	batch: Batch,
) => Promise<void>

export type ChatChannelOptions = {
	onWrite?: onWriteCallbackType
	onRead?: onReadCallbackType
	onDelete?: onDeleteCallbackType
	topic?: string
	authz?: AuthorizationContext
}

export default class ChatChannel {
	constructor(controller: any, channel: any, options?: ChatChannelOptions) {
		this.controller = controller
		this.channel = channel
		this.topic = options?.topic ?? "chats:channel"
		this.authz = options?.authz

		this.scylla = controller.server.contexts.scylla
		this.snowflake = controller.server.contexts.snowflake

		if (typeof options?.onWrite === "function") {
			this.onWrite = options.onWrite
		}
		if (typeof options?.onRead === "function") {
			this.onRead = options.onRead
		}
		if (typeof options?.onDelete === "function") {
			this.onDelete = options.onDelete
		}
	}

	topic: string
	scylla: ScyllaClientType
	snowflake: SnowflakeWorker
	controller: any
	channel: any
	authz?: AuthorizationContext

	onWrite: onWriteCallbackType
	onRead: onReadCallbackType
	onDelete: onDeleteCallbackType

	get _id() {
		return this.channel._id
	}

	static defaultLimits = {
		maxMessageLength: 1200,
		maxCiphertextLength: 64 * 1024,
		maxEncryptionMetaLength: 64 * 1024,
		maxAttachments: 10,
	}

	static isEncryptedPayload(payload: any) {
		return payload?.encryption === "e2e"
	}

	read = readMethod.bind(this)
	write = writeMethod.bind(this)
	delete = deleteMethod.bind(this)
	update = updateMethod.bind(this)

	validateMessagePayload = (payload: any) => {
		if (ChatChannel.isEncryptedPayload(payload)) {
			if (typeof payload.message !== "string" || payload.message.length === 0) {
				throw new OperationError(400, "Missing encrypted message")
			}

			if (
				payload.message.length > ChatChannel.defaultLimits.maxCiphertextLength
			) {
				throw new OperationError(400, "Encrypted message is too long")
			}

			if (payload.encryption_scheme !== E2E_SCHEME_X25519_XCHACHA20) {
				throw new OperationError(400, "Unsupported encryption scheme")
			}

			if (
				typeof payload.sender_device_id !== "string" ||
				payload.sender_device_id.length === 0
			) {
				throw new OperationError(400, "Missing sender_device_id")
			}

			if (typeof payload.key_id !== "string" || payload.key_id.length === 0) {
				throw new OperationError(400, "Missing key_id")
			}

			if (
				typeof payload.encryption_meta !== "string" ||
				payload.encryption_meta.length === 0
			) {
				throw new OperationError(400, "Missing encryption_meta")
			}

			if (
				payload.encryption_meta.length >
				ChatChannel.defaultLimits.maxEncryptionMetaLength
			) {
				throw new OperationError(400, "Encryption metadata is too long")
			}

			if (
				(Array.isArray(payload.attachments) &&
					payload.attachments.length > 0) ||
				payload.sticker
			) {
				throw new OperationError(
					400,
					"Encrypted messages must not include plaintext attachments or stickers",
				)
			}

			return
		}

		if (payload.encryption && payload.encryption !== "none") {
			throw new OperationError(400, "Unsupported encryption mode")
		}

		if (!payload.message && !payload.attachments && !payload.sticker) {
			throw new OperationError(400, "Missing message or attachments or sticker")
		}

		if (payload.message) {
			if (payload.message.length > ChatChannel.defaultLimits.maxMessageLength) {
				throw new OperationError(400, "Message is too long")
			}
		}

		if (payload.attachments) {
			if (
				payload.attachments &&
				payload.attachments?.length > ChatChannel.defaultLimits.maxAttachments
			) {
				throw new OperationError(400, "Too many attachments")
			}
		}
	}

	async getLastMessageObj() {
		const message = await ChannelMessagesModel.find(
			{
				channel_id: this._id,
			},
			{
				limit: 1,
				orderBy: {
					_id: "desc",
				},
			},
		)

		if (message.length === 0) {
			throw new OperationError(404, "No last message found")
		}

		return message[0]
	}

	async getFirstMessageBeforeId(messageId: string) {
		const results = await ChannelMessagesModel.find(
			{
				channel_id: this._id,
				_id: {
					$lt: messageId,
				},
			},
			{
				orderBy: {
					_id: "desc",
				},
				limit: 1,
			},
		)

		return results[0]
	}

	async sendEventToChannelTopic(event: string, data: any) {
		return this.controller.server.engine.ws.senders.toTopic(
			`${this.topic}:${this.channel._id.toString()}`,
			event,
			data,
		)
	}

	async sendSystemMessage(message: string, meta?: { user_id?: string }) {
		const _id = this.snowflake.nextId().toString()
		const created_at = new Date()

		const batch = this.scylla.batch()

		const msg = ChannelMessagesModel.obj({
			_id: _id,
			channel_id: this.channel._id.toString(),
			user_id: meta?.user_id || null,
			message: message,
			flags: ["system"],
			encryption: "none",
			created_at: created_at,
		})

		ChannelMessagesModel.batch.insert(batch, msg.toRaw())

		if (typeof this.onWrite === "function") {
			try {
				await this.onWrite(null, msg, batch)
			} catch (error) {
				console.error(error)
				throw new OperationError(500, "Failed to execute onWrite hook")
			}
		}

		await batch.execute()

		const obj = {
			...msg.toRaw(),
		}

		this.sendEventToChannelTopic("channel:message", obj)

		return obj
	}
}
