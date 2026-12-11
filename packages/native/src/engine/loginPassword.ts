// kept in memory only while the login handler runs, never persisted
let loginPassword: string | null = null

export function setLoginPassword(value: string | null | undefined): void {
	loginPassword = typeof value === "string" && value.length > 0 ? value : null
}

export function takeLoginPassword(): string | null {
	const value = loginPassword

	loginPassword = null

	return value
}

export function clearLoginPassword(): void {
	loginPassword = null
}
