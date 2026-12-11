import type { ChatParams, ChatType } from "@/chat/types"

import { getSocket } from "@/helpers/socket"

import { GroupStore } from "../group"
import { ChatStore } from "../chat"
import { GroupsListStore } from "../groupsList"
import { invalidateGroupKey } from "@/crypto/runtime"

import GROUP_CONFIG from "../chat/configs/group"
import DM_CONFIG from "../chat/configs/dm"
import { USERS_PRESENCE_REFRESH_MS } from "../users/constants"
import logger from "@comty/shared/utils/logger"

const CHAT_CONFIGS: Record<string, any> = {
	group: GROUP_CONFIG,
	dm: DM_CONFIG,
}

export function buildGroupSocketEvents(
	groupId: string,
	store: typeof GroupStore,
) {
	const { actions } = store.getState()

	const prefix = `group:${groupId}`

	return {
		// Group
		[`${prefix}:update`]: (payload: any) => actions.handleGroupUpdate(payload),

		// Channels
		[`${prefix}:channel:created`]: (payload: any) =>
			actions.handleChannelCreated(payload),
		[`${prefix}:channel:deleted`]: (payload: any) =>
			actions.handleChannelDeleted(payload),
		[`${prefix}:channel:updated`]: (payload: any) =>
			actions.handleChannelUpdated(payload),
		[`${prefix}:channels:ordered`]: (payload: any) =>
			actions.handleChannelsOrdered(payload),

		// Channel messages
		[`${prefix}:channels:new:message`]: (payload: any) =>
			actions.handleChannelNewMessage(payload),

		// Memberships
		[`${prefix}:membership:created`]: (payload: any) =>
			actions.handleMembershipCreated(payload),
		[`${prefix}:membership:deleted`]: (payload: any) =>
			actions.handleMembershipDeleted(payload),
		[`${prefix}:membership:updated`]: (payload: any) =>
			actions.handleMembershipUpdated(payload),

		// Roles
		[`${prefix}:roles:updated`]: () => actions.handleRolesUpdated(),

		// Voice channels
		[`${prefix}:vc:started`]: (payload: any) =>
			actions.handleVoiceChannelStarted(payload),
		[`${prefix}:vc:ended`]: (payload: any) =>
			actions.handleVoiceChannelEnded(payload),
		[`${prefix}:client:vc:join`]: (payload: any) =>
			actions.handleClientVoiceJoin(payload),
		[`${prefix}:client:vc:left`]: (payload: any) =>
			actions.handleClientVoiceLeft(payload),
		[`${prefix}:client:vc:event`]: (payload: any) =>
			actions.handleClientEvent(payload),
		[`${prefix}:client:vc:producer:open`]: (payload: any) =>
			actions.handleProducerOpen(payload),
		[`${prefix}:client:vc:producer:close`]: (payload: any) =>
			actions.handleProducerClose(payload),

		// Presence
		[`${prefix}:user:online`]: (payload: any) =>
			actions.handleUserOnline(payload),
		[`${prefix}:user:offline`]: (payload: any) =>
			actions.handleUserOffline(payload),

		// User profile (decorations, badges)
		[`${prefix}:user:profile`]: (payload: any) =>
			actions.handleUserProfileUpdate(payload),
	}
}

export function subscribeGroupSocket(groupId: string): () => void {
	const socket = getSocket()

	if (!socket) {
		logger.warn("Socket not available, skipping group subscription")
		return () => {}
	}

	const events = buildGroupSocketEvents(groupId, GroupStore)

	socket.topics.subscribe("group:subscribe", groupId)

	for (const [event, handler] of Object.entries(events)) {
		socket.on(event, handler)
	}

	// presence is not fully event driven, a missed event must not stick
	const refreshConnections = () => {
		const state = GroupStore.getState()

		if (state.groupId !== groupId) return
		if (state.members.items.length === 0) return

		state.userConnections.clear()

		state.actions.evaluateConnections(state.members.items).catch(logger.error)
	}

	const onReconnect = () => {
		const state = GroupStore.getState()

		if (state.groupId !== groupId) return

		logger.log("Reconnected! Triggering resilience sync...")

		state.actions.syncRTCChannels().catch(logger.error)

		refreshConnections()

		if (state.members.items.length > 0) {
			state.actions.evaluateDecorations(state.members.items).catch(logger.error)
		}
	}

	const refreshTimer = setInterval(
		refreshConnections,
		USERS_PRESENCE_REFRESH_MS,
	)

	socket.on("reconnected", onReconnect)

	return () => {
		clearInterval(refreshTimer)

		socket.topics.subscribe("group:unsubscribe", groupId)

		for (const [event, handler] of Object.entries(events)) {
			socket.off(event, handler)
		}

		socket.off("reconnected", onReconnect)
	}
}

