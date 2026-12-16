# dsh-deveco

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)

DeepSeek Harness (DSH) plugin for **Huawei DevEco Code**. It registers a native
`deveco` provider for the DSH model picker and can also expose an
**OpenAI-compatible API** on localhost.

[简体中文](./README.zh.md)

> Unofficial community plugin, not affiliated with Huawei. Use your own
> mainland-China Huawei account. DevEco's built-in models require the account
> to pass Huawei real-name verification.

## Highlights

- Native `deveco` provider in the DSH model selector.
- Optional **OpenAI-compatible gateway**: `GET /v1/models`,
  `GET /v1/models/{id}`, `POST /v1/chat/completions`.
- A **Web settings page** under **Settings → DevEco Code** (English/Chinese):
  proxy login/logout state, gateway enable switch, bind host, port, API key
  management, and project/developer information.
- A **first-use disclaimer gate**: nothing starts until the disclaimer is read
  and accepted in the DSH Web UI.
- The gateway is loopback-only by default (`127.0.0.1:17129`) and supports
  Bearer-key authentication. A non-loopback bind is refused unless an API key
  is configured.
- In-process DevEco proxy; no extra process, no OpenCode required.
- Dynamic model catalog, context/output limits, reasoning levels, streaming,
  tool calls and user-image input.
- Does not modify existing providers or the default model.

## Web settings page

Open DSH **Settings → DevEco Code** to:

- see whether the internal proxy is signed in, open the Huawei login page, or
  sign out;
- turn the OpenAI-compatible gateway on/off;
- set the bind host (`127.0.0.1`, `0.0.0.0`, or a LAN address) and port;
- save or clear the gateway API key (stored in DSH's credential store, never
  displayed again, and never written into `cordis.patch.yml`);
- view the project repository and maintainer.

The page calls an owner-authenticated Host route (`/deveco-admin`); requests
without the DSH browser session cookie are rejected. Changing gateway settings
saves the plugin config through DSH's configuration editor and the plugin
reloads automatically. Changing the API key takes effect without a restart.
The page displays only plugin data; it does not read other settings or files.

## First-use disclaimer

On first load after installation (or after the disclaimer text changes), the
DSH Web UI shows a full-screen disclaimer dialog. The local proxy, the
`deveco` provider route and the OpenAI-compatible gateway stay off until you
scroll to the end of the text, tick the agreement box, and click **Agree and
enable**. Clicking **Decline and disable plugin** disables the plugin through
the DSH plugin manager.

The consent record is stored in DSH's credential store under
`dsh-deveco/disclaimer`. It contains only the disclaimer version, a text hash,
the acceptance time and the language you read; it holds no secret. Changing
the disclaimer version or its text makes the dialog appear again.

## Architecture

```text
DSH agent ──► DSH LLM adapter (deveco provider)
                    │
OpenAI SDK /  ──► OpenAI-compatible gateway :17129/v1
other client                │
                            ▼
                    DevEco local proxy :17128/v2
                            │  OAuth token injection
                            ▼
                    cn.devecostudio.huawei.com
```

- `127.0.0.1:17128/v2` is the internal OpenAI-compatible proxy used by DSH. It
  also exposes OAuth login/status/logout routes, so keep it on loopback.
- `127.0.0.1:17129/v1` is the optional public-facing gateway. It forwards only
  the model-list and chat-completions endpoints; it never exposes the OAuth
  login/status/logout routes.
- Both servers run inside the plugin process and stop when the plugin unloads.

## Install

### One-command install (GitHub)

```sh
dsh plugin --profile <profile> add github:LGCMcn/dsh-deveco
```

`dist/` is committed to this repository, the package has no `prepare` script,
and it has no install-time build step. The command therefore installs the
prebuilt plugin without needing an `allowBuilds` approval. Replace `<profile>`
with your DSH profile name.

- DSH Desktop: open **Plugins → Add plugin** and use the GitHub spec
  `github:LGCMcn/dsh-deveco` if your build accepts specs there; otherwise run
  the command above with the `dsh` CLI.
