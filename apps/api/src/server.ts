import { createNimbusApp } from "./app";

const port = Number(process.env.PORT ?? "4000");
const host = process.env.HOST ?? "0.0.0.0";
const failureRate =
  process.env.NIMBUS_SIM_FAILURE_RATE === undefined
    ? undefined
    : Number(process.env.NIMBUS_SIM_FAILURE_RATE);

const nimbus = await createNimbusApp({
  failureRate: Number.isFinite(failureRate) ? failureRate : undefined
});

try {
  await nimbus.app.listen({ port, host });
  nimbus.app.log.info(`NimbusDB API listening on http://${host}:${port}`);
} catch (error) {
  nimbus.app.log.error(error);
  process.exit(1);
}

const shutdown = async () => {
  await nimbus.close();
  process.exit(0);
};

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
