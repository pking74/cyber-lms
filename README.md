# Cyber LMS — Modular Cybersecurity Learning Platform

A modular, CompTIA-style Learning Management System (LMS) built for undergraduate cybersecurity courses (**CYB 400 — Kubernetes Administration & Security**, plus drop-in starter templates for **Bash** and **PowerShell**).

## Key Features (v1)

- **CompTIA-Style Two-Pane Course Player:** Collapsible module/lesson tree with completion tracking on the left; rich interactive lessons, visuals, videos, and terminal labs on the right.
- **Lemo-Opuscar-Inspired Visual Blocks:**
  - *Exploded Teardown* (interactive clickable Kubernetes stack)
  - *Blueprint Schematic* (step-through `kubectl apply` reconciliation & PowerShell object pipeline)
  - *Dark Tech Keynote* (high-contrast Linux I/O stream & permission cards)
  - *Video + Interactive Chapter Walkthrough* (supports MP4/YouTube/Vimeo or an interactive slate while Blender/Lemo-Opuscar videos are being produced)
- **Stateful Terminal Labs & Pluggable Runner (`src/labs/runner.js`):**
  - v1 `SimulatedLabRunner`: per-student stateful **Kubernetes (`kubectl`)**, **Bash**, and **PowerShell** environments with automatic graded checkpoint verification saved to PostgreSQL.
  - v2 `RemoteSandboxRunner` stub: ready to connect external Kubernetes clusters, ephemeral VMs, or Killercoda sandboxes.
- **Modular Drop-In Courses (`courses/<slug>/course.json`):** Add new courses by creating a new folder under `courses/`—zero app code changes required.
- **Authentication:** OAuth 2.0/OIDC routes ready for **Microsoft Entra ID**, **GitHub**, and **Google** (auto-activated via Railway environment variables), plus **Quick Access Local Sign-In** for immediate piloting.
- **Instructor Dashboard (`/instructor`) & Moodle Gradebook CSV Export:** Track student completion, inspect exact lab evidence commands, and export Moodle-ready Gradebook CSVs (excluding optional ungraded practice games). Includes `lti_deployments` PostgreSQL schema for v2 LTI 1.3 integration.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (auto-wired on Railway) |
| `APP_URL` | Recommended | Public base URL (used for OAuth callback URIs) |
| `INSTRUCTOR_ACCESS_CODE` | Recommended | Access code for local Instructor sign-in |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` | Optional | Activates Microsoft Entra ID login (`/auth/microsoft/callback`) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Optional | Activates GitHub login (`/auth/github/callback`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional | Activates Google login (`/auth/google/callback`) |

## Local Development & Tests

```bash
npm install
npm test
DATABASE_URL=postgres://... npm start
```

## License

MIT
