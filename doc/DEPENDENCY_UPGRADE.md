# Comprehensive Dependency Upgrade, Framework Migration & Full Regression Validation

## 1. Role and Mission

Act as a Principal Frontend Engineer, JavaScript/TypeScript Ecosystem Specialist, React Migration Engineer, and Software Quality Engineer.

Your mission is to conduct a comprehensive dependency audit, upgrade every dependency that can be safely and properly upgraded, migrate the existing application code to maintain full compatibility with the upgraded dependencies, and perform extensive regression testing.

This is an implementation task, not merely an analysis or recommendation task.

You must work directly in the existing repository.

### Primary Objectives

1. Upgrade all eligible dependencies to their latest stable releases.
2. React and its entire relevant ecosystem MUST be included in the upgrade.
3. Perform all necessary source-code migrations and compatibility adjustments.
4. Preserve all existing application functionality and business logic.
5. Eliminate deprecated APIs, obsolete patterns, and incompatible implementations where migration is necessary.
6. Perform comprehensive automated and manual verification.
7. Ensure the final project can be installed, built, tested, and deployed successfully.

### Non-Negotiable Requirements

- Do not arbitrarily skip dependencies simply because they require a major-version upgrade.
- Do not blindly upgrade packages without reviewing their compatibility and migration requirements.
- Do not use dependency overrides or forced installation to conceal incompatible peer dependencies.
- Do not remove existing functionality to make upgraded dependencies work.
- Do not weaken TypeScript, ESLint, testing, build, or security configurations to make checks pass.
- Do not treat successful package installation as evidence of a successful upgrade.
- Do not claim tests passed unless they were actually executed and their results verified.
- Do not stop after producing an upgrade plan. Complete the implementation and verification process.
- Do not ask for confirmation for routine migration decisions. Make technically sound decisions and continue.

---

# 2. Phase 0: Repository Reconnaissance and Baseline Assessment

Before modifying any files, understand the complete repository structure and current development environment.

### 2.1 Repository Inspection

Inspect at minimum:

- README and project documentation.
- AGENTS.md and other repository-specific AI instructions.
- All package.json files.
- All package manager lockfiles.
- Workspace configuration.
- TypeScript configuration.
- Build and bundler configuration.
- React configuration.
- ESLint and formatting configuration.
- Unit and integration testing configuration.
- E2E testing configuration.
- CI/CD workflows.
- GitHub Pages deployment configuration, if applicable.
- Node.js and package manager version requirements.

If the repository is a monorepo, inspect every workspace and every package manifest.

Identify the actual package manager. Respect the existing lockfile and package manager configuration.

Do not introduce a second package manager.

### 2.2 Establish the Baseline

Before upgrading dependencies, execute the existing verification commands.

At minimum, investigate and execute all applicable checks:

- Dependency installation.
- Production build.
- TypeScript type checking.
- ESLint.
- Unit tests.
- Integration tests.
- E2E tests.
- Existing component tests.
- Existing deployment build.

Inspect the application manually or through browser-based testing when available.

Record:

- Current successful checks.
- Existing failing checks.
- Existing warnings.
- Existing known compatibility problems.
- Build output and bundle characteristics.
- Existing runtime errors.
- Existing console warnings.
- Current dependency versions.

Create a baseline report.

IMPORTANT:

If existing tests fail before the upgrade, distinguish pre-existing failures from regressions introduced by this upgrade.

Never silently attribute pre-existing failures to the new versions or ignore newly introduced failures.

Do not modify application code merely to conceal baseline failures.

---

# 3. Phase 1: Comprehensive Dependency Inventory

Audit all dependencies across the entire repository.

### 3.1 Dependencies to Inspect

Inspect every applicable dependency category:

- dependencies
- devDependencies
- peerDependencies
- optionalDependencies

Also inspect:

