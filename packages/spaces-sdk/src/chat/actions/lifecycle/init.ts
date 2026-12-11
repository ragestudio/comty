import type LifecycleActions from "./index"
import type { ChatParams, ChatType } from "@/chat/types"

import { CHAT_CONFIGS } from "@/chat/constants"
import { getChatSessionKey } from "@/chat/types"
import { decryptChatMessages } from "@/chat/crypto"
import { ensureDeviceRegistered, ensureGroupKey } from "@/crypto/runtime"
import { isEncryptionEnabledForScope } from "@/crypto/flags"
import sortMessages from "@/utils/sortMessages"
import logger from "@comty/shared/utils/logger"

export default async function (
	this: LifecycleActions,
	type: ChatType,
	params: ChatParams,
): Promise<void> {
	this.state.actions.reset()
	const generation = this.getState().initGeneration + 1

	this.setState({ initGeneration: generation })

	const config = CHAT_CONFIGS[type]
	if (!config) throw new Error(`invalid chat type: ${type}`)

	this.setState({
		type,
		params,
		sessionKey: getChatSessionKey(type, params),
		initialLoading: true,
	})

	const adapter = this.adapter
	if (!adapter) return

	const e2eEnabled =
		(type === "dm" || type === "group") &&
		isEncryptionEnabledForScope({
			policy: (params as any).encryption ?? "auto",
		})

	// load and register the device identity before decrypting or fetching, so
	// peers can encrypt to this device and the local keys are ready to use
	if (e2eEnabled) {
		try {
			await ensureDeviceRegistered()
		} catch (error) {
			logger.error(error)
		}
	}

	const cachedMessages = await decryptChatMessages(
		await adapter.getCachedMessages(params, 50),
		type,
		params,
	)

	if (generation !== this.state.initGeneration) return

	if (cachedMessages.length > 0) {
		this.setState({ timeline: sortMessages(cachedMessages) })
	}

	this.state.actions.sync().catch(logger.error)

	if (e2eEnabled && type === "group") {
		ensureGroupKey((params as any).channel_id, (params as any).group_id).catch(
			logger.error,
		)
	}

	if (cachedMessages.length === 0) {
		await this.state.actions.load()
	} else if (type === "dm") {
		// dm sync is not implemented server side, fill newer messages
		await this.state.actions.loadAfter()
	}

	if (generation === this.state.initGeneration) {
		this.setState({ initialLoading: false })
	}
}
