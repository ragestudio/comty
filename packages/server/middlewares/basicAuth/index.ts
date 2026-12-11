export interface WithBasicAuthenticationReq {
	basic: {
		username?: string
		password?: string
	}
}

export default defineMiddleware()({
	injectReq: {} as WithBasicAuthenticationReq,
	fn: async (req, res, next) => {
		if (!req.headers["authorization"]) {
			throw new OperationError(401, "Missing authorization header")
		}

		if (!req.headers["authorization"].startsWith("Basic")) {
			throw new OperationError(
				401,
				"Invalid authorization type, use Basic authorization.",
			)
		}

		let parts = req.headers["authorization"].split(" ")

		let decoded = Buffer.from(parts[1], "base64").toString("utf8")
		let colon = decoded.indexOf(":")

		req.basic.username = decoded.substr(0, colon)
		req.basic.password = decoded.substr(colon + 1)

		next()
	},
})
