import API from "@services/keys/keys.service"
import KeyBackupsModel from "@db/e2e_key_backups"
import { enforceRateLimit } from "@services/keys/utils/rateLimit"
import { requireInteger, requireString } from "@services/keys/utils/validation"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	useContexts: ["redis"] as const,
	fn: async (req, res, ctx) => {
		const user_id = req.auth.user_id
		const body = req.body ?? {}

		await enforceRateLimit(ctx.redis, `keys:backup:${user_id}`, 30, 3600)

		const version = requireInteger(body.version, "version")
		const kdf = requireString(body.kdf, "kdf", 32)
		const salt = requireString(body.salt, "salt", 128)
		const nonce = requireString(body.nonce, "nonce", 64)
		const ciphertext = requireString(body.ciphertext, "ciphertext", 8192)

		if (version < 1) {
			throw new OperationError(400, "Invalid backup version")
		}

		const updated_at = new Date()

		await KeyBackupsModel.insert({
			user_id,
			version,
			kdf,
			salt,
			nonce,
			ciphertext,
			updated_at,
		})

		return {
			ok: true,
			version,
			updated_at,
		}
	},
})
