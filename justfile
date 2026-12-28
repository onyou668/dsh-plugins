set windows-shell := ["cmd.exe", "/d", "/c"]

help:
    @pnpm run repo help

install:
    @pnpm install --frozen-lockfile

list:
    @pnpm run repo list

build $DSH_PKG='':
    @pnpm run repo build

test $DSH_PKG='':
    @pnpm run repo test

check $DSH_PKG='':
    @pnpm run repo check

dev $DSH_PKG='':
    @pnpm run repo dev

alias run := dev

files $DSH_PKG='':
    @pnpm run repo files

pack $DSH_PKG='':
    @pnpm run repo pack

publish-dry-run $DSH_PKG='':
    @pnpm run repo publish-dry-run

publish $DSH_PKG:
    @pnpm run repo publish
