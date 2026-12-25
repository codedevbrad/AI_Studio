# Skills and agent handoff

Open a game and select **Team → Skills Library**. The library is shared across games. New libraries contain 130 permanent profession workflows, 32 optional specialist workflows and four shared review skills. Browse by category and discipline or see the [employee matrix](core-team.md). Select a template to inspect the full text before assigning it. Use search to find a name or discipline.

## Share expertise and keep game direction private

- Core assignments follow the starter employee across games and cannot be unchecked or archived. Specialists start unassigned. Add a specialist to one employee across games or add project instructions alone for a single game. Only shared skills can become studio defaults.
- A studio default applies to all active employees. A direct assignment follows an employee across their games. Both use the latest shared revision.
- Open a profile from Team or an occupied desk and select **Skills & agent**. Add an instruction for this game to apply or refine a skill here. The project instruction takes priority over the shared guidance. Removing it reveals any core assignment, direct assignment or studio default. Removing someone from a game also removes that membership's overrides.
- Edit operating instructions and conventions for the employee across games. Use the game-specific override for private direction. An agent ID stays stable across employee renames. Changing the ID changes the next agent filename.
- Review who will be affected before editing or restoring a shared revision. Restoring creates a new version. Archiving an optional skill pauses assignments and keeps versions. Previously exported files stay in place.
- Copy the saved handoff for a manual Codex conversation, including for an unlinked plan. A valid configuration means Studio can prepare instructions. Connection, permission and activity remain separate.

The library has an 8 MiB budget across games for saved skills, revisions and assignments. Built-in profession templates have a separate allowance for their original versions. Keep large assets in the game workspace. Each reviewed export is limited to 2 MiB.

## Import and review

Choose a local `SKILL.md`. Use UTF-8 Markdown with YAML front matter containing a lowercase hyphenated name and a description. Optional `discipline` and `tools` (a list of executable names) support library organisation and dependency checks. Use at most 32,000 instruction characters. Review the draft, including files, before saving. Never include secrets. The app rejects common credential patterns, but cannot recognise every secret or harmful instruction.

Studio supports up to 16 flat text files directly under `references/` and `scripts/` with extensions md, txt, json, py, js, sh or ps1. Use simple names and keep each file below 64,000 characters and 64 KiB, with at most 192,000 bytes in total. Links, nested folders and unsupported files there are rejected. Other top-level assets and permission settings are outside this import format. Studio never runs the scripts.

## Export one employee

1. Select a current member of the linked game. Review the agent instructions and skill versions. Check missing tools separately. Studio looks for executable names on the desktop process's search path without running them.
2. Preview the files. Inspect each change, including reference files and scripts. Cancel to leave the game untouched. Continue to the native confirmation only when the game folder and file list are correct.
3. The agent file carries private game instructions. Shared skill files are available to the whole game. Updating one can affect other agents using the same file. Re-export other affected employees to refresh their saved agent instructions.
4. After approval inspect the game repository's changes before committing them yourself. The export does not delete previous files, run tools, grant permissions, start Codex or push anything.

Studio blocks collisions with unmanaged files, external edits and deleted tracked files. Preserve any personal changes, reconcile them with the last approved files and preview again. Writes are checked individually. An interrupted batch can leave some files on disk, so inspect the game directory before retrying.

The exporter uses the documented [Codex agent configuration](https://developers.openai.com/codex/subagents/) in `.codex/agents/<agent-id>.toml` and [skill format](https://developers.openai.com/codex/skills/) in `.agents/skills/<name>/SKILL.md`. The package format was reviewed with reference to the installed Codex CLI 0.180.0-alpha.5.1. Tests inspect disposable files without invoking a provider.
