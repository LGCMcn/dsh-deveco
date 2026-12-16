# dsh-deveco

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)

把 **华为 DevEco Code** 接入 DeepSeek Harness（DSH）的插件。它在 DSH 模型选择器中注册原生 `deveco` 提供方，并可选择在本机提供 **OpenAI 兼容 API**。

[English](./README.md)

> 非官方社区插件，与华为无隶属关系。请使用本人合法注册的中国大陆华为账号。DevEco 内置模型要求账号完成华为实名认证。

## 功能亮点

- DSH 模型选择器中的原生 `deveco` 提供方。
- 可选的 **OpenAI 兼容网关**：`GET /v1/models`、`GET /v1/models/{id}`、`POST /v1/chat/completions`。
- **Web 管理页面**（设置 → DevEco Code，中英双语）：查看代理登录状态并登录/登出、开启/关闭网关、修改绑定地址与端口、保存/清除 API Key，以及查看项目仓库和维护者。
- **首次使用免责声明门禁**：首次启用前必须在 DSH Web 界面阅读并同意免责声明；未同意前本地代理、`deveco` 提供方与 OpenAI 兼容网关都不会启动。
- 网关默认只监听回环地址 `127.0.0.1:17129`，支持 Bearer Key 鉴权；未配置密钥时拒绝绑定非回环地址。
- 插件进程内运行 DevEco 代理，无需额外常驻进程，无需安装 OpenCode。
- 动态模型目录、上下文/输出上限、推理档位、流式输出、工具调用和用户图片输入。
- 不修改已有 provider 配置，也不修改默认模型。

## Web 管理界面

打开 DSH **设置 → DevEco Code** 可以：

- 查看内部代理是否已登录，打开华为登录页或退出登录；
- 开启/关闭 OpenAI 兼容网关；
- 设置绑定地址（`127.0.0.1`、`0.0.0.0` 或局域网 IP）和端口；
- 保存或清除网关 API Key（存入 DSH 凭据存储，不再显示，也不会写进 `cordis.patch.yml`）；
- 查看本项目仓库与维护者信息。

页面调用需要 DSH 所有者登录态的 Host 路由（`/deveco-admin`），没有 DSH 浏览器会话 Cookie 的请求会被拒绝。修改网关设置时通过 DSH 配置编辑器保存插件配置并自动重载；修改 API Key 无需重启即可生效。页面只读取本插件自己的数据，不读取其他设置或文件。

## 首次使用免责声明

安装后首次加载（或免责声明文本更新后），DSH Web 界面会显示全屏免责声明对话框。在滚动到底部、勾选同意并点击 **同意并启用** 之前，插件不会启动本地代理、`deveco` 提供方路由和 OpenAI 兼容网关。点击 **不同意并停用插件** 会通过 DSH 插件管理器停用本插件。

同意记录保存在 DSH 凭据存储的 `dsh-deveco/disclaimer` 条目中，只包含免责声明版本、文本哈希、同意时间和阅读语言，不含任何密钥。免责声明版本或文本变化后，对话框会再次出现。

## 架构

```text
DSH agent ──► DSH LLM 适配器（deveco provider）
                    │
OpenAI SDK /  ──► OpenAI 兼容网关 :17129/v1
其他客户端                  │
                            ▼
                    DevEco 本地代理 :17128/v2
                            │  注入 OAuth 令牌
                            ▼
                    cn.devecostudio.huawei.com
```

- `127.0.0.1:17128/v2` 是 DSH 使用的内部 OpenAI 兼容代理，同时提供 OAuth 登录/状态/登出接口，因此必须保持在回环地址。
- `127.0.0.1:17129/v1` 是可选的对外网关，只转发模型列表和聊天补全接口，不暴露 OAuth 登录/状态/登出接口。
- 两个服务都运行在插件进程内，插件卸载时一并停止。

## 安装

### 一条命令安装（GitHub）

```sh
dsh plugin --profile <profile> add github:LGCMcn/dsh-deveco
```

本仓库已提交 `dist/` 构建产物，没有 `prepare` 脚本，也没有安装时构建步骤，因此不需要 `allowBuilds` 授权。把 `<profile>` 换成你的 DSH profile 名称。

