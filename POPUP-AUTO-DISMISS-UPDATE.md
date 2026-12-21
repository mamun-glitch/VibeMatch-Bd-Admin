# Five-second popup and immediate dismissal update

Normal bottom admin-message popups now close automatically five seconds after each is displayed. Multiple waiting popups display one at a time, each with its own five-second timer. New notice fetches do not reset a currently displayed popup's timer. Manual Dismiss and X buttons immediately remove the selected notice from the visitor's screen. They are no longer disabled by another notice's slow acknowledgement request.

Top highlights and important red warnings remain visible until manually dismissed/acknowledged. The visual dismissal does not delete the private Admin Messages conversation, alter trust points, remove warnings, or lift restrictions. Visitors can reopen Admin Messages to read or reply.

The existing private server acknowledgement endpoint is called in a serialized background queue. If the network fails or is rate-limited, the UI still hides the notification immediately and the queue retries after backoff (honoring Retry-After). Browser storage keeps only pending acknowledgement IDs scoped to that visitor so a reload during a failure does not replay dismissed popups. No message text is stored there.

Installation: stop the server, extract this cumulative ZIP into the existing project, restart with npm.cmd run dev, then hard-refresh the browser. No runtime data, .env, stored photos, or credentials are in the update. Production deployment requires a rebuild and restart.

Tests: TypeScript, build, unit test for timer/cancellation/queue/retry, and integration test for private idempotent popup dismissal and retained inbox messages passed. The user's live browser was not directly tested.