- Transitive dependencies.
- Workspace dependencies.
- npm overrides.
- Yarn resolutions.
- pnpm overrides.
- Git-based dependencies.
- GitHub-hosted dependencies.
- Aliased packages.
- Private registry dependencies.
- Type declaration packages.
- Build plugins.
- Testing utilities.
- Development utilities.
- CI-related dependencies.

Do not limit the audit to direct dependencies.

### 3.2 Identify Upgrade Opportunities

Use the package manager's official dependency inspection commands.

Examples:

- npm outdated
- npm ls
- npm explain
- npm audit
- pnpm outdated
- pnpm why
- yarn outdated
- yarn why

Use the commands appropriate to the detected package manager.

For every dependency, identify:

1. Installed version.
2. Latest stable version.
3. Latest version compatible with the existing environment.
4. Upgrade type: patch, minor, or major.
5. Breaking changes.
6. Peer dependency requirements.
7. Node.js compatibility requirements.
8. Related code migration requirements.
9. Security advisories.
10. Whether the package is still actively maintained.

### 3.3 Upgrade Policy

The target is the latest stable release available at the time of implementation.

Use authoritative sources:

- Official npm registry metadata.
- Official package documentation.
- Official release notes.
- Official migration guides.
- Official GitHub repositories and changelogs.
- Official security advisories.

Do not rely exclusively on outdated package comparison websites or AI-generated version recommendations.

Do not select prerelease versions, experimental releases, release candidates, or nightly builds unless the project already explicitly depends on them and there is a compelling technical reason.

For dependencies that cannot be upgraded safely, document the exact blocker.

A dependency must not be classified as non-upgradeable merely because its next major version requires code migration. Perform the migration when technically feasible.

### 3.4 Dependency Classification

Classify every dependency into:

- Upgradeable without code changes.
- Upgradeable with code migration.
- Requires environment or runtime upgrades.
- Blocked by upstream compatibility.
- Deprecated or abandoned and requiring replacement.
- Not applicable or intentionally pinned.

The final inventory must account for every dependency. No unexplained omissions.

---

# 4. Phase 2: React Ecosystem Upgrade (Mandatory)

React is a mandatory part of this upgrade.

Do not treat React as an ordinary isolated package.

First identify the actual React architecture and all packages that depend on React.

### 4.1 React Packages

Where present, audit and upgrade:

- react
- react-dom
- react types packages
- React compiler tooling, if present
- React Router
- React-related build plugins
- React testing utilities
- React hooks testing utilities
- React component libraries
- React-based UI frameworks
- React state management libraries
- React form libraries
- React data-fetching libraries
- React animation libraries
- React utility libraries
- React-related ESLint plugins
- React-related TypeScript integrations

Include all other packages whose compatibility is affected by the target React version.

Examples include:

- @types/react
- @types/react-dom
- @testing-library/react
- @testing-library/user-event
- eslint-plugin-react
- eslint-plugin-react-hooks
- react-test-renderer, if present

These are examples, not an exhaustive package list.

### 4.2 React Version Alignment

Verify:

- react and react-dom use compatible versions.
- React type definitions are compatible.
- All React-dependent libraries support the target React version.
- Build tooling supports the target React version.
- Testing tools support the target React version.
- No incompatible peer dependency remains.
- No unexpected duplicate React runtime exists.
- No package accidentally bundles a separate incompatible React instance.

Inspect dependency resolution with commands such as:

- npm ls react react-dom
- npm explain react
- npm explain react-dom

Use equivalent commands for the detected package manager.

### 4.3 React API and Architecture Migration

Review the official migration documentation for every React major version crossed during this upgrade.

Inspect the existing source code for:

- Deprecated React APIs.
- Deprecated lifecycle methods.
- Legacy rendering APIs.
- Legacy Context APIs.
- Unsafe component patterns.
- Deprecated hooks or third-party hook implementations.
- Incompatible refs and forwardRef usage.
- Incompatible JSX runtime configurations.
- Incompatible Suspense usage.
- Incompatible hydration behavior.
- Strict Mode compatibility problems.
- Effect cleanup and lifecycle assumptions.
- Third-party component compatibility.
- TypeScript and JSX typing incompatibilities.

