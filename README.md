# hmpps-electronic-monitoring-map-image-service

[![Ministry of Justice Repository Compliance Badge](https://github-community.service.justice.gov.uk/repository-standards/api/hmpps-electronic-monitoring-map-image-service/badge?style=flat)](https://github-community.service.justice.gov.uk/repository-standards/hmpps-electronic-monitoring-map-image-service)
[![Docker Repository on ghcr](https://img.shields.io/badge/ghcr.io-repository-2496ED.svg?logo=docker)](https://ghcr.io/ministryofjustice/hmpps-electronic-monitoring-map-image-service)

Service that renders map images for the Electronic Monitoring Crime Matching service, using the Electronic Monitoring map component in headless Chromium.

Our security policy is located [here](https://github.com/ministryofjustice/hmpps-electronic-monitoring-map-image-service/security/policy).

## Map rendering

The service renders map images using the `@ministryofjustice/hmpps-electronic-monitoring-components` map in headless Chromium (Playwright).

### Endpoint

`POST /map-image` with a JSON body (see the [request contract](#request-contract)) returns the rendered image.

```bash
curl -sS -X POST "$BASE_URL/map-image" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"viewport":{"mode":"explicit","centre":{"latitude":53.43159,"longitude":-2.5282},"zoom":17},"layers":[]}' \
  -o map.png
```

#### Authentication

Send an HMPPS Auth `client_credentials` access token as a bearer token. The token's client must have the role `ROLE_EM_MAP_IMAGE__RENDERS__RO`.

`GET /map`, the page Playwright loads to draw the map, and the health endpoints do not require a token.

#### Responses

A successful response is the image, with `Content-Type` of `image/jpeg` or `image/png` and `Cache-Control: no-store`. Errors are JSON in the shape `{ "status", "code", "message", "errors"? }`.

| Status | `code`                   | When                                                                                                   |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_FAILED`      | The body does not match the contract. `errors` lists each `path` and `message`.                        |
| 401    | `AUTH_FAILURE`           | The bearer token is missing, invalid or expired.                                                       |
| 403    | `INSUFFICIENT_ROLES`     | The token is valid but does not carry the required role.                                               |
| 413    | `PAYLOAD_TOO_LARGE`      | The body is larger than 2 MB.                                                                          |
| 415    | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` is not `application/json`.                                                              |
| 500    | `RENDER_FAILED`          | The map could not be rendered.                                                                         |
| 503    | `RENDER_BUSY`            | Too many renders are in progress. The request waited up to `maxQueueWaitMs` for a free slot, or the queue was full. Retry after the number of seconds in the `Retry-After` header. Each instance renders `MAP_RENDER_MAX_CONCURRENCY` (default 2) images at once and queues up to `MAP_RENDER_MAX_QUEUE_SIZE` (default 5) more. `MAP_RENDER_QUEUE_WAIT_MS` (default 10000) is the wait when the request sets no `maxQueueWaitMs`. `MAP_RENDER_BUSY_RETRY_AFTER_SECONDS` (default 5) sets the `Retry-After` value. The 15 second render limit below starts only once a slot is free. |
| 504    | `RENDER_TIMEOUT`         | Rendering did not finish within 15 seconds (configurable with `MAP_RENDER_TIMEOUT_MS`). The first render after a start can be slow, so retry once. |

If the base map cannot be loaded, the image is still returned, with a blank base map.

### Request contract

Everything is optional except that a request with no layers must have an explicit viewport.

```json
{
  "output": {
    "width": 800,
    "height": 600,
    "format": "jpeg",
    "quality": 90,
    "pixelRatio": 1,
    "attribution": "Contains OS data © Crown copyright"
  },
  "viewport": { "mode": "fit", "padding": 20, "maxZoom": 18 },
  "layers": [
    {
      "type": "tracks",
      "id": "route",
      "points": [
        { "latitude": 51.5, "longitude": -0.12 },
        { "latitude": 51.52, "longitude": -0.09 }
      ],
      "style": { "stroke": { "color": "#d4351c", "lineDash": [10, 8] } }
    }
  ]
}
```

| Field                 | Default               | Notes                                                                                                                                                                                                                                                                     |
| --------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `output.width/height` | 800 x 600             | 100-2000 px each. Width x height x pixelRatio² must not exceed 4,000,000 pixels.                                                                                                                                                                                          |
| `output.format`       | `jpeg`                | `jpeg` or `png`.                                                                                                                                                                                                                                                          |
| `output.quality`      | 90                    | 1-100, jpeg only.                                                                                                                                                                                                                                                         |
| `output.pixelRatio`   | 1                     | 1-2. The image is `width x pixelRatio` pixels wide.                                                                                                                                                                                                                       |
| `output.attribution`  | none                  | Plain text, 1-200 characters. See below.                                                                                                                                                                                                                                  |
| `viewport`            | fit to layers         | If sent it must include `mode`. `fit` takes `padding` (0-500, default 20), `maxZoom` (5-20, defaults to the map component's own default) and optional `fitToLayerIds` (ids of supplied layers to fit to; all are still drawn, and circle radii are included). `explicit` takes `centre` and `zoom` (5-20). |
| `controls`            | compass and scale bar | `compass` (boolean, default `true`) and `scaleBar` (`"bar"` default, `"line"`, or `false` to hide).                                                                                                                                                                       |
| `layers`              | `[]`                  | At most 20 layers with unique ids, 5,000 points per layer and 10,000 points in total.                                                                                                                                                                                     |
| `maxQueueWaitMs`      | 10000                 | 0-30000. How long to wait for a free render slot when the service is busy. 0 fails straight away with a 503.                                                                                                                                                              |

Colours are hex (`#1d7`, `#11dd77` or `#11dd77ff`).

Only the layers supplied are drawn, and the map fits to those layers' points by default.

### Layer types

| Type        | Points                                                  | Styling                                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tracks`    | At least 2 `{ latitude, longitude }`                    | `style.stroke.color`, `style.stroke.lineDash` for a dashed track. Draws direction arrows. Points may have `entryBearing`/`exitBearing` (0-360). Optional `entryExit: { extensionMetres?, extendBeyond?: { centre, radiusMetres } }` extends the track at its ends (default 50 m). |
| `lines`     | At least 2 `{ latitude, longitude }`                    | `style.stroke.color`. A plain solid line with no arrows.                                                                                                                                                                                                                          |
| `circles`   | `{ latitude, longitude, precision }` (radius in metres) | `style.fill` (`null` for an outline only), `style.stroke.color`, `.width` and `.lineDash`.                                                                                                                                                                                        |
| `locations` | `{ latitude, longitude }`                               | `marker`: `{ type: "circle", radius, fill, stroke: { color, width } }`, or a named pin icon `{ type: "icon", name }` where `name` is `crime`, `home` or `mostRecent`. `style` is accepted as an alias for a circle `marker`; `marker` wins if both are sent.                                                                                                  |
| `text`      | `{ latitude, longitude, label }`                        | `style.color`, `.size`, `.haloColor`, `.haloWidth` (0 for no halo) and `.offset` (`{ x, y }` in pixels, positive `y` is down, so a label does not cover its marker).                                                                                                              |

A circle's `precision` can be `0`, which draws nothing visible at that position.

Layers are drawn in array order: the first layer is at the bottom and the last on top. There is no separate z-index in the contract, so reorder the layers to change the stacking (for example, put `text` last so labels are not hidden by `locations`).

### Attribution

The map has no default attribution. If the image is published or shown to users, the caller is responsible for supplying any attribution wording the map data licence requires in `output.attribution`.

### Trying the endpoint with Bruno

The [`bruno/`](bruno) folder is a [Bruno](https://www.usebruno.com/) collection for calling the endpoint.

1. Open the `bruno/` folder in Bruno and select the `dev` or `local` environment.
2. Set the secret variables `clientId` and `clientSecret` for a client that has the required role.
3. Run `auth/get-token`, then any request in `api/map-image`.

Locally, run the service with `HMPPS_AUTH_URL` set to the same HMPPS Auth that issued the token.

### Testing map rendering

`integration_tests/specs/mapRender.spec.ts` renders real JPEG and PNG images through Chromium. Run it with the app and wiremock started as described in [Running integration tests](#running-integration-tests):

`npx playwright test mapRender`

The map tiles are stubbed, so the base map is a plain background and the layers are what you see. Each layer type's image is attached to the Playwright report (`npx playwright show-report`).

## Monitoring

Prometheus metrics are served at `/metrics` on the app port, as the HMPPS Kotlin APIs do. It's mounted before authentication because Prometheus scrapes it without a token, and the Helm `custommetrics` block tells Prometheus to scrape it every 15 seconds.

The [default Node process metrics](https://github.com/prometheus/client_js#default-metrics) (CPU, memory, event loop lag, garbage collection) are exposed, plus these render metrics:

- `map_render_duration_seconds` (histogram): how long a render took, including time waiting for a free slot. Its `outcome` label is `success`, `busy` (503), `timeout` (504) or `failed`, and its `_count` gives the number of requests.
- `map_renders_in_progress` (gauge): renders running now, out of `MAP_RENDER_MAX_CONCURRENCY`.
- `map_renders_queued` (gauge): renders waiting for a slot, out of `MAP_RENDER_MAX_QUEUE_SIZE`.

Run the app and check them with `curl localhost:3001/metrics`, or run `monitoring/get-metrics` in the [Bruno collection](#trying-the-endpoint-with-bruno) with the `local` environment.

The setup is based on [hmpps-manage-people-on-probation-ui](https://github.com/ministryofjustice/hmpps-manage-people-on-probation-ui), which inherited it from the old `hmpps-template-typescript`, with the endpoint on the app port like the Kotlin APIs. `express-prom-bundle` is deliberately left out, as the template removed it after a memory leak from labelling metrics by request path. Any labels we add must have a small, fixed set of values.

### Grafana Dashboards

These links open on the dev environment. Change the namespace (or environment) filter to view preprod or prod.

- [Map Image Service](https://grafana.live.cloud-platform.service.justice.gov.uk/d/map-image-service/map-image-service?orgId=1&from=now-6h&to=now&var-environment=dev)
  - Shows memory against the limit, container restarts, Node heap and event loop lag
- [Resource Usage](https://grafana.live.cloud-platform.service.justice.gov.uk/d/a164a7f0339f99e89cea5cb47e9be617/kubernetes-compute-resources-workload?orgId=1&from=now-1h&to=now&var-namespace=hmpps-electronic-monitoring-map-image-service-dev&var-workload_type=deployment&var-workload=hmpps-electronic-monitoring-map-image-service)
- [Kubernetes Pod View](https://grafana.live.cloud-platform.service.justice.gov.uk/d/k8s_views_pods/kubernetes-views-pods?orgId=1&from=now-1h&to=now&var-namespace=hmpps-electronic-monitoring-map-image-service-dev)
- [Nginx Ingress Controller](https://grafana.live.cloud-platform.service.justice.gov.uk/d/nginx-ingress-controller/nginx-ingress-controller?orgId=1&from=now-6h&to=now&var-namespace=hmpps-electronic-monitoring-map-image-service-dev&var-service=hmpps-electronic-monitoring-map-image-service)
- [Application Alerts](https://grafana.live.cloud-platform.service.justice.gov.uk/d/application-alerts/application-alerts?orgId=1&from=now-1h&to=now&var-namespace=hmpps-electronic-monitoring-map-image-service-dev)

## Oauth2 Credentials

The service is set up to run with two sets of credentials, each one support a different oauth2 flows.
These need to be requested from the auth team by filling in
this [template](https://dsdmoj.atlassian.net/browse/HAAR-140) and raising on their slack channel.

### Auth Code flow

These are used to allow authenticated users to access the application. After the user is redirected from auth back to
the application, the typescript app will use the returned auth code to request a JWT token for that user containing the
user's roles. The JWT token will be verified and then stored in the user's session.

These credentials are configured using the following env variables:

- AUTH_CODE_CLIENT_ID
- AUTH_CODE_CLIENT_SECRET

### Client Credentials flow

These are used by the application to request tokens to make calls to APIs. These are system accounts that will have
their own sets of roles.

Most API calls that occur as part of the request/response cycle will be on behalf of a user.
To make a call on behalf of a user, a username should be passed when requesting a system token. The username will then
become part of the JWT and can be used downstream for auditing purposes.

These tokens are cached until expiration.

These credentials are configured using the following env variables:

- CLIENT_CREDS_CLIENT_ID
- CLIENT_CREDS_CLIENT_SECRET

### Dependencies

### HMPPS Auth

To allow authenticated users to access your application you need to point it to a running instance of `hmpps-auth`.
By default the application is configured to run against an instance running in docker that can be started
via `docker-compose`.

**NB:** It's common for developers to run against the instance of auth running in the development/T3 environment for
local development.
Most APIs don't have images with cached data that you can run with docker: setting up realistic stubbed data in sync
across a variety of services is very difficult.

### REDIS

When deployed to an environment with multiple pods we run applications with an instance of REDIS/Elasticache to provide
a distributed cache of sessions.
The app is, by default, configured not to use REDIS when running locally.

## Development

### Running the app via docker-compose

The easiest way to run the app is to use docker compose to create the service and all dependencies.

The production image now uses the `hmpps-node:24-alpine-runtime` base image and starts with `node dist/server.js` directly, so npm is not present in the final runtime stage.

`docker compose pull`

`docker compose up`

### Running the app for development

To start the main services excluding the app:

`docker compose up --scale=app=0`

Create an environment file by copying `.env.example` -> `.env`
Environment variables set in here will be available when running `start:dev`

Install dependencies using `npm run setup`, ensuring you are using `node v24`

Note: Using `nvm` (or [fnm](https://github.com/Schniz/fnm)), run `nvm install --latest-npm` within the repository folder
to use the correct version of node, and the latest version of npm. This matches the `engines` config in `package.json`
and the github pipeline build config.

And then, to build the assets and start the app with esbuild:

`npm run start:dev`

`start:dev` runs Node with `--use-system-ca`, so calls to OS Maps work on networks that inspect HTTPS traffic with their own certificate. Without it, map renders fail with `SELF_SIGNED_CERT_IN_CHAIN` and time out with a 504. If you see that error when starting the app another way, run Node with `--use-system-ca` or set `NODE_USE_SYSTEM_CA=1`.

### Logging in with a test user

Once the application is running you should then be able to login with:

username: AUTH_USER
password: password123456

To request specific users and roles then raise a PR
to [update the seed data](https://github.com/ministryofjustice/hmpps-auth/blob/main/src/main/resources/db/dev/data/auth/V900_3__users.sql)
for the in-memory DB used by Auth

### Installing dependencies

By default no pre or post install scripts will be run during `npm install`.
Instead a list of configured install scripts will be run via the [npm script allowlist](https://github.com/ministryofjustice/hmpps-typescript-lib/tree/main/packages/npm-script-allowlist) tool.

Instead of running `npm install`, run `npm run setup` - this will run an `npm ci` to install any dependencies and then run any configured install scripts.

### Making changes

The [hmpps precommit hooks library](https://github.com/ministryofjustice/hmpps-typescript-lib/tree/main/packages/precommit-hooks) will ensure that [prek](https://prek.j178.dev/cli/) is installed and initialised against the repo as part of `npm run setup`.

This will run a set of precommit hooks before every commit as configured in `.pre-commit-config.yaml`.
This will scan for potential secrets in the staged files and fail the commit if any are detected.

There's some guidance for dealing with false positives in the [precommit hooks docs](https://github.com/ministryofjustice/hmpps-typescript-lib/tree/main/packages/precommit-hooks#dealing-with-false-positives).

The secret scanner hook can also be configured as described [here](https://github.com/ministryofjustice/devsecops-hooks?tab=readme-ov-file#-configuration).

### Run linter

- `npm run lint` runs `eslint`.
- `npm run typecheck` runs the TypeScript compiler `tsc`.

### Run unit tests

`npm run test`

### Running integration tests

For local running, start a wiremock instance by:

`docker compose -f docker-compose-test.yml up`

Then run the server in test mode by:

`npm run start-feature` (or `npm run start-feature:dev` to run with auto-restart on changes)

After first install ensure playwright is initialised:

`npm run int-test-init:ci`

And then either, run tests in headless mode with:

`npm run int-test`

Or run tests with the UI:

`npm run int-test-ui`

## Ordnance Survey API Keys

### Managing OS API keys on the OS Data Hub

API keys are required for use of the Ordnance Survey API: OS_MAPS_API_KEY and OS_MAPS_API_SECRET. This includes running the service locally.

These are stored here: https://osdatahub.os.uk/data/team-spaces/227

To access this, you'll need to sign up to the OS Data Hub:
1. Browse to the OS Data Hub and click Sign up (or Sign up for free).
1. On the page that appears, click Sign up now from under the Public Sector Plan (on the right).
1. On the page that appears, input your @justice.gov.uk e-mail address and click Get verification code.
1. Follow the prompts and steps that follow to complete your account’s creation.

Please do include your job title in your profile information, but you don’t need to type in your telephone number.
If prompted to choose your organisation, please select Ministry of Justice from the provided list.

Then you will to request access to the linked team space from an Owner:
- matthew.smithhuang@justice.gov.uk
- niamh.moggan@justice.gov.uk
- dara.jenner@justice.gov.uk
- timothy.culwick@justice.gov.uk
- meera.alomrani@justice.gov.uk
- mitchell.pearson@justice.gov.uk
- patrick.odonnell@justice.gov.uk

### Configuring the OS API keys

The OS map key and secret were added manually via kubernetes on the command line.

```bash
read -s "KEY?OS key: "; echo
```

then

```bash
read -s "SECRET?OS secret: "; echo
```

then add them to the environment, such as for preprod (if this is what it’s called)

```bash
kubectl create secret generic hmpps-electronic-monitoring-map-image-service-os-maps \
-n hmpps-electronic-monitoring-map-image-service-<env> \
--from-literal=OS_MAPS_API_KEY="$KEY" \
--from-literal=OS_MAPS_API_SECRET="$SECRET"
```

and clear them out

```bash
unset KEY SECRET
```

See https://developer-portal.service.justice.gov.uk/docs/cloud-platform/deploying-an-app/add-secrets-to-deployment

## Change log

A changelog for the service is available [here](./CHANGELOG.md)
