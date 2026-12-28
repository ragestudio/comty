import path from "node:path"

const pathSegmentPattern = /^[a-zA-Z0-9._@+-]{1,128}$/

export function isSafePathSegment(value) {
	if (typeof value !== "string" || !pathSegmentPattern.test(value)) {
		return false
	}

	return value !== "." && value !== ".."
}

export function resolveSafePath(basePath, ...segments) {
	const base = path.resolve(basePath)

	if (segments.length === 0) {
		throw new OperationError(400, "Invalid path")
	}

	for (const segment of segments) {
		if (!isSafePathSegment(segment)) {
			throw new OperationError(400, "Invalid path")
		}
	}

	const target = path.resolve(base, ...segments)
	const relative = path.relative(base, target)

	if (
		relative === "" ||
		relative === ".." ||
		relative.startsWith(`..${path.sep}`) ||
		path.isAbsolute(relative)
	) {
		throw new OperationError(400, "Invalid path")
	}

	return target
}
