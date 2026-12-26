.DEFAULT_GOAL := help

.PHONY: help check format format-check vet test lint-sprites

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z_-]+:.*?## / {printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

check: format-check vet test lint-sprites ## Run formatting, vet, tests, and sprite validation

format: ## Format Go sources under tools/
	gofmt -w tools

format-check: ## Verify Go sources under tools/ are formatted
	@unformatted="$$(gofmt -l tools)"; \
	if [ -n "$$unformatted" ]; then \
		printf "Unformatted Go files:\n%s\nRun 'make format' to fix.\n" "$$unformatted"; \
		exit 1; \
	fi

vet: ## Run go vet on tools/
	go vet ./tools/...

test: ## Run Go tests under tools/
	go test ./tools/...

lint-sprites: ## Validate sprites, GIFs, palettes, manifest rules, and gallery links
	go run ./tools/cmd/lulu check