export function subscribeUserSocket(): () => void {
	const socket = getSocket()

	if (!socket) {
		logger.warn("Socket not available, skipping user subscription")
		return () => {}
	}

	const events = {
		"groups:membership:created": (payload: any) =>
			GroupsListStore.getState().actions.handleMembershipCreated(payload),
		"groups:membership:deleted": (payload: any) =>
			GroupsListStore.getState().actions.handleMembershipDeleted(payload),
	}

	for (const [event, handler] of Object.entries(events)) {
		socket.on(event, handler)
	}

	return () => {
		for (const [event, handler] of Object.entries(events)) {
			socket.off(event, handler)
		}
	}
}

export function subscribeChatSocket(type: ChatType, params: ChatParams) {
	const socket = getSocket()
	const config = CHAT_CONFIGS[type]

	if (!socket || !config) {
		logger.warn("Chat websocket not available or invalid config")
		return () => {}
	}

	const subscribeParams = config.params.subscribe(params)
	const actions = ChatStore.getState().actions

	// channel events are global on the socket, scope them to the active
	// conversation so a group and a dm never mix their messages
	const groupTopic =
		type === "group" ? `chats:channel:${(params as any).channel_id}` : null

	// the dm room id is assigned by the server, learn it from the
	// subscription confirmation instead of guessing it
	let directTopic: string | null = null

	const handleTopicSubscribed = (topic: string) => {
		if (type !== "dm" || typeof topic !== "string") return

		if (topic.startsWith("chat:dm:")) directTopic = topic
	}

	const matchesTopic = (payload: any) => {
		const topic = payload?.topic

		if (typeof topic !== "string") return true

		if (groupTopic) return topic === groupTopic

		return directTopic !== null && topic === directTopic
	}

	const handleNewMessage = (data: any, payload: any) => {
		if (!matchesTopic(payload)) return

		actions.handleNewMessage(data)
	}
	const handleMessageUpdated = (data: any, payload: any) => {
		if (!matchesTopic(payload)) return

		actions.handleMessageUpdated(data)
	}
	const handleMessageDeleted = (data: any, payload: any) => {
		if (!matchesTopic(payload)) return

		actions.handleMessageDeleted(data)
	}
	const handleTypingEvent = (data: any, payload: any) => {
		if (!matchesTopic(payload)) return

		actions.handleTypingEvent(data)
	}
	const handleKeyRotation = (data: any, payload: any) => {
		if (!matchesTopic(payload)) return

		if (typeof data?.channel_id === "string") {
			invalidateGroupKey(data.channel_id)
		}
	}

	const handleReconnect = () => {
		// a reconnect may have missed messages, force a recovery pass
		ChatStore.setState({ hasMoreAfter: true })
		actions.loadAfter().catch(logger.error)
	}

	socket.on("reconnected", handleReconnect)
	socket.on("topic:subscribed", handleTopicSubscribed)
	socket.on(config.events.message, handleNewMessage)
	socket.on(config.events.messageUpdated, handleMessageUpdated)
	socket.on(config.events.messageDeleted, handleMessageDeleted)
	socket.on(config.events.typing, handleTypingEvent)
	socket.on("channel:key:rotation_required", handleKeyRotation)

	socket.topics
		.subscribe(config.methods.subscribe, subscribeParams)
		.catch(logger.error)

	return () => {
		socket.off("reconnected", handleReconnect)
		socket.off("topic:subscribed", handleTopicSubscribed)
		socket.off(config.events.message, handleNewMessage)
		socket.off(config.events.messageUpdated, handleMessageUpdated)
		socket.off(config.events.messageDeleted, handleMessageDeleted)
		socket.off(config.events.typing, handleTypingEvent)
		socket.off("channel:key:rotation_required", handleKeyRotation)

		socket.topics
			.unsubscribe(config.methods.unsubscribe, subscribeParams)
			.catch(logger.error)
	}
}
