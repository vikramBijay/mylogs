import { getConfig } from "./config/env.js";
import { createApp } from "./app.js";

const config = getConfig();
const app = createApp(config);

app.listen(config.port, () => {
  console.log(
    `[MYLOG API] listening on http://localhost:${config.port} (db: ${
      config.isDatabaseConfigured ? "configured" : "not configured"
    }, auth: ${config.isOwnerAuthConfigured ? "configured" : "not configured"})`
  );
});
