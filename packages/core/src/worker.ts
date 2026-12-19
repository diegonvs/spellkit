import { bootEngine } from "./boot.ts";
import { type Port, serve } from "./rpc.ts";

serve(self as unknown as Port, bootEngine);
