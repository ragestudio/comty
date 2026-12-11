import API from "@services/music/music.service"

import RadioProfile from "@db_models/radioProfile"

export default defineRoute(API)({
	useMiddlewares: ["basicAuth"],
	useContexts: ["server", "redis"],
	fn: async (req, res, ctx) => {
		if (!req.basic.username || !req.basic.password) {
			throw new OperationError(401, "Missing username and/or password")
		}

		const profile = await RadioProfile.findOne({
			_id: req.basic.username,
		}).select("+token").lean()

		if (!profile) {
			throw new OperationError(404, "Profile with this token not exist")
		}

		if (profile.token !== req.basic.password) {
			throw new OperationError(401, "Token missmatch")
		}

		let data = {
			radio_id: req.basic.username,
			listeners: req.body.listeners.total,
			station_id: req.body.station.id,
			name: req.body.station.name,
			hls_src: req.body.station.hls_url,
			http_src: req.body.station.listen_url,
			now_playing: req.body.now_playing,
			online: ToBoolean(req.body.is_online),
			background: profile.background,
		}

		const redis_id = `radio-${data.radio_id}`

		const existMember = await ctx.redis.client.hexists(redis_id, "radio_id")

		if (data.online) {
			await global.redis.hset(redis_id, {
				...data,
				now_playing: JSON.stringify(data.now_playing),
			})
		}

		if (!data.online && existMember) {
			await ctx.redis.client.hdel(redis_id)
		}

		console.debug(`Broadcasting radio [${data.radio_id}]`, data)

		ctx.server.engine.ws.senders.toTopic(
			`radio:${data.radio_id}`,
			"update",
			data,
		)

		return data
	},
})
