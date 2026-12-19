package com.rmasolucoes.app.core.network

import javax.inject.Inject
import javax.inject.Singleton

/**
 * The bridge between the OkHttp layer and the session layer (audit
 * H-01/H-02/H-05 remediations).
 *
 * The HTTP client cannot depend on `SessionManager` — the session manager
 * itself is built on top of that client, so a direct dependency would be a
 * cycle. This no-dependency singleton breaks it: [TokenRefreshAuthenticator]
 * reads the two handlers below, and `SessionManager` registers them when it
 * is created. Until then (the sign-in calls themselves) the handlers are
 * absent and the authenticator stays out of the way.
 *
 * Both handlers run on OkHttp dispatcher threads and must be blocking-safe:
 * they may wait on the session store and on the single-flight refresh, but
 * never on the UI.
 */
@Singleton
class SessionTokenBridge @Inject constructor() {

    /** The access token the session currently holds, or null when signed out. */
    @Volatile
    var accessTokenProvider: (() -> String?)? = null

    /**
     * Performs the single-flight refresh and returns the fresh access token,
     * or null when the session is over (the refresh itself was refused).
     */
    @Volatile
    var refresher: (() -> String?)? = null
}
