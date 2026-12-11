import API from "@services/keys/keys.service"
import KeyBackupsModel from "@db/e2e_key_backups"

export default defineRoute<API>()({
	useMiddlewares: ["withAuthentication"],
	fn: async (req) => {
		const user_id = req.auth.user_id

		const record = await KeyBackupsModel.findOne(
			{
				user_id,
			},
			{ raw: true },
		)

		if (!record) {
			// linebridge does not respond when a route returns null
			throw new OperationError(404, "No device key backup found")
		}

		// the server never sees the passphrase, only this opaque blob
		return {
			user_id: record.user_id,
			version: record.version,
			kdf: record.kdf,
			salt: record.salt,
			nonce: record.nonce,
			ciphertext: record.ciphertext,
			updated_at: record.updated_at,
		}
	},
})
