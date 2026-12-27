import { Router, type Request, type RequestHandler, type Response } from "express";
import type { AuthService } from "../../services/authService.js";
import {
  LOGIN_FAILURES_MAX,
  LOGIN_TEAM_FAILURES_MAX,
  loginGuard,
  organizerKey,
  teamAddressKey,
  teamKey,
} from "../loginGuard.js";

export type AuthApi = Pick<AuthService, "register" | "login" | "organizerLogin" | "nameStatus">;

/** Express 4 does not catch a rejected handler, so every route goes through here. */
function reply(
  status: number,
  handle: (req: Request) => Promise<unknown>,
  settle?: (res: Response, error?: unknown) => void,
): RequestHandler {
  return (req, res, next) => {
    handle(req).then(
      (body) => {
        settle?.(res);
        res.status(status).json(body);
      },
      (error) => {
        settle?.(res, error);
        next(error);
      },
    );
  };
}

export function authRoutes(auth: AuthApi): Router {
  const router = Router();
  const team = loginGuard([
    { key: teamAddressKey, max: LOGIN_FAILURES_MAX },
    { key: teamKey, max: LOGIN_TEAM_FAILURES_MAX },
  ]);
  const organizer = loginGuard([{ key: organizerKey, max: LOGIN_FAILURES_MAX }]);
  router.post("/register", reply(201, (req) => auth.register(req.body)));
  router.post("/login", team.check, reply(200, (req) => auth.login(req.body), team.settle));
  router.post("/organizer", organizer.check, reply(200, (req) => auth.organizerLogin(req.body), organizer.settle));
  // A repeated parameter arrives as an array; the service refuses anything but a string.
  router.get("/name-status", reply(200, (req) => auth.nameStatus(req.query.teamName as string)));
  return router;
}
