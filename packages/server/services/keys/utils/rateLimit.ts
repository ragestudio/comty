export async function enforceRateLimit(
	redis: any,
	key: string,
	limit: number,
	windowSeconds: number,
): Promise<void> {
	try {
		const attempts = await redis.client.incr(key)

		if (attempts === 1) {
			await redis.client.expire(key, windowSeconds)
		}

		if (attempts > limit) {
			throw new OperationError(429, "Too many requests, please try again later")
		}
	} catch (error) {
		if (error instanceof OperationError) {
			throw error
		}

		console.error("Failed to apply keys rate limit", error)
	}
}
