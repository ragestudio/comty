import mongoose, { Schema } from "mongoose"

export type ModelDefinition<
	TSchema extends Record<string, any> = Record<string, any>,
> = {
	name: string
	collection: string
	schema: TSchema
	extend?: Record<string, any>
	indexes?: Array<{
		fields: Record<string, 1 | -1>
		options?: Record<string, any>
	}>
}

export function defineModel<TSchema extends Record<string, any>>(
	definition: ModelDefinition<TSchema>,
) {
	const { name, collection, schema, extend, indexes } = definition
	const modelSchema = Schema.create(schema)

	if (indexes) {
		for (const index of indexes) {
			modelSchema.index(index.fields, index.options ?? {})
		}
	}

	if (extend) {
		Object.keys(extend).forEach((key) => {
			modelSchema.statics[key] = extend[key]
		})
	}

	return mongoose.model(name, modelSchema, collection)
}
