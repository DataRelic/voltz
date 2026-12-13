## Deploying this project

This repository is the Coretex project `voltz`. It has two environments that share nothing:
`dev` at https://voltz-dev.datarelic.dev/ and `main` at https://voltz.datarelic.dev/, both Tailscale-only.

- Work on the `dev` branch in this folder. `./deploy dev` deploys it.
- Promote to `main` (`coretex-agent-deploy promote`) only when the owner asks for it. Never edit the main worktree by hand.
- Never publish, withdraw or destroy anything. Those are the owner's decisions.

To deploy anything on this host, run coretex-agent-deploy --guide and follow it.
