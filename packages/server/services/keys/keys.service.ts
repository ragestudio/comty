import { Server } from "linebridge"

import ScyllaDb from "@ragestudio/scylla-odm"
import DbManager from "@shared-classes/DbManager"
import RedisClient from "@shared-classes/RedisClient"
import resolveDbModelsPath from "@shared-utils/resolveDbModelsPath"

import SharedMiddlewares from "@shared-middlewares"

export class API extends Server {
	static refName = "keys"
	static listenPort = 3013
	static routesPath = import.meta.dirname + "/routes"

	static useMiddlewares = ["logs"]
	static bypassCors = true

	middlewares = {
		...SharedMiddlewares,
	}

	contexts = {
		db: new DbManager(),
		redis: RedisClient(),
		scylla: (global.scylla = new ScyllaDb({
			modelsPath: resolveDbModelsPath(),
		})),
	}

	initialize = [
		() => this.contexts.db.initialize(),
		() => this.contexts.redis.initialize(),
		() =>
			this.contexts.scylla.initialize({
				sync: true,
			}),
	]
}

export default API
