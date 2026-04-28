import type { User } from "@workspace/db";

declare global {
  namespace Express {
    interface Request {
      user?: User;
      supabaseUid?: string;
    }
  }
}

export {};
