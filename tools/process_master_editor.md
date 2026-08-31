# Process data editing rule

`public/schemes.json` and `public/services.json` are the runtime source of truth for application-process data.

For each record, edit only:
- `application_process`
- `application_process_hi`
- `application_portal`
- `process_source`
- `process_last_verified`
- `process_verification`
- `process_type`
- `flowchart`

Do not add scheme-specific process logic in JavaScript.
Use only steps verified from the current official scheme notification/portal. Leave `process_type: "needs_verification"` when the official process is not yet verified.
