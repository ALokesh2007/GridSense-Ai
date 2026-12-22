# GridSense setup: four people, one repository

1. The repository owner invites each GitHub account with write access under Settings > Collaborators (or the relevant organization access settings). Each person accepts the invitation.
2. Download and unzip this pack. In GitHub open your repository, select `main`, and use Add file > Upload files. Upload the `docs/shared` files into that path, preserving folders. If browser upload does not preserve folders, use Add file > Create new file and type each full path, then paste its contents. Do not replace existing files without reviewing them.
3. Commit these files to a branch and merge a pull request into `main`; if branch protection allows and your team permits, commit directly. Record the resulting commit hash in `docs/shared/INTEGRATION_STATUS.md`. Attach the original two statement images to every Codex session, or add them to the repo if authorised.
4. On GitHub, use the branch selector on `main`, enter each branch name below, and choose Create branch. Create all four from the same main commit:
   - `feature/network-ml`
   - `feature/assistant-rag`
   - `feature/operations-rbac`
   - `feature/ui-integration-deploy`
5. Each member connects their own GitHub account in their Codex environment, selects the same repository and their assigned branch, checks the displayed branch, then pastes their entire `prompts/agent-N.md`. If the Codex interface cannot access a branch or push, follow its connection prompts or ask the owner to check access. Do not give passwords, keys, or tokens to chat.
6. Each agent commits and pushes its branch and creates a pull request when ready. Share the PR links in team chat. Agent 4 reviews and integrates network, operations, assistant and UI in that order, resolving conflicts and recording actual checks. Your GitHub settings may require a human merge approval.
7. To refresh shared memory, an agent must fetch the latest `main` and merge or rebase it into their feature branch, then read the files again. Updates in unmerged branches are not visible to other branches. Use PR comments/team chat for urgent interface changes. Never force-push over another person's work.

Start all agents together. Publish shared files first; target feature PRs by hour 4 and leave two hours for integration. No-key local mode is the first demo target. Deployment and production readiness require verified infrastructure, security and authorisation.
