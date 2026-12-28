.DEFAULT_GOAL := help
tasks := help lint build test check files pack publish-dry-run publish dev run
.PHONY: install $(tasks)

install:
	@pnpm install --frozen-lockfile

$(tasks):
	@pnpm run repo $@
