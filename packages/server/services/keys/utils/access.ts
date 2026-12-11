import GroupChannelsModel from "@db/group_channels"
import GroupMembershipsModel from "@db/group_memberships"
import RoomsModel from "@db/direct_messages_rooms"
import ChannelScopesModel from "@db/e2e_channel_scopes"

export interface ChannelHint {
	group_id?: string
	peer_user_id?: string
}

export interface ChannelScope {
	channel_id: string
	kind: "group" | "dm"
	group_id?: string
	pair_key?: string
}

export function buildPairKey(left: string, right: string): string {
	return [left, right].sort().join("-")
}

async function buildScopeFromHint(
	channel_id: string,
	user_id: string,
	hint?: ChannelHint,
): Promise<ChannelScope> {
	if (hint?.group_id) {
		const channel = await GroupChannelsModel.findOne(
			{
				group_id: hint.group_id,
				_id: channel_id,
			},
			{ raw: true },
		)

		if (!channel) {
			throw new OperationError(404, "Channel not found")
		}

		return {
			channel_id,
			kind: "group",
			group_id: channel.group_id,
		}
	}

	if (hint?.peer_user_id) {
		const pair_key = buildPairKey(user_id, hint.peer_user_id)
		const rooms = await RoomsModel.find(
			{
				pair_key,
			},
			{
				limit: 1,
				raw: true,
			},
		)
		const room = rooms[0]

		if (!room || room._id !== channel_id) {
			throw new OperationError(404, "Direct message room not found")
		}

		return {
			channel_id,
			kind: "dm",
			pair_key,
		}
	}

	throw new OperationError(400, "Missing group_id or peer_user_id")
}

async function assertScopeAccess(
	user_id: string,
	scope: ChannelScope,
): Promise<void> {
	if (scope.kind === "group") {
		const memberships = await GroupMembershipsModel.find(
			{
				user_id,
				group_id: scope.group_id,
			},
			{
				limit: 1,
				raw: true,
			},
		)

		if (memberships.length === 0) {
			throw new OperationError(403, "You are not a member of this group")
		}

		return
	}

	const members = (scope.pair_key ?? "").split("-")

	if (!members.includes(user_id)) {
		throw new OperationError(403, "You are not a member of this conversation")
	}
}

// resolves the channel scope, creating it on first use when a hint is provided
export async function resolveChannelScope(
	channel_id: string,
	user_id: string,
	hint?: ChannelHint,
): Promise<ChannelScope> {
	let scope = (await ChannelScopesModel.findOne(
		{
			channel_id,
		},
		{ raw: true },
	)) as ChannelScope | null

	if (!scope) {
		scope = await buildScopeFromHint(channel_id, user_id, hint)

		await ChannelScopesModel.insert({
			channel_id: scope.channel_id,
			kind: scope.kind,
			group_id: scope.group_id,
			pair_key: scope.pair_key,
			created_at: new Date(),
		})
	}

	await assertScopeAccess(user_id, scope)

	return scope
}

export async function assertScopeMember(
	user_id: string,
	scope: ChannelScope,
): Promise<void> {
	await assertScopeAccess(user_id, scope)
}
