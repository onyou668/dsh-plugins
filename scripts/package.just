install:
    @pnpm install --frozen-lockfile

lint:
    @pnpm run repo lint

build:
    @pnpm run repo build

test:
    @pnpm run repo test

check:
    @pnpm run repo check

files:
    @pnpm run repo files

pack:
    @pnpm run repo pack

publish-dry-run:
    @pnpm run repo publish-dry-run

publish:
    @pnpm run repo publish
