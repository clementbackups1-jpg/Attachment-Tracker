import { setAuthTokenGetter } from "@workspace/api-client-react";
import { getAccessToken } from "./session";

setAuthTokenGetter(() => getAccessToken());