- DSH Desktop：若你的版本在插件页支持 GitHub spec，可在 **插件 → 添加插件** 中填入 `github:LGCMcn/dsh-deveco`；否则使用上面的 `dsh` CLI 命令。
- 预构建压缩包：从 [Releases](https://github.com/LGCMcn/dsh-deveco/releases) 下载 `dsh-deveco-0.2.2.tgz`，然后运行 `dsh plugin --profile <profile> add ./dsh-deveco-0.2.2.tgz`。
- 如果安装时 DSH 正在运行且新 provider/网关没有出现，重启一次 DSH。

### 让 DSH Agent 一键安装

把下面的提示词发给有 shell 权限的 DSH Agent：

```text
请从这个 GitHub 仓库安装 DSH 插件：https://github.com/LGCMcn/dsh-deveco
安装前先审查 package.json、cordis.patch.yml 和 src/ 中是否有高风险安装脚本或网络行为，然后执行：
dsh plugin --profile <profile> add github:LGCMcn/dsh-deveco
安装后确认 dsh-deveco 已启用并注册到 profile。需要时重启 DSH，并告诉我本地登录地址。
```

插件符合标准 DSH bundle 约定：`package.json` 声明 `dsh.bundle.patch`，`cordis.patch.yml` 插入插件行，`engines.dsh` 声明兼容的 DSH 版本范围。

### 从源码构建

```sh
pnpm install
pnpm build
pnpm test
```

## 登录

内部代理默认监听 `127.0.0.1:17128`。

- 打开 <http://127.0.0.1:17128/v2/login>，完成华为账号登录。
- 查看登录状态：<http://127.0.0.1:17128/v2/status>。
- 退出登录：<http://127.0.0.1:17128/v2/logout>。

只支持中国大陆站点（`siteId=1`）账号。DevEco 内置模型使用 OAuth，不使用 API Key。

> DSH 界面会把所有 `AUTH` 类错误统一显示为「API 密钥无效」。如果代理状态 `logged_in: true`，详情为 `Complete HUAWEI real-name authentication...`，真实原因是华为账号未完成**实名认证**，不是 API Key 错误。完成实名后等 30 秒，在上面的地址退出并重新登录，再重试。

登录后新建 DSH 会话，选择 `deveco` 模型并发送消息。

## OpenAI 兼容 API

网关默认开启，监听 `127.0.0.1:17129`；纯回环模式无需 API Key，和 DSH 共用同一个已登录的 DevEco 账号。

### 接口

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/healthz` | 无需鉴权的健康检查 |
| `GET` | `/v1/models` | OpenAI 格式的模型列表（保留 DevEco 上限元数据） |
| `GET` | `/v1/models/{id}` | 单个模型；不存在返回 `404 model_not_found` |
| `POST` | `/v1/chat/completions` | Chat Completions，支持流式与非流式 |

`/v1/responses`、`/v1/completions` 等未实现，返回 JSON 404；请使用 `/v1/chat/completions`。

### curl 示例

```sh
# 模型列表
curl http://127.0.0.1:17129/v1/models

# 流式聊天补全
curl http://127.0.0.1:17129/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"GLM-5.3-DevEco","stream":true,"messages":[{"role":"user","content":"Say hi"}]}'
```

OpenAI SDK：未设置网关密钥时，把 `base_url` 设为 `http://127.0.0.1:17129/v1`，`api_key` 填任意非空串（例如 `deveco-local`）。设置了 `DEVECO_OPENAI_API_KEY` 时，`api_key` 使用该值。

### 对局域网或公网开放

先设置密钥，再绑定到非回环地址：

```powershell
# PowerShell
$env:DEVECO_OPENAI_API_KEY = "replace-with-a-long-random-key"
$env:DEVECO_OPENAI_API_HOST = "0.0.0.0"
```

或编辑 DSH 插件配置：

```yaml
openaiApi:
  enabled: true
  hostname: 0.0.0.0
  port: 17129
  # 可选，默认读取 DEVECO_OPENAI_API_KEY
  apiKeyEnv: DEVECO_OPENAI_API_KEY
```

没有配置密钥时，插件拒绝对非回环地址启动网关。`DEVECO_OPENAI_API_KEYS` 支持逗号分隔的多个密钥。网关默认是明文 HTTP；离开本机时请在前面放 TLS 反向代理。内部代理端口（`17128`）保持在回环地址。

## 模型与推理档位

模型目录来自 `/v2/models`，插件把它映射为 DSH 模型元数据，包括上下文、输出上限、输入模态和推理档位：

- `GLM-5.3-DevEco`：170,000 上下文、32,000 输出、文本输入；推理档位 `low` / `high` / `max`，默认 `high`。
- `DeepSeek-V4.1-Flash-1017`：1,048,576 上下文、131,072 输出、文本/图片输入；推理档位 `low` / `high` / `max`，默认 `high`。
- 视觉兜底模型在内部使用，不作为普通可选模型列出。

`/v2/models` 不可达时使用静态目录，确保 provider 仍出现在选择器中。

## 配置

| 字段 | 环境变量 | 默认值 | 含义 |
|---|---|---|---|
| `port` | `DEVECO_PROXY_PORT` | `17128` | 内部代理端口（仅回环） |
| `hostname` | `DEVECO_PROXY_HOST` | `127.0.0.1` | 内部代理地址，只接受回环 |
| `manageProxy` | — | `true` | `false` 使用外部代理且不负责停止 |
| `openaiApi.enabled` | `DEVECO_OPENAI_API_ENABLED` | `true` | 是否开启 `/v1` 网关 |
| `openaiApi.hostname` | `DEVECO_OPENAI_API_HOST` | `127.0.0.1` | 网关绑定地址 |
| `openaiApi.port` | `DEVECO_OPENAI_API_PORT` | `17129` | 网关端口，不能与内部端口相同 |
| `openaiApi.apiKeyEnv` | — | `DEVECO_OPENAI_API_KEY` | 读取网关密钥的环境变量名 |
| `openaiApi.apiKeys` | `DEVECO_OPENAI_API_KEYS` | 空 | 直接提供的密钥 / 逗号分隔的环境变量密钥 |

上游代理的环境变量继续生效：`DEVECO_MAX_CONCURRENCY`、`DEVECO_MAX_QUEUE`、`DEVECO_QUEUE_COOLDOWN_SEC`、`DEVECO_VISION_MODEL`、`DEVECO_TEXT_ONLY_MODELS`、`DEVECO_PROJECT_ID`、`DEVECO_TOOL_IMPROVEMENT`、`DEVECO_LOG_LEVEL`、`HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY`。

如果内部端口已有 DevEco 代理并且 `GET /v2/status` 返回正常，插件会直接复用。不要在 `llm-pi-ai` 配置里再声明一个 `deveco` provider；多个插件注册同一路由会触发 `DUPLICATE_ADAPTER`。

## 凭证与数据

- 长期 `jwtToken` 保存在上游文件，通常为 `~/.config/opencode/opencode-deveco/jwt.json`（支持时权限 `0600`）。`OPENCODE_CONFIG_DIR` 与 `XDG_CONFIG_HOME` 的行为与上游一致。
- access token 保存在代理进程内存中并静默刷新。
- 提示词和模型输出会发往华为 DevEco 端点。内部代理没有鉴权，必须保持在回环地址；网关只增加 Bearer Key 校验，不加密传输内容。
- 停用或移除 bundle 会停止两个服务，但保留已保存的登录凭证。

## 限制

- 需要中国大陆站点华为账号，并完成实名认证。
- 用户消息中的图片会发送给支持图片的模型；工具返回的图片对模型表示为文字占位符，不实现 assistant 侧图片回放。
- 网关只支持 Chat Completions，不支持 `/v1/responses`。
- 上游生成按代理自身的并发/队列设置串行执行。
- 已在 DSH 0.2.2-rc.5 上测试；`engines.dsh` 同时允许兼容的 0.3.x。

## 验证状态

- TypeScript 构建与类型检查通过。
- Vitest 覆盖上游代理/协议转换模块、DSH 适配器、OpenAI 网关（鉴权、模型列表、流式透传、安全规则）以及首次使用免责声明门禁。
- 真实 DevEco 推理需要已登录且完成实名认证的华为账号，自动化测试不包含真实账号请求；OAuth 与转发路径由上游的 mock 测试覆盖。
- 已用真实 DSH `LlmRuntime` 验证 provider 注册、模型目录、错误归一化和一次 mock 流式请求。

## 来源与许可

由 [`wenyinos/opencode-deveco`](https://github.com/wenyinos/opencode-deveco) 转换而来（Apache-2.0）。详见 [NOTICE.md](./NOTICE.md) 与 [LICENSE](./LICENSE)。
