# Fight Time Line

A mitigation planner for Final Fantasy XIV: an ASP.NET server in `FightTimeLine`, an Angular client in `FightTimeLine/ClientApp`, server tests in `FightTimeLine.Tests`, client specs beside their sources. [CONTRIBUTING.md](CONTRIBUTING.md) has the rules for a change, and [CONTEXT.md](CONTEXT.md) the words to use in code, UI text and help pages.

## Plan here, build with a subagent

A task that changes code, tests or texts is done in two roles.

1. **The main session plans.** It should run on Fable. If it runs on another model, say so before you start and ask the user to switch with `/model`. Read the code, settle the open questions with the user, and write a plan that stands on its own: the goal, the files and what changes in each, what must stay as it is, the tests to add, how to check the result, and what to report back.
2. **A subagent builds, on Opus.** Start the `builder` agent with the plan as its prompt. A job of the rotation planner goes through the `rotation-job` skill, which has a builder of its own. If the agent type is not offered in the session, use `general-purpose` with `model: "opus"` and put the text of `.claude/agents/builder.md` before the plan. Do not write the implementation in the main session.
3. **The main session reviews.** A builder's report is a claim, not a proof. Read the diff, run the tests yourself, and look at the result where it can be looked at. Then tell the user what was done, what is approximated and what was not verified.

Run one builder at a time when tasks share files, and several at once only when their files do not overlap.

The main session does these itself, without a builder: answering questions, reading and searching, reviews, git, and a change so small that its plan would be longer than the change (a typo, a value, a line).

Commit only when the user says so, and do not push.
