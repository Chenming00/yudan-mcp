import { database } from "./database.ts";
import { handler } from "./server.ts";

// Either configure an Edge Function secret or inject the SHA-256 digest at deployment.
// The checked-in build fails closed until configured.
const deployedDigest = "";
const digest = Deno.env.get("YUDAN_TOKEN_SHA256") ?? deployedDigest;
const run = database(Deno.env.get("SUPABASE_DB_URL")!);
Deno.serve(handler(run, digest));