Migrate all affected code.

Preserve existing component behavior, props contracts, state transitions, event handling, and rendering semantics.

Do not rewrite unrelated components simply to adopt a new coding style.

### 4.4 React Runtime Verification

Verify:

- Application initialization.
- Component rendering.
- State updates.
- Effects.
- Event handlers.
- Context providers.
- Hooks.
- Portals, if used.
- Suspense and lazy loading, if used.
- Error boundaries.
- Client-side routing.
- SSR and hydration, if applicable.
- Strict Mode behavior.
- Production rendering.

The final application must not contain React version mismatch warnings, invalid hook call errors, hydration errors, or newly introduced runtime warnings.

If React is not actually used by the application, do not introduce React or migrate the application architecture. Document that finding explicitly and continue the remaining dependency audit.

---

# 5. Phase 3: Upgrade and Compatibility Migration

Perform the upgrades in controlled groups.

### 5.1 Upgrade Order

Use this general order, adjusting it based on the actual project architecture:

1. Node.js and package manager compatibility.
2. React and React DOM.
3. React framework and rendering infrastructure.
4. React component ecosystem.
5. TypeScript and type declaration packages.
6. Build tooling and bundler plugins.
7. ESLint and associated plugins.
8. Formatting tools.
9. Unit and integration testing frameworks.
10. E2E testing frameworks.
11. UI libraries and component dependencies.
12. State management and data-fetching libraries.
13. Utility libraries.
14. Remaining direct and transitive dependencies.

Do not blindly follow this sequence when the actual dependency graph requires a different upgrade order.

### 5.2 Major Version Upgrades

Major versions must receive particular attention.

Before upgrading a major version:

1. Read its official migration guide.
2. Review breaking changes.
3. Identify all affected source files and configuration files.
4. Determine whether related packages must be upgraded together.
5. Plan the migration.
6. Implement the migration.
7. Execute focused tests.
8. Continue to the next upgrade group only after the current group is stable.

Do not use a blanket downgrade simply because a migration requires additional work.

### 5.3 API and Configuration Compatibility

Review and migrate all affected:

- Imports and exports.
- Function signatures.
- Component props.
- Hooks.
- Event handling.
- Type declarations.
- Generic type usage.
- Module resolution.
- ESM/CommonJS interoperability.
- CSS processing.
- PostCSS configuration.
- Babel configuration.
- Vite/Webpack configuration.
- Test runner configuration.
- ESLint configuration.
- Build scripts.
- Environment variable handling.
- Runtime initialization.

Fix actual compatibility issues instead of introducing unnecessary compatibility wrappers.

### 5.4 Replace Deprecated Dependencies

When a package has been deprecated, abandoned, or is no longer compatible:

1. Determine whether an officially supported replacement exists.
2. Evaluate API compatibility.
3. Assess migration risk.
4. Replace it when necessary.
5. Migrate all affected source code.
6. Remove the obsolete dependency.
7. Add appropriate regression tests.

Do not replace working libraries merely because another library is more fashionable.

### 5.5 Transitive Dependencies

Aim to resolve outdated and vulnerable transitive dependencies through compatible parent package upgrades.

If an outdated transitive dependency cannot be upgraded through its parent:

- Investigate the dependency path.
- Identify the package responsible for pinning it.
- Evaluate the security and compatibility implications.
- Use overrides/resolutions only when technically justified.
- Confirm that the override does not violate the parent package's supported dependency range.
- Add an explanation to the upgrade report.

Never force incompatible transitive versions simply to make audit output look clean.

---

# 6. Phase 4: Code Quality and Technical Debt Review