- Prebuilt tarball: download `dsh-deveco-0.2.2.tgz` from the
  [releases page](https://github.com/LGCMcn/dsh-deveco/releases) and run
  `dsh plugin --profile <profile> add ./dsh-deveco-0.2.2.tgz`.
- Restart DSH if the plugin was installed while DSH was running and the new
  provider or gateway is not visible yet.

### One-click install with a DSH agent

Paste this into a DSH agent that has shell access:

```text
Install this DSH plugin from GitHub: https://github.com/LGCMcn/dsh-deveco
Before installing, review package.json, cordis.patch.yml, and src/ for risky
install scripts or network behavior. Then run:
dsh plugin --profile <profile> add github:LGCMcn/dsh-deveco
After installation, confirm dsh-deveco is enabled and registered in the
profile. Restart DSH if needed, and tell me the local login URL.
```

The plugin is a standard DSH bundle: `package.json` declares
`dsh.bundle.patch`, `cordis.patch.yml` inserts the plugin row, and
`engines.dsh` declares the compatible DSH range.

### Build from source

```sh
pnpm install
pnpm build
pnpm test
```

## Sign in

The internal proxy listens on `127.0.0.1:17128` by default.

- Open <http://127.0.0.1:17128/v2/login> and complete the Huawei account login.
- Check session state at <http://127.0.0.1:17128/v2/status>.
- Sign out at <http://127.0.0.1:17128/v2/logout>.

Only mainland-China site (`siteId=1`) accounts are supported. DevEco built-in
models use OAuth, not an API key.

> DSH maps every `AUTH` failure to the generic message "API key is invalid".
> If the proxy says `logged_in: true` and the detail is `Complete HUAWEI
> real-name authentication...`, the cause is missing Huawei real-name
> verification, not a bad API key. Complete real-name verification, wait 30
> seconds, sign out/in again at the URLs above, and retry.

After signing in, create a new DSH session, choose a `deveco` model and send a
message.

## OpenAI-compatible API

The gateway is enabled by default on `127.0.0.1:17129` and requires no key in
loopback mode. It uses the same logged-in DevEco account as DSH.

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/healthz` | Unauthenticated health check |
| `GET` | `/v1/models` | Model list in OpenAI format (with DevEco limit metadata) |
| `GET` | `/v1/models/{id}` | One model, or `404 model_not_found` |
| `POST` | `/v1/chat/completions` | Chat Completions, streaming and non-streaming |

`/v1/responses`, `/v1/completions`, etc. are not implemented and return a
JSON 404. Use `/v1/chat/completions`.

### curl examples

```sh
# list models
curl http://127.0.0.1:17129/v1/models

# streaming chat completion
curl http://127.0.0.1:17129/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"GLM-5.3-DevEco","stream":true,"messages":[{"role":"user","content":"Say hi"}]}'
```

OpenAI SDKs: set `base_url` to `http://127.0.0.1:17129/v1` and any non-empty
`api_key` (for example `deveco-local`) while no gateway key is configured. If
`DEVECO_OPENAI_API_KEY` is set, use that value as the SDK `api_key`.

### Expose the gateway beyond localhost

Set a key first, then bind to a LAN or public interface:

```sh
# PowerShell
$env:DEVECO_OPENAI_API_KEY = "replace-with-a-long-random-key"
$env:DEVECO_OPENAI_API_HOST = "0.0.0.0"
# or configure openaiApi.hostname / openaiApi.port in the DSH plugin row
```

or in the plugin configuration:

```yaml
openaiApi:
  enabled: true
  hostname: 0.0.0.0
  port: 17129
  # optional, defaults to DEVECO_OPENAI_API_KEY
  apiKeyEnv: DEVECO_OPENAI_API_KEY
```

The plugin refuses to start the gateway on a non-loopback address when no key
is configured. `DEVECO_OPENAI_API_KEYS` accepts a comma-separated key list.
The gateway is plain HTTP; put a TLS reverse proxy in front of it if it leaves
your machine. Keep the internal proxy port (`17128`) on loopback.

## Models and reasoning

`/v2/models` supplies the live catalog. The plugin maps it to DSH model
metadata including context window, output limit, input modalities and
reasoning levels.

- `GLM-5.3-DevEco`: 170,000 context, 32,000 output, text input, reasoning
  `low` / `high` / `max`, default `high`.
- `DeepSeek-V4.1-Flash-1017`: 1,048,576 context, 131,072 output, text/image
  input, reasoning `low` / `high` / `max`, default `high`.
- The vision fallback model is used internally and is not advertised as a
  normal selectable model.

A static catalog is used if `/v2/models` is unreachable, so the provider still
appears in the picker.

## Configuration

| Field | Environment | Default | Meaning |
|---|---|---|---|
| `port` | `DEVECO_PROXY_PORT` | `17128` | Internal proxy port (loopback only) |
| `hostname` | `DEVECO_PROXY_HOST` | `127.0.0.1` | Internal proxy host; loopback only |
| `manageProxy` | — | `true` | `false` uses an external proxy and does not stop it |
| `openaiApi.enabled` | `DEVECO_OPENAI_API_ENABLED` | `true` | Enable/disable the `/v1` gateway |
| `openaiApi.hostname` | `DEVECO_OPENAI_API_HOST` | `127.0.0.1` | Gateway bind host |
| `openaiApi.port` | `DEVECO_OPENAI_API_PORT` | `17129` | Gateway bind port, must differ from the internal port |
| `openaiApi.apiKeyEnv` | — | `DEVECO_OPENAI_API_KEY` | Env var name holding a gateway key |
| `openaiApi.apiKeys` | `DEVECO_OPENAI_API_KEYS` | empty | Literal keys / comma-separated env keys |

The upstream proxy's environment variables continue to work:
`DEVECO_MAX_CONCURRENCY`, `DEVECO_MAX_QUEUE`, `DEVECO_QUEUE_COOLDOWN_SEC`,
`DEVECO_VISION_MODEL`, `DEVECO_TEXT_ONLY_MODELS`, `DEVECO_PROJECT_ID`,
`DEVECO_TOOL_IMPROVEMENT`, `DEVECO_LOG_LEVEL`, `HTTP_PROXY`, `HTTPS_PROXY`,
`NO_PROXY`.

If another DevEco proxy is already listening on the internal port and answers
`GET /v2/status`, the plugin reuses it. Do not also declare a separate `deveco`
provider in `llm-pi-ai`; the plugin owns the `deveco` route. Multiple plugins
registering the same `deveco` route collide with `DUPLICATE_ADAPTER`.

## Credentials and data

- The long-lived `jwtToken` lives in the upstream file, usually
  `~/.config/opencode/opencode-deveco/jwt.json` (mode `0600` where supported).
  `OPENCODE_CONFIG_DIR` and `XDG_CONFIG_HOME` are honored as upstream.
- Access tokens stay in proxy process memory and are refreshed silently.
- Prompts and model output go to Huawei's DevEco endpoints. The internal proxy
  has no authentication, so keep it on loopback. The gateway only adds Bearer
  key checks; it does not encrypt traffic.
- Disabling/removing the bundle stops both servers and leaves stored login
  credentials in place.

## Limitations

- Mainland-China Huawei account with real-name verification required.
- Images in user messages are sent to image-capable models. Images returned by
  tools are represented to the model as text placeholders; assistant-side image
  replay is not implemented.
- The gateway supports Chat Completions only (no `/v1/responses`).
- The upstream proxy serializes upstream generations according to its queue
  settings.
- Tested with DSH 0.2.2-rc.5; `engines.dsh` also admits compatible 0.3.x hosts.

## Verification

- TypeScript build and type-check pass.
- Vitest covers the upstream proxy/transform modules, the DSH adapter, the
  OpenAI gateway (auth, model listing, streaming passthrough, safety rules),
  and the first-use disclaimer consent gate.
- Real DevEco inference requires a logged-in, real-name-verified Huawei
  account and is not part of automated tests. The upstream OAuth and forwarding
  paths are covered by its mocked tests.
- Runtime registration, model catalog, error normalization and a mocked
  streaming request were exercised against the real DSH `LlmRuntime`.

## Attribution

Converted from [`wenyinos/opencode-deveco`](https://github.com/wenyinos/opencode-deveco)
(Apache-2.0). See [NOTICE.md](./NOTICE.md) and [LICENSE](./LICENSE).
