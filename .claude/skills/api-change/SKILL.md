---
name: api-change
description: Change the API's contract (an endpoint, a request or response type, a validation limit) and carry it through the OpenAPI document and the Angular client without breaking old clients. Use before adding or changing an endpoint, a request or response field, an enum value or a request limit.
---

# API change

The contract is `contracts/openapi/workouterr.json`: the API writes it, the browser's types and zod schemas are
generated from it. Every change is **backward compatible**: an open tab or an older client keeps working.

## 1. Change the API

- Add, never remove or rename. A new request field is optional with a default (`= null`). A field added later whose
  stored value an update must keep when an old client leaves it out is an `init` property with a `Has…` flag (see
  `ExerciseRequest.StravaExerciseType`). When null isn't a value of its own, a nullable type is enough: null means
  keep (`ExerciseRequest.ShowInProgress`).
- A new response field that old clients may not know is optional in the document.
- Limits and validation live once, on the request type (`api/CLAUDE.md`, Request validation).
- API tests cover the new behaviour, including a request without the new field.

If the change cannot be backward compatible, stop and ask the owner: the way out is the client version header and
`426 Upgrade Required` (`project-scope.md`, Non-functional requirements → Old clients). Each app has its own minimum
in the API's `appsettings.json`; raise it for every app the change breaks:

- web: `Clients:MinimumVersion`, together with the version in `web/package.json`;
- iOS: `Clients:MinimumIosVersion`, to a build that handles the change and is already on TestFlight, as deploying the
  API doesn't update the installed app. Write all three parts (`1.0.0`): .NET counts `1.0` as older than `1.0.0`.

Done when: `dotnet test` passes.

## 2. Regenerate the contract

`dotnet build` in `api/` rewrites `contracts/openapi/workouterr.json` when it recompiles the API. Read its diff:

- nothing removed or renamed;
- no request property newly `required`;
- every new enum value and limit is the one you meant.

Then `npm run generate:api-client` in `web/`.

Done when: the document's diff is additive only, and `projects/api-client` is regenerated.

## 3. Use it in the app

Calls parse answers with the generated response schema; forms validate with the generated request schema, so the
API's limits are the form's.

The iOS app's types are written by hand (`ios/Workouterr/Core/Api/`): change them only when the app uses the new field.
`ios/scripts/test.sh -only-testing:WorkouterrTests/ContractTests` compares them with the document.

Done when: `npm run lint`, `npm run build` and `npm test -- --watch=false` pass in `web/`.

## 4. Check the contract is committed whole

Stage the document and the client (`git add contracts/openapi web/projects/api-client`), then run
`api/scripts/check-openapi.sh` and `web/scripts/check-api-client.sh`. Both compare what is generated with what is
staged, so they fail until the regenerated files are staged.

Done when: both scripts print that the document and the client are up to date.