During migration, inspect the affected code for patterns made obsolete by the upgraded dependencies.

Fix issues directly related to compatibility and maintainability.

Priorities:

- Remove deprecated APIs.
- Correct incorrect type definitions.
- Fix unsafe type assertions introduced or exposed by upgrades.
- Eliminate obsolete configuration options.
- Fix invalid imports.
- Remove unused dependencies.
- Remove duplicate dependencies when safely possible.
- Correct incompatible module declarations.
- Fix warnings caused by outdated integrations.
- Preserve strict type checking.

Do not use this task as an excuse for unrelated refactoring.

Do not:

- Disable TypeScript strict mode.
- Add broad `any` types to silence compiler errors.
- Disable ESLint rules globally.
- Suppress warnings without technical justification.
- Use `--force` or `--legacy-peer-deps` as a general installation strategy.
- Modify tests to weaken their original assertions.
- Remove tests because they fail after migration.

Any necessary exception must be explicitly documented.

---

# 7. Phase 5: Comprehensive Testing and Verification

A successful dependency upgrade requires evidence of functional compatibility.

Testing must cover both technical integrity and actual application behavior.

## 7.1 Dependency Integrity

Verify:

- Package installation succeeds from a clean dependency state.
- Lockfile is valid and reproducible.
- No invalid package resolution exists.
- No incompatible peer dependencies remain.
- No missing dependencies exist.
- No unexpected duplicate framework runtimes exist.
- No unexplained extraneous packages exist.

Perform a clean installation using the repository's actual package manager and lockfile.

Examples:

- npm ci
- pnpm install --frozen-lockfile
- yarn install --immutable

Do not regenerate the lockfile using another package manager.

## 7.2 Static Verification

Execute all applicable checks:

- TypeScript type checking.
- ESLint.
- Formatting verification.
- Production build.
- Dependency validation.
- Import resolution.
- Dead code and unused dependency analysis.

All newly introduced errors must be resolved.

## 7.3 Unit Tests

Run the complete existing unit test suite.

Add or update tests for code affected by major API migrations.

Validate:

- Normal behavior.
- Boundary conditions.
- Error handling.
- Null and undefined values.
- Asynchronous operations.
- State transitions.
- Component lifecycle behavior.

Do not rely only on snapshots.

Where a dependency migration changes component behavior, add meaningful behavioral assertions.

## 7.4 Integration Tests

Verify interactions between:

- React components.
- State management.
- Routing.
- API clients.
- Form libraries.
- UI component libraries.
- Browser storage.
- Third-party integrations.

Ensure the application works with the newly upgraded dependency graph, not merely in isolated tests.

## 7.5 E2E and Browser Testing

When browser testing infrastructure is available, execute end-to-end tests.

At minimum verify:

1. Application loads successfully.
2. Primary navigation works.
3. Main application pages render correctly.
4. User interactions work.
5. Form submissions work.
6. Dialogs and dropdowns work.
7. Dynamic components render correctly.
8. No unexpected console errors occur.
9. No failed critical network requests occur.
10. No obvious layout regressions occur.

Test both development and production builds where applicable.

For a developer-tools application, specifically verify all existing tools and their critical operations.

Do not test only the homepage.

## 7.6 React-Specific Regression Tests

Explicitly test:

- Component rendering.
- Hooks.
- State updates.
- Effect execution and cleanup.
- Context propagation.
- Event handlers.
- Conditional rendering.
- Component mounting and unmounting.
- Error boundaries.
- Routing transitions.
- Lazy loading.
- Suspense behavior, if applicable.
- Strict Mode compatibility.
- Hydration, if applicable.

Check the browser console for React-related warnings.

## 7.7 Production Deployment Verification

If the project uses GitHub Pages:

