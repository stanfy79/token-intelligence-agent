import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { router } from "./routes";
import { env } from "./config/env";
import { ApiError } from "./utils/errors";

export const app = express();
app.use(
  cors({
    origin: [
      env.frontendUrl,
      "https://tiagent.vercel.app",
    ],
  }),
);
app.use(express.json());
app.use("/api", router);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  setInterval(async () => {
    try {
      const res = await fetch(
        "https://token-intelligence-agent.onrender.com/api/health",
      );
      console.log(res.status);
    } catch (error: unknown) {
      console.error("Ping failed:", (error as Error).message);
    }
  }, 300000);
  
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});
