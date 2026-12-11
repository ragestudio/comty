export function requireString(
	value: unknown,
	name: string,
	maxLength = 4096,
): string {
	if (typeof value !== "string" || value.length === 0) {
		throw new OperationError(400, `Missing ${name}`)
	}

	if (value.length > maxLength) {
		throw new OperationError(400, `${name} is too long`)
	}

	return value
}

export function optionalString(
	value: unknown,
	name: string,
	maxLength = 4096,
): string | undefined {
	if (typeof value === "undefined" || value === null) return undefined

	if (typeof value !== "string") {
		throw new OperationError(400, `${name} must be a string`)
	}

	if (value.length > maxLength) {
		throw new OperationError(400, `${name} is too long`)
	}

	return value
}

export function optionalStringArray(
	value: unknown,
	name: string,
	maxLength = 50,
): string[] | undefined {
	if (typeof value === "undefined" || value === null) return undefined

	if (!Array.isArray(value)) {
		throw new OperationError(400, `${name} must be an array`)
	}

	if (value.length > maxLength) {
		throw new OperationError(400, `${name} has too many items`)
	}

	if (value.some((item) => typeof item !== "string")) {
		throw new OperationError(400, `${name} must contain strings`)
	}

	return value as string[]
}

export function requireInteger(value: unknown, name: string): number {
	if (typeof value === "string" && value.length > 0) {
		value = Number.parseInt(value)
	}

	if (typeof value !== "number" || !Number.isInteger(value)) {
		throw new OperationError(400, `${name} must be an integer`)
	}

	return value
}

export function requireArray(
	value: unknown,
	name: string,
	maxLength: number,
): any[] {
	if (!Array.isArray(value) || value.length === 0) {
		throw new OperationError(400, `Missing ${name}`)
	}

	if (value.length > maxLength) {
		throw new OperationError(400, `${name} has too many items`)
	}

	return value
}

export function requireObject(
	value: unknown,
	name: string,
): Record<string, any> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new OperationError(400, `${name} must be an object`)
	}

	return value as Record<string, any>
}

export function parseBoolean(
	value: unknown,
	defaultValue = false,
): boolean {
	if (typeof value === "boolean") return value
	if (typeof value === "string") return value === "true" || value === "1"

	return defaultValue
}
