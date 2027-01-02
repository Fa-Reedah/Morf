# Teams: design (not built)

Goal: several people share sites, with roles. Build only after hosting works and the AI editor is tested.

## Data model
- `teams`: id, name, created_by, created_at
- `team_members`: team_id, user_id, role (`owner` | `editor` | `viewer`), unique (team_id, user_id)
- `team_invites`: id, team_id, email or token, role, expires_at, accepted_at
- `websites.team_id`: nullable. Null means a personal site (today's behaviour). Keep `user_id` as creator.

## Permissions
| Action | viewer | editor | owner |
|---|---|---|---|
| See site, preview, diff | yes | yes | yes |
| Send AI edits, apply themes, reset | no | yes | yes |
| Deploy to GitHub | no | no | yes |
| Invite, remove, change roles, delete site | no | no | yes |

Replace the `user_id` filter in `_get_owned_website` with `get_site_for_user(db, site_id, user, min_role)`. It returns the site if the user owns it, or is a member of its team with at least `min_role`. Every router that loads a site goes through it (websites, ai, preview, preview session).

## Endpoints
- `POST /api/teams`, `GET /api/teams`
- `POST /api/teams/{id}/invites` (owner), `POST /api/invites/{token}/accept`
- `PATCH /api/teams/{id}/members/{user_id}` role, `DELETE` remove
- `POST /api/websites/{id}/move-to-team` (owner of site)

## Risks
- The GitHub token is stored per user. Deploy by a team owner uses that owner's token. Decide whether team sites need a team-level token.
- Invites by email need an email service. A shareable invite link avoids that for now.
- Workspaces are per site, so two editors share one `morf/preview` branch. Concurrent edits can clash; start with "last write wins" and show who made each change in the activity log.

## Build order
1. Tables and migration. 2. `get_site_for_user` with tests. 3. Team and invite endpoints. 4. UI: team switcher, members page. 5. Activity log shows the author.