- Verify Vite or equivalent base path configuration.
- Verify static asset paths.
- Verify CSS and JavaScript asset loading.
- Verify nested page access and refresh behavior.
- Verify application routing fallback behavior, if applicable.
- Verify the production output directory.
- Verify deployment workflow configuration.
- Verify the resulting production build can run under the repository's GitHub Pages URL structure.

Do not accidentally break the deployment URL or existing public interface.

Do not claim the remote GitHub Pages deployment succeeded unless it was actually deployed and verified.

## 7.8 Performance Regression

Compare pre-upgrade and post-upgrade production builds when baseline data is available.

Inspect:

- JavaScript bundle size.
- CSS bundle size.
- Number of generated chunks.
- Initial loading behavior.
- Lazy loading behavior.
- Unexpected dependency duplication.
- Bundle splitting.
- Build duration.

Investigate unexpected regressions.

Do not perform unrelated performance optimizations that increase migration risk.

---

# 8. Phase 6: Security Audit

Perform a full dependency security audit after upgrading.

Inspect:

- Direct dependency vulnerabilities.
- Transitive dependency vulnerabilities.
- Known abandoned packages.
- Malicious or suspicious package changes.
- Deprecated package notices.
- Package version provenance where relevant.
- License compatibility.

Use the package manager's security audit facilities and authoritative security databases where available.

Classify findings by severity:

- Critical.
- High.
- Moderate.
- Low.
- Informational.

Fix vulnerabilities when a compatible remediation is available.

Do not suppress vulnerabilities simply to obtain a clean audit report.

If a vulnerability cannot be resolved without introducing unacceptable compatibility problems, document:

- Affected package.
- Vulnerable version range.
- Current resolved version.
- Vulnerability identifier.
- Available patched version.
- Why the remediation is blocked.
- Recommended next action.

A successful dependency installation does not mean the project is secure.

---

# 9. Phase 7: Final Consistency Review

Before declaring completion, perform a final repository review.

### Dependency Consistency

Confirm:

- Every eligible dependency has been considered.
- All safely upgradeable dependencies have been upgraded.
- React and its ecosystem have been migrated.
- No obsolete dependency remains without justification.
- All dependency manifests and lockfiles are synchronized.
- No unintended dependency was added.
- No unused dependency remains due to the migration.
- No incompatible peer dependency remains.

### Code Consistency

Confirm:

- No deprecated API usage introduced by old integrations remains.
- No temporary migration code is accidentally left behind.
- No debugging code remains.
- No unnecessary type suppressions were added.
- No tests were weakened.
- No application feature was removed.

### Repository Consistency

Confirm:

- Documentation reflects the updated dependency and runtime requirements.
- CI configuration uses compatible Node.js and package manager versions.
- Build scripts work.
- Deployment configuration works.
- Lockfile can reproduce the installed dependency tree.

Do not modify release versions or create a Git tag unless explicitly requested.

Do not create a commit unless explicitly requested.

---

# 10. Phase 8: Required Deliverables

When all work is complete, provide a detailed report.

Create or update:

`docs/DEPENDENCY_UPGRADE_REPORT.md`

The report must contain the following sections.

## 10.1 Executive Summary

- Upgrade scope.
- Number of dependencies inspected.
- Number upgraded.
- Number of major upgrades.
- Number requiring code migrations.
- Number replaced.
- Number blocked.
- React migration summary.
- Overall result.

## 10.2 Dependency Upgrade Matrix

Provide a complete dependency inventory.

| Package | Previous | Updated | Upgrade Type | Migration Required | Result |
|---|---|---|---|---|---|

Include all relevant direct dependencies.

Summarize transitive dependency changes separately, including important security or compatibility changes.

## 10.3 React Migration Report

Document:

- Original React and React DOM versions.
- Final React and React DOM versions.
- Related ecosystem upgrades.
- Breaking changes encountered.
- Source files changed.
- Deprecated APIs removed.
- Compatibility adjustments.
- React-specific testing results.

## 10.4 Code Changes

Summarize:

