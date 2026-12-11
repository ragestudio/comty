import API from "@services/keys/keys.service"
import ChannelKeysModel from "@db/e2e_channel_keys"
import KeyEnvelopesModel from "@db/e2e_key_envelopes"
import {
	assertScopeMember,
	resolveChannelScope,
} from "@services/keys/utils/access"
import {
	optionalString,
	requireArray,
	requireInteger,
	requireObject,
	requireString,
} from "@services/keys/utils/validation"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["scylla", "redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const channel_id = requireString(req.params.channel_id, "channel_id", 128)
		const epoch = requireInteger(req.params.epoch, "epoch")
		const body = req.body ?? {}

		await enforceRateLimit(
			ctx.redis,
			`keys:envelopes:upload:${user_id}`,
			120,
			60,
		)

		const scope = await resolveChannelScope(channel_id, user_id, {
			group_id: optionalString(body.group_id, "group_id", 128),
			peer_user_id: optionalString(body.peer_user_id, "peer_user_id", 128),
		})

		const [epochRecord] = await ChannelKeysModel.find(
			{
				channel_id,
				epoch,
			},
			{
				limit: 1,
				raw: true,
			},
		)

		if (!epochRecord) {
			throw new OperationError(404, "Epoch not found")
		}

		const isCreator = epochRecord.creator_user_id === user_id
		const items = requireArray(body.envelopes, "envelopes", 500)
		const now = new Date()
		const rows = []

		for (const item of items) {
			const entry = requireObject(item, "envelope")

			const target_user_id = requireString(
				entry.user_id,
				"envelope.user_id",
				128,
			)
			const device_id = requireString(entry.device_id, "envelope.device_id", 128)
			const envelope = requireString(entry.envelope, "envelope.envelope", 32768)
			const scheme =
				optionalString(entry.scheme, "envelope.scheme", 80) ?? epochRecord.scheme

			// only the epoch creator can distribute keys for other members
			if (!isCreator && target_user_id !== user_id) {
				throw new OperationError(
					403,
					"You can only upload envelopes for your own devices",
				)
			}

			rows.push({
				channel_id,
				epoch,
				user_id: target_user_id,
				device_id,
				scheme,
				envelope,
				created_at: now,
			})
		}

		const targetUserIds = Array.from(new Set(rows.map((row) => row.user_id)))

		for (const targetUserId of targetUserIds) {
			await assertScopeMember(targetUserId, scope)
		}

		const batch = ctx.scylla.batch()

		for (const row of rows) {
			KeyEnvelopesModel.batch.insert(batch, row)
		}

		await batch.execute()

		return {
			ok: true,
			count: rows.length,
		}
	},
})
