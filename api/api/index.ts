import { createApp } from "../src/app.js";
import { getConfig } from "../src/config/env.js";

const app = createApp(getConfig());

export default app;