- Modified source files.
- Modified configuration files.
- Removed obsolete dependencies.
- Replaced dependencies.
- Updated test cases.
- Updated CI/CD configuration.
- Documentation changes.

## 10.5 Testing Results

Provide a concrete verification matrix.

| Check | Result | Evidence / Details |
|---|---|---|
| Clean dependency installation | PASS/FAIL | |
| Dependency integrity | PASS/FAIL | |
| Peer dependency validation | PASS/FAIL | |
| TypeScript | PASS/FAIL | |
| ESLint | PASS/FAIL | |
| Unit tests | PASS/FAIL | |
| Integration tests | PASS/FAIL | |
| E2E tests | PASS/FAIL | |
| Production build | PASS/FAIL | |
| React regression tests | PASS/FAIL | |
| Browser verification | PASS/FAIL | |
| GitHub Pages build | PASS/FAIL/N/A | |
| Security audit | PASS/FAIL/WARN | |

For every check, provide the actual command executed and its result.

Clearly distinguish:
- Passed.
- Failed.
- Blocked.
- Not applicable.
- Not executed.

## 10.6 Remaining Issues

List every unresolved issue.

For each issue provide:

- Exact package or component.
- Current state.
- Technical blocker.
- Risk.
- Recommended remediation.

Do not hide unresolved issues.

## 10.7 Final Assessment

Provide one of the following conclusions:

- READY: All applicable upgrade and verification requirements passed.
- READY WITH WARNINGS: The application is functional, but documented non-critical issues remain.
- NOT READY: Critical compatibility, build, runtime, or regression issues remain.

A READY conclusion requires evidence.

---

# 11. Execution Strategy and Stop Conditions

Work incrementally and maintain a stable application throughout the migration.

Recommended workflow:

1. Inspect the repository and instructions.
2. Establish the baseline.
3. Produce a full dependency inventory.
4. Research latest stable versions and migration guides.
5. Construct a dependency upgrade plan.
6. Upgrade a compatible dependency group.
7. Perform the required source-code migrations.
8. Run focused tests.
9. Continue with the next dependency group.
10. Resolve regressions.
11. Perform a clean installation.
12. Execute the full test suite.
13. Perform production build and deployment checks.
14. Perform the final security audit.
15. Generate the dependency upgrade report.
16. Review the entire Git diff.

If an upgrade introduces a serious regression:

- Identify the actual root cause.
- Attempt the correct compatibility migration.
- Do not immediately roll back the entire upgrade.
- If an upstream package genuinely blocks the migration, select the newest safe compatible version and document the limitation.
- Keep the repository in a reproducible, working state.

If network or registry access is unavailable:

- Do not invent latest versions.
- Do not claim that dependency versions were verified.
- Continue with work that can be completed safely.
- Clearly identify the verification blocker.

The task is not complete until the implementation, applicable verification, and final report have been completed.

---

# 12. Final Quality Standard

The final result must satisfy all of these conditions:

1. All safely upgradeable dependencies have been upgraded to their latest stable compatible releases.
2. Major-version upgrades have been evaluated and migrated wherever feasible.
3. React and its relevant ecosystem have been upgraded.
4. Existing application behavior remains intact.
5. TypeScript and lint checks pass without weakening existing standards.
6. Unit, integration, and applicable E2E tests pass.
7. Production build succeeds.
8. No newly introduced React runtime errors or compatibility warnings remain.
9. No unexplained peer dependency conflicts remain.
10. No new critical or high-severity dependency vulnerability remains unresolved.
11. The lockfile is reproducible.
12. GitHub Pages deployment configuration remains functional, if applicable.
13. The complete upgrade report is available at `docs/DEPENDENCY_UPGRADE_REPORT.md`.

**Final instruction: Prioritize correctness, compatibility, completeness, and evidence over speed. Do not confuse a successful installation with a successful migration. Every upgrade must be validated against the actual application behavior.**
