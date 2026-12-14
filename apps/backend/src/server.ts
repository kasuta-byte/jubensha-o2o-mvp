import { buildApp } from "./app.js";

const app = await buildApp();

const port = Number(process.env.PORT ?? 4000);

app.listen({ port, host: process.env.HOST ?? "0.0.0.0" }).catch((error) => {
  console.error(error);
  process.exit(1);
});
