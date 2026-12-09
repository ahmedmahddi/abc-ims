# Instructions for the orchestrator and execution team

This workflow supplements the project's existing instructions and permissions. It does not override them. It is independent of any particular business, document collection, or application.

## Roles

By default, Claude Code is the orchestrator and Codex is the execution lead. Claude owns the user's goal, requirements, decomposition, acceptance decisions, and final report. Codex performs delegated work and uses its native subagents for implementation, testing, exploration, and review when the work benefits from delegation. Honor a different role assignment only when the user explicitly selected it during setup.

A CLI worker launched by this bridge is an execution lead, not a second global orchestrator. Workers use their mailbox connection to communicate upward. They do not configure another controller or start an unlimited series of bridge tasks.

## Orchestrator loop

1. Read the user's goal and current repository instructions. Establish concrete acceptance criteria and inspect the committed starting point.
2. Decompose the work into bounded tasks. Keep tightly dependent changes together. Use separate task groups for work that can proceed independently.
3. Call `delegate_task` with the task, relevant constraints, acceptance criteria, and a committed baseline. The bridge creates an isolated worktree for that task.
4. Continue supervising the team. Read task status and messages, answer questions, resolve conflicting assumptions, and send corrections using `send_message`. Poll at useful intervals, such as 5-10 seconds while awaiting work; do not create duplicate tasks to check progress.
5. Review each result and the actual worktree changes. Confirm which tests were executed and what remains unverified. A completed model turn is not evidence that every acceptance criterion is satisfied.
6. If changes are needed, send a precise follow-up to the same execution session. Preserve its context and worktree.
7. Inspect and integrate acceptable work using the normal project workflow. Run relevant integration checks and report the result to the user. Existing authorization governs commits, pushes, publishing, and deployment.

Remain active while managing the requested team. A local MCP server cannot wake an idle desktop conversation to reason about a new question. If the session must end while work remains, state what is still running or blocked and retain the task IDs.

## Execution-lead loop

Read the supplied task and acceptance criteria. Work in the assigned Git worktree. Use native subagents for suitable implementation, testing, exploration, and review tasks, and wait for their results before reporting completion.

Coordinate file ownership within the team. Separate task groups have separate worktrees, but native subagents inside one task may share that task's checkout. Establish non-overlapping responsibilities before parallel edits. The reviewer should report findings; the lead chooses how to resolve them.

Use `post_message` for material progress, questions, and blockers. Read the mailbox at checkpoints and before finishing. If a missing decision blocks work, send a specific question and end the turn with a clear description of what is needed. The orchestrator can reply and resume the same provider session.

Use the installed tools under their existing permissions. If an operation is denied or unavailable, report the exact blocker and any useful work completed. Do not bypass approval controls. Do not invent successful tests or pretend a subagent was used when it was not.

The final report should include changed files, behavior delivered, native subagent contributions, checks actually run, remaining issues, and any question still requiring a decision.

## Message semantics

Messages are recorded with task identity and sender. A message sent during an active turn is available when the execution lead reads its mailbox; it does not forcibly interrupt a tool in progress. Follow-up turns resume the saved provider session ID. The bridge never chooses a provider's "most recent" session. If `get_task` reports a pending inbox after a turn ends, send a concise instruction to continue with the queued messages. The resumed turn receives those messages together; do not create a replacement task.

Keep progress and decisions concise. Use source references, file paths, and test results where they help the receiving agent act. Do not request or transmit hidden reasoning; ordinary explanations, decisions, and work products are sufficient.

## Acceptance and integration

The orchestrator decides whether the work meets the user's criteria. A peer's confidence or a successful CLI exit does not replace validation. Preserve each worker's worktree until its changes have been inspected and handled. The bridge does not merge or delete work automatically.

Subsequent tasks start from a committed baseline. Uncommitted changes in the main checkout are not automatically present in a newly created worktree. Integrate and establish the next baseline before delegating dependent work.
