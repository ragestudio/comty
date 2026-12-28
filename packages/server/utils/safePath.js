import path from "node:path"

const pathSegmentPattern = /^[a-zA-Z0-9._@+-]{1,128}$/

export function isSafePathSegment(value) {
	if (typeof value !== "string" || !pathSegmentPattern.test(value)) {
		return false
	}

	return value !== "." && value !== ".."
}

export function isPathInside(basePath, targetPath) {
	if (typeof basePath !== "string" || typeof targetPath !== "string") {
		return false
	}

	const base = path.resolve(basePath)
	const target = path.resolve(targetPath)
	const relative = path.relative(base, target)

	return (
		relative !== "" &&
		relative !== ".." &&
		!relative.startsWith(`..${path.sep}`) &&
		!path.isAbsolute(relative)
	)
}

export function assertPathInside(basePath, targetPath) {
	if (!isPathInside(basePath, targetPath)) {
		throw new OperationError(400, "Invalid path")
	}

	return path.resolve(targetPath)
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

	if (!isPathInside(base, target)) {
		throw new OperationError(400, "Invalid path")
	}

	return target
}
