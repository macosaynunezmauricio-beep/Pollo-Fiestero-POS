# Sender sandbox: Caja Piloto → Repartidor
Do not deploy to the original Caja. Until a receiver is verified by targeted test, no send endpoint should be configured in the APK.
- This service reads only the assigned test order and grant using the cashier's Firebase ID token, verified by Firestore with the existing rules. No server Firestore database privilege is needed.
- The only target is the explicitly chosen pilot rider and device (server-only settings).
- Configuration: `PILOT_RIDER_UID`, `PILOT_FCM_TOKEN`, `FCM_SERVICE_ACCOUNT_JSON` via Worker secrets; never commit a token or key. Use a dedicated identity with FCM send permission only. No project Owner or Editor role.
- Contract: POST `/piloto/aviso` with JSON `{id,revision,stage}`, Firebase anonymous ID token as Bearer. Status 202 accepted/duplicate, 409 obsolete or not applicable, 401/403 not authorized, 503 retry separately from order sync.
- Keep this endpoint unset until the end-to-end test. In an authorized deployment, set `pilotPushEndpoint` in the ignored private pilot config to the exact dedicated Worker URL. Caja stores a separate short-lived retry queue, leaving sale sync independent. Android starts with messaging opt-in disabled. To test receipt without deploying the sender, use Firebase's console test action for exactly one device, with title "Aviso de prueba"; do not schedule or send a campaign.
- When enabling automation, keep dispatch separate from the sale acknowledgement and rotate/remove the single pilot token when testing ends.
- Local checks: `node --test worker.test.mjs`.
