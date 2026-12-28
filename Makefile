.DEFAULT_GOAL := help
.PHONY: help install list build test check dev run files pack publish-dry-run publish

export DSH_PKG := $(PKG)

install:
	@pnpm install --frozen-lockfile

help list build test check dev run files pack publish-dry-run publish:
	@pnpm run repo $@
